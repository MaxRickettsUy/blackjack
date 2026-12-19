import { COLS, ROWS, FOODS, falls, removed, type Step, type Tile } from '../../../shared/slots.ts';

export const opening: Tile[] = [
  'apple', 'corn', 'onion', 'carrot', 'cheese', 'cabbage',
  'ribs', 'cabbage', 'wild', 'apple', 'corn', 'onion',
  'carrot', 'apple', 'cabbage', 'ribs', 'onion', 'corn',
  'onion', 'corn', 'carrot', 'double', 'cabbage', 'apple',
  'cabbage', 'cheese', 'apple', 'corn', 'carrot', 'ribs',
];

export const SCENE = '/art/slots/shoppe.jpg';
export const FEAST = '/art/slots/buffet.jpg';
export const SHOCK = '/art/slots/surprise.jpg';
export const mobileArt = (url: string) => url.replace('.jpg', '-mobile.jpg');
export const SPIN_MS = 1120;
export const WIN_MS = 1050;
export const DROP_MS = 410;
export const stopAt = (col: number) => 540 + col * 100;

type Context = CanvasRenderingContext2D;
type Art = [number, number, number, number, string];

// Trace the ingredients in the source painting once. Their transparent silhouettes
// let the same art roll past the brass dividers and tumble freely into the soup.
const dome: Art = [706, 241, 148, 108, 'M707 320 Q707 311 715 309 Q729 266 771 261 Q762 244 781 242 Q795 244 791 261 Q836 268 846 308 Q868 329 829 341 Q778 355 726 341 Q705 333 707 320Z'];
const art: Record<Tile, Art> = {
  apple: [414, 125, 101, 109, 'M416 165 Q429 135 459 142 L470 126 L480 128 L467 145 Q499 134 514 163 L498 166 Q462 187 507 212 Q490 241 466 230 Q440 241 426 213 Q462 200 436 171Z'],
  corn: [557, 130, 133, 105, 'M563 222 L574 198 Q548 170 588 140 L587 174 Q610 145 673 132 Q692 131 678 158 L660 184 Q683 181 688 205 Q667 190 634 218 Q612 234 583 227 L569 234Z'],
  onion: [722, 124, 119, 110, 'M773 134 L777 127 L785 131 L802 125 L791 137 Q847 165 836 202 Q832 215 814 219 L829 231 L802 226 L785 234 L784 225 Q723 226 723 194 Q722 167 773 134Z'],
  carrot: [874, 129, 135, 106, 'M875 231 Q886 204 920 165 L943 162 L931 136 L947 138 L953 130 L977 148 L987 136 L1008 153 L1003 177 L990 169 L985 189 L956 175 L956 199 Q916 228 875 234Z'],
  cheese: [1036, 134, 122, 98, 'M1038 180 L1122 135 Q1143 140 1157 162 L1157 223 L1038 231 L1038 205 Q1053 203 1038 187Z'],
  cabbage: [1188, 129, 147, 107, 'M1190 185 L1198 162 L1218 145 L1238 143 L1250 132 L1274 134 L1290 131 L1311 139 L1325 159 L1333 185 L1325 210 L1310 223 L1292 223 L1264 234 L1224 224 L1202 210Z'],
  ribs: [386, 246, 150, 108, 'M388 301 Q390 280 469 248 Q510 237 534 301 L529 306 L534 320 L516 329 L505 315 L499 317 L508 332 L489 338 L482 323 L474 326 L478 344 L459 353 L450 334 L424 350 Q387 332 388 301Z'],
  wild: dome, double: dome,
};

function sprite(img: HTMLImageElement, tile: Tile) {
  const [x,y,w,h,path] = art[tile];
  const piece = document.createElement('canvas');
  piece.width = w;
  piece.height = h;
  const ctx = piece.getContext('2d')!;
  ctx.translate(-x, -y);
  ctx.clip(new Path2D(path));
  ctx.drawImage(img, 0, 0);
  return piece;
}

// Native pixels in each illustration. Keep sprites proportional as the cells get taller.
const wide = { width: 1672, height: 941, X: 382, Y: 124, W: 159, H: 114, soup: 750 };
const square = { width: 1254, height: 1254, X: 188, Y: 180, W: 146, H: 172, soup: 1118 };
const clamp = (v: number) => Math.max(0, Math.min(v, 1));
export type Phase = 'idle' | 'roll' | 'open' | 'match' | 'drop';

export function sizeReels(canvas: HTMLCanvasElement) {
  const portrait = canvas.clientWidth < canvas.clientHeight * 1.2;
  const layout = portrait ? square : wide;
  if (canvas.width !== layout.width) {
    canvas.width = layout.width;
    canvas.height = layout.height;
  }
  return portrait;
}

