import * as T from 'three';
import { deepwater } from './deepwater.ts';

import { createStudio } from './studio.ts';

const poses = {
  Classic: { yaw: -.32, pitch: .16, roll: -.20, span: 74, open: 0 },
  Dial: { yaw: 0, pitch: 0, roll: 0, span: 52, open: 0 },
  Profile: { yaw: -1.46, pitch: .04, roll: 0, span: 84, open: 0 },
  Caseback: { yaw: -Math.PI, pitch: 0, roll: 0, span: 52, open: 1 },
};
export type View = keyof typeof poses;
type Pose = typeof poses[View];

export function watchScene(canvas: HTMLCanvasElement) {
  const watch = deepwater();
  const studio = createStudio(canvas, watch.root);
  const { scene, key } = studio;
  let night = false;
  const current = {...poses.Classic};
  const target = {...current};
  let bezel = 0;
  const pivot = new T.Vector3();

  function draw(pose: Pose, time: Date, angle: number, dark: boolean) {
    const {yaw,pitch,roll,span,open} = pose;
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
    studio.render(span);
  }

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
      return studio.photograph(
        () => draw(poses.Classic,new Date(2026,0,8,10,9,32),0,false),
        () => draw(current,new Date(),z,night),
      );
    },
    dispose() {
      cancelAnimationFrame(frame);
      studio.dispose();
    },
  };
}
