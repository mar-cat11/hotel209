// Close-ups over the hotel, one at a time. An item turns in the air and is taken or left; an event moves the camera to
// something, shows its lines, and may hand the screen to a puzzle (`world`: {start, stop, tapToClose}).
import * as THREE from 'three';
import {ownResources, disposeOwned} from './resources.js';
import {renderMessage} from './message-text.js';
import {loadMedallions} from './liftprops.js';
import {buildPlate} from './plateprops.js';
import {buildCard} from './cardprops.js';
import {buildKey} from './keyprops.js';

const FADE = .4, KEYS = ['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'Enter', 'Space', 'Escape'];
const FULL_WIDTH = ['painting', 'hieroglyph', 'seaWindow'];   // like def.fitPortrait: in portrait the lens opens until the landscape width fits

export function createPresentation({data, camera, renderer, ui}) {
  const layer = document.createElement('section'); layer.id = 'presentation'; layer.hidden = true; layer.innerHTML = data.messages.presentationUI; ui.append(layer);
  const [text, choices, fade, back] = ['.presentationText', '.presentationChoices', '.presentationFade', '.paintingBack'].map(s => layer.querySelector(s));
  // Isolated scene and lights: pickup models never inherit the room's darkness.
  const stage = new THREE.Scene(), lens = new THREE.PerspectiveCamera(40, 1, .01, 100); lens.position.z = 3;
  stage.add(new THREE.HemisphereLight(0xfff1db, 0x647599, 3));
  for (const [color, intensity, pos] of [[0xffe4bb, 5, [2, 3, 4]], [0xaccfff, 3, [-3, 1, 2]], [0xffffff, 4, [1, 2, -2]]]) {
    const light = new THREE.DirectionalLight(color, intensity); light.position.fromArray(pos); stage.add(light);
  }
  // session.phase of an event: in (to black), reveal, ready, out, return. An item is ready at once. reaction: something has to finish first.
  let session = null, model = null, viewCamera = null, generation = 0;
  const seconds = since => (performance.now() - since) / 1000;
  function enter(phase) { session.phase = layer.dataset.phase = phase; session.time = performance.now(); }

  function select(n) {
    session.selection = n;
    for (const [i, b] of [...choices.children].entries()) { b.classList.toggle('selected', i === n); b.setAttribute('aria-pressed', String(i === n)); }
  }
  function begin(kind, done, more) {
    session = {kind, done, selection: 0, ...more};
    layer.hidden = false; layer.className = kind; document.body.classList.add('presenting');
    text.hidden = false; choices.hidden = true; fade.style.opacity = '0';
  }
  function cleanup() {
    session.world?.stop(); session.def?.onCleanup?.();
    generation++; if (model) { stage.remove(model); disposeOwned(model); model = null; }
    session = viewCamera = null; back.hidden = layer.hidden = true; back.disabled = false; document.body.classList.remove('presenting');
  }
  function answer(yes) {
    if (session?.phase !== 'ready') return;
    const s = session, {def, done} = s;
    if (s.kind === 'item') { cleanup(); if (yes) done(); return; }
    choices.hidden = true;
    if (yes && def.onAccept) {
      const accept = def.onAccept; delete def.onAccept; enter('reaction');
      Promise.resolve(accept()).then(() => { if (session === s) { s.phase = 'ready'; answer(true); } });
    } else { enter('out'); s.accept = yes; text.hidden = true; }
  }
  // A tap or the enter key on lines that ask nothing.
  function proceed() { if (!session.def?.onTap?.()) answer(true); }

  // ---- items
  function question() {
    const {name, lines = [data.messages.itemExists?.replace('{item}', name) ?? name + data.messages.itemExistsSuffix, data.messages.pickupQuestion]} = session;
    enter('ready'); renderMessage(text, lines.join('\n'), {highlight: name}); choices.hidden = false; select(0);
  }
  async function loadItem(id) {
    const token = ++generation, source = await buildPickupModel(id, renderer);
    if (token !== generation) { disposeOwned(source); return; }
    const box = new THREE.Box3().setFromObject(source), size = box.getSize(new THREE.Vector3());
    source.position.sub(box.getCenter(new THREE.Vector3()));
    const sized = new THREE.Group(); sized.add(source); sized.scale.setScalar((id === 'card' ? .98 : .9) / Math.max(size.x, size.y, size.z));
    model = new THREE.Group(); model.add(sized); stage.add(model);
  }
  async function item(id, done, lines) {
    begin('item', done, {choice: true, name: data.items[id].label, lines});
    question(); session.itemTime = session.time; await loadItem(id);
  }
  // An item found inside the event that is showing: open() plays first, then it rises out of the box.
  async function boxItem(id, open) {
    const s = session; if (!s) return;
    Object.assign(s, {inBox: true, name: data.items[id].label, lines: s.def.messageLines});
    enter('reaction'); choices.hidden = text.hidden = true;
    await open?.(); if (session !== s) return;
    await loadItem(id); if (session !== s) return;
    s.itemTime = performance.now(); layer.classList.add('item'); text.hidden = false; question();
  }

  // ---- events
  function event(def, done, world = null) {
    begin('event', done, {def, world, choice: !!def.presentationChoice}); enter('in'); text.hidden = true;
  }
  // The camera of an event, for the shape the screen has now: the thing stays in view in portrait and landscape.
  function aim({id, fit, fitPortrait, camera: {position, target, fov = 48}}) {
    const aspect = camera.aspect, portrait = aspect < 1;
    let from = position, at = target, half = Math.tan(THREE.MathUtils.degToRad(fov / 2));   // half: tangent of half the picture's height
    if (id === 'rightLift') {   // the plate over the portrait width, or 43% of landscape height
      const y = portrait ? 1.255 : 1.34; from = [5.243, y, 18.02]; at = [4.463, y, 18.02];
      half = (portrait ? .315 / .88 / aspect / 2 : .238586 / .43 / 2) / (.78 - .023);
    } else {
      const distance = Math.hypot(...position.map((v, i) => v - target[i]));
      if (fit) half = Math.max(fit[1] / 2, fit[0] / 2 / aspect) / .94 / distance;   // [width, height] in metres of a flat print
      else if (portrait && id === 'welcome') half = .125 / (distance * aspect);
      else if (portrait && id === 'painting') half = .28 / (distance * aspect);   // the painting and its row of tiles, ~56 cm
      else if (portrait && (fitPortrait || FULL_WIDTH.includes(id))) half /= aspect;
    }
    viewCamera.position.fromArray(from); viewCamera.lookAt(...at); viewCamera.aspect = aspect;
    viewCamera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half)); viewCamera.updateProjectionMatrix();
  }
  const steps = {
    in(k) {
      fade.style.opacity = String(k); if (k < 1) return;
      viewCamera = camera.clone(); aim(session.def); enter('reveal');
    },
    reveal(k) {
      fade.style.opacity = String(1 - k); if (k < 1) return;
      const {def, world} = session;
      enter('ready'); text.hidden = !!world; renderMessage(text, world ? '' : def.messageLines.join('\n'));
      choices.hidden = !session.choice || !!world;
      if (world) { layer.classList.add('paintingWorld'); back.hidden = false; world.start(); }
      select(0); def.onReady?.();
    },
    out(k) {
      fade.style.opacity = String(k); if (k < 1) return;
      session.world?.stop(); session.world = null; back.hidden = true; viewCamera = null; if (model) stage.remove(model);
      enter('return'); layer.className = 'return';
    },
    return(k) {
      fade.style.opacity = String(1 - k); if (k < 1) return;
      const {accept, done} = session; cleanup(); if (accept) done();
    },
  };
  function update(t) {
    if (!session) return;
    if (viewCamera && viewCamera.aspect !== camera.aspect) aim(session.def);
    if (session.phase === 'ready' && model) {
      const shown = seconds(session.itemTime), k = Math.min(1, shown / (session.inBox ? .65 : .45));
      model.scale.setScalar(.02 + .98 * (1 - (1 - k) ** 3)); if (session.inBox) model.position.y = -.48 * (1 - k);
      model.rotation.set(.15 * Math.sin(t * .7), shown * .55, .08 * Math.sin(t * .5));
    } else steps[session.phase]?.(Math.min(1, seconds(session.time) / FADE));
  }
  function render() {
    if (!model || !session || session.phase === 'return') return;
    lens.aspect = camera.aspect; lens.position.z = 3 / Math.min(1, camera.aspect * (session.name === data.items.card.label ? 1 : 1.25)); lens.updateProjectionMatrix();
    const {autoClear, toneMappingExposure} = renderer;
    renderer.autoClear = false; renderer.toneMappingExposure = 1;   // the stage has its own lights: the dark corridor's exposure would bleach the item
    renderer.clearDepth(); renderer.render(stage, lens);
    Object.assign(renderer, {autoClear, toneMappingExposure});
  }

  back.onclick = e => { e.stopPropagation(); answer(false); };
  for (const [i, b] of [...choices.children].entries()) {
    b.onclick = e => { e.stopPropagation(); select(i); answer(i === 0); };
    b.onpointerenter = () => { if (session) select(i); };
  }
  layer.onclick = () => { if (session?.phase === 'ready' && !session.choice && (!session.world || session.world.tapToClose)) proceed(); };
  document.addEventListener('keydown', e => {
    if (!session || !KEYS.includes(e.code)) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return;
    if (e.code === 'Escape') { if (session.kind === 'item') cleanup(); else answer(!!session.def.mandatory); return; }
    if (session.phase !== 'ready' || session.world) return;
    if (['ArrowUp', 'KeyW'].includes(e.code)) select(0);
    else if (['ArrowDown', 'KeyS'].includes(e.code)) select(1);
    else if (session.choice) answer(session.selection === 0);
    else proceed();
  }, true);
  return {
    item, event, boxItem, update, render,
    relabel() {
      const t = document.createElement('template'); t.innerHTML = data.messages.presentationUI;
      for (const b of layer.querySelectorAll('button')) {
        const other = t.content.querySelector(b === back ? '.paintingBack' : `[data-answer="${b.dataset.answer}"]`);
        b.textContent = other.textContent; if (other.hasAttribute('aria-label')) b.setAttribute('aria-label', other.getAttribute('aria-label'));
      }
    },
    setBusy(busy) { if (session) { enter(busy ? 'reaction' : 'ready'); back.disabled = busy; } },
    message(value) { text.hidden = false; renderMessage(text, value); },
    close(accept = false, done) { if (!session) return; if (done) session.done = done; answer(accept); },
    get active() { return !!session; },
    get eventId() { return session?.kind === 'event' ? session.def.id : null; },
    get viewCamera() { return viewCamera; },
    get modelPose() { return model ? {position: model.position.toArray(), rotation: model.rotation.toArray()} : null; },
  };
}
const MEDALS = {star: 1, cat: 2, octopus: 3};   // which of loadMedallions(): the star is embossed with a cat, the cat with a lodge, the octopus with a queen
export async function buildPickupModel(id, renderer) {
  if (id in MEDALS) {
    const medal = (await loadMedallions())[MEDALS[id]].clone(true);
    medal.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.metalness = .5; o.material.roughness = .32; } });
    return ownResources(medal);
  }
  if (['moon', 'island', 'ship'].includes(id)) return buildPlate(id, null);
  if (id === 'card') return buildCard(renderer);
  const key = await buildKey(id, renderer, true); if (id === 'key205') key.rotation.set(Math.PI / 2, 0, -.5);   // the room key is modelled lying flat
  return new THREE.Group().add(key);
}
