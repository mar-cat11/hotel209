// Balloons, bunting, string lights and party paper: the corridors' pile up with the story (stage 1: cat medallion, 2: all three
// medallions, 3: flashlight); room 205's are always there (stage 0, carried by that room so they hide with it).
// The layout lives in corridordecor-data.js (work/corridor_decor_layout.py).
// Balloons sway slightly about the point where they touch the ceiling, on game time (still while time is stopped);
// the strings do not move. No collision. Each stage is one merged mesh whose vertex colours hold albedo with an overhead shading term, all
// sharing one material. The corridor's light is a dim self-lit share of that colour (a Lambert material with no
// scene lights reaching it), so the blackout removes it and the flashlight lights the true albedo, as on the walls.
import * as THREE from 'three';
import {decor, paper, tapes} from './corridordecor-data.js';

// Room 205's circus palette (linear RGB).
const PALETTE = {Red:[.49,.065,.042], Cream:[.83,.72,.48], Blue:[.055,.28,.36], Yellow:[.76,.48,.07], Green:[.17,.34,.11],
  Pink:[.59,.23,.28], Purple:[.29,.12,.34], Ribbon:[.80,.74,.60], Cable:[.02,.02,.022], Glass:[.74,.62,.40], Gold:[.62,.42,.12], Silver:[.55,.57,.60]};
const PARTY = ['Red', 'Blue', 'Yellow', 'Green', 'Pink', 'Purple'];
const LIGHT = new THREE.Vector3(.25, 1, .2).normalize();   // corridor ceiling lights, roughly overhead
const DOWN = new THREE.Vector3(0, -1, 0);

class Builder {
  constructor() {this.pos = []; this.nor = []; this.col = []; this.sway = []; this.amp = []; this.gloss = []; this.idx = [];}
  // gloss: 0 cloth .. 1 latex and glass. sway: {pivot, phase, amp(i)} swings these vertices about the pivot.
  add(verts, faces, color, normals, gloss = 0, sway = null) {
    const base = this.pos.length / 3, c = PALETTE[color];
    verts.forEach((v, i) => {
      const n = normals[i], k = .55 + .45 * Math.max(0, n.dot(LIGHT));
      this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z); this.col.push(c[0] * k, c[1] * k, c[2] * k); this.gloss.push(gloss);
      if (sway) {this.sway.push(sway.pivot.x, sway.pivot.y, sway.pivot.z, sway.phase); this.amp.push(sway.amp(i));}
      else {this.sway.push(0, 0, 0, 0); this.amp.push(0);}
    });
    // Faces turn the way their normals point: the flashlight tells the two sides of cloth and ribbon apart by it.
    for (const f of faces) {
      const out = new THREE.Vector3(); f.forEach((i, k) => out.add(verts[i].clone().sub(verts[f[0]]).cross(verts[f[(k + 1) % f.length]].clone().sub(verts[f[0]]))));
      const g = out.dot(normals[f[0]]) < 0 ? [...f].reverse() : f;
      for (let j = 1; j < g.length - 1; j++) this.idx.push(base + g[0], base + g[j], base + g[j + 1]);
    }
  }
  // A strip of cloth, tape or ribbon: points along its middle, the direction of its width and of its face at each.
  strip(points, width, across, facing, color, gloss, sway) {
    this.add(points.flatMap((p, i) => [p.clone().addScaledVector(across[i], width / 2), p.clone().addScaledVector(across[i], -width / 2)]),
      points.slice(1).map((_, i) => [i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]), color, points.flatMap((_, i) => [facing[i], facing[i]]), gloss,
      sway && {...sway, amp: i => sway.amp((i >> 1) / (points.length - 1))});
  }
  mesh(material) {
    const g = new THREE.BufferGeometry();
    for (const [name, data, size] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['decorSway', this.sway, 4], ['decorAmp', this.amp, 1], ['decorGloss', this.gloss, 1]])
      g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    g.setIndex(this.idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.frustumCulled = false; return m;
  }
}

// Small deterministic generator so every item's details (ribbon curl, pennant folds) stay put between loads.
function random(seed) {return () => {seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296;};}
const smooth = (a, b, x) => {const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t);};

