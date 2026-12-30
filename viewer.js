import {readSave,set,SAVE_KEY} from './save.js';
import {settings,scales,runSpeeds,loudness} from './settings.js';
import {layout} from './layout.js';
import {V} from './version.js';
import {gltfLoader, loadTexture, texturesReady} from './loaders.js';
import {loadStory} from './story.js';
import {createSky} from './sky.js';
import {createMaterials, addTileUV} from './materials.js';
import {createDoors, leafSide} from './doors.js';
import {createToys} from './toys.js';
import {startBgm, playSe, setLoopVolume, setLevels} from './bgm.js';
import {createChase} from './zombie.js';
import {createFlashlight} from './flashlight.js';
import {createDoorProps} from './doorprops.js';
import {createLiftDoors} from './liftdoors.js';
import {loadExitDoors} from './exitdoors.js';
import {loadRoomDoors} from './roomdoors.js';
import {loadHallProps} from './hallprops.js';
import {loadBakedSet} from './bakedset.js';
import * as THREE from 'three';
import { moveCircle, collides } from './collision.js';
import { createSight } from './sight.js';

const $ = s => document.querySelector(s);
const touch = navigator.maxTouchPoints > 0 && matchMedia('(pointer:coarse)').matches;
const params = new URLSearchParams(location.search);
document.body.classList.toggle('touchUI', touch);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x02030a);
const fogEnabled = params.get('fog') !== '0';
const atmosphereFog = new THREE.Fog(0x030706, 3.5, 15);
// Enable after environment captures so reflections match the comparison baseline.
function createFilmGrain() {
  if (params.get('grain') === '0') return;
  const layer = document.createElement('div'); layer.id = 'filmGrain';
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, {position:'fixed', inset:'0', pointerEvents:'none', zIndex:'1',
    backgroundImage:'radial-gradient(ellipse at 50% 45%, transparent 40%, #0003 100%)'});
  const tile = document.createElement('canvas'); tile.width = tile.height = 128;
  const ctx = tile.getContext('2d');
  // Blend grain continuously from normal strength to double strength during the outage.
  const makeFrames = strength => { const out = [];
    for (let f = 0; f < 6; f++) {
      const pixels = ctx.createImageData(128,128);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const white = Math.random() > .5 ? 255 : 0;
        pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = white;
        pixels.data[i+3] = Math.floor(Math.random()*strength);
      }
      ctx.putImageData(pixels,0,0); out.push(`url(${tile.toDataURL()})`);
    }
    return out; };
  const darkFrames = makeFrames(16), noise=document.createElement('div');
  Object.assign(noise.style,{position:'absolute',inset:'0'});layer.append(noise);
  document.body.append(layer);
  let frame = -1;
  return now => {const next=Math.floor(now/83)%darkFrames.length;
    noise.style.opacity=String(.5+.5*(flashlight?.progress??0));
    if(next!==frame){frame=next;noise.style.backgroundImage=darkFrames[frame];}
  };
}
let updateGrain;
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 9000);
camera.rotation.order = 'YXZ';
let renderer, world, sky, materials, doors, game, flashlight, chase, ready = false;
let yaw = 0, yawVel = 0, fwdVel = 0, sideVel = 0, checkPitch = 0, stepDist = 0, lookYaw = 0, lookPitch = 0;
let pixelRatio = Math.min(devicePixelRatio || 1, 2);
const keys = new Set();
const joy = { active: false, id: null, x: 0, y: 0, cx: 0, cy: 0 };

const applyVolume = () => setLevels(loudness[settings.bgm - 1], loudness[settings.se - 1]);
applyVolume();
// A changed volume is heard at once: the music by itself, the effects by the sound of a lock whenever the knob comes to rest
// (not on the way, where a louder one would cover the one to judge).
let sample;
function settingChanged(name) {
  applyVolume(); if (name !== 'se') return;
  clearTimeout(sample); sample = setTimeout(() => playSe('unlock'), 90);
}
// The first tap starts the music, so it is asked for before anything else.
startBgm('audio/bgm_loop.wav' + V, undefined,
  Object.fromEntries(['door', 'step', 'unlock', 'clown', 'toys', 'lift'].map(name => [name, `audio/se_${name}.wav${V}`])),
  {merry: 'audio/merry_loop.wav' + V, chase: 'audio/chase_loop.wav' + V});
