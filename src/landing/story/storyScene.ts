import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  LatheGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Quaternion,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * "The call": Mummy in her kitchen, her son in his hostel room. He hasn't
 * eaten; she calls; he dodges; she scolds; he eats. Two lit dioramas joined by
 * a glowing phone line, low-poly characters posed with two-bone IK, an 18 s
 * timeline. HTML overlays (speech bubbles, meter, captions) are positioned
 * from the 3D scene every frame.
 */

export const DURATION = 18;
export const beats = [
  { start: 0, title: "Cold lunch" },
  { start: 3, title: "Mummy calls" },
  { start: 5.5, title: "The excuse" },
  { start: 9, title: "The scolding" },
  { start: 12, title: "He eats" },
] as const;

export type Bubble = { who: "mummy" | "son"; from: number; to: number; el: HTMLElement };
export type Overlay = {
  bubbles: Bubble[];
  meterFill: HTMLElement;
  meterLabel: HTMLElement;
  onBeat: (index: number) => void;
};
export type StoryHandle = { play(): void; pause(): void; seek(t: number): void; dispose(): void };

/* ---------------- Small helpers ---------------- */

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => x * x * (3 - 2 * x);
/** 0 before a, 1 after b, smooth in between. */
const seg = (t: number, a: number, b: number) => smooth(clamp01((t - a) / (b - a)));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const vlerp = (a: Vector3, b: Vector3, k: number) => a.clone().lerp(b, k);

function mat(color: string, opts: { rough?: number; metal?: number; emissive?: string; emissiveIntensity?: number; flat?: boolean } = {}) {
  return new MeshStandardMaterial({
    color: new Color(color),
    roughness: opts.rough ?? 0.78,
    metalness: opts.metal ?? 0,
    flatShading: opts.flat ?? true,
    ...(opts.emissive ? { emissive: new Color(opts.emissive), emissiveIntensity: opts.emissiveIntensity ?? 1 } : {}),
  });
}

function mesh(geo: ConstructorParameters<typeof Mesh>[0], m: Material, pos?: Vector3, shadow = true): Mesh {
  const x = new Mesh(geo, m);
  if (pos) x.position.copy(pos);
  x.castShadow = shadow;
  x.receiveShadow = true;
  return x;
}

/** A limb: a capsule-ish cylinder stretched between two points (in its parent's space). */
class Limb {
  readonly mesh: Mesh;
  private readonly up = v(0, 1, 0);
  constructor(radius: number, m: Material) {
    this.mesh = mesh(new CylinderGeometry(radius * 0.9, radius, 1, 10), m);
  }
  place(a: Vector3, b: Vector3) {
    const d = b.clone().sub(a);
    const len = d.length() || 0.0001;
    this.mesh.position.copy(a).addScaledVector(d, 0.5);
    this.mesh.scale.set(1, len, 1);
    this.mesh.quaternion.copy(new Quaternion().setFromUnitVectors(this.up, d.normalize()));
  }
}

/** Two-bone IK: where the elbow goes for a hand target, bending toward `pole`. */
function solveArm(shoulder: Vector3, target: Vector3, a: number, b: number, pole: Vector3): { elbow: Vector3; hand: Vector3 } {
  const st = target.clone().sub(shoulder);
  const d = Math.min(a + b - 0.001, Math.max(Math.abs(a - b) + 0.001, st.length()));
  const dir = st.normalize();
  const cosA = (a * a + d * d - b * b) / (2 * a * d);
  const alpha = Math.acos(Math.min(1, Math.max(-1, cosA)));
  const n = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (n.lengthSq() < 1e-6) n.set(0, 0, -1);
  n.normalize();
  const elbow = shoulder.clone().addScaledVector(dir, a * Math.cos(alpha)).addScaledVector(n, a * Math.sin(alpha));
  return { elbow, hand: shoulder.clone().addScaledVector(dir, d) };
}

class Arm {
  private readonly upper: Limb;
  private readonly fore: Limb;
  readonly hand: Mesh;
  constructor(
    parent: Object3D,
    private readonly shoulder: Vector3,
    private readonly a: number,
    private readonly b: number,
    sleeve: Material,
    skin: Material,
  ) {
    this.upper = new Limb(0.065, sleeve);
    this.fore = new Limb(0.055, skin);
    this.hand = mesh(new SphereGeometry(0.065, 10, 8), skin);
    parent.add(this.upper.mesh, this.fore.mesh, this.hand);
  }
  pose(target: Vector3, pole: Vector3) {
    const { elbow, hand } = solveArm(this.shoulder, target, this.a, this.b, pole);
    this.upper.place(this.shoulder, elbow);
    this.fore.place(elbow, hand);
    this.hand.position.copy(hand);
  }
}

