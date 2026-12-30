// A set of modelled things with their own pictures and baked light: chunks/NAME.glb (uv = pictures, uv1 = light),
// textures/lm_NAME.jpg and textures/ao_NAME.jpg, all made by work/sets/bake_set.py from work/sets/NAME.json.
// For what the building generator does not make: the lift cabins, the clutter in the exit passage, room 205's party.
import * as THREE from 'three';
import {loadGLTF, loadTexture} from './loaders.js';

// tint: the building's white balance. inLift: the flashlight is weaker inside the cabins. gloss: how much it glints on
// each material, by name (flashlight.js).
export async function loadBakedSet(name, {intensity, tint, inLift = false, gloss = {}}) {
  const picture = (file, color) => {
    const t = loadTexture(`textures/${file}.jpg`, {gray: !color});
    t.flipY = false; t.channel = 1; t.anisotropy = 4; if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const light = picture('lm_' + name, true), open = picture('ao_' + name, false), {scene: root} = await loadGLTF(`chunks/${name}.glb`), done = new Map();
  root.name = name;
  root.traverse(o => {
    if (!o.isMesh) return;
    if (!done.has(o.material)) {
      const m = o.material;
      // Lamps and lit buttons keep their own colour; everything else shows the baked light. The flashlight uses `open`.
      done.set(m, m.emissiveIntensity * Math.max(m.emissive.r, m.emissive.g, m.emissive.b) > 0 && !m.emissiveMap
        ? Object.assign(new THREE.MeshBasicMaterial({color: m.emissive.clone().multiplyScalar(m.emissiveIntensity)}), {name: m.name})
        : Object.assign(m, {lightMap: light, lightMapIntensity: intensity, aoMap: open, aoMapIntensity: 0}));
      m.color.multiply(new THREE.Color(...tint)); Object.assign(done.get(m).userData, {liftCabinSurfaces: inLift, gloss: gloss[m.name]});
      for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = 4;
    }
    o.material = done.get(o.material); o.matrixAutoUpdate = false; o.updateMatrix();
  });
  return root;
}
