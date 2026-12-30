// The guest rooms' veneer doors and the frosted glass doors of their bathrooms: the leaves that move (light on both faces while
// shut: textures/lm_doors.jpg, made by work/doors/bake_doors.py; veneer above, glass below) and the handles, on those and on the doors that stay shut (models/door_lever.glb, made by
// assets/models/make_fittings.py).
import * as THREE from 'three';
import {loadGLTF, loadTexture} from './loaders.js';
import {reflections} from './reflections.js';

const HEIGHT = 2.21, BOTTOM = -.01, THICK = .05, HANDLE = {y: .99, edge: .075}, PEEP = 1.5, GLASS = {bottom: .018, height: 2.182, thick: .012};   // metres; HEIGHT, BOTTOM and GLASS must match bake_doors.py
export async function loadRoomDoors(scene, world, veneer) {
  const {scene: model} = await loadGLTF('models/door_lever.glb'), light = loadTexture('textures/lm_doors.jpg');
  light.colorSpace = THREE.SRGBColorSpace; light.channel = 1; light.generateMipmaps = false; light.minFilter = THREE.LinearFilter;
  const satin = new THREE.MeshStandardMaterial({color: 0x6d655a, metalness: .85, roughness: .42, envMap: reflections('hall'), envMapIntensity: .55}); satin.name = 'DoorSatin'; satin.userData.gloss = .5;
  const dark = new THREE.MeshStandardMaterial({color: 0x050505, roughness: .5, side: THREE.DoubleSide}); dark.name = 'DoorDark';
  const black = new THREE.MeshStandardMaterial({color: 0x16171a, metalness: .3, roughness: .45, envMap: reflections('hall'), envMapIntensity: .5}); black.name = 'DoorBlack'; black.userData.gloss = .35;
  model.traverse(o => {if (o.isMesh) o.material = {Dark: dark, Black: black}[o.material.name] ?? satin;});
  // A handle and a peephole on the face that looks along `out`; the handle reaches along `back` (unit vectors). Doors hung
  // the other way round get a mirror image.
  const hardware = (out, back, edge, middle) => {
    const g = new THREE.Group();
    for (const [name, at, y] of [['Lever', edge, HANDLE.y], ['Peephole', middle, PEEP]]) {
      const o = model.getObjectByName(name).clone(true); o.matrixAutoUpdate = false;
      o.matrix.makeBasis(out, new THREE.Vector3(0, 1, 0), back).setPosition(at.x, y, at.z); g.add(o);
    }
    return g;
  };
  for (const o of world.obstacles) {   // solid doors: one face, towards the corridor. Their handle sits at the end of larger x or z.
    const room = /^door(\d+)$/.exec(o.n)?.[1]; if (!room) continue;
    const sign = world.signs.find(s => s.png === 'room_' + world.labels[room]), out = new THREE.Vector3(sign.nx, 0, sign.ny), alongX = o.max[0] - o.min[0] > o.max[1] - o.min[1];
    const back = new THREE.Vector3(alongX ? -1 : 0, 0, alongX ? 0 : -1), mid = new THREE.Vector3((o.min[0] + o.max[0]) / 2, 0, (o.min[1] + o.max[1]) / 2), half = Math.max(o.max[0] - o.min[0], o.max[1] - o.min[1]) / 2;
    const face = mid.clone().addScaledVector(out, THICK / 2); scene.add(hardware(out, back, face.clone().addScaledVector(back, HANDLE.edge - half), face));
  }
  // The leaf of one opening door: hinge at the origin, reaching along +z; inward: which way (+1 or -1 along x) the room lies.
  const leaf = (index, width, inward) => {
    const g = new THREE.Group(), geo = new THREE.BoxGeometry(THICK, HEIGHT, width + .04), p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv, lm = new Float32Array(p.count * 2), count = world.doors.length * 2;
    geo.translate(0, BOTTOM + HEIGHT / 2, width / 2);
    for (let i = 0; i < p.count; i++) {
      const along = (p.getZ(i) + .02) / (width + .04), up = (p.getY(i) - BOTTOM) / HEIGHT, room = n.getX(i) * inward > .5 ? 1 : 0;
      uv.setXY(i, Math.abs(n.getX(i)) > .5 ? p.getZ(i) / 1.1 : .5 + p.getX(i) / 1.1, p.getY(i) / 1.1);
      lm.set([(index * 2 + room + Math.min(.985, Math.max(.015, along))) / count, (1 + Math.min(.99, Math.max(.01, up))) / 2], i * 2);
    }
    geo.setAttribute('uv1', new THREE.BufferAttribute(lm, 2));
    const m = veneer(); m.lightMap = light; m.lightMapIntensity = world.lightMapIntensity; m.name = 'DoorLeaf'; g.add(new THREE.Mesh(geo, m));
    for (const s of [-1, 1]) g.add(hardware(new THREE.Vector3(s, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(s * THICK / 2, 0, width - HANDLE.edge), new THREE.Vector3(s * THICK / 2, 0, width / 2)));
    return g;
  };
  // A sliding glass door, centred on the origin. bath: its plan boxes [x0, z0, x1, z1], shut and open. The track stays put.
  const milk = new THREE.MeshStandardMaterial({color: 0xc3cecb, roughness: .4, transparent: true, opacity: .94, depthWrite: false, lightMap: light, lightMapIntensity: world.lightMapIntensity}); milk.name = 'BathGlass'; milk.userData.gloss = .25;
  const edge = new THREE.MeshStandardMaterial({color: 0x4d7a6c, roughness: .3, lightMap: light, lightMapIntensity: world.lightMapIntensity}); edge.name = 'BathGlassEdge';
  const glass = (index, room, {closed: c, open: o}) => {
    const alongX = c[2] - c[0] > c[3] - c[1], length = alongX ? c[2] - c[0] : c[3] - c[1], travel = Math.sign(alongX ? o[0] - c[0] : o[1] - c[1]), count = world.doors.length * 2;
    const at = [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2], b = world.rooms[room].bounds, roomSide = Math.sign(alongX ? (b[1] + b[3]) / 2 - at[1] : (b[0] + b[2]) / 2 - at[0]);
    const panel = new THREE.Group(), box = (w, h, d, m, x, y, z, parent) => {const e = new THREE.Mesh(new THREE.BoxGeometry(...(alongX ? [w, h, d] : [d, h, w])), m); e.position.set(alongX ? x : z, y, alongX ? z : x); parent.add(e); return e;};
    const pane = box(length, GLASS.height, GLASS.thick, null, 0, 0, 0, panel), p = pane.geometry.attributes.position, n = pane.geometry.attributes.normal, lm = new Float32Array(p.count * 2);
    pane.material = pane.geometry.groups.map((_, i) => (alongX ? i > 3 : i < 2) ? milk : edge); pane.renderOrder = 5; panel.position.y = GLASS.bottom + GLASS.height / 2;
    for (let i = 0; i < p.count; i++) {
      const s = (alongX ? p.getX(i) : p.getZ(i)) / length + .5, face = (alongX ? n.getZ(i) : n.getX(i)) * roomSide < -.5 ? 1 : 0;
      lm.set([(index * 2 + face + Math.min(.985, Math.max(.015, s))) / count, Math.min(.49, Math.max(.01, (p.getY(i) / GLASS.height + .5) / 2))], i * 2);
    }
    pane.geometry.setAttribute('uv1', new THREE.BufferAttribute(lm, 2));
    for (const k of [-1, 1]) {
      const out = new THREE.Vector3(alongX ? 0 : k, 0, alongX ? k : 0), bar = model.getObjectByName('PullBar').clone(true), end = -travel * (length / 2 - .075); bar.matrixAutoUpdate = false;
      bar.matrix.makeBasis(out, new THREE.Vector3(0, 1, 0), new THREE.Vector3().crossVectors(out, new THREE.Vector3(0, 1, 0))).setPosition((alongX ? end : 0) + out.x * GLASS.thick / 2, -.09, (alongX ? 0 : end) + out.z * GLASS.thick / 2); panel.add(bar);
      box(.045, .05, .018, black, k * (length / 2 - .13), GLASS.height / 2 + .012, 0, panel);   // hangers
    }
    const lo = alongX ? Math.min(c[0], o[0]) : Math.min(c[1], o[1]), hi = alongX ? Math.max(c[2], o[2]) : Math.max(c[3], o[3]), track = new THREE.Group();
    track.position.set(at[0], GLASS.bottom + GLASS.height + .045, at[1]); box(hi - lo, .036, .030, black, (lo + hi) / 2 - (alongX ? at[0] : at[1]), 0, 0, track);
    return {panel, track, pane};
  };
  return {leaf, glass};
}
