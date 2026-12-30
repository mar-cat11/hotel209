// The lift hall's light, as one tiny picture that everything shiny reflects: doors, keys, cards, medals, boxes.
import * as THREE from 'three';

let shared;
export function hallEnv(renderer) {
  if (shared) return shared;
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 256; c.height = 128;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  for (const [at, color] of [[0, '#fff4e0'], [.35, '#a89478'], [.46, '#8c7660'], [.55, '#4a3c30'], [1, '#2a241e']]) grad.addColorStop(at, color);
  g.fillStyle = grad; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#ffe2b0'; g.fillRect(0, 10, 256, 7);              // ceiling cove strip
  g.fillStyle = 'rgba(255,225,170,.8)'; g.fillRect(150, 40, 40, 30); // soft light patch (door-side glow)
  const picture = new THREE.CanvasTexture(c); picture.anisotropy = 4; picture.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer);
  shared = pm.fromEquirectangular(picture).texture; pm.dispose();
  return shared;
}