// An outline [radius, height] turned about the vertical axis.
function lathe(outline, sides) {
  const verts = [], normals = [], faces = [], n = outline.length;
  outline.forEach(([r, y], j) => {
    const [r0, y0] = outline[Math.max(0, j - 1)], [r1, y1] = outline[Math.min(n - 1, j + 1)], len = Math.hypot(r1 - r0, y1 - y0);
    for (let i = 0; i < sides; i++) {
      const a = Math.PI * 2 * i / sides, c = Math.cos(a), s = Math.sin(a);
      verts.push(new THREE.Vector3(r * c, y, r * s)); normals.push(new THREE.Vector3((y0 - y1) / len * c, (r1 - r0) / len, (y0 - y1) / len * s));
      if (j < n - 1) faces.push([j * sides + i, j * sides + (i + 1) % sides, (j + 1) * sides + (i + 1) % sides, (j + 1) * sides + i]);
    }
  });
  return {verts, normals, faces};
}
// Metres. The balloon's origin is the middle of its body; the narrow neck is tied off above the rolled lip.
const BALLOON = lathe([[0,.128],[.034,.1235],[.066,.106],[.0905,.07],[.1,.018],[.092,-.032],[.069,-.076],[.038,-.1095],[.0135,-.1265],[.0062,-.134],[.0125,-.1395],[0,-.143]], 16);
const KNOT = -.133;
const SOCKET = lathe([[0,.004],[.011,.002],[.0135,-.008],[.0135,-.032],[.0105,-.037]], 8);
const BULB = lathe([[.0105,-.036],[.016,-.045],[.0225,-.06],[.0245,-.075],[.021,-.0895],[.0125,-.0985],[0,-.101]], 12);

function addBalloon(b, item, rnd) {
  const tilt = (rnd() - .5) * .24, center = new THREE.Vector3(item.x, item.y, item.z);
  const rot = new THREE.Matrix4().makeRotationY(item.yaw).multiply(new THREE.Matrix4().makeRotationX(tilt));
  // Swings about its top, where it rests against the ceiling; the ribbon trails a little further at its end.
  const sway = {pivot: center.clone().add(new THREE.Vector3(0, .13, 0)), phase: rnd() * 6.28};
  b.add(BALLOON.verts.map(p => p.clone().applyMatrix4(rot).add(center)), BALLOON.faces, item.color,
    BALLOON.normals.map(n => n.clone().transformDirection(rot)), 1, {...sway, amp: () => .05});
  // Curling ribbon: hangs straight from the knot, then runs into a loose spiral.
  const knot = new THREE.Vector3(0, KNOT, 0).applyMatrix4(rot).add(center), len = item.ribbon * (.8 + .2 * rnd()), start = .15 + rnd() * .35;
  const turns = Math.max(1, len * (1 - start) / .05), phase = rnd() * 6.28, drift = rnd() * 6.28, n = Math.ceil(5 + turns * 7);
  const radial = [], points = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = phase + turns * 6.28 * Math.max(0, t - start) / (1 - start), r = .015 * smooth(start, start + .25, t) * (.8 + .3 * Math.sin(t * 11 + phase));
    radial.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    points.push(new THREE.Vector3(knot.x + Math.sin(drift + t * 2.4) * .03 * t, knot.y - len * t, knot.z + Math.cos(drift + t * 2) * .03 * t).addScaledVector(radial[i], r));
  }
  const across = points.map((_, i) => points[Math.min(n, i + 1)].clone().sub(points[Math.max(0, i - 1)]).cross(radial[i]).normalize());
  b.strip(points, .005, across, radial, 'Ribbon', .4, {...sway, amp: t => .05 + .05 * t});
}

