// The painted steel doors of the emergency exits (models/exit_door.glb, made by work/exitdoor/make_exit_door.py), with the
// light that falls on them while they are shut (textures/lm_exit.jpg and ao_exit.jpg, made by work/exitdoor/bake_exit_door.py:
// left half = north door, right half = south, each laid out like the door's own picture).
import * as THREE from 'three';
import {loadGLTF, loadTexture} from './loaders.js';

export async function loadExitDoors(lightMapIntensity) {
  const {scene: model} = await loadGLTF('models/exit_door.glb');
  const [light, open] = ['lm_exit', 'ao_exit'].map(name => {const t = loadTexture(`textures/${name}.jpg`, {gray: name === 'ao_exit'}); t.flipY = false; t.channel = 1; return t;});
  light.colorSpace = THREE.SRGBColorSpace;
  model.traverse(o => {
    if (!o.isMesh) return;
    const steel = o.material.name === 'DoorSteel';
    // Worn paint and dull steel: darker than the picture, with the flashlight glinting on them (flashlight.js).
    o.material.color.setScalar(steel ? .42 : .62); o.material.userData.gloss = steel ? .5 : .09; o.material.map.anisotropy = 4;
    Object.assign(o.material, {metalness: 0, lightMap: light, lightMapIntensity, aoMap: open, aoMapIntensity: 0});
  });
  // The leaf of one door: hinge at the origin, reaching along +z. The model's -x face is the corridor's, so the north door,
  // whose corridor lies on +x, takes a mirrored copy.
  return north => {
    const leaf = model.clone(true);
    leaf.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry = o.geometry.clone(), uv = g.attributes.uv.clone();
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 2 + (north ? 0 : .5));
      g.setAttribute('uv1', uv);
      if (!north) return;
      g.scale(-1, 1, 1); const id = g.index.array; for (let i = 0; i < id.length; i += 3) [id[i], id[i + 1]] = [id[i + 1], id[i]];
    });
    return leaf;
  };
}