const WB = (params.get('wb') ?? '0.9,0.975,1.14').split(',').map(Number);   // the building's white balance

function buildSigns() {
  const usable = new Set(world.doors.map(d => 'room_' + world.labels[d.room]));   // boarded-up rooms have their number lights off
  for (const s of world.signs) {
    const t = loadTexture(`textures/${s.png}.png`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const glow = s.png.startsWith('room_') && !usable.has(s.png) ? new THREE.Color(.11, .11, .10) : s.png.startsWith('room_') ? new THREE.Color(2.2, 1.9, 1.4) : s.png === 'exit' ? new THREE.Color(1.6, 1.6, 1.6) : new THREE.Color(.75, .75, .75);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshBasicMaterial({ map: t, color: glow }));
    m.position.set(s.x, s.z, s.y); m.rotation.y = Math.atan2(s.nx, s.ny); scene.add(m);
  }
}

// ---------------------------------------------------------------- chunks
// Opaque baked surfaces: all that can block a tap or a reach. Collected once, so a tap never tests the whole scene.
const solids = [];
const solidHits = r => r.intersectObjects(solids.filter(visibleInScene), false);
async function loadChunk(url, key) {
  const gltf = await gltfLoader.loadAsync(url + V);
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const gname = (o.name.match(/^(corr|court|tree|gl|r\d+|e\d+)/) ?? [''])[0];
    // Compression moved the building's vertices by up to 0.2 mm, which opened hairline gaps between floors and ceilings:
    // put them back on the 0.5 mm grid they were built on.
    const p = o.geometry.attributes.position.array; for (let i = 0; i < p.length; i++) p[i] = Math.round(p[i] * 2000) / 2000;
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    addTileUV(o.geometry);
    const mats = (Array.isArray(o.material) ? o.material : [o.material]).map(m => materials.material(m.name.replace(/__x.*$/, '').replace(/\.\d+$/, ''), gname, key));
    o.material = Array.isArray(o.material) ? mats : mats[0];
    if(/^(corr|court|r\d+)$/.test(gname) && mats[0].visible && !mats[0].transparent)solids.push(o);
    o.matrixAutoUpdate = false; o.updateMatrix();
  });
  return gltf.scene;
}
const rooms = {};     // n -> {root, promise, door, inside}
const courtyard = new THREE.Group(); courtyard.name = 'courtyard';   // walls, windows, curtains, trees (chunks/court.glb) and the garden (work/garden)
function captureEnv(center, key, visibleRoots) {
  try {
    const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
    const cc = new THREE.CubeCamera(0.1, 9000, cube); cc.position.copy(center);
    sky.around(center);
    const saved = [];
    for (const [n, r] of Object.entries(rooms)) if (r.root) { saved.push([r.root, r.root.visible]); r.root.visible = visibleRoots.includes(+n); }
    cc.update(renderer, scene);
    for (const [obj, v] of saved) obj.visible = v;
    const pm = new THREE.PMREMGenerator(renderer); const env = pm.fromCubemap(cube.texture).texture;
    for (const m of materials.mirrors.get(key) ?? []) { m.envMap = env; m.needsUpdate = true; }
    cube.dispose(); pm.dispose();
  } catch (e) { console.warn('env capture failed', e); }
}
function ensureRoom(n) {
  const r = rooms[n]; if (r.promise) return r.promise;
  r.promise = (async () => {
    const info = world.rooms[n];
    const root = await loadChunk(info.chunk, 'r' + n); root.visible = false; scene.add(root); r.root = root;
    if(n===207)await loadParty(root);
    await texturesReady();
    const b = info.bounds; captureEnv(new THREE.Vector3((b[0] + b[2]) / 2 + (n == 209 ? -1.2 : 0), 1.2, (b[1] + b[3]) / 2), 'r' + n, [n]);
    r.loaded = true; return root;
  })().catch(error=>{if(r.root)scene.remove(r.root);r.root=null;r.promise=null;throw error;});
  return r.promise;
}
let carousel = null;
// Carousel music (room 205 = internal 207): loud at the carousel, faint at the door, silent once out of the room.
// Outside the room the distance is measured through the doorway, so it isn't heard through walls.
function updateMerry() {
  const {room,roomMargin,doorReach,maxVolume,falloff}=layout.merry;
  const r = rooms[room]; if (!carousel || !r?.root) { setLoopVolume('merry', 0); return; }
  const p = camera.position, b = world.rooms[room].bounds, c = carousel.getWorldPosition(new THREE.Vector3()), dc = r.door.center;
  const inside = p.x > b[0] - roomMargin && p.x < b[2] + roomMargin && p.z > b[1] - roomMargin && p.z < b[3] + roomMargin;
  const doorToCarousel = Math.hypot(dc[0] - c.x, dc[1] - c.z), reach = doorToCarousel + doorReach;
  const d = inside ? Math.hypot(p.x - c.x, p.z - c.z) : (r.door.open || r.door.t > 0) ? Math.hypot(p.x - dc[0], p.z - dc[1]) + doorToCarousel : Infinity;
  setLoopVolume('merry', maxVolume * Math.max(0, 1 - d / reach) ** falloff);
}
// Room 205's toys, table, ball pool and throws (work/toys, work/sets/toys205.json). The carousel turns; the plush toys have two poses (toys.js).
const EYES='step(max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)),.012)*.8';   // only what is black: the button eyes
const SHINE={pool:.55,balls:.6,carousel:.25,horse:.3,table:.3,main:EYES,clown:EYES,doll:EYES,doll2:EYES,bear:EYES,bear2:EYES};
async function loadParty(root) {
  const party=await loadBakedSet('toys205',{intensity:world.lightMapIntensity*.25,tint:WB,gloss:SHINE});
  carousel=party.getObjectByName('carousel');carousel.matrixAutoUpdate=true;root.add(party);rooms[207].toys=createToys(party,root,[materials.open('r207'),materials.open('r207_turned')]);
}
let insideAny = false, expoNow = 1.9, sight = null;
// Is any of these balls in the picture, walls aside?
const lookFrustum = new THREE.Frustum(), lookMatrix = new THREE.Matrix4();
const inPicture = balls => {lookFrustum.setFromProjectionMatrix(lookMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); return balls.some(b => lookFrustum.intersectsSphere(b));};
// A doorway as points across its width, just inside the room.
const doorway = room => {const d = world.doors.find(d => d.room === +room); return [.08, .3, .5, .7, .92].map(t => [0, 1].map(i => d.hinge[i] + (d.other[i] - d.hinge[i]) * t + d.inward[i] * .08));};
function updateRooms() {
  sight ??= createSight(world);
  const p = camera.position; insideAny = false;
  // Partly drawn curtains reveal the opposing interiors through their gaps.
  // Keep those three interiors present while a guest is in a courtyard room.
  const courtyardView = (p.x>8 && p.x<21.3 && p.z>=16 && p.z<=21.8) || [201, 202, 220].some(n => {
    const b = world.rooms[n].bounds;
    return p.x > b[0] && p.x < b[2] && p.z > b[1] && p.z < b[3];
  });
  for (const [n, r] of Object.entries(rooms)) {
    const info = world.rooms[n];
    if (!r.root) continue;
    const b = info.bounds;
    const inside = p.x > b[0] - .3 && p.x < b[2] + .3 && p.z > b[1] - .3 && p.z < b[3] + .3;
    r.doorway ??= doorway(n);
    r.root.visible = inside || ((r.door.t > 0 || r.door.open) && sight(p.x, p.z, r.doorway)) || (courtyardView && [201, 202, 220].includes(+n));
    r.bath.hit.parent.visible = r.root.visible;
    r.bath.pane.renderOrder = inside ? 5 : -.5;   // seen across the courtyard, the frosted glass is behind the curtains, not in front of them
    if (inside) insideAny = true;
  }
  game?.showDecor(points => sight(p.x, p.z, points), balls => balls.some(b => inPicture([b]) && sight(p.x, p.z, [[b.center.x, b.center.z]])));
  updateMerry();
  // Courtyard rooms see each other through their windows: if any one is drawn (e.g. its door is open while the
  // player stands in its doorway), draw all three so the view across the courtyard never loses furniture.
  const court = [201, 202, 220].filter(n => rooms[n]?.root);
  courtyard.visible = courtyardView || court.some(n => rooms[n].root.visible);   // seen only from these rooms
  if (court.some(n => rooms[n].root.visible)) for (const n of court) { rooms[n].root.visible = true; rooms[n].bath.hit.parent.visible = true; }
}