/** Who the camera frames on narrow screens: 1 = him, -1 = her. */
function focusAt(t: number): number {
  if (t < 5.8) return 1;
  if (t < 7.4) return -1;
  if (t < 9.1) return 1;
  if (t < 12) return -1;
  if (t < 13.2) return 1;
  if (t < 15.2) return -1;
  return 1;
}

/* ---------------- Characters ---------------- */

type Character = { root: Group; head: Group; mouth: Mesh; eyes: Mesh[]; armA: Arm; armB: Arm };

function makeHead(skin: Material, hair: Material, opts: { bun: boolean; bindi: boolean; messy: boolean }): { head: Group; mouth: Mesh; eyes: Mesh[] } {
  const head = new Group();
  head.add(mesh(new SphereGeometry(0.19, 18, 14), skin));
  const cap = mesh(new SphereGeometry(0.2, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
  cap.rotation.x = -0.35;
  cap.position.set(0, 0.02, -0.02);
  head.add(cap);
  if (opts.bun) head.add(mesh(new SphereGeometry(0.095, 12, 10), hair, v(0, 0.06, -0.2)));
  if (opts.messy) {
    for (const [x, y, z, r] of [
      [0.08, 0.17, 0.06, 0.07],
      [-0.07, 0.18, 0.04, 0.075],
      [0.0, 0.2, -0.05, 0.08],
      [0.12, 0.1, -0.06, 0.06],
    ] as const)
      head.add(mesh(new SphereGeometry(r, 8, 6), hair, v(x, y, z)));
  }
  const eyeM = mat("#1a1210", { rough: 0.4 });
  const eyes = [-0.065, 0.065].map((x) => mesh(new SphereGeometry(0.022, 8, 6), eyeM, v(x, 0.03, 0.172), false));
  head.add(...eyes);
  const mouth = mesh(new BoxGeometry(0.07, 0.018, 0.02), mat("#5a1a1a"), v(0, -0.07, 0.178), false);
  head.add(mouth);
  if (opts.bindi) head.add(mesh(new SphereGeometry(0.017, 8, 6), mat("#d4141f", { emissive: "#6a0000" }), v(0, 0.075, 0.185), false));
  return { head, mouth, eyes };
}

function makeMummy(): Character {
  const root = new Group();
  const saree = mat("#d9480f");
  const border = mat("#f5b400", { rough: 0.5, metal: 0.3 });
  const blouse = mat("#7a1f4f");
  const skin = mat("#a8693f");
  const hair = mat("#1a1210", { rough: 0.6 });
  const skirt = mesh(
    new LatheGeometry(
      [
        [0, 0],
        [0.42, 0],
        [0.4, 0.18],
        [0.33, 0.55],
        [0.26, 0.9],
        [0, 0.92],
      ].map(([x, y]) => new Vector2(x, y)),
      22,
    ),
    saree,
  );
  root.add(skirt);
  const hem = mesh(new TorusGeometry(0.41, 0.025, 6, 22), border, v(0, 0.04, 0));
  hem.rotation.x = Math.PI / 2;
  root.add(hem);
  root.add(mesh(new CylinderGeometry(0.2, 0.25, 0.44, 14), blouse, v(0, 1.13, 0)));
  // The pallu: a band of saree over one shoulder.
  const pallu = mesh(new BoxGeometry(0.16, 0.62, 0.05), saree, v(0.06, 1.12, 0.17));
  pallu.rotation.z = -0.55;
  root.add(pallu);
  const palluEdge = mesh(new BoxGeometry(0.04, 0.62, 0.055), border, v(0.13, 1.1, 0.18));
  palluEdge.rotation.z = -0.55;
  root.add(palluEdge);
  root.add(mesh(new CylinderGeometry(0.06, 0.07, 0.12, 10), skin, v(0, 1.38, 0)));
  const { head, mouth, eyes } = makeHead(skin, hair, { bun: true, bindi: true, messy: false });
  head.position.set(0, 1.56, 0);
  root.add(head);
  const armA = new Arm(root, v(0.25, 1.31, 0), 0.34, 0.32, blouse, skin);
  const armB = new Arm(root, v(-0.25, 1.31, 0), 0.34, 0.32, blouse, skin);
  return { root, head, mouth, eyes, armA, armB };
}

function makeSon(): Character {
  const root = new Group();
  const hoodie = mat("#239b8a");
  const jeans = mat("#2b3a67");
  const skin = mat("#b67a52");
  const hair = mat("#14100e", { rough: 0.6 });
  root.add(mesh(new CylinderGeometry(0.21, 0.24, 0.5, 14), hoodie, v(0, 0.86, 0)));
  const hood = mesh(new TorusGeometry(0.16, 0.06, 8, 16), hoodie, v(0, 1.1, -0.04));
  hood.rotation.x = Math.PI / 2;
  root.add(hood);
  for (const side of [-1, 1]) {
    const thigh = new Limb(0.085, jeans);
    thigh.place(v(side * 0.11, 0.56, 0), v(side * 0.13, 0.55, 0.42));
    const shin = new Limb(0.075, jeans);
    shin.place(v(side * 0.13, 0.55, 0.42), v(side * 0.14, 0.06, 0.46));
    root.add(thigh.mesh, shin.mesh, mesh(new BoxGeometry(0.11, 0.07, 0.2), mat("#f2f0ea"), v(side * 0.14, 0.035, 0.52)));
  }
  root.add(mesh(new CylinderGeometry(0.06, 0.07, 0.12, 10), skin, v(0, 1.16, 0)));
  const { head, mouth, eyes } = makeHead(skin, hair, { bun: false, bindi: false, messy: true });
  head.position.set(0, 1.34, 0.02);
  root.add(head);
  const armA = new Arm(root, v(0.23, 1.06, 0), 0.3, 0.3, hoodie, skin);
  const armB = new Arm(root, v(-0.23, 1.06, 0), 0.3, 0.3, hoodie, skin);
  return { root, head, mouth, eyes, armA, armB };
}

/* ---------------- Rooms ---------------- */

function platform(width: number, depth: number, floor: Material, wall: Material, side: 1 | -1): Group {
  const g = new Group();
  const base = mesh(new BoxGeometry(width, 0.35, depth), mat("#2a2033"), v(0, -0.18, 0));
  g.add(base);
  g.add(mesh(new BoxGeometry(width, 0.04, depth), floor, v(0, 0.0, 0)));
  g.add(mesh(new BoxGeometry(width, 2.6, 0.12), wall, v(0, 1.3, -depth / 2 + 0.06)));
  g.add(mesh(new BoxGeometry(0.12, 2.6, depth), wall, v((side * width) / 2 - side * 0.06, 1.3, 0)));
  return g;
}

/* ---------------- Mount ---------------- */

export function mountStory(host: HTMLElement, overlay: Overlay, opts: { reducedMotion: boolean; onReady?: () => void }): StoryHandle {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  Object.assign(renderer.domElement.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.appendChild(renderer.domElement);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  const camera = new PerspectiveCamera(30, 1, 0.1, 100);

  scene.add(new HemisphereLight("#ffe7d1", "#3a2747", 0.75));
  const sun = new DirectionalLight("#fff1e0", 1.6);
  sun.position.set(3, 9, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 6, bottom: -3, near: 1, far: 30 });
  scene.add(sun);

  const KX = -3.2;
  const RX = 3.2;
  const steel = mat("#d9dde3", { rough: 0.22, metal: 0.9, flat: false });

  /* Kitchen */
  const kitchen = platform(5.2, 4.4, mat("#b8553a"), mat("#f3d7b2"), -1);
  kitchen.position.x = KX;
  scene.add(kitchen);
  const kWarm = new PointLight("#ffb46b", 6, 8, 1.6);
  kWarm.position.set(KX + 0.6, 2.5, 0.6);
  scene.add(kWarm);
  // Window with a dusk sky and a marigold garland.
  kitchen.add(mesh(new BoxGeometry(1.5, 1.0, 0.05), mat("#6b3a24"), v(0.9, 1.55, -2.05)));
  kitchen.add(mesh(new PlaneGeometry(1.36, 0.86), mat("#ffb36b", { emissive: "#ff8a3d", emissiveIntensity: 0.9 }), v(0.9, 1.55, -2.02), false));
  const marigold = [mat("#ff8c00", { emissive: "#7a3a00", emissiveIntensity: 0.4 }), mat("#ffc21a", { emissive: "#7a5a00", emissiveIntensity: 0.4 })];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    kitchen.add(mesh(new SphereGeometry(0.055, 8, 6), marigold[i % 2] ?? steel, v(0.15 + u * 1.5, 2.18 - Math.sin(u * Math.PI) * 0.18, -2.0), false));
  }
  // Counter, stove, pressure cooker, steel dabbas.
  kitchen.add(mesh(new BoxGeometry(2.0, 0.9, 0.75), mat("#8a5a3c"), v(-1.2, 0.45, -1.6)));
  kitchen.add(mesh(new BoxGeometry(2.04, 0.06, 0.8), mat("#3a3230", { rough: 0.4 }), v(-1.2, 0.93, -1.6)));
  kitchen.add(mesh(new CylinderGeometry(0.24, 0.22, 0.34, 18), steel, v(-1.5, 1.13, -1.6)));
  kitchen.add(mesh(new CylinderGeometry(0.26, 0.26, 0.05, 18), mat("#222222", { rough: 0.5 }), v(-1.5, 1.32, -1.6)));
  kitchen.add(mesh(new CylinderGeometry(0.03, 0.03, 0.1, 8), mat("#222222"), v(-1.5, 1.4, -1.6)));
  for (const [x, h] of [
    [-0.75, 0.3],
    [-0.5, 0.22],
    [-0.28, 0.26],
  ] as const)
    kitchen.add(mesh(new CylinderGeometry(0.09, 0.09, h, 14), steel, v(x, 0.96 + h / 2, -1.75)));
  // Wall clock at 1:47.
  const clock = new Group();
  clock.position.set(-1.2, 2.05, -2.04);
  clock.add(mesh(new CircleGeometry(0.24, 24), mat("#fff8ec"), undefined, false));
  const ring = mesh(new TorusGeometry(0.24, 0.025, 6, 24), mat("#3a2a22"), undefined, false);
  clock.add(ring);
  const hourHand = mesh(new BoxGeometry(0.025, 0.12, 0.01), mat("#1a1210"), undefined, false);
  hourHand.geometry.translate(0, 0.06, 0.01);
  hourHand.rotation.z = -(1 + 47 / 60) * (Math.PI / 6);
  const minHand = mesh(new BoxGeometry(0.018, 0.19, 0.01), mat("#1a1210"), undefined, false);
  minHand.geometry.translate(0, 0.095, 0.012);
  minHand.rotation.z = -(47 / 60) * Math.PI * 2;
  clock.add(hourHand, minHand);
  kitchen.add(clock);
  // Steam from the cooker.
  const steamM = new MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.5, depthWrite: false });
  const cookerSteam = Array.from({ length: 6 }, () => {
    const p = mesh(new SphereGeometry(0.07, 8, 6), steamM.clone(), undefined, false);
    kitchen.add(p);
    return p;
  });

  const mummy = makeMummy();
  mummy.root.position.set(KX + 0.55, 0.02, 0.35);
  scene.add(mummy.root);
  const mPhone = mesh(new BoxGeometry(0.06, 0.13, 0.018), mat("#111111", { rough: 0.3 }));
  mummy.root.add(mPhone);

  /* Room */
  const room = platform(5.2, 4.4, mat("#9a7350"), mat("#33406e"), 1);
  room.position.x = RX;
  scene.add(room);
  const rCool = new PointLight("#7fa6ff", 4, 8, 1.6);
  rCool.position.set(RX - 0.4, 2.4, 0.8);
  scene.add(rCool);
  // Night window with a moon.
  room.add(mesh(new BoxGeometry(1.4, 1.0, 0.05), mat("#1b1f33"), v(-0.9, 1.6, -2.05)));
  room.add(mesh(new PlaneGeometry(1.26, 0.86), mat("#1c2a5e", { emissive: "#18265a", emissiveIntensity: 0.9 }), v(-0.9, 1.6, -2.02), false));
  room.add(mesh(new CircleGeometry(0.11, 16), mat("#fff1c9", { emissive: "#fff1c9", emissiveIntensity: 1.2 }), v(-0.6, 1.78, -2.01), false));
  // Bed with a blanket, and a poster.
  room.add(mesh(new BoxGeometry(1.4, 0.4, 2.2), mat("#5b4636"), v(1.6, 0.2, -0.9)));
  room.add(mesh(new BoxGeometry(1.36, 0.16, 2.16), mat("#f1efe9"), v(1.6, 0.48, -0.9)));
  room.add(mesh(new BoxGeometry(1.38, 0.08, 1.3), mat("#ff6600"), v(1.6, 0.58, -0.45)));
  room.add(mesh(new BoxGeometry(0.6, 0.14, 0.35), mat("#ffffff"), v(1.6, 0.62, -1.75)));
  room.add(mesh(new PlaneGeometry(0.55, 0.75), mat("#ffc21a", { emissive: "#553b00", emissiveIntensity: 0.3 }), v(0.4, 1.7, -2.03), false));

  // The son's station: chair, desk, laptop, thali. Rotated together.
  const station = new Group();
  station.position.set(RX - 0.7, 0.02, 0.2);
  station.rotation.y = -0.5;
  scene.add(station);
  station.add(mesh(new BoxGeometry(0.5, 0.06, 0.5), mat("#3b2f2a"), v(0, 0.48, 0)));
  station.add(mesh(new BoxGeometry(0.5, 0.6, 0.06), mat("#3b2f2a"), v(0, 0.8, -0.24)));
  station.add(mesh(new BoxGeometry(1.5, 0.06, 0.7), mat("#c08a58"), v(0, 0.74, 0.7)));
  for (const [x, z] of [
    [-0.68, 0.42],
    [0.68, 0.42],
    [-0.68, 0.98],
    [0.68, 0.98],
  ] as const)
    station.add(mesh(new BoxGeometry(0.06, 0.72, 0.06), mat("#8a6240"), v(x, 0.36, z)));
  const laptop = new Group();
  laptop.position.set(0.32, 0.78, 0.68);
  laptop.add(mesh(new BoxGeometry(0.46, 0.03, 0.32), mat("#9aa0a8", { metal: 0.6, rough: 0.35 })));
  const screen = new Group();
  screen.position.set(0, 0.015, 0.15);
  screen.rotation.x = 0.35;
  screen.add(mesh(new BoxGeometry(0.46, 0.3, 0.02), mat("#9aa0a8", { metal: 0.6, rough: 0.35 }), v(0, 0.15, 0)));
  const glow = mat("#9cc0ff", { emissive: "#6f9cff", emissiveIntensity: 1.1 });
  screen.add(mesh(new PlaneGeometry(0.42, 0.26), glow, v(0, 0.15, -0.012), false));
  screen.rotation.y = Math.PI;
  laptop.add(screen);
  station.add(laptop);
  // The thali: steel plate, rice, dal, sabzi, roti. Shrinks as he eats.
  const thali = new Group();
  thali.position.set(-0.3, 0.78, 0.62);
  thali.add(mesh(new CylinderGeometry(0.26, 0.24, 0.03, 26), steel));
  const food = new Group();
  food.add(mesh(new SphereGeometry(0.09, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat("#fbf7ee"), v(-0.08, 0.015, 0.03)));
  food.add(mesh(new CylinderGeometry(0.06, 0.05, 0.05, 14), steel, v(0.1, 0.035, -0.07)));
  food.add(mesh(new CylinderGeometry(0.055, 0.055, 0.01, 14), mat("#e3a21a"), v(0.1, 0.06, -0.07)));
  food.add(mesh(new CylinderGeometry(0.06, 0.05, 0.05, 14), steel, v(0.12, 0.035, 0.08)));
  food.add(mesh(new CylinderGeometry(0.055, 0.055, 0.01, 14), mat("#4c8b3a"), v(0.12, 0.06, 0.08)));
  food.add(mesh(new CylinderGeometry(0.1, 0.1, 0.015, 18), mat("#d9a066"), v(-0.05, 0.03, -0.12)));
  thali.add(food);
  station.add(thali);
  const plateSteam = Array.from({ length: 5 }, () => {
    const p = mesh(new SphereGeometry(0.05, 8, 6), steamM.clone(), undefined, false);
    station.add(p);
    return p;
  });
  const lamp = new PointLight("#ffd39a", 1.4, 3, 2);
  lamp.position.set(-0.6, 1.4, 0.8);
  station.add(lamp);

  const son = makeSon();
  station.add(son.root);
  const sPhone = mesh(new BoxGeometry(0.06, 0.13, 0.018), mat("#111111", { rough: 0.3 }));
  station.add(sPhone);
  const ringM = new MeshBasicMaterial({ color: "#ff6600", transparent: true, opacity: 0, depthWrite: false });
  const ringFx = mesh(new TorusGeometry(0.12, 0.012, 6, 24), ringM, undefined, false);
  station.add(ringFx);
  const spoon = mesh(new BoxGeometry(0.02, 0.012, 0.13), steel);
  station.add(spoon);

  /* The phone line between them */
  const curve = new CatmullRomCurve3([v(KX + 0.75, 1.75, 0.45), v(KX + 2.2, 3.0, 0.9), v(0, 3.6, 1.0), v(RX - 2.0, 3.0, 0.9), v(RX - 0.6, 1.6, 0.45)]);
  const lineM = new MeshBasicMaterial({ color: "#ff8a3d", transparent: true, opacity: 0, depthWrite: false });
  scene.add(mesh(new TubeGeometry(curve, 80, 0.018, 6, false), lineM, undefined, false));
  const dotM = new MeshBasicMaterial({ color: "#ffd8a8", transparent: true, opacity: 0, depthWrite: false });
  const dots = Array.from({ length: 18 }, () => {
    const d = mesh(new SphereGeometry(0.05, 8, 6), dotM, undefined, false);
    scene.add(d);
    return d;
  });
  const heartM = new MeshBasicMaterial({ color: "#ff6600", transparent: true, opacity: 0, depthWrite: false });
  const hearts = Array.from({ length: 6 }, () => {
    const h = mesh(new SphereGeometry(0.06, 8, 6), heartM.clone(), undefined, false);
    scene.add(h);
    return h;
  });

  /* ---------------- Poses over time ---------------- */

  const tmp = new Vector3();
  const headWorld = (c: Character) => c.head.getWorldPosition(tmp).clone();

  function poseAt(t: number, wall: number) {
    const call = seg(t, 3, 4) * (1 - seg(t, 16.5, 17.5));
    const talkMummy = (t > 5.7 && t < 7.4) || (t > 9.1 && t < 12) || (t > 13 && t < 16.5);
    const talkSon = t > 7.4 && t < 9;
    const scold = seg(t, 9, 9.5) * (1 - seg(t, 11.8, 12.4));
    const happy = seg(t, 12.6, 13.4);
    const eat = seg(t, 12, 12.8);

    /* Mummy */
    mummy.root.rotation.y = lerp(-0.2, 0.55, seg(t, 2.6, 4)) + Math.sin(wall * 1.3) * 0.02;
    mummy.root.position.y = 0.02 + Math.abs(Math.sin(wall * 5)) * 0.03 * happy;
    mummy.root.rotation.x = 0.08 * scold;
    mummy.head.rotation.y = lerp(-0.9, 0, seg(t, 1.8, 3.2)) + Math.sin(wall * 9) * 0.12 * scold;
    mummy.head.rotation.x = -0.15 * (1 - seg(t, 1.8, 3.2)) + 0.08 * happy;
    // Hands on hips, then the phone to her ear.
    const hipA = v(0.3, 1.0, 0.07);
    const earA = v(0.2, 1.56, 0.12);
    const reach = seg(t, 3, 4);
    mummy.armA.pose(vlerp(hipA, earA, reach), vlerp(v(1, 0, -0.6), v(1, -0.6, 0.6), reach));
    const hipB = v(-0.3, 1.0, 0.07);
    const talk = v(-0.38, 1.12 + Math.sin(wall * 4) * 0.04, 0.3);
    const wag = v(-0.22 + Math.sin(wall * 14) * 0.07, 1.5, 0.38);
    const heart = v(-0.06, 1.22, 0.24);
    let handB = vlerp(hipB, talk, seg(t, 5.5, 6.2));
    handB = vlerp(handB, wag, scold);
    handB = vlerp(handB, heart, happy);
    mummy.armB.pose(handB, vlerp(v(-1, 0, -0.6), v(-1, -0.3, 0.3), scold));
    mPhone.position.copy(mummy.armA.hand.position).add(v(-0.02, 0.02, 0.02));
    mPhone.rotation.set(0, 0, -0.3);
    mPhone.visible = reach > 0.05;
    mummy.mouth.scale.y = talkMummy ? 1 + Math.abs(Math.sin(wall * 18)) * (scold > 0.5 ? 4 : 2.5) : 1;

    /* Son */
    const ringing = t > 3 && t < 5.5;
    const answered = seg(t, 5.2, 5.9) * (1 - seg(t, 11.8, 12.4));
    const guilty = seg(t, 9.6, 10.2) * (1 - eat);
    son.head.rotation.y = lerp(0, -0.55, seg(t, 3.2, 3.6)) * (1 - answered) + Math.sin(wall * 3) * 0.04 * eat;
    son.head.rotation.x = 0.25 * (1 - seg(t, 3, 3.5)) + 0.38 * guilty + (eat ? Math.max(0, Math.sin(wall * 4.2)) * 0.12 : 0);
    // Typing, then the phone to his ear, then eating.
    const type = (s: number) => v(s, 0.82 + Math.abs(Math.sin(wall * 16 + s * 9)) * 0.03, 0.5);
    const deskPhone = v(0.42, 0.79, 0.42);
    const earS = v(0.2, 1.36, 0.1);
    const plate = v(-0.28, 0.84, 0.55);
    const mouthS = v(-0.02, 1.27, 0.2);
    const bite = eat > 0.5 ? (Math.sin(wall * 4.2) + 1) / 2 : 0;
    let handA = vlerp(type(0.16), deskPhone, seg(t, 4.6, 5.2));
    handA = vlerp(handA, earS, seg(t, 5.2, 5.9));
    handA = vlerp(handA, deskPhone, seg(t, 11.8, 12.3));
    handA = vlerp(handA, vlerp(plate, mouthS, bite), seg(t, 12.3, 12.9));
    son.armA.pose(handA, vlerp(v(1, -0.3, -0.4), v(1, -0.6, 0.5), answered));
    let handBS = type(-0.14);
    handBS = vlerp(handBS, v(-0.12, 1.56, -0.02 + Math.sin(wall * 8) * 0.02), guilty);
    handBS = vlerp(handBS, v(-0.45, 0.82, 0.5), eat);
    son.armB.pose(handBS, v(-1, -0.4, -0.3));
    // His phone: rings on the desk, then in his hand, then back on the desk.
    const inHand = answered > 0.5;
    if (inHand) sPhone.position.copy(son.armA.hand.position).add(v(0.02, 0.02, 0.02));
    else sPhone.position.copy(deskPhone).add(v(0, -0.01, 0));
    sPhone.rotation.set(inHand ? 0 : -Math.PI / 2, 0, ringing ? Math.sin(wall * 60) * 0.25 : 0);
    ringM.opacity = ringing ? 0.8 * (1 - ((wall * 1.6) % 1)) : 0;
    ringFx.position.copy(deskPhone).add(v(0, 0.02, 0));
    ringFx.rotation.x = Math.PI / 2;
    ringFx.scale.setScalar(1 + ((wall * 1.6) % 1) * 1.6);
    spoon.visible = eat > 0.4;
    spoon.position.copy(son.armA.hand.position).add(v(0.01, 0.0, 0.06));
    spoon.rotation.set(-0.6 * bite, 0, 0);
    son.mouth.scale.y = talkSon ? 1 + Math.abs(Math.sin(wall * 18)) * 2.5 : eat > 0.5 ? 1 + bite * 1.5 : 1;
    const eaten = seg(t, 12.8, 16.2);
    food.scale.setScalar(lerp(1, 0.32, eaten));
    for (const e of son.eyes) e.scale.y = guilty > 0.5 ? 0.4 : 1;
    for (const e of mummy.eyes) e.scale.y = happy > 0.5 ? 0.45 : scold > 0.5 ? 1.25 : 1;
    // Screen dims when he looks away from the laptop.
    glow.emissiveIntensity = lerp(1.1, 0.35, seg(t, 12, 12.6));

    /* Light, line, particles */
    kWarm.intensity = 6 + scold * 6 + Math.sin(wall * 20) * 0.6 * scold;
    kWarm.color.set(scold > 0.5 ? "#ff7a2a" : "#ffb46b");
    lineM.opacity = 0.85 * call;
    dotM.opacity = talkMummy || talkSon ? 0.95 * call : 0;
    const dir = talkSon ? -1 : 1;
    dots.forEach((d, i) => {
      const u = (((wall * (scold > 0.5 ? 0.9 : 0.5) * dir + i / dots.length) % 1) + 1) % 1;
      curve.getPointAt(u, d.position);
      d.scale.setScalar(scold > 0.5 ? 1.5 : 1);
    });
    hearts.forEach((h, i) => {
      const k = ((wall * 0.5 + i / hearts.length) % 1 + 1) % 1;
      h.position.copy(headWorld(mummy)).add(v(Math.sin(i * 2.1) * 0.35, 0.25 + k * 0.9, 0.1));
      const hm = h.material as MeshBasicMaterial;
      hm.opacity = happy * (1 - k) * 0.9;
    });
    // Steam: cooker always, plate when he eats.
    cookerSteam.forEach((p, i) => {
      const k = ((wall * 0.45 + i / cookerSteam.length) % 1 + 1) % 1;
      p.position.set(-1.5 + Math.sin(k * 6 + i) * 0.06, 1.45 + k * 0.9, -1.6);
      p.scale.setScalar(0.6 + k * 1.4);
      (p.material as MeshBasicMaterial).opacity = 0.45 * (1 - k);
    });
    plateSteam.forEach((p, i) => {
      const k = ((wall * 0.5 + i / plateSteam.length) % 1 + 1) % 1;
      p.position.set(-0.3 + Math.sin(k * 5 + i) * 0.04, 0.86 + k * 0.6, 0.62);
      p.scale.setScalar(0.5 + k);
      (p.material as MeshBasicMaterial).opacity = 0.4 * (1 - k) * eat;
    });

    return { mummyHead: headWorld(mummy), sonHead: headWorld(son), meter: t < 7.6 ? 0 : lerp(0.88, 0.1, seg(t, 12.6, 14.5)), focus: focusAt(t) };
  }

  /* ---------------- Camera, overlays, loop ---------------- */

  let w = 1;
  let h = 1;
  const resize = () => {
    w = host.clientWidth || 1;
    h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  let pointer = { x: 0, y: 0 };
  const onMove = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    pointer = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1 };
  };
  host.addEventListener("pointermove", onMove);

  let focusX = 0;
  const proj = new Vector3();
  const place = (el: HTMLElement, world: Vector3, show: boolean) => {
    proj.copy(world).add(v(0, 0.32, 0)).project(camera);
    const x = (proj.x * 0.5 + 0.5) * w;
    const y = (-proj.y * 0.5 + 0.5) * h;
    el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${show ? 1 : 0.85})`;
    el.style.opacity = show ? "1" : "0";
  };

  let t = opts.reducedMotion ? 14 : 0;
  let playing = !opts.reducedMotion;
  let last = performance.now();
  let raf = 0;
  let visible = true;
  let beat = -1;
  let first = true;

  const draw = () => {
    raf = 0;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (playing) t = (t + dt) % DURATION;
    const wall = opts.reducedMotion ? 1.3 : now / 1000;
    const s = poseAt(t, wall);

    // On narrow screens the camera follows whoever is talking; wide screens see both rooms.
    const narrow = camera.aspect < 1.15;
    const target = narrow ? s.focus * 3.0 : 0;
    focusX = first ? target : focusX + (target - focusX) * (opts.reducedMotion ? 1 : Math.min(1, dt * 3.2));
    const dist = narrow ? 8.2 : Math.max(10.6, 10.6 * (1.85 / camera.aspect));
    camera.position.set(focusX + pointer.x * 0.6 + Math.sin(wall * 0.25) * 0.3, (narrow ? 3.6 : 4.2) - pointer.y * 0.4, dist);
    camera.lookAt(focusX, narrow ? 1.05 : 1.25, 0);

    for (const b of overlay.bubbles) place(b.el, b.who === "mummy" ? s.mummyHead : s.sonHead, t >= b.from && t < b.to);
    overlay.meterFill.style.width = `${Math.round(s.meter * 100)}%`;
    overlay.meterFill.style.background = s.meter > 0.6 ? "#e0352b" : "#12a15a";
    overlay.meterLabel.textContent = s.meter === 0 ? "Bahana Meter: waiting" : s.meter > 0.6 ? `Bahana ${Math.round(s.meter * 100)}% · photo bhej` : `Bahana ${Math.round(s.meter * 100)}% · sach`;
    let b = 0;
    for (let i = 0; i < beats.length; i++) if (t >= (beats[i]?.start ?? 0)) b = i;
    if (b !== beat) {
      beat = b;
      overlay.onBeat(b);
    }

    renderer.render(scene, camera);
    if (first) {
      first = false;
      opts.onReady?.();
    }
    loop();
  };
  const loop = () => {
    if (raf || !visible || document.hidden) return;
    if (opts.reducedMotion && !first) return;
    raf = requestAnimationFrame(draw);
  };
  const kick = () => {
    last = performance.now();
    loop();
  };
  const io = new IntersectionObserver(([e]) => {
    visible = Boolean(e?.isIntersecting);
    kick();
  });
  io.observe(host);
  const onVis = () => kick();
  document.addEventListener("visibilitychange", onVis);

  let disposed = false;
  void renderer
    .compileAsync(scene, camera)
    .catch(() => undefined)
    .then(() => {
      if (!disposed) kick();
    });

  return {
    play() {
      playing = true;
      kick();
    },
    pause() {
      playing = false;
    },
    seek(nt: number) {
      t = Math.max(0, Math.min(DURATION - 0.01, nt));
      first = first || opts.reducedMotion;
      if (opts.reducedMotion) first = true;
      kick();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      host.removeEventListener("pointermove", onMove);
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          const m = o.material;
          if (Array.isArray(m)) for (const x of m) x.dispose();
          else m.dispose();
        }
      });
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
