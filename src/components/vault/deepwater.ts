import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { backPrint, bezelPrint, dialPrint, grain, monogram, print } from './watchPrint.ts';

const tau = Math.PI * 2;
type Parent = T.Object3D;
type Point = [number, number];

function part(parent: Parent, geometry: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
}

function box(parent: Parent, mat: T.Material, w: number, h: number, d: number, r: number, x: number, y: number, z: number) {
  return part(parent, new RoundedBoxGeometry(w,h,d,2,r), mat, x,y,z);
}

function disc(parent: Parent, mat: T.Material, r: number, depth: number, z: number, x = 0, y = 0) {
  const g = new T.CylinderGeometry(r,r,depth,r > 8 ? 160 : 48).rotateX(Math.PI/2);
  return part(parent,g,mat,x,y,z);
}

// Turn an axial cross-section on a lathe. The outer rim runs from the back toward the face.
function turned(parent: Parent, mat: T.Material, profile: Point[]) {
  const points = [...profile,profile[0]].map(([r,z]) => new T.Vector2(r,z));
  return part(parent, new T.LatheGeometry(points,192).rotateX(Math.PI/2), mat);
}

function polygon(parent: Parent, mat: T.Material, path: Point[], z: number, depth: number, bevel: number) {
  const shape = new T.Shape(path.map(([x,y]) => new T.Vector2(x,y)));
  const g = new T.ExtrudeGeometry(shape, {depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3});
  return part(parent,g,mat,0,0,z);
}

/** A whole coin edge in one draw call. */
function teeth(parent: Parent, mat: T.Material, radius: number, count: number, w: number, h: number, z: number) {
  const tooth = new RoundedBoxGeometry(w,.6,h,1,.12).translate(0,radius,z);
  const row = Array.from({length: count}, (_,i) => tooth.clone().rotateZ(i * tau / count));
  part(parent,mergeGeometries(row),mat);
  tooth.dispose();
  row.forEach(g => g.dispose());
}

function ink(map: T.Texture) {
  return new T.MeshBasicMaterial({map, transparent:true, depthWrite:false, toneMapped:false});
}

function bracelet(root: Parent, satin: T.Material, polished: T.Material, accent: T.Material, dark: T.Material) {
  // The two halves meet at the clasp. Bend each successive hinge from the last
  // pin instead of stretching a band when the caseback is inspected.
  const path = new T.CatmullRomCurve3([
    new T.Vector3(0,21,-1.6), new T.Vector3(0,29,-7), new T.Vector3(0,34,-18),
    new T.Vector3(0,34,-32), new T.Vector3(0,29,-45), new T.Vector3(0,18,-53),
    new T.Vector3(0,0,-56),
  ]);
  const points = path.getSpacedPoints(11);
  const chains = [-1,1].map(sign => {
    const links = points.slice(1).map((end,i) => {
      const start = points[i];
      const length = start.distanceTo(end);
      const angle = Math.atan2(end.z-start.z,end.y-start.y);
      const link = new T.Group();
      root.add(link);
      const width = Math.max(16.5,20.3-i*.82);
      const side = (width - 7.8)/2;
      const clasp = i >= 9;
      if (clasp) {
        box(link,satin,17.2,length-.06,3.8,.55,0,0,0);
        box(link,accent,14.9,length-.15,.55,.24,0,0,1.95);
      } else {
        for (const s of [-1,1]) {
          const x = (width-side)/2;
          box(link,satin,side-.09,length-.12,3.65,.58,s*x,0,0);
          const pin = disc(link,dark,.7,.1,0,0,0);
          pin.rotation.y = Math.PI/2;
          pin.position.set(s*width/2,0,0);
          const head = disc(link,polished,.53,.1,0);
          head.rotation.y = Math.PI/2;
          head.position.set(s*(width/2+.022),0,0);
        }
        box(link,accent,7.7,length-.14,4.05,.6,0,0,.12);
      }
      // The lower half faces down the bracelet with its outer face still pointing out.
      link.rotation.z = sign < 0 ? Math.PI : 0;
      return {link, length, angle};
    });
    return (open: number) => {
      let y = 21, z = -1.6;
      for (const {link,length,angle} of links) {
        const a = T.MathUtils.lerp(angle,-.17,open);
        const dy = Math.cos(a)*length, dz = Math.sin(a)*length;
        link.rotation.x = sign*a;
        link.position.set(0,sign*(y+dy/2),z+dz/2);
        y += dy;
        z += dz;
      }
    };
  });
  return (open: number) => chains.forEach(bend => bend(open));
}