// Gameplay assets use the same cache generation as the baked scene.
const specialDoors = new Map();
let continueSave=null;
async function saveGame() {
  const state = game.snapshot(), chased = state.flags.includes('leftElevatorOpened'), checkpoint = chased ? chase.savedCheckpoint : null;
  if (chased && !checkpoint) return false;   // once the clown is out, only the moment before it can be saved
  return set(SAVE_KEY, JSON.stringify({version: 1, ...(checkpoint ?? {state, doors: doors.save()}), checkpoint: !!checkpoint}));
}
function setGamePose(x,z,degrees,pitch=0) {camera.position.set(x,world.eyeHeight,z);yaw=THREE.MathUtils.degToRad(degrees);checkPitch=THREE.MathUtils.degToRad(pitch);yawVel=fwdVel=sideVel=lookYaw=lookPitch=0;camera.rotation.set(checkPitch,yaw,0);updateRooms();}
async function initGameplay() {
  const [{createGame, preloadProps}, {data, speak}] = await Promise.all([import('./game.js'), loadStory()]);
  const changeLanguage = lang => { speak(lang); game?.relabel(); };
  speak(document.documentElement.lang);
  await preloadProps();   // behind the loading screen
  const css=document.createElement('link');css.rel='stylesheet';css.href='game.css'+V;document.head.append(css);
  const [liftDoor,exitLeaf]=await Promise.all([createLiftDoors(scene,renderer,world.lightMapIntensity),loadExitDoors(world.lightMapIntensity)]);
  for(const d of data.specialDoors) {
    let o;
    if(d.type==='exit') {
      o=doors.hinged({...d,room:d.id,leaf:exitLeaf(d.inward[1]>0)});
      o.toggle=()=>{if(o.open || game.unlock(d.id))o.swing();};o.openDoor=()=>{if(!o.open)o.swing();};
    } else {
      o=doors.lift(d.id,d.id==='rightLift'?'右エレベーター':'左エレベーター',d.z,liftDoor(d.z));o.toggle=()=>game.interact(d.id);
    }
    specialDoors.set(d.id,o);
  }
  for(const [n,room] of Object.entries(rooms)) {
    const id='room'+(world.labels?.[n]??n);
    const d=room.door;d.toggle=()=>{if(d.open || game.unlock(id))d.swing();};
  }
  flashlight=createFlashlight(scene,camera);await flashlight.ready;
  game=createGame({inPicture,changeLanguage,save:saveGame,playSe,settingChanged,beforeLeftLift:()=>chase.checkpoint(), ending:()=>!!chase?.ended,data,scene,camera,rooms,flashlight,doorObjects:specialDoors,jump:setGamePose,debug:params.get('debug')==='1',renderer,canReach:(position,room)=>{
    const target=new THREE.Vector3(...position),distance=camera.position.distanceTo(target);
    if(distance>4.5 || (room && !rooms[room].root.visible))return false;
    const r=new THREE.Raycaster(camera.position,target.sub(camera.position).normalize(),.01,distance-.25);
    if(solidHits(r).length)return false;
    const closedHits=r.intersectObjects(doors.list.filter(d=>!d.open).map(d=>d.hit),false);
    return !closedHits.length;
  }});
  await game.ready;
  chase=await createChase({messages:data.messages,scene,camera,world,game,doors,specialDoors,sealRooms:()=>{for(const r of Object.values(rooms))r.door.restore({open:false,t:0,dir:0});},jump:setGamePose,debug:params.get('debug')==='1'});
  // Fixed room leaves stay baked; matching hit volumes use the normal door reach/occlusion rules.
  for (const obstacle of world.obstacles.filter(o => /^door\d+$/.test(o.n))) {
    const n=Number(obstacle.n.slice(4)), id='room'+world.labels[n];
    const [x0,z0]=obstacle.min,[x1,z1]=obstacle.max;
    const hit=new THREE.Mesh(new THREE.BoxGeometry(x1-x0,2.15,z1-z0),new THREE.MeshBasicMaterial({visible:false}));
    hit.position.set((x0+x1)/2,1.075,(z0+z1)/2);scene.add(hit);
    data.doors[id]={broken:true};
    doors.list.push({room:n,name:world.labels[n]+'号室のドア',kind:'broken',hit,open:false,center:[hit.position.x,hit.position.z],update:()=>{},toggle:()=>game.unlock(id)});
  }
  if(continueSave){game.restore(continueSave.state);doors.restore(continueSave.doors);setGamePose(...(continueSave.checkpoint?continueSave.pose:[world.start.x,world.start.z,world.start.yawDeg]));}
  // The table and plush are baked geometry in r207; game.js owns only their interaction.
}

