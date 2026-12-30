// What hangs on the lift hall's wood wall besides the story's own things: the call panels, the brass numerals above the lifts,
// the frame of the evacuation plan and the sheet of welcome. Models: models/door_lever.glb (assets/models/make_fittings.py). The lamp in the call panel's
// window belongs to the game (callLamp in story.json).
import * as THREE from 'three';
import {loadGLTF, loadTexture} from './loaders.js';
import {reflections} from './reflections.js';

const WALL = 4.46, LIFTS = [17.2, 20.9];   // metres
export async function loadHallProps(scene, world) {
  const {scene: model} = await loadGLTF('models/door_lever.glb');
  const metal = (name, color, roughness, gloss) => Object.assign(new THREE.MeshStandardMaterial({color, metalness: .85, roughness, envMap: reflections('hall'), envMapIntensity: .8}), {name, userData: {gloss}});
  const materials = {Satin: metal('HallSteel', 0x9b958c, .42, .5), Brass: metal('HallBrass', 0xe2b468, .34, .7), Dark: new THREE.MeshStandardMaterial({color: 0x070707, roughness: .5}),
    Button: new THREE.MeshStandardMaterial({color: 0xb9b2a4, roughness: .4, envMap: reflections('hall'), envMapIntensity: .55})};
  const place = (name, y, z, scale = 1) => {const o = model.getObjectByName(name).clone(true); o.position.set(WALL, y, z); o.scale.setScalar(scale); o.traverse(m => {if (m.isMesh) m.material = materials[m.material.name];}); scene.add(o);};
  for (const z of LIFTS) {place('CallPanel', 1.157, z + .82); place('Numeral2', 2.462, z, .72);}
  const plan = world.signs.find(s => s.png === 'evacuation'), bar = .014, w = plan.w + bar, h = plan.h + bar;
  for (const [y, z, sy, sz] of [[h / 2, 0, bar, w + bar], [-h / 2, 0, bar, w + bar], [0, w / 2, h - bar, bar], [0, -w / 2, h - bar, bar]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(.012, sy, sz), materials.Satin); m.position.set(WALL + .006, plan.z + y, plan.y + z); scene.add(m);
  }
}

// The sheet of welcome, taped at the top only: the lower half has curled away from the wall, and its shading with it.
export function buildWelcomeSheet() {
  const g = new THREE.Group(), map = loadTexture('textures/lobby_welcome.png'); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const sheet = new THREE.PlaneGeometry(.21, .297, 6, 14), bent = sheet.attributes.position, shade = new Float32Array(bent.count * 3);
  for (let i = 0; i < bent.count; i++) {
    const down = .5 - bent.getY(i) / .297, side = bent.getX(i) / .105, curl = down * down * down;
    bent.setZ(i, .016 * curl * (1 + .35 * side) + .0012 * Math.sin(side * 2.4 + down * 3));
    shade.fill((.93 - .20 * curl * (1 + .3 * side) - .05 * down) * (1 - .02 * side), i * 3, i * 3 + 3);
  }
  sheet.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  g.add(new THREE.Mesh(sheet, new THREE.MeshBasicMaterial({map, vertexColors: true, side: THREE.DoubleSide})));
  const tape = new THREE.MeshBasicMaterial({color: 0xd4bc80, transparent: true, opacity: .72});
  for (const x of [-.074, .074]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(.042, .017), tape); strip.position.set(x, .139, .0006); strip.rotation.z = x < 0 ? -.18 : .14; g.add(strip);
  }
  return g;
}
