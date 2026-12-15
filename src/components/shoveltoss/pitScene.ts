import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Landing, ShovelPhase } from '../../../shared/shoveltoss.ts';

/**
 * The Shoveltoss pit in three.js (Pit3D): a pit dug into the grass under an evening sky, and a
 * shovel built from a few shapes. Loaded on its own, only when a 3D pit is shown.
 *
 * The motion is scripted, not simulated: the server decides how the shovel lands, so while it's
 * in the air (and nobody knows) it tumbles over the pit, and once the landing arrives it falls
 * into exactly that pose: onto the grass, flat on the pit's floor, blade first into it at a lean,
 * or dead upright with a wobble. Frames are drawn only while something moves.
 */

export interface PitState {
  phase: ShovelPhase;
  /** How it landed, once it has. */
  landing: Landing | null;
  toss: number;
  /** How the last toss landed, for where the shovel lies between tosses. */
  rest: Landing | null;
}

export interface PitScene {
  setState(s: PitState): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

// ─── The scene's measurements, in metres or near enough ────────────────────

const RX = 2.0; // the pit's half width
const RZ = 1.25; // its half depth, front to back
const BERM = 0.95; // how far the dug-out dirt spreads beyond the rim
const DEPTH = 0.9;
const L = 2.18; // the shovel, tip to grip
const APEX = new THREE.Vector3(0, 2.0, -0.1);

// How long each part takes, in milliseconds. The fall matches DROP in ShoveltossTable, so the
// thud (useShoveltossSounds) lands with it.
const LAUNCH = 450;
const FALL = 410;
const SPIN = Math.PI * 2 * 1.6; // radians a second, end over end

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** A number from 0 to 1 that's the same for everyone watching a given toss. */
function seeded(toss: number, salt: number) {
  const x = Math.sin(toss * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Speckled colour, for grass and dirt. */
function speckle(base: string, spread: number, repeat: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  const rgb = new THREE.Color(base);
  for (let i = 0; i < 2600; i++) {
    const k = 1 + (Math.random() - 0.5) * spread;
    g.fillStyle = `rgb(${Math.min(255, rgb.r * 255 * k)}, ${Math.min(255, rgb.g * 255 * k)}, ${Math.min(255, rgb.b * 255 * k)})`;
    g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  return t;
}

/** The shovel, centred on the origin along +y: the blade's tip at -L/2, the grip at +L/2. Its blade faces +z. */
function buildShovel(): THREE.Group {
  const steel = new THREE.MeshStandardMaterial({ color: '#c3cad1', metalness: 0.85, roughness: 0.3 });
  const wood = new THREE.MeshStandardMaterial({ color: '#b07a43', roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: '#5f646b', metalness: 0.7, roughness: 0.4 });
  const grip = new THREE.MeshStandardMaterial({ color: '#222222', roughness: 0.7 });

  const tip = new THREE.Group(); // built with the tip at y = 0
  const blade = new THREE.Shape();
  blade.moveTo(0, 0);
  blade.quadraticCurveTo(0.22, 0.08, 0.22, 0.32);
  blade.lineTo(0.22, 0.52);
  blade.lineTo(-0.22, 0.52);
  blade.lineTo(-0.22, 0.32);
  blade.quadraticCurveTo(-0.22, 0.08, 0, 0);
  const bladeGeo = new THREE.ExtrudeGeometry(blade, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 12 });
  bladeGeo.translate(0, 0, -0.0125);
  tip.add(new THREE.Mesh(bladeGeo, steel));

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.16, 16), dark);
  collar.position.y = 0.6;
  tip.add(collar);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.04, 1.25, 16), wood);
  handle.position.y = 0.68 + 0.625;
  tip.add(handle);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.06, 12), grip);
  neck.position.y = 1.96;
  tip.add(neck);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.024, 8, 28), grip);
  ring.position.y = 2.08;
  tip.add(ring);

  tip.position.y = -L / 2;
  tip.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  const shovel = new THREE.Group();
  shovel.add(tip);
  return shovel;
}

