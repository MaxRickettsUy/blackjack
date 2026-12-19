import * as T from 'three';

type Ink = CanvasRenderingContext2D;
const tau = 2 * Math.PI;
const silver = '#f7faf9';

/** Paint in millimetres about the centre, with 12 o'clock pointing up. */
export function print(diameter: number, resolution: number, paint: (c: Ink) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = resolution;
  const c = canvas.getContext('2d')!;
  c.translate(resolution / 2, resolution / 2);
  c.scale(resolution / diameter, resolution / diameter);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  paint(c);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function caps(c: Ink, label: string, y: number, size: number, tracking: number, serif = false) {
  c.font = 'bold ' + size + 'px ' + (serif ? 'Georgia, serif' : 'Arial, sans-serif');
  const letters = Array.from(label);
  const widths = letters.map(ch => c.measureText(ch).width);
  let x = -(widths.reduce((a,b) => a+b, 0) + tracking * (letters.length-1)) / 2;
  letters.forEach((ch,i) => {
    c.fillText(ch, x + widths[i] / 2, y);
    x += widths[i] + tracking;
  });
}

/** A high-contrast B with a forked top serif, a diamond and two open counters. */
export function monogram(c: Ink, size: number, y = 0) {
  c.save();
  c.translate(0,y);
  c.scale(size/100, size/100);
  c.fill(new Path2D('M-41 -39 L-16 -39 L-7 -49 L2 -39 C50 -40 48 -8 14 -3 C55 0 51 39 7 39 L-41 39 L-41 35 Q-28 35 -28 27 L-28 -26 Q-28 -34 -41 -35 Z M-12 -33 V-6 H-3 C22 -6 24 -33 0 -33 Z M-12 0 V32 H0 C30 32 29 0 -3 0 Z M-7 -68 L0 -60 L-7 -52 L-14 -60 Z'), 'evenodd');
  c.restore();
}

export function dialPrint() {
  return print(30, 1536, c => {
    const shade = c.createRadialGradient(-5,-7,0,0,0,15);
    shade.addColorStop(0,'#24282a');
    shade.addColorStop(0.78,'#0a0d10');
    shade.addColorStop(1,'#000103');
    c.fillStyle = shade;
    c.fillRect(-15,-15,30,30);
    c.fillStyle = silver;
    for (let i = 0; i < 60; i++) {
      c.save();
      c.rotate(i * tau / 60);
      const five = i % 5 === 0;
      c.fillRect(five ? -.15 : -.075,-14.36,five ? .3 : .15,five ? .78 : .57);
      c.restore();
    }
    monogram(c, 1.89, -7.95);
    caps(c,'BOLEX',-6.04,1.9,.12,true);
    caps(c,'AUTOMATIC',-4.58,.72,.14);
    caps(c,'DEEPWATER',4.76,.96,.13);
    caps(c,'300 m   /   1000 ft',6.09,.74,.05);
    caps(c,'VAULT EDITION',7.48,.63,.12);
  });
}

export function bezelPrint() {
  return print(40, 2048, c => {
    c.fillStyle = silver;
    for (let i = 0; i < 60; i++) {
      c.save();
      c.rotate(i * tau / 60);
      if (!i) c.fill(new Path2D('M-1.97 -19.35 H1.97 L0 -15.65 Z'));
      else if (i % 10 === 0) caps(c,String(i),-17.62,2.94,.04);
      else if (i % 5 === 0) c.fillRect(-.39,-18.94,.78,2.44);
      else if (i < 15) c.fillRect(-.12,-19,.24,1.24);
      c.restore();
    }
  });
}

export function backPrint(edition: number) {
  return print(26, 1024, c => {
    c.fillStyle = '#171c21';
    c.strokeStyle = '#343941';
    for (const r of [12.3, 11.97, 9.47]) {
      c.lineWidth = .09;
      c.beginPath();
      c.arc(0,0,r,0,tau);
      c.stroke();
    }
    const inscription = 'BOLEX    •    DEEPWATER 300    •    904L STEEL    •    SAPPHIRE    •    ';
    for (let i = 0; i < inscription.length; i++) {
      c.save();
      c.rotate((i-2) * tau / inscription.length);
      caps(c,inscription[i],-10.69,1.13,0);
      c.restore();
    }
    monogram(c,7,-1.5);
    caps(c,'THE VAULT',3,1.08,.27);
    caps(c,'No. 0' + edition + '  /  03',5.48,1.66,.07,true);
  });
}

/** A fine directional grain on the satin surfaces, with dark edges at the link seams. */
export function grain() {
  return print(256,256,c => {
    let seed = 273;
    for (let x = -128; x < 128; x++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const light = Math.floor((217 + 38 * seed / 2 ** 32) * (1 - .33 * (Math.abs(x) / 128) ** 12));
      c.fillStyle = 'rgb(' + light + ',' + light + ',' + light + ')';
      c.fillRect(x,-128,1,256);
    }
  });
}
