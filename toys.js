// Room 205's plush toys: the parts of the set toys205 that carry a second pose (work/toys/make_room205.py works both out). As the player
// finds the room they sit with their backs turned; later they are a size bigger and look at the door. The clown with the key card is not
// one of them: it looks at the door from the start and never changes. Each pose has its own shade, on the toys and on what they sit on.
import * as THREE from 'three';

export function createToys(party, room, open) {   // open: the room's two pictures of how open each spot is, with the toys in the first pose and in the second
  const toys = [], shaded = [], under = new Set();
  party.traverse(o => {
    const t = o.userData.turned, {color, _turned} = o.geometry?.attributes ?? {};   // t: [x, y, z, the turn from the first pose as a quaternion, size]
    if (t) toys.push({o, first: o.matrix.clone(), then: new THREE.Matrix4().compose(new THREE.Vector3(...t), new THREE.Quaternion(...t.slice(3, 7)), new THREE.Vector3().setScalar(t[7]))});
    if (_turned) {
      const then = color.clone(); for (let i = 0; i < then.count; i++) {const v = _turned.getX(i); then.setXYZ(i, v, v, v);}
      o.geometry.deleteAttribute('_turned'); shaded.push({o, first: color, then});
    }
  });
  room.traverse(o => {for (const m of [o.material ?? []].flat()) if (m.aoMap === open[0]) under.add(m);});
  return {
    turn(on) {
      for (const {o, first, then} of toys) {o.matrix.copy(on ? then : first); o.updateMatrixWorld(true);}
      for (const {o, first, then} of shaded) o.geometry.setAttribute('color', on ? then : first);
      for (const m of under) m.aoMap = open[+on];
    },
    balls: () => toys.map(({o}) => {o.geometry.boundingSphere ?? o.geometry.computeBoundingSphere(); return o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld);}),   // where they are, for the question whether any is in the picture
  };
}