export function reels(ctx: Context, image: HTMLImageElement) {
  const icons = new Map(Object.keys(art).map(key => [key, sprite(image, key as Tile)]));
  function food(t: Tile, x: number, y: number, scale: number, angle: number, reveal: number) {
    const icon = icons.get(t)!;
    if (ctx.canvas.width === square.width) scale *= Math.min(1.25, 139 / icon.width);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.scale(scale,scale);
    const lid = t === 'wild' || t === 'double';
    if (lid && reveal) {
      ctx.fillStyle = '#ffcf50';
      ctx.shadowColor = '#ffbb00';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.ellipse(0,25,66,20,0,0,Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.translate(0,-32 * reveal);
      ctx.scale(1,1 - 0.56 * reveal);
    }
    ctx.drawImage(icon, -icon.width / 2, -icon.height / 2);
    ctx.restore();
    if (lid && reveal) {
      ctx.save();
      ctx.translate(x,y + 12);
      ctx.scale(scale * reveal,scale * reveal);
      ctx.textAlign = 'center';
      ctx.font = 'bold 44px Georgia';
      ctx.lineWidth = 9;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#672005';
      ctx.fillStyle = '#fff6bd';
      const label = t === 'wild' ? 'Wild' : '2×';
      ctx.strokeText(label, 0, 13);
      ctx.fillText(label, 0, 13);
      ctx.restore();
    }
  }

  return function draw(step: Step, phase: Phase, ms: number, previous: Step | undefined, feast: boolean, initial: boolean) {
    const { X, Y, W, H, soup } = ctx.canvas.width === square.width ? square : wide;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const fall = phase === 'drop' && previous ? falls(previous) : null;
    const hit = phase === 'match';
    const progress = clamp((ms - 435) / 520);
    const reveal = initial || phase === 'roll' ? 0 : phase === 'open' ? clamp(ms / 220) : 1;
    const fly: number[] = [];
    for (let col = 0; col < COLS; col++) {
      const left = X + col * W;
      const x = left + W / 2;
      const stop = stopAt(col);
      const rolling = phase === 'roll' && ms < stop;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left,Y,W,ROWS * H);
      ctx.clip();
      const bg = ctx.createLinearGradient(left,0,left + W,0);
      bg.addColorStop(0, feast ? '#210921' : '#00110f');
      bg.addColorStop(0.5, feast ? '#521534' : '#00382e');
      bg.addColorStop(1, feast ? '#200116' : '#001611');
      ctx.fillStyle = bg;
      ctx.fillRect(left,Y,W,ROWS * H);
      ctx.fillStyle = '#ffffff18';
      for (let r = 1; r < ROWS; r++) ctx.fillRect(left,Y + r * H,W,2);

      // A strip of ingredients rolls down into each exact server stop, then settles on a spring.
      const remaining = Math.max(0, stop - ms);
      const offset = rolling ? -0.017 * remaining * Math.min(1, remaining / 120)
        : phase === 'roll' ? 0.065 * Math.sin(clamp((ms - stop) / 80) * Math.PI) : 0;
      for (let row = Math.floor(-offset); row <= Math.ceil(ROWS - offset); row++) {
        const i = row * COLS + col;
        if (!rolling && (row < 0 || row >= ROWS)) continue;
        const t = row >= 0 && row < ROWS ? step.grid[i] : FOODS[(row + col * 3 + 70) % FOODS.length];
        const d = fall?.[i] ?? 0;
        const u = clamp(ms / (230 + 28 * d));
        const y = Y + (row + 0.5 + offset - d * (1 - u * u)) * H;
        const win = hit && removed(step, t);
        if (win && progress > 0) { fly.push(i); continue; }
        ctx.globalAlpha = hit && !win ? 0.48 : 1;
        if (win) {
          ctx.fillStyle = '#ffb62065';
          ctx.fillRect(left,y-H/2,W,H);
          ctx.strokeStyle = '#ffdf74';
          ctx.lineWidth = 5;
          ctx.strokeRect(left+3,y-H/2+3,W-6,H-6);
        }
        if (rolling && remaining > 150) {
          ctx.globalAlpha = 0.18;
          food(t,x,y - 25,0.96,0,0);
          food(t,x,y - 11,0.96,0,0);
          ctx.globalAlpha = 0.9;
        }
        food(t,x,y,win ? 0.97 + 0.08 * Math.sin(ms / 52) : 0.96,0,reveal);
      }
      ctx.restore();
      if (col) {
        ctx.fillStyle = '#8b4719';
        ctx.fillRect(left-2,Y,5,ROWS*H);
        ctx.fillStyle = '#ffce6e';
        ctx.fillRect(left,Y,1.5,ROWS*H);
      }
    }
    for (const i of fly) {
      const u = clamp(progress * 1.23 - (i % 5) * 0.05);
      const x = X + (i % COLS + 0.5)*W + Math.sin(i)*42*u;
      const start = Y + (Math.floor(i / COLS) + 0.5)*H;
      const y = start + (soup - start)*u*u - 68*u*(1-u);
      if (u < 1) food(step.grid[i],x,y,1 - u*0.72,u*Math.cos(i)*3,0);
      if (u > 0.88) {
        for (let b = -3; b <= 3; b++) {
          const s = clamp((u - 0.88)*7);
          ctx.fillStyle = b % 2 ? '#ff9508' : '#ffeb77';
          ctx.beginPath();
          ctx.arc(x + b*s*32,soup - (1 - Math.abs(b)*0.15)*300*s*(1-s),8-6*s,0,Math.PI*2);
          ctx.fill();
        }
      }
    }
  };
}