/** All dimensions in mm. Local +Z faces the glass and +Y is twelve o'clock. */
export function deepwater() {
  const root = new T.Group();
  const steel = (color: number, roughness: number, map?: T.Texture) =>
    new T.MeshStandardMaterial({ color, metalness:.94, roughness, map:map ?? null });
  const brush = grain();
  const satin = steel(0xc1c7ce,.28,brush);
  const accent = steel(0xcfd5da,.205,brush);
  const polished = steel(0xdce1e5,.105);
  const dark = steel(0x353940,.35);
  const ceramic = new T.MeshStandardMaterial({color:0x06070a, metalness:.16, roughness:.21});
  const lume = new T.MeshStandardMaterial({ color:0xf5fff7, roughness:.45, emissive:0xe8ffe9, emissiveIntensity:.42 });
  const enamel = new T.MeshStandardMaterial({color:0x090b0c, roughness:.56});
  const glass = new T.MeshPhysicalMaterial({color:0xddecff, roughness:.055, metalness:.12, transparent:true, opacity:.065, depthWrite:false});

  // Middle case, lug shoulders and solid end links.
  turned(root,polished,[[0,-4.5],[17.4,-4.5],[19.4,-3.8],[19.97,-3.15],[20.1,1.68],[19.6,2.22],[0,2.22]]);
  for (const y of [-1,1]) {
    for (const x of [-1,1]) {
      const lug = polygon(root,satin,[[9.1,11],[17.8,7.4],[16.7,14],[14.3,21.1],[13.6,23.4],[10.95,23.4],[10.95,17.3]],-3.7,5.5,.43);
      // Bend the solid and its normals together so the long faces stay smooth.
      const {position,normal} = lug.geometry.attributes;
      const n = new T.Vector3();
      for (let i = 0; i < position.count; i++) {
        const t = (position.getY(i)-12)/12;
        if (t <= 0) continue;
        const z = position.getZ(i);
        position.setZ(i,z * (1-.24*t) - t*t*2.2);
        n.fromBufferAttribute(normal,i);
        n.z /= 1-.24*t;
        n.y += n.z*(.24*z + 4.4*t)/12;
        n.normalize();
        normal.setXYZ(i,n.x,n.y,n.z);
      }
      lug.scale.set(x,y,1);
    }
    box(root,satin,20.9,5.6,4.5,.65,0,18.44*y,-.46);
    box(root,accent,7.8,4.6,4.7,.48,0,18.96*y,-.33);
    const guard = box(root,polished,4.55,2.68,5,.82,19.36,4.68*y,-.74);
    guard.rotation.z = -y*.24;
  }
  const openBracelet = bracelet(root,satin,polished,accent,dark);
  openBracelet(0);

  const crown = new T.Group();
  root.add(crown);
  crown.position.set(20.2,0,-.8);
  crown.rotation.y = Math.PI/2;
  disc(crown,dark,2.68,1,0);
  turned(crown,polished,[[0,.24],[3.15,.24],[3.35,.6],[3.35,2.32],[2.9,2.75],[0,2.75]]);
  teeth(crown,polished,3.32,32,.34,1.76,1.44);
  const stamp = print(5,256,c => { c.fillStyle='#252b30'; monogram(c,3.6); });
  part(crown,new T.CircleGeometry(2.5,48),ink(stamp),0,0,2.76);

  // Screw back with a brushed circular medallion and a separate engraved edition.
  turned(root,polished,[[0,-6.6],[13.1,-6.6],[15.2,-6],[16.1,-5.2],[17,-4.46],[0,-4.46]]);
  teeth(root,satin,15.7,112,.48,.85,-5.38);
  const medallion = satin.clone();
  medallion.metalness = .56;
  disc(root,medallion,13,.16,-6.61);
  const engraving = ink(backPrint(1));
  part(root,new T.CircleGeometry(13,128),engraving,0,0,-6.72).rotation.y = Math.PI;

  // Under the moving bezel, a slim gasket and a fixed polished chapter ring.
  disc(root,dark,19.8,.38,2.22);
  turned(root,polished,[[14.5,2.32],[15.4,2.32],[15.4,5.93],[15.13,6.03],[14.5,3.05]]);
  const bezel = new T.Group();
  root.add(bezel);
  turned(bezel,polished,[[15.48,2.4],[19.82,2.4],[20.22,2.72],[20.22,4.69],[19.85,5.08],[15.48,5.08]]);
  teeth(bezel,polished,20.19,120,.67,1.85,3.71);
  turned(bezel,ceramic,[[15.51,4.97],[19.63,4.97],[19.63,5.28],[19.36,5.49],[15.83,5.49],[15.51,5.73]]);
  // UVs on a disc keep the lettering at a constant width. Only ink is opaque.
  const scale = ink(bezelPrint());
  part(bezel,new T.CircleGeometry(20,192),scale,0,0,5.52);
  disc(bezel,polished,.91,.34,5.72,0,17.9);
  disc(bezel,lume,.65,.14,5.94,0,17.9);

  const face = new T.MeshBasicMaterial({map:dialPrint(),toneMapped:false});
  part(root,new T.CircleGeometry(15,160),face,0,0,3.05);
  for (let i = 0; i < 12; i++) {
    if (i === 3) continue;
    const marker = new T.Group();
    root.add(marker);
    marker.rotation.z = -i*tau/12;
    if (i === 0) {
      polygon(marker,polished,[[-2.18,13.04],[2.18,13.04],[0,9.48]],3.1,.32,.09);
      polygon(marker,lume,[[-1.78,12.84],[1.78,12.84],[0,9.9]],3.49,.06,.02);
    } else if (i % 3 === 0) {
      box(marker,polished,1.84,3.6,.42,.12,0,11.44,3.29);
      box(marker,lume,1.37,3.13,.1,.04,0,11.44,3.54);
    } else {
      disc(marker,polished,1.41,.41,3.28,0,11.72);
      disc(marker,lume,1.14,.1,3.53,0,11.72);
    }
  }

  // Simulate magnification with one enlarged date directly under the sapphire cap.
  const calendar = new T.MeshBasicMaterial({toneMapped:false});
  const crystal = disc(root,glass,15.16,.56,6.35);
  crystal.renderOrder = 1;
  const edge = new T.MeshStandardMaterial({color:0xc3daed, transparent:true, opacity:.39, metalness:.7, roughness:.13});
  part(root,new T.TorusGeometry(15.09,.15,12,160),edge,0,0,6.56);
  const cap = glass.clone();
  cap.opacity = .24;
  cap.metalness = .5;
  const lens = box(root,cap,5.9,4.49,1.52,.75,10.78,0,7.34);
  lens.renderOrder = 3;
  box(root,polished,5.25,3.78,.54,.25,10.78,0,6.92);
  part(root,new T.PlaneGeometry(4.87,3.42),calendar,10.78,0,7.21);

  const hour = new T.Group(), minute = new T.Group(), seconds = new T.Group();
  root.add(hour,minute,seconds);
  // Faceted sword hands. The hour hand has a luminous diamond at its tip.
  polygon(hour,polished,[[-.59,-.37],[.59,-.37],[.77,4.9],[1.66,6.57],[0,9.5],[-1.66,6.57],[-.77,4.9]],3.92,.14,.08);
  polygon(hour,lume,[[0,8.9],[1.3,6.57],[0,4.92],[-1.3,6.57]],4.15,.03,.015);
  box(hour,lume,.9,3.2,.07,.025,0,2.95,4.18);
  polygon(minute,polished,[[-.6,-.37],[.6,-.37],[.72,11.27],[0,13.64],[-.72,11.27]],4.42,.15,.07);
  polygon(minute,lume,[[-.42,1.4],[.42,1.4],[.46,11.24],[0,12.81],[-.46,11.24]],4.66,.035,.01);
  box(seconds,polished,.22,18.56,.14,.05,0,4.61,5.05);
  disc(seconds,polished,.9,.17,5.06,0,9.28);
  disc(seconds,lume,.68,.06,5.19,0,9.28);
  disc(seconds,polished,.54,.17,5.07,0,-4.1);
  disc(root,polished,.84,1.52,4.68);
  disc(root,enamel,.35,.08,5.47);

  // Soft light spilling from the phosphor onto the dial after dark.
  const halo = new T.MeshBasicMaterial({
    transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    map:print(8,128,c => {
      const fade = c.createRadialGradient(0,0,0,0,0,4);
      fade.addColorStop(0,'rgba(0,198,255,.42)');
      fade.addColorStop(.42,'rgba(0,152,213,.22)');
      fade.addColorStop(1,'rgba(0,92,180,0)');
      c.fillStyle = fade;
      c.fillRect(-4,-4,8,8);
    }),
  });
  for (let i = 0; i < 12; i++) {
    if (i === 3) continue;
    const a = i*tau/12;
    part(root,new T.PlaneGeometry(8,8),halo,11.65*Math.sin(a),11.65*Math.cos(a),3.08);
  }
  let lastDay = 0;
  function setTime(time: Date) {
    const s = time.getSeconds()+time.getMilliseconds()/1000;
    const m = time.getMinutes()+s/60;
    hour.rotation.z = -(time.getHours()%12+m/60)*tau/12;
    minute.rotation.z = -m*tau/60;
    seconds.rotation.z = -s*tau/60;
    if (lastDay === time.getDate()) return;
    lastDay = time.getDate();
    calendar.map?.dispose();
    calendar.map = print(4.9,256,c => {
      c.fillStyle='#fbfaf3';
      c.fillRect(-2.5,-2.5,5,5);
      c.fillStyle='#07090b';
      c.font='bold 3.18px Arial';
      c.fillText(String(lastDay),0,.18);
    });
    calendar.needsUpdate = true;
  }
  setTime(new Date());
  return {
    root, bezel, setTime, openBracelet,
    setEdition(n: number) {
      engraving.map?.dispose();
      engraving.map = backPrint(n);
    },
    setNight(on: boolean) {
      lume.emissive.set(on ? 0x09cbff : 0xe8ffe9);
      lume.emissiveIntensity = on ? 1.1 : .6;
      halo.visible = on;
      scale.color.setScalar(on ? .045 : 1);
      face.color.setScalar(on ? .08 : 1);
      calendar.color.setScalar(on ? .06 : 1);
    },
  };
}
