// What can be seen from where, in plan: only full-height walls stop a look; furniture and shut doors are left to the caller.
// Rooms and corridor decorations behind walls are skipped with this instead of being drawn and hidden pixel by pixel.
const WALL = /^(corrwall|rw\d|bathside|bathrear|liftwall|liftback|liftside|liftinterior|stairend|stairwest|staireast|courtwall|courtE|vest)/;
const STEP = .5;   // metres: the answer must still hold a moment later, so a step to each side counts too

export function createSight(world) {
  const walls = world.obstacles.filter(o => WALL.test(o.n)).map(o => [o.min[0] + .01, o.min[1] + .01, o.max[0] - .01, o.max[1] - .01]);
  function open(x, z, tx, tz) {
    const dx = tx - x, dz = tz - z;
    for (const [x0, z0, x1, z1] of walls) {   // slab test: does the look pass through this wall?
      let near = 0, far = 1;
      for (const [p, d, lo, hi] of [[x, dx, x0, x1], [z, dz, z0, z1]]) {
        if (Math.abs(d) < 1e-9) {if (p < lo || p > hi) {near = 2; break;} continue;}
        const a = (lo - p) / d, b = (hi - p) / d;
        near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b));
      }
      if (near < far) return false;
    }
    return true;
  }
  // Is any of the points [x, z] in sight of the player at x, z?
  return (x, z, points) => [[0, 0], [STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]].some(([ox, oz]) =>
    (ox || oz ? open(x, z, x + ox, z + oz) : true) && points.some(([px, pz]) => open(x + ox, z + oz, px, pz)));
}
