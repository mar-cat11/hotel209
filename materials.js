// The building's surfaces, by the names work/build_floor.py gives them: pictures, baked light (textures/lm_*), how open each
// spot is (textures/ao_*), wear and grime.
import * as THREE from 'three';
import {loadTexture} from './loaders.js';

const DEFS = {
  Floor:    { map: ['floor_planks', 1.92, 1.8], albedo: [.47, .39, .31], rough: .38, env: .7, wear: .06 },
  Carpet:   { map: ['carpet', 1.1, 1.1], albedo: [.085, .085, .09], rough: .95, wear: .09, kind: 1 },
  CarpetX:  { map: ['carpet', 1.1, 1.1], albedo: [.085, .085, .09], rough: .95, wear: .09, kind: 1, rot: true },
  Wall:     { map: ['plaster_soft', 2.2, 2.2], albedo: [.80, .80, .78], rough: .85, wear: .05 },
  Ceiling:  { map: ['plaster_soft', 2.2, 2.2], albedo: [.62, .63, .62], rough: .9, wear: .04 },
  Fabric:   { map: ['wall_fabric', .7, .7], albedo: [.047, .046, .042], rough: .9, wear: .06 },
  Wood:     { map: ['veneer', 1.1, 1.1], albedo: [.17, .11, .07], rough: .45, env: .4, wear: .06 },
  Door:     { map: ['veneer', 1.1, 1.1], albedo: [.073, .0245, .0066], rough: .5, env: .3, wear: .07 },
  PanelWood:{ map: ['wall_panels', 1.2, 1.2], albedo: [.12, .095, .075], rough: .5, env: .3, wear: .05 },
  Stone:    { map: ['bath_tiles', 1.2, 1.2], albedo: [.30, .28, .25], rough: .4, env: .5, wear: .05 },
  StoneFloor: {map: ['stone_grey', 1, 1], albedo: [.5,.5,.5], rough: .9, wear: .08},
  StoneWall:{ map: ['bath_tiles', 1.8, 1.8], albedo: [.36, .35, .33], rough: .55, wear: .04 },
  HallTile: { map: ['hall_tile', 1.2, 1.2], albedo: [.34, .34, .33], rough: .28, env: .6, wear: .05 },
  Marble:   { map: ['marble', 1.8, 1.8], albedo: [.8, .8, .78], rough: .18, env: .6, wear: .04, gloss: .2 },
  Granite:  { map: ['sparkle', 1.0, 1.0], albedo: [.025, .025, .028], rough: .12, env: .9, wear: .03, gloss: .3 },
  Leather:  { map: ['leather', .8, .8], albedo: [.03, .03, .033], rough: .5, env: .3, wear: .05 },
  ChairLeather: { map: ['leather', .8, .8], albedo: [.115, .066, .042], rough: .5, env: .3, wear: .05 },
  Linen:    { map: ['linen', .35, .35], albedo: [.82, .83, .82], rough: .92, wear: .02, double: true },
  White:    { albedo: [.8, .8, .8], rough: .7, wear: .05 },
  Black:    { albedo: [.012, .012, .014], rough: .45, env: .5, wear: .05 },
  Trim:     { albedo: [.012, .012, .014], rough: .4, env: .5, wear: .05 },
  Plate:    { albedo: [.01, .01, .01], rough: .4, wear: 0 },
  DoorBronze: { albedo: [.12, .075, .035], rough: .72, env: .18, wear: .12 },
  DoorSteel: { albedo: [.065, .075, .08], rough: .75, env: .15, wear: .12 },
  Chrome:   { albedo: [.80, .81, .83], rough: .12, env: 1.3, metal: 1, gloss: .9 },
  Steel:    { albedo: [.30, .33, .38], rough: .35, env: .5, wear: .12, gloss: .3 },
  Brass:    { albedo: [.5, .36, .17], rough: .3, env: 1, wear: .08 },
  Porcelain:{ albedo: [.85, .86, .85], rough: .12, env: .6, wear: .03, gloss: .35 },
  TV:       { albedo: [.004, .005, .006], rough: .12, env: 1.0, wear: .03, gloss: .5 },
  Bathwater:{ albedo: [.06, .09, .095], rough: .05, env: 1.0, wear: 0 },
  Gravel:   { albedo: [.10, .10, .10], rough: .95, wear: .1 },
  DarkGlass:{ albedo: [.01, .015, .025], rough: .08, env: 1.0, wear: 0 },
  Plant:    { albedo: [.02, .06, .02], rough: .9, wear: 0 },
  CourtDrape: { map: ['linen', .3, .3], albedo: [.24, .18, .12], rough: .98, double: true },
  CourtSheer: { map: ['linen', .24, .24], albedo: [.78, .74, .65], rough: 1, double: true, opacity: .76 },
  CourtSoil: { albedo: [.035, .024, .013], rough: 1, wear: .12 },
  CourtSoffit: { map: ['plaster_soft', 2.2, 2.2], albedo: [.58, .55, .49], rough: .9, wear: .02 },
  CourtFrame: { albedo: [.025, .028, .027], rough: .38, env: .3 },
  CourtRecess: { albedo: [.008, .008, .008], rough: 1 },
  CourtGlass: { albedo: [.08, .10, .11], rough: .12, env: .7, opacity: .12, double: true },
};
const EMISSIVE = { LED: [2.4, 1.75, 1.05], Lamp: [2.6, 1.9, 1.1], Exit: [0.25, 1.9, 0.5] };
const PLANTS = { PachiraBark: ['pachira_bark', 0.48], PachiraLeaf: ['pachira_leaf', 0.66], CalatheaLeaf: ['calathea_leaf', 0.66] };

