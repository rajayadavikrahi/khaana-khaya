import {
  ACESFilmicToneMapping,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Shape,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { CSS3DObject, CSS3DRenderer } from "three/examples/jsm/renderers/CSS3DRenderer.js";
import { BODY, FIT, SCREEN, type PhoneHandle } from "./dims";

/**
 * A burgundy pro phone in Three.js. The body is WebGL; the screen is the live
 * HTML call UI, placed on the glass with CSS3DRenderer so every button, the
 * mic and the captions keep working. World units are CSS pixels.
 */

function roundedRect(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function slab(w: number, h: number, r: number, depth: number, bevel: number) {
  const g = new ExtrudeGeometry(roundedRect(w, h, r), {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 6,
    curveSegments: 28,
  });
  g.center();
  return g;
}

const noSpin = (t: EventTarget | null) => t instanceof Element && t.closest("button, a, input, label, select, textarea, video, [role='button'], [data-no-spin]") !== null;

export function mountPhone(
  container: HTMLElement,
  screen: HTMLElement,
  opts: { reducedMotion: boolean; finePointer: boolean; onReady?: () => void },
): PhoneHandle {
  const gl = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  gl.outputColorSpace = SRGBColorSpace;
  gl.toneMapping = ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.1;
  Object.assign(gl.domElement.style, { position: "absolute", inset: "0", pointerEvents: "none" });
  gl.domElement.setAttribute("aria-hidden", "true");
  container.appendChild(gl.domElement);

  const css = new CSS3DRenderer();
  Object.assign(css.domElement.style, { position: "absolute", inset: "0", pointerEvents: "none" });
  container.appendChild(css.domElement);

  const scene = new Scene();
  const cssScene = new Scene();
  const pmrem = new PMREMGenerator(gl);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environment = env;
  const key = new DirectionalLight("#ffffff", 1.4);
  key.position.set(-300, 500, 700);
  scene.add(key);

  const camera = new PerspectiveCamera(26, 1, 10, 6000);

  const phone = new Group();
  const cssPhone = new Group();
  scene.add(phone);
  cssScene.add(cssPhone);

  // Materials: burgundy titanium frame, frosted burgundy back glass, black front glass.
  const frame = new MeshPhysicalMaterial({ color: "#5c0f27", metalness: 0.9, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.2 });
  const backGlass = new MeshPhysicalMaterial({ color: "#3d0818", metalness: 0.35, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.5 });
  const frontGlass = new MeshPhysicalMaterial({ color: "#040406", metalness: 0, roughness: 0.04, clearcoat: 1 });
  const lensGlass = new MeshPhysicalMaterial({ color: "#07080c", metalness: 0.2, roughness: 0.06, clearcoat: 1 });
  const lensRing = new MeshPhysicalMaterial({ color: "#3a0b18", metalness: 1, roughness: 0.22 });

  const body = new Mesh(slab(BODY.w - BODY.bevel * 2, BODY.h - BODY.bevel * 2, BODY.r - BODY.bevel, BODY.depth, BODY.bevel), frame);
  phone.add(body);
  const half = BODY.depth / 2 + BODY.bevel;

  const front = new Mesh(slab(SCREEN.w + 10, SCREEN.h + 10, SCREEN.r + 6, 1, 0), frontGlass);
  front.position.z = half + 0.6;
  phone.add(front);
  const back = new Mesh(slab(SCREEN.w + 10, SCREEN.h + 10, SCREEN.r + 6, 1, 0), backGlass);
  back.position.z = -half - 0.6;
  phone.add(back);

  // Camera plateau with three lenses and a flash, on the back (seen when you spin it).
  const plateau = new Mesh(slab(BODY.w - 40, 190, 48, 6, 3), frame);
  plateau.position.set(0, BODY.h / 2 - 125, -half - 5);
  phone.add(plateau);
  const lensSpots: [number, number][] = [
    [120, 40],
    [120, -45],
    [40, -2],
  ];
  for (const [x, y] of lensSpots) {
    const ring = new Mesh(new CylinderGeometry(38, 40, 12, 48), lensRing);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, plateau.position.y + y, -half - 12);
    phone.add(ring);
    const glass = new Mesh(new CylinderGeometry(28, 28, 13, 48), lensGlass);
    glass.rotation.x = Math.PI / 2;
    glass.position.set(x, plateau.position.y + y, -half - 12.5);
    phone.add(glass);
  }
  const flashMat = new MeshPhysicalMaterial({ color: "#e9dcc0", roughness: 0.55, metalness: 0 });
  const flash = new Mesh(new CylinderGeometry(11, 11, 3, 32), flashMat);
  flash.rotation.x = Math.PI / 2;
  flash.position.set(-110, plateau.position.y + 38, -half - 8.6);
  phone.add(flash);

  // Side buttons: action and volume on the left, side button and camera control on the right.
  const buttons: [number, number, number][] = [
    [-1, 250, 36],
    [-1, 170, 66],
    [-1, 85, 66],
    [1, 180, 110],
    [1, -110, 58],
  ];
  for (const [side, y, h] of buttons) {
    const b = new Mesh(new RoundedBoxGeometry(6, h, 10, 3, 2.5), frame);
    b.position.set(side * (BODY.w / 2 + 2), y, 0);
    phone.add(b);
  }

  // The live screen.
  Object.assign(screen.style, {
    width: `${SCREEN.w}px`,
    height: `${SCREEN.h}px`,
    borderRadius: `${SCREEN.r}px`,
    overflow: "hidden",
    backfaceVisibility: "hidden",
    pointerEvents: "auto",
  });
  const screenObj = new CSS3DObject(screen);
  screenObj.position.z = half + 1.4;
  cssPhone.add(screenObj);

  // Interaction: hover tilt (fine pointers), drag to turn it over (any pointer), springs back to face you.
  let hover = { x: 0, y: 0 };
  let spin = 0;
  let spinVel = 0;
  let dragging: { x: number; spin: number; id: number } | null = null;
  const rot = { x: 0, y: 0 };
  let ringing = false;
  let calm = false;
  let settle = 1; // 1 = free sway, 0 = calm; eased so the change is smooth
  let dirty = true;

  const onMove = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    if (opts.finePointer && e.pointerType === "mouse") hover = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1 };
    if (dragging && e.pointerId === dragging.id) spin = dragging.spin + (e.clientX - dragging.x) * 0.012;
    dirty = true;
    loop();
  };
  const onDown = (e: PointerEvent) => {
    if (noSpin(e.target)) return;
    dragging = { x: e.clientX, spin, id: e.pointerId };
  };
  const onUp = () => {
    dragging = null;
    dirty = true;
    loop();
  };
  const onLeave = () => {
    hover = { x: 0, y: 0 };
    dirty = true;
    loop();
  };
  container.addEventListener("pointermove", onMove);
  container.addEventListener("pointerdown", onDown);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  container.addEventListener("pointerleave", onLeave);

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    gl.setSize(w, h, false);
    gl.domElement.style.width = `${w}px`;
    gl.domElement.style.height = `${h}px`;
    css.setSize(w, h);
    camera.aspect = w / h;
    const t = Math.tan((camera.fov * Math.PI) / 360);
    const fitH = (BODY.h * FIT.h) / 2 / t;
    const fitW = (BODY.w * FIT.w) / 2 / (t * camera.aspect);
    camera.position.set(0, 0, Math.max(fitH, fitW));
    camera.updateProjectionMatrix();
    dirty = true;
    loop();
  };
  const ro = new ResizeObserver(resize);

  let visible = true;
  const io = new IntersectionObserver(([e]) => {
    visible = Boolean(e?.isIntersecting);
    loop();
  });
  io.observe(container);

  let raf = 0;
  let compiled = false;
  let first = true;
  const start = performance.now();
  const draw = () => {
    raf = 0;
    const t = (performance.now() - start) / 1000;
    if (opts.reducedMotion) {
      if (!dragging) spin = Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
    } else {
      if (!dragging) {
        // Spring the spin back to the front, the long way round never.
        const target = Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
        spinVel += (target - spin) * 0.04;
        spinVel *= 0.82;
        spin += spinVel;
      }
      settle += ((calm ? 0 : 1) - settle) * 0.05;
      const tiltScale = 0.25 + 0.75 * settle;
      rot.x += (hover.y * 0.16 * tiltScale - rot.x) * 0.08;
      rot.y += (hover.x * 0.3 * tiltScale - rot.y) * 0.08;
    }
    const ring = ringing && !opts.reducedMotion && t % 1.6 < 0.7 ? Math.sin(t * 70) * 0.018 : 0;
    for (const g of [phone, cssPhone]) {
      const sway = opts.reducedMotion ? 0 : settle;
      g.rotation.set(rot.x + Math.sin(t * 0.7) * 0.02 * sway, rot.y + spin + Math.sin(t * 0.45) * 0.05 * sway, ring);
      g.position.y = Math.sin(t * 0.9) * 6 * sway;
    }
    gl.render(scene, camera);
    css.render(cssScene, camera);
    dirty = false;
    if (first) {
      first = false;
      opts.onReady?.();
    }
    loop();
  };
  const loop = () => {
    if (raf || !compiled || !visible || document.hidden) return;
    // With reduced motion, draw only when something changed.
    if (opts.reducedMotion && !dirty && !first) return;
    raf = requestAnimationFrame(draw);
  };
  const onVis = () => loop();
  document.addEventListener("visibilitychange", onVis);
  // Compile shaders off the main thread where the browser can, then start drawing.
  let disposed = false;
  resize();
  void gl
    .compileAsync(scene, camera)
    .catch(() => undefined)
    .then(() => {
      if (disposed) return;
      compiled = true;
      ro.observe(container);
      resize();
      loop();
    });

  return {
    setRinging(r) {
      ringing = r;
      dirty = true;
      loop();
    },
    setCalm(c) {
      calm = c;
      if (opts.reducedMotion) settle = c ? 0 : 1;
      dirty = true;
      loop();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      container.removeEventListener("pointerleave", onLeave);
      cssPhone.remove(screenObj);
      scene.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      for (const m of [frame, backGlass, frontGlass, lensGlass, lensRing, flashMat]) m.dispose();
      env.dispose();
      pmrem.dispose();
      gl.dispose();
      gl.domElement.remove();
      css.domElement.remove();
    },
  };
}
