// What shiny things reflect: their surroundings, drawn beforehand (work/bake_env.mjs) in the layout three.js reads for blurred
// reflections. Ordinary pictures: when a phone drops the graphics memory of an app in the background, three.js fills them
// again like all others; anything drawn at the start would stay black.
import * as THREE from 'three';
import {loadTexture} from './loaders.js';

export const BRIGHTEST = 4;   // the light that white stands for in the pictures of the corridors and rooms; 1 in the hall's
const made = new Map();
export function reflections(place) {
  if (made.has(place)) return made.get(place);
  const t = loadTexture(`textures/env_${place}.png`); t.mapping = THREE.CubeUVReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; made.set(place, t); return t;
}
