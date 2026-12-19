import * as T from 'three';
import { deepwater } from './deepwater.ts';

// Broad reflected panels for the brushed links, with narrow strip lights to pick
// out the polished bevels. Linear HDR values keep the highlights on the metal.
function studio() {
  const w = 1024, h = w / 2;
  const pixels = new Float32Array(w*h*4);
  for (let j = 0; j < h; j++) {
    const phi = Math.PI * (j/h - .5);
    for (let i = 0; i < w; i++) {
      const theta = Math.PI * (2*i/w - 1);
      const x = Math.cos(theta)*Math.cos(phi), y = Math.sin(phi), z = Math.sin(theta)*Math.cos(phi);
      const u = x + .34*y, v = y - .34*x;
      let l = .009 + .008*(1+y);
      if (z > 0) {
        if (u < -.46 && v > -.68 && v < .78) l = .25 + 4*(1+u);
        if (u > .21 && u < .52 && v > -.4 && v < .68) l = 2.8 - 4*u;
        if (Math.abs(u-.67) < .018) l = 5;
        if (v > .64 && v < .86) l = 1.2;
        if (v < -.66 && v > -.82) l = .65;
        if (Math.abs(u+.18) < .028 && v > -.65) l = 1.7;
      } else {
        if (Math.abs(u) > .59 && Math.abs(u) < .78) l = 1.5;
        if (v > .48 && v < .85) l = 1.3;
        if (v < -.24 && v > -.5) l = .38;
      }
      const p = (j*w+i)*4;
      pixels[p] = l*(.97-.05*x);
      pixels[p+1] = l;
      pixels[p+2] = l*(1.055+.06*x);
      pixels[p+3] = 1;
    }
  }
  const env = new T.DataTexture(pixels,w,h,T.RGBAFormat,T.FloatType);
  env.mapping = T.EquirectangularReflectionMapping;
  env.needsUpdate = true;
  return env;
}

const poses = {
  Classic: { yaw: -.32, pitch: .16, roll: -.20, span: 74, open: 0 },
  Dial: { yaw: 0, pitch: 0, roll: 0, span: 52, open: 0 },
  Profile: { yaw: -1.46, pitch: .04, roll: 0, span: 84, open: 0 },
  Caseback: { yaw: -Math.PI, pitch: 0, roll: 0, span: 52, open: 1 },
};
export type View = keyof typeof poses;
type Pose = typeof poses[View];

export function watchScene(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({canvas, antialias:true, alpha:true});
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene();
  const env = studio();
  scene.environment = env;
  const key = new T.DirectionalLight(0xfff9ee,1.5);
  key.position.set(-4,6,5);
  const watch = deepwater();
  scene.add(key, watch.root);
  const camera = new T.PerspectiveCamera(20,1,50,440);
  camera.position.z = 215;
  let width = 1, height = 1;
  let night = false;
  const current = {...poses.Classic};
  const target = {...current};
  let bezel = 0;
  const pivot = new T.Vector3();

  function draw(pose: Pose, time: Date, angle: number, dark: boolean) {
    const {yaw,pitch,roll,span,open} = pose;
    camera.aspect = width/height;
    camera.fov = T.MathUtils.radToDeg(2*Math.atan(span / (430*Math.min(1,camera.aspect))));
    camera.updateProjectionMatrix();
    // As the watch turns to profile, shift the focus from the face to the centre of the band.
    const offset = 25 * Math.abs(Math.sin(yaw)) * (1-open);
    watch.root.rotation.set(pitch,yaw,roll,'ZXY');
    watch.root.position.copy(pivot.set(0,0,offset).applyQuaternion(watch.root.quaternion));
    watch.root.position.z -= offset;
    watch.openBracelet(open);
    watch.bezel.rotation.z = angle;
    watch.setTime(time);
    watch.setNight(dark);
    scene.environmentIntensity = dark ? .018 : .52;
    key.intensity = dark ? .035 : .75;
    renderer.render(scene,camera);
  }

  function resize() {
    const scale = Math.min(devicePixelRatio,2,1680/Math.max(canvas.clientWidth,canvas.clientHeight));
    width = Math.max(1,Math.round(canvas.clientWidth*scale));
    height = Math.max(1,Math.round(canvas.clientHeight*scale));
    renderer.setSize(width,height,false);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  let frame = 0, last = 0;
  function animate(now: number) {
    frame = requestAnimationFrame(animate);
    // The seconds hand sweeps eight times per second, like a 4 Hz movement.
    const moving = (Object.keys(current) as (keyof Pose)[]).some(k => target[k] !== current[k]) || bezel !== watch.bezel.rotation.z;
    if (!moving && now-last < 125) return;
    const t = Math.min(.065,(now-last)/1000);
    last = now;
    function step(from: number, to: number) {
      return Math.abs(from-to)<.0001 ? to : T.MathUtils.damp(from,to,10,t);
    }
    for (const k of Object.keys(current) as (keyof Pose)[]) current[k] = step(current[k],target[k]);
    draw(current,new Date(),step(watch.bezel.rotation.z,bezel),night);
  }
  animate(performance.now());

  return {
    view(view: View) {
      Object.assign(target,poses[view]);
      // Take the short way round, even after multiple turns by hand.
      current.yaw = target.yaw + Math.atan2(Math.sin(current.yaw-target.yaw),Math.cos(current.yaw-target.yaw));
    },
    rotate(dx: number, dy: number) {
      target.yaw += dx;
      target.pitch = T.MathUtils.clamp(target.pitch+dy,-1.4,1.4);
    },
    turnBezel() { bezel += Math.PI/6; },
    setNight(on: boolean) { night = on; },
    setEdition: watch.setEdition,
    // Reproducible catalogue photograph, independent of the current inspection view.
    photograph() {
      const {z} = watch.bezel.rotation;
      try {
        width = height = 1200;
        renderer.setSize(width,height,false);
        draw(poses.Classic,new Date(2026,0,8,10,9,32),0,false);
        return canvas.toDataURL('image/png');
      } finally {
        resize();
        draw(current,new Date(),z,night);
      }
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      const materials = new Set<T.Material>();
      watch.root.traverse(obj => {
        if (obj instanceof T.Mesh) {
          obj.geometry.dispose();
          materials.add(obj.material);
        }
      });
      for (const material of materials) {
        if ('map' in material && material.map instanceof T.Texture) material.map.dispose();
        material.dispose();
      }
      env.dispose();
      renderer.dispose();
    },
  };
}