// ---------------------------------------------------------------- input
addEventListener('keydown', e => {
  if (game?.paused || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.code === 'Space' && e.target.closest?.('#gameUI button')) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (ready) keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); joy.active = false; joy.id = joy.tapId = null; joy.x = joy.y = 0; lookYaw = lookPitch = 0; $('#knob').style.transform = ''; });
for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'touchmove']) document.addEventListener(type, e => {if(!e.target.closest?.('#gameUI'))e.preventDefault();}, { passive: false });
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
function visibleInScene(o) { for (; o !== scene; o = o.parent) if (!o?.visible) return false; return true; }
function pickDoor(cx, cy) {
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera); ray.far = 4.5;
  const candidates = [...doors.list, ...(game?.objects.values() ?? [])].filter(d=>d.kind!=='lift' && visibleInScene(d.hit));
  const hits = ray.intersectObjects(candidates.map(d => d.hit), false);
  if (!hits.length) return null;
  // A closed door or a wall must not allow a click into the next room.
  const nearest = hits[0];
  const wall = solidHits(ray)[0];
  if(wall && wall.distance < nearest.distance-.03) return null;
  return candidates.find(d => d.hit === nearest.object);
}
function tapAt(x, y) { if(game?.paused)return; const d = pickDoor(x, y); if (d) d.toggle(); }
function bindPointer(el) {
  el.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && ready) { const d = pickDoor(e.clientX, e.clientY); el.style.cursor = d ? 'pointer' : 'default'; }
    if (game?.paused) return;
    if (e.pointerId === joy.id) updateStick(e);
    else if (e.pointerId === joy.tapId) {
      // Drag only queues the turn; the frame loop eases it in. iOS delivers the first move with the touch slop
      // already accumulated, so that first move only sets the origin.
      if (joy.lookStarted) { lookYaw -= (e.clientX - joy.lookX) * .004 * scales[settings.sensitivity-1]; lookPitch -= (e.clientY - joy.lookY) * .003 * scales[settings.sensitivity-1]; }
      joy.lookStarted = true;
      joy.lookMoved = Math.max(joy.lookMoved, Math.hypot(e.clientX - joy.tapX, e.clientY - joy.tapY));
      joy.lookX = e.clientX; joy.lookY = e.clientY;
    }
  });
  el.addEventListener('pointerdown', e => {
    if (!ready || game?.paused || e.pointerType === 'mouse') return;
    const rect = $('#stick').getBoundingClientRect(), cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
    if (touch && Math.hypot(e.clientX - cx, e.clientY - cy) <= rect.width / 2 + 10 && joy.id === null) {
      joy.id = e.pointerId; joy.active = true; joy.cx = cx; joy.cy = cy; joy.x = joy.y = 0;
      updateStick(e);
      el.setPointerCapture(e.pointerId);
    } else if (joy.tapId == null) { joy.tapId = e.pointerId; joy.tapX = joy.lookX = e.clientX; joy.tapY = joy.lookY = e.clientY; joy.lookMoved = 0; joy.lookStarted = false; joy.tapT = performance.now(); el.setPointerCapture(e.pointerId); }
  });
  const end = e => {
    if (e.pointerId === joy.id) {
      joy.id = null; joy.active = false; joy.x = joy.y = 0; $('#knob').style.transform = '';
    } else if (e.pointerId === joy.tapId) {
      joy.tapId = null;
      if (e.type !== 'pointercancel' && joy.lookMoved < 14 && performance.now() - joy.tapT < 350 && Math.hypot(e.clientX - joy.tapX, e.clientY - joy.tapY) < 14) tapAt(e.clientX, e.clientY);
    }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('click', e => { if (e.pointerType === 'mouse' || !touch) tapAt(e.clientX, e.clientY); });
}
function updateStick(e) {
  const R = 50; let dx = e.clientX - joy.cx, dy = e.clientY - joy.cy;
  const l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; }
  joy.x = dx / R; joy.y = dy / R; $('#knob').style.transform = `translate(${dx}px,${dy}px)`;
}

