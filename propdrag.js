// Moving small plates over a panel with a finger or the mouse: the medals of the lift's panel, the tiles of the painting.
// All positions are in the panel's own coordinates. A plate let go away from its cells glides back to where it waits.
import * as THREE from 'three';

// prop: {group, plates, centers} (dragGroup: the part of it the plates sit on). ids: the plates. row(id): where one waits.
// depth: how far a seated plate stands off the panel. outline: the frame that lights up round a cell that would take it.
// shown(id), movable(id); cellOf(id): the cell it sits in, or null. takes(cell, id). commit(id, cell or null): it was let go there.
export function createPropDrag({prop, state, ids, row, depth, outline, shown, movable = shown, cellOf, takes, layer, camera, commit}) {
  const {plates, centers} = prop, ray = new THREE.Raycaster(), normal = new THREE.Vector3(), plane = new THREE.Plane();
  const highlight = new THREE.Mesh(outline, new THREE.MeshBasicMaterial({color: 0x7effbf, transparent: true, opacity: .9, depthWrite: false}));
  let group = prop.group, active = false, drag = null, glide = null;
  highlight.visible = false; group.add(highlight);

  const seat = cell => new THREE.Vector3(...centers[cell], depth);
  const at = (id, cell) => cell === null ? row(id) : seat(cell);
  const near = (p, x, y, reach) => Math.abs(p.x - x) < reach && Math.abs(p.y - y) < reach;
  function sync() {
    if (!active) return;
    for (const id of ids) {
      plates[id].visible = shown(id);
      if (drag?.id !== id && glide?.id !== id) plates[id].position.copy(at(id, cellOf(id)));
    }
  }
  // Where the pointer is on the plane 6 cm in front of the panel.
  function point(e) {
    const cam = camera(); if (!cam) return null;
    group.updateWorldMatrix(true, false); cam.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), cam);
    normal.set(0, 0, 1).transformDirection(group.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(normal, group.localToWorld(new THREE.Vector3(0, 0, .06)));
    const p = ray.ray.intersectPlane(plane, new THREE.Vector3());
    return p ? group.worldToLocal(p) : null;
  }
  function release(pointer) { if (layer.hasPointerCapture(pointer)) layer.releasePointerCapture(pointer); }
  function move(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    e.preventDefault(); const p = point(e); if (!p) return;
    plates[drag.id].position.copy(p);
    const cell = centers.findIndex(([x, y]) => near(p, x, y, .034));
    drag.cell = cell >= 0 && takes(cell, drag.id) ? cell : null;
    highlight.visible = drag.cell !== null; if (highlight.visible) highlight.position.set(...centers[drag.cell], .036);
  }
  function down(e) {
    if (!active || glide || drag || e.button > 0) return;
    const p = point(e), id = p && ids.find(id => movable(id) && plates[id].visible && near(p, plates[id].position.x, plates[id].position.y, .045));
    if (!id) return;
    e.preventDefault(); e.stopPropagation();
    drag = {id, pointer: e.pointerId, cell: null}; layer.setPointerCapture(e.pointerId); move(e);
  }
  function up(e) {
    if (!drag || drag.pointer !== e.pointerId) return;
    e.preventDefault();
    const {id} = drag, cell = e.type === 'pointercancel' ? cellOf(id) : drag.cell;
    glide = {id, cell, from: plates[id].position.clone(), to: at(id, cell), time: performance.now()};
    drag = null; highlight.visible = false; release(e.pointerId);
  }
  layer.addEventListener('pointerdown', down); layer.addEventListener('pointermove', move);
  layer.addEventListener('pointerup', up); layer.addEventListener('pointercancel', up);
  return {
    start() { group = prop.dragGroup ?? prop.group; group.add(highlight); active = true; sync(); },
    stop() { active = false; if (drag) release(drag.pointer); drag = glide = null; highlight.visible = false; prop.sync(state); },
    sync,
    update() {
      sync(); if (!glide) return;
      const g = glide, k = Math.min(1, (performance.now() - g.time) / 220);
      plates[g.id].position.lerpVectors(g.from, g.to, 1 - (1 - k) ** 3);
      if (k === 1) { glide = null; commit(g.id, g.cell); sync(); }
    },
    // For the checks: where a plate (or, with a cell, its seat; with null, its waiting place) is on the screen.
    screenPoint(id, cell) {
      const v = group.localToWorld(cell === undefined ? plates[id].position.clone() : at(id, cell)).project(camera());
      return {x: (v.x + 1) * innerWidth / 2, y: (1 - v.y) * innerHeight / 2};
    },
    get dragging() { return drag?.id ?? null; },
    get active() { return active; },
  };
}
