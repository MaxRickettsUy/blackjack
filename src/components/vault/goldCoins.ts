import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const tau = Math.PI * 2;
type Ink = CanvasRenderingContext2D;

// Typeset on a circular baseline, in millimetres from the centre of the die.
function legend(c: Ink, text: string, arc: number, bottom = false) {
  c.font = 'bold 2.52px Georgia, serif';
  const side = bottom ? -1 : 1;
  Array.from(text).forEach((ch, i) => {
    c.save();
    c.rotate(side * arc * (i / (text.length - 1) - .5));
    c.fillText(ch, 0, -side * 19.85);
    c.restore();
  });
}

function die(edition?: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1536;
  const c = canvas.getContext('2d')!;
  c.translate(768, 768);
  c.scale(32, 32);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const satin = c.createLinearGradient(-12, -22, 12, 22);
  satin.addColorStop(0, '#efbc76');
  satin.addColorStop(.34, '#ffefc5');
  satin.addColorStop(.65, '#e8b669');
  satin.addColorStop(.88, '#ffedbd');
  satin.addColorStop(1, '#ce8d44');
  c.fillStyle = satin;
  c.fillRect(-24, -24, 48, 48);

  // Fine radial engine turning, with a clean band around the inscriptions.
  for (let i = 0; i < 240; i++) {
    c.rotate(tau / 240);
    c.fillStyle = i % 2 ? '#ac591352' : '#fffadc5c';
    c.fillRect(-.048, -17.15, .096, 17.15);
  }
  c.strokeStyle = '#9e672d';
  c.lineWidth = .12;
  for (const r of [17.1, 17.72, 22.08]) {
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    c.stroke();
  }

  const shadow = c.createRadialGradient(0, 0, 15, 0, 0, 23.5);
  shadow.addColorStop(0, '#71260000');
  shadow.addColorStop(.26, '#71260035');
  shadow.addColorStop(.35, '#71260000');
  shadow.addColorStop(.75, '#71260000');
  shadow.addColorStop(1, '#71260088');
  c.fillStyle = shadow;
  c.fillRect(-24, -24, 48, 48);
  c.fillStyle = '#593114';
  legend(c, edition ? 'T H E   V A U L T' : 'B U D D I E S   C A S I N O', edition ? 1.73 : 2.35);
  legend(c, edition ? 'LIMITED EDITION' : '999.9  FINE GOLD  •  200 G', 2.32, true);
  for (const side of [-1, 1]) {
    c.save();
    c.translate(side * 19.95, 0);
    c.fill(new Path2D('M0 -1.68 L.45 -.45 L1.48 0 L.45 .45 L0 1.68 L-.45 .45 L-1.48 0 L-.45 -.45Z'));
    c.restore();
  }
  // A spade above the initials and a sprig of laurel below.
  c.fill(new Path2D('M0 -15.5 C-1 -14.1 -3 -13.3 -2 -11.8 Q-1.1 -10.65 -.3 -11.9 Q-.3 -11 -.99 -10.54 H.99 Q.3 -11 .3 -11.9 Q1.1 -10.65 2 -11.8 C3 -13.3 1 -14.1 0 -15.5'));
  if (edition) {
    c.font = 'bold 16px Georgia, serif';
    c.fillText(String(edition).padStart(2,'0'), 0, -.5);
    c.font = 'bold 2.6px Georgia, serif';
    c.fillText('O F   1 0', 0, 7.1);
  }
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.strokeStyle = c.fillStyle;
    c.lineWidth = .22;
    c.stroke(new Path2D('M-.6 14.8 Q6 13.7 10.3 9.5'));
    for (let i = 0; i < 7; i++) {
      c.save();
      c.rotate(-.107 * i);
      c.translate(1, 14.33 - i * .06);
      c.fill(new Path2D('M0 0 Q.18 -1.35 2.3 -2.02 Q1.95 -.53 0 0 M.7 .2 Q2 0 3.15 .98 Q1.3 1.3 .7 .2'));
      c.restore();
    }
    c.restore();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// Original Roman capitals cut as solid, bevelled reliefs. The two counters
// in the B are real holes, so the sunburst field shows through.
function initials() {
  const b = new T.Shape();
  b.moveTo(-12.1, -7);
  b.lineTo(-5.5, -7);
  b.bezierCurveTo(1.4, -7, 1.7, -.7, -3.4, .06);
  b.bezierCurveTo(1.18, 1.14, .72, 7, -5.8, 7);
  b.lineTo(-12.1, 7);
  b.lineTo(-12.1, 6.43);
  b.quadraticCurveTo(-10.25, 6.43, -10.25, 5.25);
  b.lineTo(-10.25, -5.25);
  b.quadraticCurveTo(-10.25, -6.43, -12.1, -6.43);
  b.closePath();
  for (const [low, high, x] of [[.55, 6.18, -2.45], [-6.16, -.32, -1.95]]) {
    const hole = new T.Path();
    hole.moveTo(-7.45, low);
    hole.lineTo(-7.45, high);
    hole.lineTo(-6.55, high);
    hole.bezierCurveTo(x, high, x, low, -6.55, low);
    hole.closePath();
    b.holes.push(hole);
  }
  const c = new T.Shape();
  c.moveTo(11.92, 7.15);
  c.lineTo(11.46, 7.15);
  c.quadraticCurveTo(11.1, 6.23, 10.17, 6.67);
  c.bezierCurveTo(4.68, 9.13, .65, 4.45, .65, -.1);
  c.bezierCurveTo(.65, -7.52, 8.26, -10.16, 12.58, -4.13);
  c.lineTo(12.07, -3.67);
  c.bezierCurveTo(8.8, -8.05, 3.9, -6.94, 3.9, .23);
  c.bezierCurveTo(3.9, 7.3, 9.98, 8.76, 11.6, 2.45);
  c.lineTo(12.2, 2.45);
  c.closePath();
  return new T.ExtrudeGeometry([b,c], {
    depth:.48, bevelSize:.21, bevelThickness:.21, bevelSegments:4, curveSegments:30,
  });
}

function repeat(geometry: T.BufferGeometry, count: number, radius: number) {
  geometry.translate(radius, 0, 0);
  const copies = Array.from({length:count}, (_, i) => geometry.clone().rotateZ(i * tau / count));
  const band = mergeGeometries(copies);
  copies.forEach(g => g.dispose());
  geometry.dispose();
  return band;
}

export function goldCoins() {
  const coin = new T.Group();
  const gold = new T.MeshStandardMaterial({color:0xed9b23, metalness:.9, roughness:.24});
  const polished = new T.MeshStandardMaterial({color:0xffc14a, metalness:.94, roughness:.19});
  const recessed = new T.MeshStandardMaterial({color:0x99501a, metalness:.76, roughness:.36});
  const front = new T.MeshStandardMaterial({color:0xffbc4a, metalness:.7, roughness:.46, map:die()});
  const back = front.clone();
  back.map = die(1);

  function add(parent: T.Group, g: T.BufferGeometry, mat: T.Material, z = 0) {
    const mesh = new T.Mesh(g, mat);
    mesh.position.z = z;
    parent.add(mesh);
  }
  // Half-section of a struck 50 mm coin. The lip stands above the relief
  // so adjacent coins rest on their rims when stacked.
  const section = [[0,-1.86],[23.4,-1.86],[23.4,-2.72],[24.53,-2.72],[24.91,-2.36],
    [24.91,2.36],[24.53,2.72],[23.4,2.72],[23.4,1.86],[0,1.86]];
  add(coin, new T.LatheGeometry(section.map(([r,z]) => new T.Vector2(r,z)), 192).rotateX(Math.PI/2), gold);
  add(coin, repeat(new T.CylinderGeometry(.29,.29,4.54,8).rotateX(Math.PI/2), 180, 24.91), polished);
  const beads = repeat(new T.SphereGeometry(.31, 8, 6), 144, 22.84);
  const field = new T.CircleGeometry(23.45, 192);
  for (const side of [front, back]) {
    const face = new T.Group();
    coin.add(face);
    if (side === back) face.rotation.y = Math.PI;
    add(face, field, side, 1.88);
    add(face, beads, polished, 1.96);
    for (const radius of [17.41, 22.25, 23.56, 24.48]) {
      add(face, new T.TorusGeometry(radius, .115, 8, 192), polished, radius > 23 ? 2.7 : 1.94);
    }
  }
  const letters = initials().translate(0, .56, 0);
  const relief = new T.MeshStandardMaterial({color:0xffc253, metalness:.98, roughness:.12});
  add(coin, letters, recessed, 2.09);
  add(coin, letters.clone().scale(.986,.978,.83), relief, 2.27);

  // Clones share both dies and the same edition stamp.
  const pile = new T.Group();
  for (let i = 0; i < 4; i++) {
    const copy = coin.clone();
    copy.position.set([0,1.1,-.65,.4][i], [0,.8,-.3,-.45][i], (i-1.5)*5.64);
    copy.rotation.z = [1.7,-.86,2.4,-.32][i];
    pile.add(copy);
  }
  return {
    coin, pile,
    setEdition(n: number) {
      back.map?.dispose();
      back.map = die(n);
    },
  };
}
