// Sliding doors of the two lifts (models/lift_door.glb, made by work/lift/make_lift_door.py). Nothing lights the hall at run
// time, so the leaves carry its baked light (textures/lm_lift.jpg, made by work/lift/bake_lift.py: left half = first lift,
// right half = second) and mirror a blurred hall.
import * as THREE from 'three';
import {loadGLTF, loadTexture} from './loaders.js';
import {reflections} from './reflections.js';

export const SLIDE = .59;   // metres each leaf travels
const X = 4.405, SPAN = 1.17, HEIGHT = 2.35, BOTTOM = -.08;   // metres; must match bake_lift.py
const SHADE = .3;
export async function createLiftDoors(scene, lightMapIntensity) {
  const {scene: model} = await loadGLTF('models/lift_door.glb'), light = loadTexture('textures/lm_lift.jpg');
  light.colorSpace = THREE.SRGBColorSpace; light.flipY = false; light.channel = 1;
  model.traverse(o => {
    if (!o.isMesh) return;
    const m = o.material; m.envMap = reflections('hall'); m.lightMap = light;
    // Brushed steel: cooler than the lamps that light it, or it reads as pale wood.
    if (m.name === 'DoorMetal') {m.metalness = .95; m.roughness = .55; m.color.setRGB(.84, 1, 1.25);}
    // The flashlight lights the bare colour (flashlight.js), so that is kept dark and the hall's own light raised to match.
    m.color.multiplyScalar(SHADE); m.envMapIntensity = 1 / SHADE; m.lightMapIntensity = lightMapIntensity * 1.5 / SHADE;
  });
  let count = 0;
  // One door at z: its two leaves, and move(t): 0 shut .. 1 open.
  return z => {
    const half = count++, leaves = ['panelA', 'panelB'].map(name => model.getObjectByName(name).clone(true));
    for (const leaf of leaves) {
      leaf.position.set(X, 0, z); leaf.name = 'liftSlidingPanel';
      leaf.traverse(o => {
        if (!o.isMesh) return;
        const p = o.geometry.attributes.position, uv = new Float32Array(p.count * 2);
        for (let i = 0; i < p.count; i++) uv.set([((p.getZ(i) + SPAN / 2) / SPAN + half) / 2, 1 - (p.getY(i) - BOTTOM) / HEIGHT], i * 2);
        o.geometry = o.geometry.clone().setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
      });
      scene.add(leaf);
    }
    return {leaves, move: t => leaves.forEach((leaf, i) => {leaf.position.z = z + (i ? 1 : -1) * t * SLIDE;})};
  };
}