// ---------------------------------------------------------------- loop
let gameTime = 0;
let last = 0, frames = 0, acc = 0, fps = 0, roomTimer = 0;
const YAW_RATE = Math.PI / 2;
const EXPOSURE = +(params.get('exp') ?? 1.25), CORRIDOR = +(params.get('corrx') ?? 1.7);   // the corridors are shown brighter than the rooms
function animate(now) {
  if (sizedW !== innerWidth || sizedH !== innerHeight) resize();   // iOS sometimes skips resize events (toolbar / app switch)
  const dt = Math.min((now - last) / 1000 || 0, 0.05); last = now;
  const gameDt=game?.timeStopped?0:dt;gameTime+=gameDt;
  sky.move(gameTime);
  if(!chase?.ended)game?.update(gameTime);
  if(gameDt && carousel && rooms[207].root.visible && camera.position.distanceTo(carousel.position)<8)carousel.rotation.y+=gameDt*Math.PI*2/14;
  if (ready) {
    document.body.classList.toggle('controlsPaused', !!game?.paused);
    const left = keys.has('ArrowLeft') || keys.has('KeyA'), right = keys.has('ArrowRight') || keys.has('KeyD');
    const fwd = keys.has('ArrowUp') || keys.has('KeyW'), back = keys.has('ArrowDown') || keys.has('KeyS');
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    let turn = (left ? 1 : 0) - (right ? 1 : 0), move = (fwd ? 1 : 0) - (back ? 1 : 0);
    if (game?.paused) {turn = move = 0; keys.clear(); joy.active = false; joy.id = joy.tapId = null; joy.x = joy.y = 0; $('#knob').style.transform = ''; yawVel = fwdVel = sideVel = lookYaw = lookPitch = 0;}
    // Touch stick walks in the pushed direction (sideways = strafe); turning is the right-hand drag only.
    let side = 0; if (joy.active) { const dz = 0.12; side = Math.abs(joy.x) < dz ? 0 : joy.x; move += -(Math.abs(joy.y) < dz ? 0 : joy.y); }
    turn = Math.max(-1, Math.min(1, turn)); move = Math.max(-1, Math.min(1, move));
    yawVel += (turn * YAW_RATE * scales[settings.sensitivity-1] - yawVel) * (1 - Math.exp(-dt * 9));
    const speed = ((run || (joy.active && Math.hypot(joy.x, joy.y) > 0.95)) ? runSpeeds[settings.speed-1] : 1.4);
    fwdVel += (move * speed - fwdVel) * (1 - Math.exp(-dt * 8)); sideVel += (side * speed - sideVel) * (1 - Math.exp(-dt * 8));
    yaw += yawVel * dt;
    const ease = 1 - Math.exp(-dt * 35), dyaw = lookYaw * ease, dpitch = lookPitch * ease;
    yaw += dyaw; lookYaw -= dyaw; checkPitch = Math.max(-1.2, Math.min(1.2, checkPitch + dpitch)); lookPitch -= dpitch;
    if (Math.abs(fwdVel) > 0.003 || Math.abs(sideVel) > 0.003) {
      const px = camera.position.x, pz = camera.position.z;
      const p = moveCircle(camera.position.x, camera.position.z, (-Math.sin(yaw) * fwdVel + Math.cos(yaw) * sideVel) * dt, (-Math.cos(yaw) * fwdVel - Math.sin(yaw) * sideVel) * dt, world, [...doors.obstacles.values()]);
      stepDist += Math.hypot(p[0] - px, p[1] - pz); if (stepDist > 1.4) { stepDist = 0; playSe('step', .5 + Math.random() * .15, .92 + Math.random() * .16); }
      camera.position.x = p[0]; camera.position.z = p[1];
    }
    camera.position.y = world.eyeHeight; camera.rotation.set(checkPitch, yaw, 0);
    if(!chase?.ended)for (const d of doors.list) {const step=game?.liftEventActive && d.id==='leftLift'?dt:gameDt;if(step)d.update(step);}   // no time, no step: a door at rest would take a zero step for its end
    chase?.update(gameDt,dt);
    roomTimer += dt; if (roomTimer > .15) { roomTimer = 0; updateRooms(); }
    expoNow += ((insideAny ? EXPOSURE : EXPOSURE * CORRIDOR) - expoNow) * (1 - Math.exp(-dt * 1.5)); renderer.toneMappingExposure = expoNow;
    frames++; acc += dt;
    if (acc >= 2) { fps = frames / acc; frames = 0; acc = 0; if (fps < 28 && pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - .25); resize(); } }
  }
  sky.around(camera.position);
  flashlight?.update(game?.presentation.viewCamera ?? camera,now/1000,game?.liftEventActive ? .15 : 1);
  const movie=chase?.movie;
  renderer.render(movie?.scene ?? scene, movie?.camera ?? game?.presentation.viewCamera ?? camera);
  updateGrain?.(now);
  if(!chase?.ended)game?.presentation.render();
}
let sizedW = 0, sizedH = 0;
function resize() {
  if (!renderer) return;
  sizedW = innerWidth; sizedH = innerHeight;
  camera.aspect = innerWidth / innerHeight;
  const hfov = 92;
  camera.fov = camera.aspect >= 1 ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(hfov / 2)) / camera.aspect)) : 88;
  camera.updateProjectionMatrix(); renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 150));
