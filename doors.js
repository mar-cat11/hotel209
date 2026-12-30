// Everything that opens: the guest rooms' doors, their bathrooms' sliding glass, the emergency exits and the two lifts.
// Each is in `list` as {kind, hit, center, open, t, dir}: t runs from 0 (shut) to 1 (open), dir is the way it is moving.
// `obstacles` holds the box each of them puts in the player's way (collision.js).
import * as THREE from 'three';

const ease = t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
const NOTHING = { min: [0, 0], max: [0, 0] };
function hitBox(w, h, d) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false })); }
// Which way (+ or - along its own x) the room lies, seen from a shut leaf that reaches along +z from its hinge.
export const leafSide = d => Math.sign(d.inward[0] * (d.other[1] - d.hinge[1]) - d.inward[1] * (d.other[0] - d.hinge[0]));

export function createDoors({scene, camera, playerRadius, sound}) {
  const list = [], obstacles = new Map();
  // seconds: how long it takes from shut to open. place(k): puts the leaf there, k being t eased.
  function add(door, seconds, place) {
    const o = Object.assign(door, { open: false, t: 0, dir: 0 }), apply = () => place(ease(o.t));
    o.update = dt => {
      if (!o.dir) return;
      o.t = Math.min(1, Math.max(0, o.t + o.dir * dt / seconds)); if (o.t === 0 || o.t === 1) o.dir = 0;
      apply();
    };
    o.restore = saved => { Object.assign(o, saved); apply(); };
    apply(); list.push(o); return o;
  }
  const wide = k => k >= .5;   // from half way on, the open box counts
  function swing(o) { o.open = !o.open; o.dir = o.open ? 1 : -1; sound(); }
  const clearOf = (box, margin = .06) => {
    const r = playerRadius + margin, p = camera.position;
    return !(p.x > box.min[0] - r && p.x < box.max[0] + r && p.z > box.min[1] - r && p.z < box.max[1] + r);
  };

  // A hinged door. swing() moves it; toggle() is what a tap does, and may ask the game first (viewer.js).
  function hinged(d) {
    const dx = d.other[0] - d.hinge[0], dz = d.other[1] - d.hinge[1], length = Math.hypot(dx, dz), shut = Math.atan2(dx, dz);
    let turn = Math.atan2(d.inward[0], d.inward[1]) - shut; while (turn > Math.PI) turn -= 2 * Math.PI; while (turn < -Math.PI) turn += 2 * Math.PI;
    const g = new THREE.Group(), hit = hitBox(.45, d.height, length); g.position.set(d.hinge[0], 0, d.hinge[1]);
    hit.position.set(0, d.height / 2, length / 2); g.add(d.leaf, hit); scene.add(g);
    const o = add({ room: d.room, name: d.name, kind: 'door', hit, center: [(d.hinge[0] + d.other[0]) / 2, (d.hinge[1] + d.other[1]) / 2] }, .9, k => {
      g.rotation.y = shut + turn * k; obstacles.set('door' + d.room, wide(k) ? d.openBox : d.closedBox);
    });
    o.toggle = o.swing = () => { if (!o.dir && !(o.open && !clearOf(d.closedBox))) swing(o); };
    o.box = () => obstacles.get('door' + d.room);
    return o;
  }

  // A sliding glass door; boxes are [x0, z0, x1, z1], shut and open.
  function sliding(room, name, { closed: c, open: o1 }, glass) {
    const w = c[2] - c[0], d = c[3] - c[1], alongX = w > d, g = glass.panel;
    const from = [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2], to = [(o1[0] + o1[2]) / 2, (o1[1] + o1[3]) / 2];
    const hit = hitBox(alongX ? w : .3, 2.16, alongX ? .3 : d); g.add(hit); scene.add(g, glass.track);
    const box = { min: [c[0] - .04, c[1] - .04], max: [c[2] + .04, c[3] + .04] };
    const o = add({ room, name, kind: 'bath', hit, pane: glass.pane, center: from }, .8, k => {
      g.position.x = from[0] + (to[0] - from[0]) * k; g.position.z = from[1] + (to[1] - from[1]) * k;
      obstacles.set('bath' + room, wide(k) ? NOTHING : box);
    });
    o.toggle = () => { if (!o.dir) swing(o); };
    return o;
  }

  // A lift's doors (liftdoors.js), across the hall's wall at z. They stand in the way until they are wide open.
  function lift(id, name, z, { leaves, move }) {
    const hit = hitBox(.16, 2.19, 1.08), box = { min: [4.49, z - .54], max: [4.54, z + .54] }; hit.position.set(4.515, 1.095, z); scene.add(hit);
    const o = add({ id, name, kind: 'lift', leaves, hit, center: [4.515, z] }, 1, k => { move(k); if (k === 1) obstacles.delete(id); else obstacles.set(id, box); });
    o.openDoor = () => { o.open = true; o.dir = 1; };
    o.closeDoor = () => { if (o.t > 0) { o.open = false; o.dir = -1; obstacles.set(id, box); } };
    return o;
  }
  return {
    list, obstacles, hinged, sliding, lift,
    // What a saved game keeps of them, in the order of `list`.
    save: () => list.map(({ open, t, dir }) => ({ open, t, dir })),
    restore(saved) { list.forEach((o, i) => { if (saved?.[i]) o.restore?.(saved[i]); }); },
  };
}
