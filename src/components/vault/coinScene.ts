import * as T from 'three';
import { goldCoins } from './goldCoins.ts';
import { createStudio } from './studio.ts';

const poses = {
  Set: { yaw: 0, pitch: 0, spread: 1 },
  Front: { yaw: 0, pitch: 0, spread: 0 },
  Edge: { yaw: -1.39, pitch: 0, spread: 0 },
  Reverse: { yaw: -Math.PI, pitch: 0, spread: 0 },
};
export type CoinView = keyof typeof poses;
type Pose = typeof poses[CoinView];

export function coinScene(canvas: HTMLCanvasElement) {
  const root = new T.Group();
  const { coin, pile, setEdition } = goldCoins();
  const display = new T.Group();
  const stack = new T.Group();
  display.add(coin);
  stack.add(pile);
  root.add(display, stack);
  pile.rotation.x = -1.07;
  pile.position.set(15, -7, -17);
  const studio = createStudio(canvas, root);
  studio.scene.environmentIntensity = .92;
  studio.key.position.set(-3, 4, 6);
  studio.key.intensity = 1.85;
  const current = {...poses.Set};
  const target = {...current};

  function draw({yaw, pitch, spread}: Pose) {
    display.rotation.set(pitch, yaw, 0, 'YXZ');
    coin.rotation.set(-.19 * spread, -.245 * spread, -.14 * spread, 'ZXY');
    coin.position.set(-13 * spread, 1.5 * spread, 16 * spread);
    // The stack follows a drag in set view. Keep its orientation while sliding
    // it clear, so it never sweeps across the foreground during a flip.
    stack.visible = spread > 0;
    if (spread === 1) stack.quaternion.copy(display.quaternion);
    stack.position.x = 115 * (1-spread);
    const margin = 16 * Math.max(Math.abs(Math.sin(yaw)), Math.abs(Math.sin(pitch)));
    studio.render(57 + (32 + margin) * spread);
  }

  let frame = 0, last = 0;
  const axes = Object.keys(target) as (keyof Pose)[];
  function animate(now: number) {
    frame = 0;
    const dt = Math.min(.065, (now-last)/1000);
    last = now;
    for (const k of axes) {
      current[k] = Math.abs(current[k]-target[k]) < .0001
        ? target[k] : T.MathUtils.damp(current[k],target[k],9,dt);
    }
    draw(current);
    if (axes.some(k => current[k] !== target[k])) wake();
  }
  function wake() {
    if (!frame) frame = requestAnimationFrame(animate);
  }
  // Static metal needs no render loop between gestures.
  studio.onResize(wake);
  draw(current);
  return {
    view(view: CoinView) {
      if (view === 'Set' && !stack.visible) stack.quaternion.identity();
      Object.assign(target,poses[view]);
      const delta = current.yaw - target.yaw;
      current.yaw = target.yaw + Math.atan2(Math.sin(delta), Math.cos(delta));
      wake();
    },
    rotate(dx: number, dy: number) {
      target.yaw += dx;
      target.pitch = T.MathUtils.clamp(target.pitch+dy,-1.5,1.5);
      wake();
    },
    setEdition(n: number) {
      setEdition(n);
      wake();
    },
    photograph() {
      const orientation = stack.quaternion.clone();
      return studio.photograph(() => draw(poses.Set), () => {
        stack.quaternion.copy(orientation);
        draw(current);
      });
    },
    dispose() {
      cancelAnimationFrame(frame);
      studio.dispose();
    },
  };
}