// A string arching wall to wall. The sag curve and the 33 cm longest pennant match work/corridor_decor_layout.py's clearance checks.
function stringCurve(item) {
  const a = new THREE.Vector3(item.a[0], item.a[2], item.a[1]), b = new THREE.Vector3(item.b[0], item.b[2], item.b[1]);
  const pts = []; for (let i = 0; i <= 24; i++) {const t = i / 24, p = a.clone().lerp(b, t); p.y -= item.sag * Math.sin(Math.PI * t); pts.push(p);}
  return new THREE.CatmullRomCurve3(pts);
}
const level = v => new THREE.Vector3(v.x, 0, v.z).normalize();
// Striped cloth, cut to a point: the middle fills like a small sail and the tip curls. Six stripes; an outer one ends
// where the slanting edge crosses it, a third (then two thirds) of the way down.
function addPennant(b, top, dir, h, rnd) {
  const w = .215, face = dir.clone().cross(DOWN).normalize(), belly = (rnd() - .5) * .05, curl = (rnd() - .5) * .09, fold = rnd() * 6.28;
  const depth = (x, t) => belly * Math.sin(Math.PI * t) * (1 - (2 * x / w) ** 2) + curl * t * t + .006 * Math.sin(x * 55 + fold) * t;
  for (let s = 0; s < 6; s++) {
    const xs = -w / 2 + s * w / 6, xe = xs + w / 6, rows = 2 * (3 - Math.floor(Math.abs(s - 2.5))), verts = [], normals = [], faces = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / 6, half = w / 2 * (1 - t);
      for (const x of [Math.max(xs, -half), Math.min(xe, half)]) {
        const e = .004, slopeX = (depth(x + e, t) - depth(x - e, t)) / (2 * e), slopeY = (depth(x, t + .02) - depth(x, t - .02)) / (.04 * h);
        verts.push(top.clone().addScaledVector(dir, x).addScaledVector(DOWN, h * t).addScaledVector(face, depth(x, t)));
        normals.push(face.clone().addScaledVector(dir, -slopeX).addScaledVector(DOWN, -slopeY).normalize());
      }
      if (j) faces.push([j * 2 - 2, j * 2, j * 2 + 1, j * 2 - 1]);
    }
    b.add(verts, faces, s % 2 ? 'Red' : 'Cream', normals);
  }
}
function addBunting(b, item, rnd) {
  const curve = stringCurve(item), length = curve.getLength(), n = Math.round(length * 8), points = curve.getSpacedPoints(n);
  const along = points.map((_, i) => curve.getTangentAt(i / n));
  b.strip(points, .016, along.map(t => t.clone().cross(level(t).cross(DOWN)).normalize()), along.map(t => level(t).cross(DOWN)), 'Red', 0);   // the tape the pennants are sewn to
  for (let s = .13; s < length - .1; s += .235) addPennant(b, curve.getPointAt(s / length), level(curve.getTangentAt(s / length)), .29 + rnd() * .03, rnd);
}
function addBulbs(b, item, rnd) {
  const curve = stringCurve(item), length = curve.getLength(), n = Math.round(length * 8), points = curve.getSpacedPoints(n);
  for (let k = 0; k < 2; k++) {   // two crossed strips read as a round cable
    const side = points.map((_, i) => level(curve.getTangentAt(i / n)).cross(DOWN).applyAxisAngle(level(curve.getTangentAt(i / n)), k * Math.PI / 2));
    b.strip(points, .006, side, side.map((v, i) => v.clone().cross(curve.getTangentAt(i / n)).normalize()), 'Cable', 0);
  }
  for (let s = .16; s < length - .1; s += .3) {
    const at = curve.getPointAt(s / length), lean = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((rnd() - .5) * .3, 0, (rnd() - .5) * .3));
    for (const [part, color, gloss] of [[SOCKET, 'Cable', .3], [BULB, 'Glass', 1]])
      b.add(part.verts.map(v => v.clone().applyMatrix4(lean).add(at)), part.faces, color, part.normals.map(v => v.clone().transformDirection(lean)), gloss);
  }
}
// Party paper on the floor, beds and table: tissue discs, curled strips and scraps of foil that catch the flashlight.
function addPaper(b, [kind, color, x, y, z, nx, nz, turn, size]) {
  const up = new THREE.Vector3(nx / 100, 0, nz / 100); up.y = Math.sqrt(Math.max(.05, 1 - up.lengthSq())); up.normalize();
  const along = new THREE.Vector3(Math.cos(turn / 100), 0, Math.sin(turn / 100)); along.addScaledVector(up, -along.dot(up)).normalize();
  const side = along.clone().cross(up), at = new THREE.Vector3(x, y, z).divideScalar(1000), s = size / 100, curl = (turn * 7 % 100) / 100;
  // Bent along its length only: height and lean at u.
  const [half, lift] = kind === 0 ? [.0095 * s, .0015 + .004 * curl] : kind === 1 ? [.017 * s, .002 + .010 * curl] : [.0055 * s, .0035 * curl];
  const point = (u, v) => at.clone().addScaledVector(along, u).addScaledVector(side, v).addScaledVector(up, .0012 + lift * (u / half) ** 2);
  const lean = u => up.clone().addScaledVector(along, -2 * lift * u / half ** 2).normalize();
  const verts = [], normals = [], faces = [], rows = kind === 2 ? 1 : 4;
  for (let i = 0; i <= rows; i++) {
    const u = half * (2 * i / rows - 1) * (kind === 0 ? .96 : 1), w = kind === 0 ? Math.sqrt(half * half - u * u) : kind === 1 ? .0028 : .0045 * s;
    verts.push(point(u, w), point(u, -w)); normals.push(lean(u), lean(u)); if (i) faces.push([i * 2 - 2, i * 2 - 1, i * 2 + 1, i * 2]);
  }
  b.add(verts, faces, kind === 2 ? color % 2 ? 'Gold' : 'Silver' : PARTY[color], normals, kind === 2 ? .8 : 0);
}
// Paper streamers: a ribbon wound loosely about a line that lies on things or hangs from the table's edge.
function addTape(b, {axis, r, turns, color, phase}) {
  const curve = new THREE.CatmullRomCurve3(axis.map(p => new THREE.Vector3(...p))), n = turns * 9, {tangents, normals, binormals} = curve.computeFrenetFrames(n);
  const facing = tangents.map((_, i) => {const a = phase + i / 9 * 6.283; return normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(binormals[i], Math.sin(a));});
  b.strip(facing.map((f, i) => curve.getPointAt(i / n).addScaledVector(f, r * (.86 + .14 * Math.sin(i * .37 + phase)))), .0065, tangents, facing, PARTY[color], .12);
}
const ADD = {balloon: addBalloon, bunting: addBunting, bulbs: addBulbs};