visualViewport?.addEventListener('resize', resize); addEventListener('pageshow', () => setTimeout(resize, 50));
// three.js uploads textures and compiles shaders the first time an object is drawn, which made phones stall when a
// door first opened. Do both behind the loading screen; compile() covers hidden meshes too.
async function prewarm() {
  const textures = new Set();
  scene.traverse(o => {
    for (const m of [o.material ?? []].flat()) for (const v of [...Object.values(m), ...Object.values(m.uniforms ?? {}).map(u => u.value)])
      if (v?.isTexture && !v.isRenderTargetTexture) textures.add(v);
  });
  for (const t of textures) renderer.initTexture(t);
  await renderer.compileAsync(scene, camera);
}
function setLoad(p) { $('#lb').style.width = (p * 100) + '%'; }   // progress bar only; no per-room text

async function init() {
  renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('check') });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Stable layer categories; within each category draw distant windows first, near windows last.
  const tPrio = m => { const n = m?.name; return n === 'CourtGlass' || n === 'DarkGlass' ? 0 : n === '220CurtainHaze' ? 2 : 1; };
  renderer.setTransparentSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || tPrio(a.material) - tPrio(b.material) || b.z - a.z || a.id - b.id);
  renderer.toneMapping = params.get('tm') === 'aces' ? THREE.ACESFilmicToneMapping : THREE.AgXToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  document.body.prepend(renderer.domElement); resize(); bindPointer(renderer.domElement);
  world = await (await fetch('scene.json' + V)).json();
  const averages = await (await fetch('textures/avg.json' + V)).json();
  materials = createMaterials(renderer, world, averages, WB);
  doors = createDoors({scene, camera, playerRadius: world.playerRadius, sound: () => playSe('door', .8)});
  camera.position.set(world.start.x, world.eyeHeight, world.start.z); yaw = THREE.MathUtils.degToRad(world.start.yawDeg);
  sky = createSky(scene, fogEnabled);
  const set = name => loadBakedSet(name, {intensity: world.lightMapIntensity, tint: WB, inLift: name === 'liftcab'});
  const [corr, court, ...sets] = await Promise.all([loadChunk(world.corridorChunk, 'corr'), loadChunk('chunks/court.glb', 'corr'), set('garden'), set('liftcab'), set('passage')]);
  courtyard.add(court, sets.shift()); scene.add(corr, courtyard, ...sets); for (const s of sets) s.traverse(o => {if (o.isMesh) solids.push(o);});
  setLoad(.35);
  await loadHallProps(renderer, scene, world);
  const roomDoors = await loadRoomDoors(renderer, scene, world, materials.doorLeaf);
  for (const [i, d] of world.doors.entries()) {
    d.leaf = roomDoors.leaf(i, d.width, leafSide(d));
    rooms[d.room] = { door: doors.hinged(d), bath: doors.sliding(d.room, `${world.labels?.[d.room] ?? d.room}号室の浴室ドア`, d.bath, roomDoors.glass(i, d.room, d.bath)) };
  }
  buildSigns();
  createDoorProps(scene, world);
  await texturesReady();
  captureEnv(new THREE.Vector3(7.0, 1.3, 19.0), 'corr', []);
  // Sequential decoding/cube captures keep startup GPU and memory peaks bounded.
  const roomNumbers = Object.keys(world.rooms).map(Number);
  for (const [i, n] of roomNumbers.entries()) {
    setLoad(.35 + .6 * i / roomNumbers.length);
    await ensureRoom(n);
  }
  // Before gameplay: a CONTINUE after the blackout darkens the fog colour while restoring (all env captures are done).
  scene.fog = fogEnabled ? atmosphereFog : null;
  await initGameplay();
  flashlight.register(scene);
  setLoad(.95);
  updateGrain = createFilmGrain();
  await texturesReady();
  await prewarm();
  ready = true; setLoad(1);
  // Into the game through black (index.html): the first frames take long, so they are drawn while the screen is dark.
  const cover = $('#loading'), pause = ms => new Promise(r => setTimeout(r, ms));
  cover.classList.add('dark'); await pause(800);
  renderer.setAnimationLoop(animate); updateRooms();
  requestAnimationFrame(() => requestAnimationFrame(async () => {
    await pause(300); cover.classList.add('open');
    if (!continueSave) game.queueObjective(1500);
    await pause(1500); cover.remove();
  }));
  if (params.has('check') || params.get('debug') === '1') window.hotelCheck = {
    ready: true, camera, world, doors: doors.list, rooms,
    setPose(x, z, yawDeg, pitchDeg = 0) { camera.position.x = x; camera.position.z = z; yaw = THREE.MathUtils.degToRad(yawDeg); checkPitch = THREE.MathUtils.degToRad(pitchDeg); yawVel = 0; fwdVel = 0; sideVel = 0; lookYaw = lookPitch = 0; updateRooms(); },
    async openRoom(n) { await ensureRoom(n); await texturesReady(); const d = rooms[n].door; if (!d.open) d.swing(); return true; },
    async loadRoom(n) { await ensureRoom(n); await texturesReady(); },
    stats() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures, fps, pixelRatio, gameTime, pos: camera.position.toArray(), yaw }; },
    collides(x, z) { return collides(x, z, world, [...doors.obstacles.values()]); },
    pick: (x, y) => pickDoor(x, y)?.name,
    game, flashlight, specialDoors, chase, settings,
    move(dx,dz) {const p=moveCircle(camera.position.x,camera.position.z,dx,dz,world,[...doors.obstacles.values()]);camera.position.x=p[0];camera.position.z=p[1];updateRooms();return p;},
    scene, renderer,
  };
}
function start() {
  const english = document.documentElement.lang === 'en', screen = $('#loading'), label = $('#lt'); screen.classList.remove('title');
  // 「読み込み中」 with dots cycling 1→2→3→1 while the bar fills (pad keeps the word centred)
  label.innerHTML = `<span class="pad"></span>${english ? 'Loading' : '読み込み中'}<span class="dots">.</span>`;
  const dots = label.querySelector('.dots'); let n = 1;
  const tick = setInterval(() => { if (!dots.isConnected) return clearInterval(tick); n = n % 3 + 1; dots.textContent = '.'.repeat(n); }, 450);
  init().catch(e => {
    console.error(e); window.hotelLoadError = String(e);
    const retry = document.createElement('button'); retry.type = 'button'; retry.id = 'retryButton'; retry.textContent = english ? 'Retry' : '再試行'; retry.onclick = () => location.reload();
    screen.classList.add('error'); screen.replaceChildren(english ? 'Could not load the game.' : '読み込めませんでした。', document.createElement('br'), retry);
  });
}
// Title screen: the tap starts loading (and the BGM, which needs a user gesture). Test URLs load at once.
if (params.has('check') || params.get('debug') === '1') start();
else {
  const begin = saved => e => {
    e.preventDefault(); e.stopPropagation(); if (!$('#loading').classList.contains('title')) return;
    continueSave = saved; start();
  };
  $('#startButton').onclick = begin(null);
  readSave().then(saved => {
    if (!saved || !$('#startButton')) return;
    const b = document.createElement('button'); b.id = 'continueButton'; b.type = 'button'; b.textContent = 'CONTINUE'; b.onclick = begin(saved);
    $('#startButton').after(b);
  });
}