const q = (x: number, y: number, z: number, order: THREE.EulerOrder = 'XYZ') => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, order));
const Y = new THREE.Vector3(0, 1, 0);

/** Lying flat, blade up, its handle pointing `way` (+1 right, -1 left), turned `yaw` about the vertical. */
function lying(way: 1 | -1, yaw: number) {
  // Turn the blade's face from the camera to the sky, then lay the handle down along x.
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (-way * Math.PI) / 2).multiply(q(0, Math.PI / 2, 0));
  return new THREE.Quaternion().setFromAxisAngle(Y, yaw).multiply(flat);
}

interface Pose {
  /** Where the blade's tip is. */
  tip: THREE.Vector3;
  turn: THREE.Quaternion;
}

/** Where the shovel ends up for a landing (with a little variety from toss to toss). */
function poseOf(landing: Landing | null, toss: number): Pose {
  const r = (salt: number) => seeded(toss, salt) - 0.5;
  switch (landing) {
    case 'out': {
      // Over the dirt and onto the grass beside the pit, its handle pointing away.
      const way = toss % 2 ? 1 : -1;
      return { tip: new THREE.Vector3(way * (RX + BERM + 0.2 + r(1) * 0.3), 0.035, 0.9 + r(2) * 0.5), turn: lying(way, way * (0.5 + r(3) * 0.4)) };
    }
    case 'in':
      return { tip: new THREE.Vector3(0.9 + r(1) * 0.3, -DEPTH + 0.035, -0.6 + r(2) * 0.25), turn: lying(-1, 0.2 + r(3) * 0.4) };
    case 'stick':
      return { tip: new THREE.Vector3(0.3 + r(1) * 0.6, -DEPTH - 0.32, -0.35 + r(2) * 0.2), turn: q(-0.14, 0.4 + r(3), (r(4) > 0 ? -1 : 1) * (0.3 + Math.abs(r(5)) * 0.2)) };
    case 'perfect':
      return { tip: new THREE.Vector3(0, -DEPTH - 0.38, -0.3), turn: q(0, r(1) * 0.6, 0) };
    default:
      // Before the first toss: lying on the grass to the right of the pit.
      return { tip: new THREE.Vector3(RX + BERM + 0.3, 0.035, 1.0), turn: lying(1, 0.7) };
  }
}

/** The shovel's centre for a pose (the group is centred, the pose is by the tip). */
const centreOf = (p: Pose) => p.tip.clone().add(Y.clone().applyQuaternion(p.turn).multiplyScalar(L / 2));

/** The shovel tumbling over the pit, `t` seconds into the toss. */
function airTurn(t: number, toss: number) {
  const yaw = new THREE.Quaternion().setFromAxisAngle(Y, 0.6 * t + seeded(toss, 9) * 2);
  const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -SPIN * t);
  return yaw.multiply(flip);
}

const airCentre = (t: number) => APEX.clone().add(new THREE.Vector3(Math.sin(t * 1.7) * 0.15, Math.sin(t * 3.1) * 0.12, 0));

/** Where the camera stands and looks, if not the table's view: for the lobby's still picture (ShoveltossArt). */
export interface PitCamera {
  at: [number, number, number];
  look: [number, number, number];
  fov: number;
}

