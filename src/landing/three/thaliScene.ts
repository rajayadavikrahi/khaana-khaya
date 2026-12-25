import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * A steel thali whose needle swings from Sach to Bahana. Imperative Three.js,
 * mounted by ThaliCanvas.tsx. setValue(0..1) moves the needle with a spring.
 */
export type ThaliHandle = { setValue(v: number | null): void; dispose(): void };

const steel = () => new MeshPhysicalMaterial({ color: new Color("#dfe3ea"), metalness: 1, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.15 });

/** A turned shape (plate or katori) from a 2D profile. */
function lathe(points: [number, number][], segments = 96) {
  return new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), segments);
}

function shadowTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(128, 128, 20, 128, 128, 128);
    grad.addColorStop(0, "rgba(10,15,44,0.3)");
    grad.addColorStop(1, "rgba(10,15,44,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  return new CanvasTexture(c);
}

export function mountThali(canvas: HTMLCanvasElement, opts: { reducedMotion: boolean; onFirstFrame?: () => void }): ThaliHandle {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;

  const camera = new PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 3.25, 3.0);
  camera.lookAt(0, 0, 0.1);

  const rig = new Group();
  scene.add(rig);

  // Contact shadow
  const shadow = new Mesh(new PlaneGeometry(2.7, 2.7), new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.04;
  rig.add(shadow);

  // Thali: flat base, sloped wall, rolled rim
  const plate = new Mesh(
    lathe([
      [0, 0],
      [1.02, 0],
      [1.08, 0.02],
      [1.16, 0.12],
      [1.2, 0.15],
      [1.22, 0.135],
      [1.17, 0.1],
      [1.1, 0.03],
      [0, 0.03],
    ]),
    steel(),
  );
  rig.add(plate);

  // Katoris with food, at the back of the plate
  const foods: [string, number, number][] = [
    ["#E3A21A", -0.58, -0.5], // dal
    ["#4C8B3A", 0, -0.68], // sabzi
    ["#F2EFE6", 0.58, -0.5], // raita
  ];
  for (const [color, x, z] of foods) {
    const bowl = new Mesh(
      lathe([
        [0, 0.03],
        [0.18, 0.03],
        [0.26, 0.2],
        [0.28, 0.22],
        [0.25, 0.21],
        [0.17, 0.06],
        [0, 0.06],
      ], 48),
      steel(),
    );
    bowl.position.set(x, 0, z);
    rig.add(bowl);
    const food = new Mesh(new CylinderGeometry(0.235, 0.18, 0.02, 40), new MeshStandardMaterial({ color, roughness: 0.55 }));
    food.position.set(x, 0.17, z);
    rig.add(food);
  }
  // Rice mound and two rotis
  const rice = new Mesh(new SphereGeometry(0.26, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new MeshStandardMaterial({ color: "#F7F4EC", roughness: 0.85 }));
  rice.scale.set(1, 0.55, 1);
  rice.position.set(-0.74, 0.03, -0.02);
  rig.add(rice);
  for (const [i, tilt] of [0.12, -0.08].entries()) {
    const roti = new Mesh(new CylinderGeometry(0.27, 0.27, 0.025, 40), new MeshStandardMaterial({ color: i ? "#C98E52" : "#D9A066", roughness: 0.9 }));
    roti.position.set(0.74, 0.05 + i * 0.03, -0.04 + i * 0.05);
    roti.rotation.set(tilt, 0, tilt / 2);
    rig.add(roti);
  }

  // Gauge at the front: ticks, a mirchi zone, the needle and a haldi pivot
  const gauge = new Group();
  gauge.position.set(0, 0.035, 0.6);
  rig.add(gauge);
  const r = 0.56;
  const tickMat = new MeshStandardMaterial({ color: "#3a4060", roughness: 0.6 });
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI - (i / 10) * Math.PI;
    const major = i % 5 === 0;
    const tick = new Mesh(new BoxGeometry(major ? 0.15 : 0.09, 0.014, major ? 0.03 : 0.018), tickMat);
    tick.position.set(Math.cos(a) * r, 0, -Math.sin(a) * r);
    tick.rotation.y = a;
    gauge.add(tick);
  }
  const zone = new Mesh(new TorusGeometry(r + 0.1, 0.028, 10, 48, Math.PI * 0.3), new MeshStandardMaterial({ color: "#E0352B", roughness: 0.4 }));
  zone.rotation.x = -Math.PI / 2;
  gauge.add(zone);
  const needlePivot = new Group();
  gauge.add(needlePivot);
  const needle = new Mesh(new ConeGeometry(0.045, r * 0.98, 6), new MeshStandardMaterial({ color: "#17120E", roughness: 0.3, metalness: 0.2 }));
  needle.rotation.z = -Math.PI / 2;
  needle.position.set(r * 0.49, 0.03, 0);
  needlePivot.add(needle);
  const cap = new Mesh(new CylinderGeometry(0.08, 0.08, 0.05, 24), new MeshStandardMaterial({ color: "#F5B400", roughness: 0.35 }));
  cap.position.y = 0.02;
  gauge.add(cap);

  // Needle angle: 0 → pointing left (Sach), 1 → right (Bahana). Spring physics.
  let target = 0;
  let angle = 0;
  let velocity = 0;
  let pointer = { x: 0, y: 0 };
  let tilt = { x: 0, y: 0 };
  let yaw = 0;
  let dragging: { x: number; yaw: number } | null = null;

  const angleFor = (v: number) => Math.PI - v * Math.PI;
  needlePivot.rotation.y = angleFor(0);

  const onMove = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    pointer = { x: ((e.clientX - rect.left) / rect.width) * 2 - 1, y: ((e.clientY - rect.top) / rect.height) * 2 - 1 };
    if (dragging) yaw = dragging.yaw + (e.clientX - dragging.x) * 0.01;
  };
  const onDown = (e: PointerEvent) => {
    dragging = { x: e.clientX, yaw };
    canvas.setPointerCapture(e.pointerId);
  };
  const onUp = () => {
    dragging = null;
  };
  const onLeave = () => {
    pointer = { x: 0, y: 0 };
  };
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointerleave", onLeave);

  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let visible = true;
  const io = new IntersectionObserver(([e]) => {
    visible = Boolean(e?.isIntersecting);
    if (visible) loop();
  });
  io.observe(canvas);

  let raf = 0;
  let compiled = false;
  let last = performance.now();
  let first = true;
  const start = performance.now();
  const frame = () => {
    raf = 0;
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = (now - start) / 1000;

    if (opts.reducedMotion) {
      angle = angleFor(target);
      velocity = 0;
    } else {
      // Under-damped spring so the needle wobbles a little, like a real gauge.
      const force = (angleFor(target) - angle) * 60 - velocity * 7;
      velocity += force * dt;
      angle += velocity * dt;
      tilt.x += (pointer.y * 0.12 - tilt.x) * 0.06;
      tilt.y += (pointer.x * 0.2 - tilt.y) * 0.06;
      if (!dragging) yaw *= 0.985;
    }
    needlePivot.rotation.y = angle;
    rig.rotation.x = tilt.x + (opts.reducedMotion ? 0 : Math.sin(t * 0.6) * 0.015);
    rig.rotation.z = -tilt.y * 0.4;
    rig.rotation.y = yaw + tilt.y + (opts.reducedMotion ? 0 : Math.sin(t * 0.35) * 0.06);
    rig.position.y = opts.reducedMotion ? 0 : Math.sin(t * 0.9) * 0.025;

    renderer.render(scene, camera);
    if (first) {
      first = false;
      opts.onFirstFrame?.();
    }
    loop();
  };
  const loop = () => {
    if (raf || !compiled || !visible || document.hidden) return;
    if (opts.reducedMotion && !first && Math.abs(angle - angleFor(target)) < 1e-3) return;
    raf = requestAnimationFrame(frame);
  };
  const onVisibility = () => loop();
  document.addEventListener("visibilitychange", onVisibility);
  // Compile shaders off the main thread where the browser can, then start drawing.
  let disposed = false;
  void renderer
    .compileAsync(scene, camera)
    .catch(() => undefined)
    .then(() => {
      if (disposed) return;
      compiled = true;
      loop();
    });

  return {
    setValue(v) {
      target = v === null ? 0 : Math.min(1, Math.max(0, v));
      // A little kick so a new score is felt even when it's close to the last one.
      if (!opts.reducedMotion) velocity += 1.2;
      loop();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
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
    },
  };
}