// The decorated corridors, each as points along both its walls (closer together than a doorway is wide).
const run = (x0, z0, x1, z1) => {const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / .5); return Array.from({length: n + 1}, (_, i) => [x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n]);};
const AREAS = [
  {name: 'west', has: x => x <= 8, points: [...run(6.6, 7.8, 6.6, 30.8), ...run(7.6, 7.8, 7.6, 30.8)]},
  {name: 'exit passage', has: (x, z) => x > 21.4 && z > 9.6 && z < 28.2, points: [...run(21.8, 9.8, 21.8, 28), ...run(24, 9.8, 24, 28)]},
  {name: 'north', has: (x, z) => z < 9.7, points: [...run(8, 8, 22.8, 8), ...run(8, 9.2, 22.8, 9.2)]},
  {name: 'south', has: (x, z) => z > 28.1, points: [...run(8, 28.6, 22.8, 28.6), ...run(8, 30.6, 22.8, 30.6)]},
];
const areaOf = item => {const at = middle(item), area = AREAS.find(a => a.has(...at)); if (!area) throw new Error('corridor decoration outside every area: ' + at); return area;};
// A balloon with its ribbon, or a line of bunting, as balls.
const ball = (x, y, z, r) => new THREE.Sphere(new THREE.Vector3(x, y, z), r);
const ballsOf = item => item.kind === 'balloon' ? [ball(item.x, item.y - .3, item.z, .55)] : [.1, .37, .63, .9].map(t => {const [x, z, y] = item.a.map((v, i) => v + (item.b[i] - v) * t); return ball(x, y - .2, z, .6);});
const middle = item => item.kind === 'balloon' ? [item.x, item.z] : [(item.a[0] + item.b[0]) / 2, (item.a[1] + item.b[1]) / 2];