export function createPitScene(canvas: HTMLCanvasElement, view?: PitCamera): PitScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  // An evening sky, darker overhead, fading into the haze the far grass disappears into.
  const HAZE = '#2b3e52';
  {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#0e1824');
    grad.addColorStop(0.55, '#1f3045');
    grad.addColorStop(1, HAZE);
    g.fillStyle = grad;
    g.fillRect(0, 0, 2, 256);
    const sky = new THREE.CanvasTexture(c);
    sky.colorSpace = THREE.SRGBColorSpace;
    scene.background = sky;
  }
  scene.fog = new THREE.Fog(HAZE, 10, 24);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.35;

  // Low and close, tilted up enough that the sky shows along the top for the call.
  const camera = new THREE.PerspectiveCamera(view?.fov ?? 44, 2, 0.1, 60);
  const CAMERA = view ? new THREE.Vector3(...view.at) : new THREE.Vector3(0, 2.7, 5.7);
  const LOOK = view ? new THREE.Vector3(...view.look) : new THREE.Vector3(0, 0.8, 0);
  camera.position.copy(CAMERA);
  camera.lookAt(LOOK);

  scene.add(new THREE.HemisphereLight('#a9c3e0', '#2a3a1f', 1.3));
  const sun = new THREE.DirectionalLight('#ffd9a8', 2.6);
  sun.position.set(-4, 8, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  // The grass, with the pit's mouth cut out of it.
  const lawn = new THREE.Shape();
  lawn.moveTo(-30, -30);
  lawn.lineTo(30, -30);
  lawn.lineTo(30, 30);
  lawn.lineTo(-30, 30);
  lawn.closePath();
  const mouth = new THREE.Path();
  mouth.absellipse(0, 0, RX, RZ, 0, Math.PI * 2, true, 0);
  lawn.holes.push(mouth);
  const grass = new THREE.Mesh(new THREE.ShapeGeometry(lawn, 64), new THREE.MeshStandardMaterial({ map: speckle('#335c28', 0.16, 1), roughness: 1 }));
  (grass.material as THREE.MeshStandardMaterial).map!.repeat.set(1.2, 1.2);
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  scene.add(grass);

  // The pit: its walls and floor.
  const dirt = speckle('#5a3a22', 0.45, 3);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, DEPTH, 64, 1, true), new THREE.MeshStandardMaterial({ map: dirt, color: '#8a6a55', roughness: 1, side: THREE.BackSide }));
  wall.scale.set(RX, 1, RZ);
  wall.position.y = -DEPTH / 2;
  wall.receiveShadow = true;
  scene.add(wall);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshStandardMaterial({ map: dirt, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.scale.set(RX, RZ, 1);
  floor.position.y = -DEPTH;
  floor.receiveShadow = true;
  scene.add(floor);

  // The dirt dug out of it: one mound all round the rim, highest at the back, low at the front
  // so the pit's floor stays in view, and lumpy along its length.
  const heapMat = new THREE.MeshStandardMaterial({ map: speckle('#6b4426', 0.3, 1), roughness: 1 });
  {
    const AROUND = 160;
    const ACROSS = 10;
    const pos: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= AROUND; i++) {
      const a = (i / AROUND) * Math.PI * 2;
      // Back (sin < 0) high, front low; a few waves so it isn't a perfect ring.
      const back = (1 - Math.sin(a)) / 2;
      const lumps = 0.8 + 0.12 * Math.sin(a * 5 + 1) + 0.08 * Math.sin(a * 11 + 2) + 0.06 * Math.sin(a * 17);
      const tall = (0.1 + 0.32 * back) * lumps;
      const wide = BERM * (0.75 + 0.25 * back) * (0.9 + 0.1 * Math.sin(a * 7));
      for (let j = 0; j <= ACROSS; j++) {
        const u = j / ACROSS;
        pos.push(Math.cos(a) * (RX + u * wide), tall * Math.sin(Math.PI * u) ** 0.7, Math.sin(a) * (RZ + u * wide));
        uv.push(i / 16, u);
      }
    }
    for (let i = 0; i < AROUND; i++) {
      for (let j = 0; j < ACROSS; j++) {
        const a = i * (ACROSS + 1) + j;
        const b = a + ACROSS + 1;
        // Wound so the faces point up, to the sky and the light.
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const berm = new THREE.Mesh(geo, heapMat);
    berm.castShadow = berm.receiveShadow = true;
    scene.add(berm);
  }
  const clod = new THREE.IcosahedronGeometry(0.07, 0);
  for (let i = 0; i < 18; i++) {
    const a = seeded(i, 4) * Math.PI * 2;
    const d = 1.2 + seeded(i, 5) * 0.45;
    const m = new THREE.Mesh(clod, heapMat);
    m.position.set(Math.cos(a) * RX * d, 0.03, Math.sin(a) * RZ * d);
    m.scale.setScalar(0.6 + seeded(i, 6));
    m.castShadow = true;
    scene.add(m);
  }

  const shovel = buildShovel();
  scene.add(shovel);

  // Dirt thrown up where it comes down.
  const BITS = 48;
  const bits = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.075, 0), new THREE.MeshStandardMaterial({ color: '#7a5232', roughness: 1 }), BITS);
  bits.visible = false;
  bits.frustumCulled = false;
  scene.add(bits);
  const bitVel: THREE.Vector3[] = Array.from({ length: BITS }, () => new THREE.Vector3());
  const bitPos: THREE.Vector3[] = Array.from({ length: BITS }, () => new THREE.Vector3());
  let burstAt = -1;
  const BURST = 900;
  const scratch = new THREE.Object3D();

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ─── What it's doing ───────────────────────────────────────────────────
  type Mode =
    | { kind: 'resting'; pose: Pose }
    | { kind: 'launching'; at: number; from: THREE.Vector3; fromTurn: THREE.Quaternion; toss: number }
    | { kind: 'air'; at: number; toss: number }
    | { kind: 'falling'; at: number; airAt: number; from: THREE.Vector3; toss: number; landing: Landing; pose: Pose }
    | { kind: 'settling'; at: number; landing: Landing; pose: Pose };
  let mode: Mode = { kind: 'resting', pose: poseOf(null, 0) };
  let last: PitState | null = null;
  let raf = 0;
  let shakeAt = -1;
  let shakeSize = 0;

  const place = (centre: THREE.Vector3, turn: THREE.Quaternion) => {
    shovel.position.copy(centre);
    shovel.quaternion.copy(turn);
  };

  const burst = (at: THREE.Vector3, big: boolean, now: number) => {
    if (still) return;
    burstAt = now;
    bits.visible = true;
    for (let i = 0; i < BITS; i++) {
      bitPos[i].copy(at);
      const a = Math.random() * Math.PI * 2;
      const out = (0.6 + Math.random() * 1.2) * (big ? 1.4 : 1);
      bitVel[i].set(Math.cos(a) * out, (1.6 + Math.random() * 2.2) * (big ? 1.3 : 1), Math.sin(a) * out * 0.7);
    }
  };

  /** Advances everything to `now`; true while anything is still moving. */
  const step = (now: number): boolean => {
    let moving = false;
    switch (mode.kind) {
      case 'resting':
        place(centreOf(mode.pose), mode.pose.turn);
        break;
      case 'launching': {
        const t = clamp01((now - mode.at) / LAUNCH);
        const e = easeOut(t);
        const airT = (now - mode.at) / 1000;
        const c = mode.from.clone().lerp(airCentre(airT), e);
        c.y += Math.sin(Math.PI * t) * 0.6; // a little higher on the way up
        place(c, mode.fromTurn.clone().slerp(airTurn(airT, mode.toss), e));
        if (t >= 1) mode = { kind: 'air', at: mode.at, toss: mode.toss };
        moving = true;
        break;
      }
      case 'air': {
        const t = (now - mode.at) / 1000;
        if (still) place(APEX, q(0, 0, Math.PI / 2));
        else place(airCentre(t), airTurn(t, mode.toss));
        moving = !still;
        break;
      }
      case 'falling': {
        const t = clamp01((now - mode.at) / FALL);
        const airT = (now - mode.airAt) / 1000;
        const target = centreOf(mode.pose);
        const c = mode.from.clone().lerp(target, t * t);
        place(c, airTurn(airT, mode.toss).slerp(mode.pose.turn, easeInOut(t)));
        if (t >= 1) {
          mode = { kind: 'settling', at: now, landing: mode.landing, pose: mode.pose };
          const pit = mode.landing !== 'out';
          if (pit) burst(mode.landing === 'in' ? target.clone().setY(-DEPTH + 0.05) : mode.pose.tip.clone().setY(-DEPTH + 0.02), mode.landing === 'perfect', now);
          if (mode.landing === 'stick' || mode.landing === 'perfect') {
            shakeAt = now;
            shakeSize = mode.landing === 'perfect' ? 0.09 : 0.05;
          }
        }
        moving = true;
        break;
      }
      case 'settling': {
        const s = (now - mode.at) / 1000;
        const { pose, landing } = mode;
        if (landing === 'stick' || landing === 'perfect') {
          // A quiver about the tip, dying away.
          const long = landing === 'perfect' ? 1.3 : 0.75;
          const a = s < long ? 0.13 * Math.exp((-s / long) * 4) * Math.sin(s * 26) : 0;
          const wobble = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
          const turn = wobble.multiply(pose.turn);
          place(pose.tip.clone().add(Y.clone().applyQuaternion(turn).multiplyScalar(L / 2)), turn);
          moving = s < long;
        } else {
          // A bounce or two where it hit.
          const hop = s < 0.42 ? Math.abs(Math.sin((s / 0.42) * Math.PI * 2)) * 0.14 * (1 - s / 0.42) : 0;
          place(centreOf(pose).add(new THREE.Vector3(0, hop, 0)), pose.turn);
          moving = s < 0.42;
        }
        if (!moving) mode = { kind: 'resting', pose };
        break;
      }
    }

    // The dirt.
    if (burstAt >= 0) {
      const s = (now - burstAt) / 1000;
      if (s * 1000 > BURST) {
        burstAt = -1;
        bits.visible = false;
      } else {
        for (let i = 0; i < BITS; i++) {
          const p = bitPos[i].clone().addScaledVector(bitVel[i], s);
          p.y -= 4.9 * s * s;
          p.y = Math.max(p.y, -DEPTH + 0.02);
          scratch.position.copy(p);
          scratch.scale.setScalar(Math.max(0.01, 1 - (s * 1000) / BURST) * (0.6 + (i % 3) * 0.3));
          scratch.rotation.set(s * 6 + i, s * 4, 0);
          scratch.updateMatrix();
          bits.setMatrixAt(i, scratch.matrix);
        }
        bits.instanceMatrix.needsUpdate = true;
        moving = true;
      }
    }

    // The camera's jolt on a stick.
    camera.position.copy(CAMERA);
    if (shakeAt >= 0) {
      const s = (now - shakeAt) / 1000;
      if (s > 0.3 || still) shakeAt = -1;
      else {
        const k = shakeSize * (1 - s / 0.3);
        camera.position.x += Math.sin(s * 90) * k;
        camera.position.y += Math.cos(s * 70) * k;
        moving = true;
      }
    }
    camera.lookAt(LOOK);
    return moving;
  };

  const frame = (now: number) => {
    raf = 0;
    const moving = step(now);
    renderer.render(scene, camera);
    if (moving) raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };

  return {
    setState(s) {
      const now = performance.now();
      const was = last;
      last = s;
      if (s.phase === 'tossing') {
        if (was?.phase === 'tossing' && was.toss === s.toss) return;
        // Up from wherever it lay (or, joining mid-toss, already up there).
        mode = was && !still ? { kind: 'launching', at: now, from: shovel.position.clone(), fromTurn: shovel.quaternion.clone(), toss: s.toss } : { kind: 'air', at: now, toss: s.toss };
      } else if (s.phase === 'landed' && s.landing) {
        if (was?.phase === 'landed' && was.toss === s.toss) return;
        const pose = poseOf(s.landing, s.toss);
        if (still || !was || was.phase !== 'tossing') mode = { kind: 'resting', pose };
        else {
          const airAt = mode.kind === 'air' || mode.kind === 'launching' ? mode.at : now;
          mode = { kind: 'falling', at: now, airAt, from: shovel.position.clone(), toss: s.toss, landing: s.landing, pose };
        }
      } else if (mode.kind !== 'settling' && mode.kind !== 'falling') {
        // Betting: it stays where the last toss left it.
        mode = { kind: 'resting', pose: poseOf(s.rest, s.toss) };
      }
      wake();
    },
    resize(width, height) {
      if (width < 1 || height < 1) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      wake();
    },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          (mat as THREE.MeshStandardMaterial).map?.dispose();
          mat.dispose();
        }
      });
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