// Adds to a material's shader: varyings, the line that fills them, the line that changes the surface's colour with them.
function extend(sh, varyings, fill, paint, functions = '') {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + varyings)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + fill);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + varyings + '\n' + functions)
    .replace('#include <map_fragment>', '#include <map_fragment>\n' + paint);
}
// shared wear / grime layer (one function injected into every lit material)
const WEAR_FN = /* glsl */`
float wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(wh(i), wh(i+vec2(1,0)), f.x), mix(wh(i+vec2(0,1)), wh(i+vec2(1,1)), f.x), f.y); }
vec3 wearFn(vec3 c, vec3 p, vec3 n, float s, int kind){
  float g = wn(p.xz*2.7 + p.y*1.9)*0.6 + wn(p.xz*9.1 - p.y*5.3)*0.4;
  c *= 1.0 + s*0.9*(g-0.5);
  float vert = 1.0 - smoothstep(0.35, 0.7, abs(n.y));
  float low = (1.0 - smoothstep(0.0, 0.11, p.y)) * vert;
  c *= 1.0 - s*3.0*low*(0.35 + 0.65*wn(vec2(p.x+p.z, p.y*9.0)*vec2(3.,1.)));      // scuffs at the wall base
  float top = smoothstep(0.8, 1.0, n.y) * step(0.3, p.y);
  c = mix(c, vec3(dot(c, vec3(.33))) + 0.05, clamp(s*1.6*top*wn(p.xz*6.0), 0., .5));   // dust on upward faces
  c *= 1.0 - s*1.2*vert*smoothstep(0.55, 0.9, wn(vec2((p.x+p.z)*5., p.y*0.35)))*(0.4 + 0.6*clamp(p.y/2.6, 0., 1.));
  if (kind == 1) {   // carpet traffic wear along the corridor centre lines
    float d1 = (p.z > 7.6 && p.z < 31.0) ? abs(p.x - 7.1) : 9.0;
    float d2 = (p.x > 8.0 && p.z < 9.7) ? abs(p.z - 8.6) : 9.0;
    float d3 = (p.x > 8.0 && p.z > 28.1) ? abs(p.z - 29.6) : 9.0;
    float d = min(d1, min(d2, d3));
    float tr = exp(-d*d/0.25);
    c = mix(c, c*1.5 + 0.012, tr*0.5*wn(p.xz*vec2(1.5, 15.) + vec2(0., p.x*3.)));
  }
  return c;
}`;
function addWear(m, strength, kind) {
  if (!strength) return;
  m.onBeforeCompile = sh => extend(sh, 'varying vec3 vWP; varying vec3 vWN;',
    'vWP = (modelMatrix * vec4(position, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * normal);',
    `diffuseColor.rgb = wearFn(diffuseColor.rgb, vWP, normalize(vWN), ${strength.toFixed(3)}, ${kind});`, WEAR_FN);
  m.customProgramCacheKey = () => `wear${strength}_${kind}`;
}
// Tiling pictures follow the building's metres, whatever the mesh.
export function addTileUV(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    if (ny >= nx && ny >= nz) { uv[2 * i] = x; uv[2 * i + 1] = z; }
    else if (nx >= nz) { uv[2 * i] = z; uv[2 * i + 1] = y; }
    else { uv[2 * i] = x; uv[2 * i + 1] = y; }
  }
  geo.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
}

