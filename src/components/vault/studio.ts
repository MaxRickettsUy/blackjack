import * as T from 'three';

// Broad reflected panels for satin finishes, with narrow strip lights to pick
// out the polished bevels. Linear HDR values keep the highlights on the metal.
function environment() {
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

// Both models use millimetres and the same lens, lighting and transparent still export.
export function createStudio(canvas: HTMLCanvasElement, root: T.Group) {
  const renderer = new T.WebGLRenderer({canvas, antialias:true, alpha:true});
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene();
  const env = environment();
  scene.environment = env;
  const key = new T.DirectionalLight(0xfff9ee,1.5);
  key.position.set(-4,6,5);
  scene.add(key, root);
  const camera = new T.PerspectiveCamera(20,1,50,440);
  camera.position.z = 215;
  let width = 1, height = 1;
  let onResize: (() => void) | undefined;
  function resize() {
    const scale = Math.min(devicePixelRatio,2,1680/Math.max(canvas.clientWidth,canvas.clientHeight));
    width = Math.max(1,Math.round(canvas.clientWidth*scale));
    height = Math.max(1,Math.round(canvas.clientHeight*scale));
    renderer.setSize(width,height,false);
  }
  const observer = new ResizeObserver(() => { resize(); onResize?.(); });
  observer.observe(canvas);
  resize();
  return {
    scene, key,
    onResize(callback: () => void) { onResize = callback; },
    render(span: number) {
      camera.aspect = width/height;
      camera.fov = T.MathUtils.radToDeg(2*Math.atan(span / (430*Math.min(1,camera.aspect))));
      camera.updateProjectionMatrix();
      renderer.render(scene,camera);
    },
    photograph(pose: () => void, restore: () => void) {
      try {
        width = height = 1200;
        renderer.setSize(width,height,false);
        pose();
        return canvas.toDataURL('image/png');
      } finally {
        resize();
        restore();
      }
    },
    dispose() {
      observer.disconnect();
      const textures = new Set<T.Texture>();
      const geometries = new Set<T.BufferGeometry>();
      const materials = new Set<T.Material>();
      root.traverse(obj => {
        if (obj instanceof T.Mesh) {
          geometries.add(obj.geometry);
          materials.add(obj.material);
        }
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) {
        for (const value of Object.values(material)) {
          if (value instanceof T.Texture) textures.add(value);
        }
        material.dispose();
      }
      for (const texture of textures) texture.dispose();
      env.dispose();
      renderer.dispose();
    },
  };
}
