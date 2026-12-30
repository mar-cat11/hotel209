// Corridor doors: a projecting number sign for every room, and planks nailed across the rooms that cannot be entered.
// Only rooms in use have a lit sign (their door light and foot light are the baked ones), so the rest read as closed
// from down the corridor. Everything is one merged mesh with one atlas (scripts/make_door_signs.py): a single draw call.
// As in corridordecor.js, the self-lit share goes out with the blackout and the flashlight lights the true colours.
import * as THREE from 'three';
import {loadTexture} from './loaders.js';

const ATLAS = [1280, 1024], WHITE = [330, 540, 100, 70];
const numberCell = n => [(n - 201) % 5 * 256, Math.floor((n - 201) / 5) * 128, 256, 128], plankCell = i => [0, 640 + i % 3 * 128, 1024, 128];
const SIGN = {w: .30, h: .15, y: 1.92, gap: .02};          // metres; the inner edge stands `gap` off the wall plate
const PLANK = {w: 1.055, h: .138, d: .022, out: .111, y: [1.70, 1.24, .74]};   // nailed to the front of the door frame
const LIT = [2.2, 1.9, 1.4], UNLIT = [.07, .07, .065], METAL = [.10, .09, .07], DARK = [.012, .012, .012], PLANK_LIGHT = [.060, .039, .025];
const UP = new THREE.Vector3(0, 1, 0);

export function createDoorProps(scene, world) {
  const pos = [], nor = [], uv = [], col = [], glow = [];
  // A rectangle centred at c, spanned by right/up unit vectors; its front faces right x up.
  const quad = (c, right, up, w, h, cell, light, tint = 1) => {
    const n = right.clone().cross(up), [x, y, cw, ch] = cell;
    const corner = (a, b) => c.clone().addScaledVector(right, a * w / 2).addScaledVector(up, b * h / 2);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      pos.push(...corner(a, b)); nor.push(...n); col.push(tint, tint, tint); glow.push(...light);
      uv.push((x + (a + 1) / 2 * cw) / ATLAS[0], 1 - (y + (1 - b) / 2 * ch) / ATLAS[1]);
    }
  };
  // The corridor is lit from the ceiling: tops are brighter than undersides.
  const box = (c, ax, ay, az, sx, sy, sz, light, tint, cell = WHITE) => {
    for (const [u, v, n, su, sv, sn] of [[ax, ay, az, sx, sy, sz], [az, ay, ax, sz, sy, sx], [ax, az, ay, sx, sz, sy]])
      for (const k of [1, -1]) {
        const right = u.clone(), up = v.clone();
        if (right.clone().cross(up).dot(n) * k < 0) right.negate();
        quad(c.clone().addScaledVector(n, k * sn / 2), right, up, su, sv, cell, light.map(l => l * (1 + .5 * k * n.y)), tint);
      }
  };
  const usable = new Set(world.doors.map(d => String(world.labels[d.room]))), facing = {};
  for (const s of world.signs) {
    const number = /^room_(\d+)$/.exec(s.png)?.[1]; if (!number) continue;
    const out = facing[number] = new THREE.Vector3(s.nx, 0, s.ny), along = UP.clone().cross(out), lit = usable.has(number);
    const wall = new THREE.Vector3(s.x, SIGN.y, s.y), centre = wall.clone().addScaledVector(out, SIGN.gap + SIGN.w / 2);
    box(centre, out, UP, along, SIGN.w + .016, SIGN.h + .016, .018, lit ? METAL : DARK, .16);
    for (const k of [1, -1]) {
      const face = along.clone().multiplyScalar(k);
      quad(centre.clone().addScaledVector(face, .0098), UP.clone().cross(face), UP, SIGN.w, SIGN.h, numberCell(+number), lit ? LIT : UNLIT);
    }
    box(wall.clone().addScaledVector(out, -.012), out, UP, along, .07, .022, .014, METAL, .2);   // arm into the wall
  }
  for (const o of world.obstacles) {
    const room = /^door(\d+)$/.exec(o.n)?.[1]; if (!room) continue;   // solid doors: the rooms without a door of their own
    const out = facing[world.labels[room]], right = UP.clone().cross(out);
    const random = k => {const v = Math.sin(room * 12.9898 + k * 78.233) * 43758.5453; return (v - Math.floor(v)) * 2 - 1;};
    PLANK.y.forEach((y, i) => {
      const tilt = (i % 2 ? -1 : 1) * Math.sign(random(0)) * (.05 + .035 * random(i + 1));
      const u = right.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(UP, Math.sin(tilt));
      const c = new THREE.Vector3((o.min[0] + o.max[0]) / 2, y + .05 * random(i + 4), (o.min[1] + o.max[1]) / 2).addScaledVector(out, PLANK.out);
      box(c, u, out.clone().cross(u), out, PLANK.w, PLANK.h, PLANK.d, PLANK_LIGHT.map(l => l * (1 + .15 * random(i + 7))), 1, plankCell(+room + i));
    });
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['doorGlow', glow, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  const map = loadTexture('textures/door_signs.jpg'); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const material = new THREE.MeshLambertMaterial({map, vertexColors: true}); material.name = 'DoorSigns';
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec3 doorGlow; varying vec3 vDoorGlow;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDoorGlow = doorGlow;');
    shader.fragmentShader = 'varying vec3 vDoorGlow;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vDoorGlow;');
  };
  material.customProgramCacheKey = () => 'doorSigns';
  const mesh = new THREE.Mesh(g, material); mesh.name = 'doorSigns'; mesh.frustumCulled = false; scene.add(mesh);
  return mesh;
}
