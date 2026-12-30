// What is in the phone's graphics memory, and when. All pictures at once are about 580 MB, enough for a phone to drop the lot.
// So the corridors and whatever several places share are sent behind the loading picture; what only one place shows follows
// when the player nears it, one picture a frame, so that its door opens without a stall, and goes a while after it was last
// needed, or as soon as the app is in the background, where phones drop what is large.
const KEEP = 10000;   // ms

const pictures = root => {
  const found = new Set();
  root.traverse(o => {
    for (const m of [o.material ?? []].flat()) for (const v of [...Object.values(m), ...Object.values(m.uniforms ?? {}).map(u => u.value)])
      if (v?.isTexture) found.add(v);
  });
  return found;
};

// places: name -> the objects that are only seen there. needed(name): is the player there, or about to be?
export function createGraphics({renderer, scene, camera, places, needed}) {
  const own = new Map();   // place -> {list: its own pictures, sent, last: when it was last needed}
  function sort() {
    const shown = new Map(Object.entries(places).map(([name, roots]) => [name, new Set(roots.flatMap(r => [...pictures(r)]))]));
    const inside = new Set(Object.values(places).flat()), rest = new Set(scene.children.filter(o => !inside.has(o)).flatMap(o => [...pictures(o)]));
    const alone = (t, name) => !rest.has(t) && [...shown].every(([other, set]) => other === name || !set.has(t));
    for (const [name, set] of shown) own.set(name, {list: [...set].filter(t => alone(t, name)), sent: new Set(), last: 0});
    return [...rest, ...[...shown].flatMap(([name, set]) => [...set].filter(t => !alone(t, name)))];
  }
  // three.js sends pictures and compiles shaders when an object is first drawn. Do both beforehand; compile() covers hidden things too.
  async function warm(progress = () => {}) {
    const list = sort(); let done = 0, since = performance.now();
    for (const [name, place] of own) if (needed(name)) {list.push(...place.list); place.sent = new Set(place.list); place.last = since;}
    for (const t of list) {
      renderer.initTexture(t); progress(++done / list.length);
      if (performance.now() - since > 30) {await new Promise(requestAnimationFrame); since = performance.now();}   // the loading picture stays alive
    }
    await renderer.compileAsync(scene, camera);
  }
  const drop = place => {for (const t of place.sent) t.dispose(); place.sent.clear();};
  // Every frame.
  function follow(now) {
    for (const [name, place] of own) {
      if (needed(name)) {
        place.last = now; const next = place.list.find(t => !place.sent.has(t));
        if (next) {renderer.initTexture(next); place.sent.add(next); return;}
      } else if (place.sent.size && now - place.last > KEEP) drop(place);
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    for (const [name, place] of own) if (!needed(name)) drop(place);
  });
  return {warm, follow};
}
