// Circle versus axis-aligned boxes. Coordinates are three.js X/Z in metres.
// How deep the circle reaches into the deepest box; 0 = clear. Grows towards a box's middle, so it always tells the way out.
function overlap(x, z, world, extra = []) {
  const r = world.playerRadius;
  let deepest = 0;
  for (const list of [world.obstacles, extra]) for (const b of list) {
    const dx = Math.max(b.min[0] - x, x - b.max[0]), dz = Math.max(b.min[1] - z, z - b.max[1]);   // negative = inside the box
    if (dx < r && dz < r) deepest = Math.max(deepest, r - (dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz)));
  }
  return deepest > 1e-9 ? deepest : 0;
}
export const collides = (x, z, world, extra) => overlap(x, z, world, extra) > 0;
// A step is taken when it ends clear or, if a door closed on us, when it leads out - never deeper into a wall.
export function moveCircle(x, z, dx, dz, world, extra) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .03));
  let depth = overlap(x, z, world, extra);
  for (let i = 0; i < steps; i++) for (const [ax, az] of [[dx / steps, 0], [0, dz / steps]]) {
    const next = overlap(x + ax, z + az, world, extra);
    if (next === 0 || next < depth) {x += ax; z += az; depth = next;}
  }
  return [x, z];
}