// averages: the mean colour of each picture, so that `albedo` above is what is seen. tint: the building's white balance.
export function createMaterials(renderer, world, averages, tint) {
  const made = new Map(), tiles = new Map(), lights = new Map(), opens = new Map();
  const mirrors = new Map();   // chunk -> its materials that mirror their surroundings

  // A tiling picture, w by h metres.
  function tile(name, w, h, turned = false) {
    const key = [name, w, h, turned].join();
    if (tiles.has(key)) return tiles.get(key);
    const t = loadTexture(`textures/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1 / w, 1 / h); t.channel = 1;
    if (turned) { t.center.set(.5, .5); t.rotation = Math.PI / 2; }
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    tiles.set(key, t); return t;
  }
  // The baked light of a group of meshes (corr, court, r201 ...).
  function light(group) {
    if (lights.has(group)) return lights.get(group);
    const t = loadTexture(`textures/lm_${group}.jpg`);
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.channel = 0; t.anisotropy = 4;
    lights.set(group, t); return t;
  }
  // How open each spot is, in the same layout as the light. Only the flashlight uses it (flashlight.js): aoMapIntensity stays 0.
  function open(group) {
    if (!/^(corr|r\d+(_turned)?)$/.test(group)) return null;   // not baked for the courtyard, glass and lamps
    if (!opens.has(group)) {
      const t = loadTexture(`textures/ao_${group}.jpg`, {gray: true});
      t.flipY = false; t.channel = 0; t.anisotropy = 4; opens.set(group, t);
    }
    return opens.get(group);
  }
  const lit = group => ({lightMap: /^(e\d+|gl|tree)$/.test(group) ? null : light(group),
    lightMapIntensity: world.lightMapIntensity * (group === 'r207' ? .25 : 1), aoMap: open(group), aoMapIntensity: 0});

  // CC0 Poly Haven plants (real leaf-shaped geometry): unlit-by-lightmap, warm uplight falloff with height instead.
  function plant(name) {
    const [file, gain] = PLANTS[name], t = loadTexture(`textures/${file}.jpg`);
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    const m = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide });
    m.onBeforeCompile = sh => extend(sh, 'varying float vWy;', 'vWy = (modelMatrix * vec4(position, 1.)).y;',
      `diffuseColor.rgb *= vec3(1.0, .84, .62) * ${gain.toFixed(3)} * (.30 + .70 * mix(1.0, .25, smoothstep(.1, 2.2, vWy)));`);
    m.customProgramCacheKey = () => 'plant' + gain;
    return m;
  }
  // Room 205's prints and party things.
  function circus(name, group) {
    const photo = world.room205.posters.find(p => p.name === name), color = world.room205.palette[name.slice(6)] ?? [.8, .7, .5];
    const m = new THREE.MeshStandardMaterial({color: new THREE.Color(...color), roughness: .88, side: THREE.DoubleSide, ...lit(group)});
    if (!photo) { addWear(m, .07, 0); return m; }
    // The atlas is shared by all prints; each print maps its own world-space bounds.
    const atlas = m.map = loadTexture('textures/r205_photos.jpg'); m.color.setRGB(1, 1, 1);
    atlas.colorSpace = THREE.SRGBColorSpace; atlas.channel = 1; atlas.repeat.set(-1 / (photo.w * 4), 1 / (photo.h * 3));
    atlas.offset.set((photo.index % 4 + 1) / 4 + photo.zmin / (photo.w * 4), (2 - Math.floor(photo.index / 4)) / 3 - photo.ymin / (photo.h * 3));
    return m;
  }
  function lamp(name, group) {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(...EMISSIVE[name]) });
    // A bedside lamp's shade (0.98 to 1.24 m up): the bulb glows through its middle, the rims stay dimmer.
    if (name === 'Lamp' && group[0] === 'e') m.onBeforeCompile = sh => extend(sh, 'varying float vShade;',
      'vShade = (modelMatrix * vec4(position, 1.)).y;',
      'float shadeAt = (vShade - 1.09) / .15; diffuseColor.rgb *= mix(vec3(.30, .24, .17), vec3(1.1), exp(-shadeAt * shadeAt * 1.6));');
    return m;
  }
  function surface(name, group, chunk) {
    const d = DEFS[name] ?? { albedo: [.5, .5, .5], rough: .7, wear: 0 };
    const m = new THREE.MeshStandardMaterial({ roughness: d.rough, metalness: d.metal ?? 0, side: d.double ? THREE.DoubleSide : THREE.FrontSide });
    if (d.opacity) { m.transparent = true; m.opacity = d.opacity; m.depthWrite = name === 'CourtSheer'; m.forceSinglePass = true; }   // a sheer hides its own far folds: drawn over the near ones they show as dark specks
    // Sheer cloth: the more edge-on a fold, the more threads one looks through.
    if (name === 'CourtSheer') m.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        diffuseColor.a = 1. - pow(1. - diffuseColor.a, 1. / max(.2, abs(dot(normal, normalize(vViewPosition)))));`);
    };
    let color = d.albedo;
    if (d.map) {
      const [picture, w, h] = d.map, mean = averages[picture] ?? [.5, .5, .5]; m.map = tile(picture, w, h, !!d.rot);
      color = color.map((v, i) => Math.min(4, v / Math.max(mean[i], 1e-3)));
    }
    if (d.metal) m.color.setRGB(...d.albedo);
    else { m.color.setRGB(...color.map((v, i) => v * tint[i])); Object.assign(m, lit(group)); }
    m.envMapIntensity = d.env ?? 0; m.userData.gloss = d.gloss;   // glints in the flashlight (flashlight.js)
    if (d.env) { if (!mirrors.has(chunk)) mirrors.set(chunk, []); mirrors.get(chunk).push(m); }
    addWear(m, d.wear ?? 0, d.kind ?? 0);
    return m;
  }

  // One material for each name in each group of meshes.
  function material(name, group, chunk) {
    const key = name + '|' + group;
    if (made.has(key)) return made.get(key);
    const m = name === 'Room205LED' || name === 'Room205Lamp' ? new THREE.MeshBasicMaterial({color: new THREE.Color(.018, .013, .008)})
      : PLANTS[name] ? plant(name) : name.startsWith('Circus') ? circus(name, group) : EMISSIVE[name] ? lamp(name, group) : surface(name, group, chunk);
    m.name = name;
    // Baked corridor materials also contain the two lift cabins. Their steel and
    // pale surfaces need a weaker flashlight response inside those recesses.
    m.userData.liftCabinSurfaces = group === 'corr';
    made.set(key, m); return m;
  }
  // The rooms' own doors: veneer like the closed ones, which are part of the building.
  function doorLeaf() {
    const m = new THREE.MeshStandardMaterial({map: tile('veneer', 1, 1).clone(), roughness: DEFS.Door.rough}), mean = averages.veneer;
    m.map.channel = 0; m.map.repeat.set(1, 1);
    m.color.setRGB(...DEFS.Door.albedo.map((v, i) => v / mean[i] * tint[i])); addWear(m, DEFS.Door.wear, 0);
    // The corridor's lamps are so orange that brown wood turns red: a little of its own colour shows whatever the light, which also tells these doors from the closed ones.
    m.emissive.setRGB(...[.010, .0062, .0021].map((v, i) => v / mean[i])); m.emissiveMap = m.map;
    return m;
  }
  return {material, light, open, doorLeaf, mirrors};
}