// The self-lit share is tuned per place: the corridor renders at ~2.1x exposure under AgX, rooms at 1.25x.
const SELF_LIT = {corridor: .3, 207: .2};
export function createCorridorDecor(scene, rooms) {
  const time = {value: 0};
  const makeMaterial = selfLit => {
    const material = new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide});
    material.userData.gloss = 'vDecorGloss';   // the flashlight shows on latex and glass (flashlight.js)
    material.onBeforeCompile = shader => {
      shader.uniforms.decorTime = time; shader.uniforms.decorSelfLit = {value: selfLit};
      // Each balloon swings about its pivot on its own slow period and horizontal axis (Rodrigues rotation).
      shader.vertexShader = 'attribute vec4 decorSway; attribute float decorAmp; attribute float decorGloss; uniform float decorTime; varying float vDecorGloss;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vDecorGloss = decorGloss;
        if (decorAmp > 0.) {
          float decorAngle = decorAmp * sin(decorTime * (.55 + fract(decorSway.w * 7.31) * .35) + decorSway.w);
          vec3 decorAxis = vec3(cos(decorSway.w * 2.7), 0., sin(decorSway.w * 2.7)), decorP = transformed - decorSway.xyz;
          float decorC = cos(decorAngle), decorS = sin(decorAngle);
          transformed = decorSway.xyz + decorP * decorC + cross(decorAxis, decorP) * decorS + decorAxis * dot(decorAxis, decorP) * (1. - decorC);
        }`);
      // Latex lets light through: the thin middle glows, the edges, seen through more of it, are deeper. Its shine is that of the lamps around.
      shader.fragmentShader = 'uniform float decorSelfLit; varying float vDecorGloss;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 decorN = normalize(vNormal); if (!gl_FrontFacing) decorN = -decorN;
        float decorEdge = 1. - abs(dot(decorN, normalize(vViewPosition)));
        diffuseColor.rgb *= mix(vec3(1.), mix(vec3(1.25), .45 + .8 * diffuseColor.rgb, smoothstep(.1, .95, decorEdge)), step(.9, vDecorGloss));
        float decorShine = pow(max(0., dot(decorN, vec3(-.42, .48, .77))), 70.) + .5 * pow(max(0., dot(decorN, vec3(.5, .1, .86))), 160.);
        totalEmissiveRadiance += (diffuseColor.rgb + decorShine * vDecorGloss * .9) * decorSelfLit;`);
    };
    material.customProgramCacheKey = () => 'corridorDecor';
    return material;
  };
  const build = (filter, selfLit, name, parent, extra) => {
    const b = new Builder();
    decor.forEach((item, i) => {
      if (!filter(item)) return;
      const rnd = random(i * 7919 + 1);
      ADD[item.kind](b, item, rnd);
    });
    extra?.(b);
    const m = b.mesh(makeMaterial(selfLit)); m.name = name; parent.add(m); return m;
  };
  build(item => item.room === 207, SELF_LIT[207], 'room205Decor', rooms[207].root, b => {paper.forEach(p => addPaper(b, p)); tapes.forEach(t => addTape(b, t));});
  // One mesh per stage and corridor, so a corridor out of sight costs nothing. balls: its things one by one, to tell whether any is in view.
  const parts = AREAS.flatMap(area => [1, 2, 3].map(stage => {
    const mine = item => item.stage === stage && areaOf(item) === area, mesh = build(mine, SELF_LIT.corridor, 'corridorDecor' + stage, scene);
    mesh.frustumCulled = true; mesh.geometry.boundingSphere.radius += .2; mesh.visible = false;   // .2: balloons sway in the shader
    return {area, stage, mesh, placed: false, balls: decor.filter(mine).flatMap(ballsOf)};
  }));
  let shown = 0;
  return {
    // Stages are cumulative: stage n shows everything from stages 1..n (room 205's balloons are always there). Nothing pops up before the
    // player's eyes: what a stage adds waits until none of it is in view, unless the change is unseen (black picture, loaded game).
    setStage(n, unseen) {shown = n; for (const p of parts) p.placed = p.stage <= n && (p.placed || unseen);},
    // sees(points): can the player see any of these places? inView(balls): is any of these things in the picture?
    show(sees, inView) {
      for (const area of AREAS) {
        const seen = shown > 0 && sees(area.points);
        for (const p of parts) if (p.area === area) {
          if (p.stage <= shown && !p.placed) p.placed = !seen || !inView(p.balls);
          p.mesh.visible = seen && p.placed;
        }
      }
    },
    update(gameTime) {time.value = gameTime;},
    get time() {return time.value;},
    meshes: parts.map(p => p.mesh),
  };
}
