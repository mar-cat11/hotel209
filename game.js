import * as THREE from 'three';
import {createSettings} from './settings.js';
import {loadTexture} from './loaders.js';
import {layout} from './layout.js';
import {createInventoryThumbnails} from './inventory.js';
import {renderMessage} from './message-text.js';
import {createCorridorDecor} from './corridordecor.js';
import {createPresentation} from './presentation.js';
import {createDialControl} from './dialprops.js';
import {createPropDrag} from './propdrag.js';
import {buildWelcomeSheet} from './hallprops.js';
import {buildEventProps, preloadClown} from './eventprops.js';
import {buildBox, preloadBoxProps} from './boxprops.js';
import {buildCard} from './cardprops.js';
import {buildPlatePickup} from './plateprops.js';
import {buildPainting} from './paintingprops.js';
import {buildMedalPanel, buildCardReader, buildMedallionPickup, buildCallLamp, loadMedallions} from './liftprops.js';

export const preloadProps = () => Promise.all([loadMedallions(), preloadBoxProps(), preloadClown()]);
// Things lying about, and things on a wall: how each `model` of story.json is made.
const PICKUPS = {medallion: buildMedallionPickup, plate: buildPlatePickup};
const WALL_PROPS = {painting: buildPainting, medalPanel: buildMedalPanel, cardReader: buildCardReader};

// Content lives in story.json; snapshots contain only gameplay state.
export function createGame({inPicture, changeLanguage, settingChanged, save, playSe, beforeLeftLift, ending, data, scene, camera, rooms, doorObjects, jump, debug, canReach, renderer, flashlight}) {
  const state = {items: [], used: [], flags: [], inserted: {}, placements: {}, selected: null};
  const objects = new Map(), listeners = new Set();
  const ui = document.createElement('div'); ui.id = 'gameUI';
  ui.innerHTML = `<div id="caption" role="status" aria-live="polite" hidden></div>`;
  document.body.append(ui);
  const caption = ui.querySelector('#caption');
  let liftEventActive = false, liftOpening = false, liftOpenedAt = null, liftMsgStep = 0;
  let saidAt = 0, objectiveAt = null, doorMessage = false, captionChoice = null, captionDone = null, saving = false, blackoutPhase = 'idle', blackoutAt = 0;
  const captionChoices=document.createElement("div");captionChoices.className="captionChoices presentationChoices";captionChoices.hidden=true;captionChoices.innerHTML=data.messages.captionChoices;caption.append(captionChoices);
  function endCaptionChoice(yes){const done=captionChoice;captionChoice=null;say('');if(yes)done?.();}
  for(const b of captionChoices.children)b.onclick=e=>{consume(e);endCaptionChoice(b.dataset.dialAnswer==='yes');};
  const say = (message, pause = true) => {
    const done = message ? null : captionDone; captionDone = null;
    doorMessage = !!message && pause; if (message) saidAt = performance.now();
    caption.classList.remove('objective','saved'); renderMessage(caption,message);
    if(captionChoice)caption.append(captionChoices);
    captionChoices.hidden = !captionChoice; caption.hidden = !message;
    done?.();
  };
  // Dismiss paused captions at pointerdown, consuming the entire gesture.
  let closingPointer = null;
  const consume = e => {e.preventDefault();e.stopImmediatePropagation();};
  document.addEventListener('pointerdown', e => {
    if (!doorMessage) {closingPointer = null; return;}
    if (held()) {consume(e); return;}
    if(captionChoice && e.target.closest?.('.captionChoices'))return;
    closingPointer = e.pointerId;if(captionChoice)endCaptionChoice(false);else say(''); consume(e);
  }, true);
  for (const type of ['pointerup','pointercancel','click']) document.addEventListener(type, e => {
    if (closingPointer === null || (type !== 'click' && e.pointerId !== closingPointer)) return;
    consume(e); if(type === 'click' || type === 'pointercancel')closingPointer = null;
  }, true);
  document.addEventListener('keydown', e => {
    if (!doorMessage) return;
    consume(e);if(held() || e.repeat)return;
    const yes=['Enter','Space'].includes(e.code);
    if(captionChoice){if(yes || e.code==='Escape')endCaptionChoice(yes);}
    else if(yes)say('');
  }, true);
  document.addEventListener('click', e => {if (!doorMessage && !caption.hidden && performance.now() - saidAt > 400 && !e.target.closest?.('#gameDebug')) say('');}, true);
  // Objectives: the current hint under an "Objective" heading, at the start of a new game and right after each
  // medallion or the flashlight is obtained. They wait until every pickup presentation and message has closed.
  const OBJECTIVE_ITEMS = ['star', 'octopus', 'cat', 'flashlight'], OBJECTIVE_FADE = 500;
  const held = () => saving || caption.classList.contains('objective') && performance.now() - saidAt < OBJECTIVE_FADE;   // not to be closed yet
  const queueObjective = (delay = 0) => {objectiveAt = performance.now() + delay;};
  function showObjective() {
    if (objectiveAt === null || performance.now() < objectiveAt || !caption.hidden || doorMessage || presentation.active
      || blackoutPhase !== 'idle' || inventoryPhase !== 'closed' || settingsUI.open || liftEventActive || ending()) return;
    objectiveAt = null;
    const text = currentHint(); if (!text) return;
    say(text, true);
    const label = document.createElement('div'); label.className = 'objectiveLabel'; label.textContent = data.messages.objectiveLabel;
    caption.prepend(label); caption.classList.add('objective');
  }
  const has = c => !c || (c.items ?? []).every(i => state.items.includes(i)) && (c.flags ?? []).every(f => state.flags.includes(f));
  const flag = f => {if (!state.flags.includes(f)) state.flags.push(f);};
  const markUsed = id => {if(!state.used.includes(id))state.used.push(id);};
  function apply(result = {}) {
    for (const i of result.take ?? []) {markUsed(i);state.items = state.items.filter(x => x !== i);}
    for (const i of result.give ?? []) if (!state.items.includes(i)) {state.items.push(i);if (OBJECTIVE_ITEMS.includes(i)) queueObjective();}
    for (const f of result.flags ?? []) flag(f);
    for (const id of result.open ?? []) doorObjects.get(id)?.openDoor();
    if (result.event) {window.dispatchEvent(new CustomEvent(result.event)); for (const fn of listeners) fn(result.event);}
    if (!state.items.includes(state.selected)) state.selected = null;
    render();
  }
  const blackoutFade=document.createElement('div');blackoutFade.id='blackoutFade';blackoutFade.setAttribute('aria-hidden','true');ui.append(blackoutFade);
  function startBlackout(){
    if(blackoutPhase!=='idle'||flashlight.acquired)return;
    say('');blackoutPhase='dimming';flashlight.trigger();
  }
  function updateBlackout(){
    const now=performance.now();flashlight.fade(now);
    if(blackoutPhase==='dimming' && flashlight.progress>=1){
      blackoutPhase='message';say(data.messages.blackoutNotice,true);
      captionDone=()=>{say(data.messages.flashlightAdvice,true);captionDone=()=>{blackoutPhase='out';blackoutAt=performance.now();};};
    }else if(blackoutPhase==='out'){
      blackoutFade.style.opacity=String(Math.min(1,(now-blackoutAt)/450));
      if(now-blackoutAt>=450){apply({give:['flashlight']});render(true);flashlight.acquire();blackoutPhase='in';blackoutAt=now;}
    }else if(blackoutPhase==='in'){
      blackoutFade.style.opacity=String(Math.max(0,1-(now-blackoutAt)/450));
      if(now-blackoutAt>=450)blackoutPhase='idle';
    }
  }
  function render(unseen=false) {   // unseen: the picture is black or a game is being loaded, so things may change in full view
    eventFigure.visible=!state.flags.includes('clownGone');
    // Corridor balloons and bunting pile up: cat medallion, then all three medallions, then the flashlight.
    const f=state.flags;corridorDecor.setStage(state.items.includes('flashlight')?3:['starFound','queenTaken','lodgeTaken'].every(x=>f.includes(x))?2:f.includes('starFound')?1:0,unseen);
    rooms[207].toys.turn(f.includes('toysTurned'));
    eventFigure.userData.haze.visible=eventFigure.visible;
    for (const [id, o] of objects) {
      const taken = o.def.once && state.flags.includes(o.def.once) && o.def.kind === 'pickup';
      o.root.visible = !taken;
      for (const m of o.hideMaterials ?? []) m.visible = !taken;
      o.sync?.(state);   // prop visuals (inserted medals, lamps, LED) follow state
    }
    if (debugPanel) debugPanel.querySelector('pre').textContent = JSON.stringify(state, null, 2);
  }
  function select(id) {if (id && !state.items.includes(id)) return false; state.selected = state.selected === id ? null : id; render(); return true;}
  const eventFigure=buildEventProps(scene, rooms, data);
  const corridorDecor=createCorridorDecor(scene, rooms);
  const presentation = createPresentation({data, camera, renderer, ui});
  const thumbnail=createInventoryThumbnails(data,renderer);
  let inventoryPhase = 'closed', inventoryTimer;
  const bagButton=document.createElement('button');bagButton.id='bagButton';bagButton.type='button';bagButton.setAttribute('aria-label',data.messages.inventoryLabel);bagButton.setAttribute('aria-expanded','false');
  bagButton.innerHTML=`<svg viewBox="0 0 36 30" aria-hidden="true"><defs><linearGradient id="folderPaper" x2="0.4" y2="1"><stop stop-color="#b5a17a"/><stop offset="1" stop-color="#79684b"/></linearGradient></defs><path d="M4 8V5q0-2 2-2h9l3 4h12q2 0 2 2v16H4Z" fill="#75664e" stroke="#c0ad88" stroke-width=".7"/><path d="M3 11q0-2 2-2h25q2 0 2 2l-2 15H5Z" fill="url(#folderPaper)" stroke="#c0ad88" stroke-width=".8"/><path d="m7 12 20-.4M8 24l17 .3M6 14l-.4 7" stroke="#ded0b0" opacity=".24" fill="none"/></svg>`;
  const bagScreen=document.createElement('div');bagScreen.id='bagScreen';bagScreen.hidden=true;bagScreen.innerHTML=data.messages.inventoryDialog;ui.append(bagButton,bagScreen);
  // Magnifier above the bag shows the hint for the current progress (story.json hints, first unmet wins).
  const hintButton=document.createElement('button');hintButton.id='hintButton';hintButton.type='button';hintButton.setAttribute('aria-label',data.messages.hintLabel);hintButton.hidden=true;
  hintButton.innerHTML='<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="13" cy="13" r="8.5" fill="#0006" stroke="#c0ad88" stroke-width="2.6"/><path d="M19.5 19.5 28 28" stroke="#c0ad88" stroke-width="4" stroke-linecap="round"/></svg>';
  const currentHint=()=>{const has=f=>state.flags.includes(f);for(const h of data.hints??[]){if(h.requires&&!h.requires.every(has))continue;if(!h.done.some(g=>g.split('+').every(has)))return h.text;}return '';};
  hintButton.addEventListener('pointerdown',e=>e.stopPropagation());hintButton.onclick=e=>{consume(e);ask(data.messages.hintQuestion,()=>say(currentHint(),true));};   // the pause message freezes time until answered
  ui.append(hintButton);
  const ask=(question,yes)=>{captionChoice=yes;say(question,true);};
  // Saving: a bar fills in a few uneven pulls, one to two seconds in all, where its message appears afterwards.
  async function showSaving(){
    say('');doorMessage=saving=true;
    const bar=document.createElement('div'),fill=document.createElement('i');bar.className='saveBar';bar.append(fill);caption.append(bar);caption.hidden=false;
    const pulls=3+Math.floor(Math.random()*3),around=i=>(i+.8*Math.random()-.4)/pulls;   // every stop lies somewhere around its even share
    const stops=Array.from({length:pulls-1},(_,i)=>({transform:`scaleX(${around(i+1)})`,offset:around(i+1)}));
    await fill.animate([{transform:'scaleX(0)'},...stops,{transform:'scaleX(1)'}].map(k=>({...k,easing:'cubic-bezier(.3,0,.2,1)'})),{duration:1100+700*Math.random(),fill:'forwards'}).finished;
    saving=false;
  }
  const settingsUI=createSettings({ui,data,changeLanguage,settingChanged,
    save:()=>ask(data.messages.saveQuestion,async()=>{const [saved]=await Promise.all([save(),showSaving()]);say(saved?data.messages.savedMessage:'');if(saved)caption.classList.add('saved');}),
    giveUp:()=>ask(data.messages.giveUpQuestion,()=>{const url=new URL(location.href);url.searchParams.delete('check');url.searchParams.delete('debug');location.replace(url);}),
    blocked:()=>ending()||doorMessage||presentation.active||inventoryPhase!=='closed'||blackoutPhase!=='idle'});
  function relabel(){
    hintButton.setAttribute('aria-label',data.messages.hintLabel);bagButton.setAttribute('aria-label',data.messages.inventoryLabel);
    bagScreen.querySelector('section').setAttribute('aria-label',data.messages.inventoryLabel);
    const template=document.createElement('template');template.innerHTML=data.messages.captionChoices;
    [...captionChoices.children].forEach((b,i)=>{b.textContent=template.content.children[i].textContent;});
    presentation.relabel();settingsUI.refresh();for(const o of objects.values())o.name=o.def.label;
  }
  function closeInventory(){
    if(inventoryPhase==='closed'||inventoryPhase==='closing')return;
    clearTimeout(inventoryTimer);inventoryPhase='closing';bagScreen.classList.remove('shown');
    inventoryTimer=setTimeout(()=>{bagScreen.hidden=true;inventoryPhase='closed';bagButton.setAttribute('aria-expanded','false');bagButton.focus({preventScroll:true});},240);
  }
  function openInventory(){
    if(settingsUI.open||ending()||inventoryPhase!=='closed'||doorMessage||presentation.active||blackoutPhase!=='idle')return;
    const grid=bagScreen.querySelector('.inventoryGrid');grid.replaceChildren();
    for(const id of ['star','octopus','cat','moon','island','ship','key205','card','emergency']){
      const slot=document.createElement('div');slot.className='inventorySlot';slot.dataset.item=id;
      const obtained=state.items.includes(id)||state.used.includes(id),used=state.used.includes(id);
      slot.dataset.state=obtained?(used?'used':'obtained'):'empty';
      if(obtained){const img=document.createElement('img');img.alt='';const name=document.createElement('span');name.textContent=data.items[id].shortLabel??data.items[id].label;slot.append(img,name);thumbnail(id).then(src=>{img.src=src;}).catch(console.error);}
      grid.append(slot);
    }
    inventoryPhase='opening';bagScreen.hidden=false;bagButton.setAttribute('aria-expanded','true');
    requestAnimationFrame(()=>bagScreen.classList.add('shown'));
    inventoryTimer=setTimeout(()=>{inventoryPhase='open';bagScreen.querySelector('section').focus({preventScroll:true});},240);
  }
  bagButton.addEventListener('pointerdown',e=>e.stopPropagation());bagButton.onclick=e=>{consume(e);if(inventoryPhase==='closed')openInventory();else closeInventory();};
  bagScreen.addEventListener('pointerdown',e=>e.stopPropagation());bagScreen.onclick=e=>{consume(e);if(!e.target.closest('.inventoryGrid'))closeInventory();};
  document.addEventListener('keydown',e=>{if(inventoryPhase!=='closed'){consume(e);if(e.code==='Escape'&&!e.repeat)closeInventory();}else if(e.code==='KeyI'&&!e.repeat){consume(e);openInventory();}},true);
  function finish(d) {
     say('');
    if (d.result?.give?.length) {
      presentation.item(d.result.give[0], () => {apply(d.kind==='grid'?{...d.result,take:Object.keys(d.answer)}:d.result); say(d.message || data.messages.pickupDone,true);}, d.pickupMessageLines??d.messageLines);
    } else {apply(d.result); say(d.silentFinish ? '' : (d.message || data.messages.inspectDone),true);}
    return true;
  }
  function interact(id, input = {}) {
    const d = objects.get(id)?.def; if (!d || (presentation.active && !(['painting','rightLift'].includes(d.id) && input.inWorld))) return false;
    if (settingsUI.open || ending() || blackoutPhase!=='idle' || doorMessage || !canReach(d.position,d.room)) return false;
    if(d.id==='courtyardWindow' && state.flags.includes('clownGone'))return false;
    if(d.model==='box203'){
      if(!has(d.requires))return false;
      if(state.flags.includes(d.takenFlag)){say(data.messages.boxEmpty,true);return true;}
      const o=objects.get(id), inBox=(x,y,z)=>o.root.localToWorld(new THREE.Vector3(x,y,z)).toArray();
      if(d.unlockFlag && !state.flags.includes(d.unlockFlag)){
        if(d.boxModel==='steelbox'){
          if(!state.items.includes(d.item))say(data.messages.slitBoxLocked,true);
          else ask(data.messages.slitBoxQuestion,()=>{flag(d.unlockFlag);playSe('unlock');render();interact(id);});
        }else if(d.kind==='dial')ask(data.messages.dialQuestion,()=>{
          presentation.event({...d,id:'dialLock',presentationChoice:false,camera:{position:inBox(0,.095,.34),target:inBox(0,.095,.132),fov:34},fitPortrait:true,messageLines:[]},()=>{},dialControl);
        });
        else say(data.messages.boxLocked,true);
        return true;
      }
      say('');
      presentation.event({...d,camera:{position:d.id==='box203'?inBox(0,.62,.26):inBox(0,.82,.36),target:inBox(0,.045,0),fov:48},messageLines:d.pickupMessageLines,fitPortrait:true,
        onReady:()=>presentation.boxItem(d.result.give[0],async()=>{say('');await o.prop.open();flag(d.openedFlag);render();o.prop.presenting(true);}),
        onCleanup:()=>o.prop.presenting(false)
      },()=>{apply(d.result);if(d.id==='liftBox')startBlackout();else say(d.message,true);});
      return true;
    }
    if(['leftLift','rightLift'].includes(d.id) && state.flags.includes(d.once)) return false;
    if(d.id==='leftLift') {
      const choice=state.items.includes(d.item);
      say('');
      presentation.event({...d,presentationChoice:choice,messageLines:choice?[data.messages.cardQuestion]:[],
        onAccept:choice?()=>{
          beforeLeftLift();liftEventActive=true;markUsed('card');
          // Commit the checkpoint and room sealing now; open the lift only in the front view.
          apply({...d.result,open:[]});
          presentation.event({id:'leftLiftEvent',mandatory:true,camera:layout.leftLiftCamera,fitPortrait:true,messageLines:[],
            onReady:()=>{presentation.setBusy(true);doorObjects.get('leftLift').openDoor();liftOpening=true;liftMsgStep=0;},
            onTap:()=>{if(liftMsgStep!==1)return false;liftMsgStep=2;presentation.message(data.messages.clownWarning);return true;}
          },()=>{liftEventActive=false;});
        }:undefined},()=>{},choice?null:{start:()=>{},stop:()=>{},tapToClose:true});
      return true;
    }
    if(d.id==='rightLift' && !input.inWorld) {
      say('');
      presentation.event({...d,messageLines:[]},()=>{},{start:medallionDrag.start,stop:medallionDrag.stop,tapToClose:!d.accept.some(id=>state.items.includes(id))});
      return true;
    }
    if (d.once && state.flags.includes(d.once)) {
      if(d.id==='painting'){say('');presentation.event({...d,messageLines:[],presentationChoice:false},()=>{});return true;}
      if(d.id==='clown'){say(data.messages.clownInspect,true);return true;}
      return false;
    }
    if (!has(d.requires)) return false;
    if (d.presentation === 'event' && input.cell === undefined && !input.remove) {
      say('');
      presentation.event(d, () => {if(d.kind!=='grid')apply(d.result);}, d.kind==='grid'?paintingDrag:null);
      return true;
    }
    if (d.kind === 'grid') {
      const p=input.plate??state.selected;
      if(input.remove){if(!(p in d.answer)||!state.items.includes(p))return false;delete (state.placements[id]??={})[p];state.used=state.used.filter(i=>i!==p);render();return true;}
      if (input.cell === undefined) {return interact(id);}
      if (!(p in d.answer) || !state.items.includes(p) || !Number.isInteger(input.cell) || input.cell<0 || input.cell>8) return false;
      const placements=state.placements[id]??={};
      if(Object.entries(placements).some(([k,v])=>k!==p && v===input.cell))return false;
      placements[p]=input.cell;markUsed(p); render();
      if (!Object.entries(d.answer).every(([k,v])=>placements[k]===v)) {if(!input.inWorld)say(data.messages.platePlaced,true); return true;}
      // The solved painting consumes its plates and unlocks the floor box.
    }
    if (d.kind === 'slots') {
      const item=input.medal;
      if(!input.inWorld || !state.items.includes(item) || d.slots[input.cell]?.item!==item)return false;
      const inserted=state.inserted[id]??=[];if(inserted.includes(item))return false;
      inserted.push(item);apply({take:[item],flags:[`${id}_${item}Inserted`]});
      if(inserted.length<d.accept.length)return true;
      apply(d.result);
      setTimeout(()=>{if(presentation.eventId===d.id)presentation.close(true,()=>say(d.message,true));},900);
      return true;
    }
    if (d.kind === 'use' && (state.selected !== d.item || !state.items.includes(d.item))) {say(data.messages.selectItem.replace('{item}',data.items[d.item].label),true);return false;}
    // Solved painting: the floor box clicks open as its message appears.
    if(d.id==='painting' && input.inWorld){presentation.close(true,()=>{playSe('unlock');finish(d);});return true;}
    if(d.id==='painting')playSe('unlock');
    return finish(d);
  }
  function unlock(id) {
    if(settingsUI.open || ending() || blackoutPhase!=='idle' || doorMessage)return false;
    const d=data.doors[id];
    if(d?.broken){say(data.messages.roomBroken,true);return false;}   // boarded up: the same answer during the chase
    if(/^room\d+$/.test(id) && state.flags.includes('leftElevatorOpened')){say(data.messages.roomSealed,true);return false;}
    if (!d) return true;
    if(d.unlockFlag && state.flags.includes(d.unlockFlag))return true;
    if(id==='room220' && !has(d.requires)){say(data.messages.room220Sealed,true);return false;}
    if (!has(d.requires)) {say(data.messages.roomLocked, true);return false;}
    for(const item of d.requires?.items??[])markUsed(item);
    if(d.unlockFlag){
      flag(d.unlockFlag);apply(d.result);playSe('unlock');
      say(d.unlockMessage,true);return false;
    }
    apply(d.result);return true;
  }
  // Sets a small thing down on whatever furniture stands below it, so no height in story.json has to follow the furniture.
  const setDown=d=>{
    const room=rooms[d.room].root;room.updateMatrixWorld(true);
    const support=new THREE.Raycaster(new THREE.Vector3(d.position[0],1.65,d.position[2]),new THREE.Vector3(0,-1,0)).intersectObject(room,true).find(h=>h.object.isMesh && h.object.material?.visible!==false);
    d.position[1]=support?.point.y??0;
  };
  // The card the clown holds up, its corner in the raised hand (placed by work/toys/make_room205.py); half as large again as a real one.
  function heldCard(){
    const card=buildCard(false);card.name='clownHeldCard';card.scale.setScalar(1.5);card.position.set(9.692,.951,3.476);card.rotation.set(-.14,.1,-.09);
    return card;
  }
  // Everything in story.json that can be looked at, opened or taken: a group at its place, what is seen of it, and the
  // invisible box a tap has to meet, with extra room for small touch targets.
  const HIT={plate:[.24,.12,.24],medallion:[.2,.1,.2],room205Clown:[.46,.44,.38]};
  for(const d of data.interactables) {
    const root=new THREE.Group(), room=rooms[d.room]?.root ?? scene, pickup=PICKUPS[d.model], onWall=WALL_PROPS[d.model];
    const o={root,def:d,id:d.id,name:d.label,kind:'interactable',toggle:()=>interact(d.id)};
    if(pickup || ['dialBox','bathSlot'].includes(d.id))setDown(d);
    root.position.fromArray(d.position);root.rotation.y=d.rotation??0;
    if(d.model==='box203')o.prop=buildBox(d);
    else if(pickup)o.prop=pickup(d);
    else if(onWall){   // local +z faces into the hall, d.wall = distance from position to the wall
      o.prop=onWall(d);o.prop.group.position.z=-(d.wall ?? 0);o.prop.group.scale.setScalar(d.scale ?? 1);
      if(d.callLamp){o.call=buildCallLamp(d.callLamp);scene.add(o.call.group);}
    }
    else if(d.model==='room205Clown'){
      const card=heldCard();room.add(card);o.hideMaterials=new Set();card.traverse(m=>{if(m.isMesh)o.hideMaterials.add(m.material);});
    }
    else if(d.id==='welcome'){root.add(buildWelcomeSheet());root.position.x=4.463;}   // the wood wall is x=4.46: 3 mm off it
    if(o.prop){root.add(o.prop.group);o.sync=state=>{o.prop.sync(state);o.call?.sync(state);};}
    if(o.prop?.hit)o.hit=o.prop.hit;
    else{
      o.hit=new THREE.Mesh(new THREE.BoxGeometry(...(d.hitSize ?? HIT[d.model] ?? [.60,.44,.18])),new THREE.MeshBasicMaterial({visible:false}));
      if(d.hitOffset)o.hit.position.fromArray(d.hitOffset);root.add(o.hit);
    }
    room.add(root);objects.set(d.id,o);
  }
  const layer=ui.querySelector('#presentation'), viewCamera=()=>presentation.viewCamera;
  const dialObject=objects.get('dialBox');
  const dialControl=createDialControl({answer:dialObject.def.answer,prop:dialObject.prop.dial,root:dialObject.root,layer,camera:viewCamera,solved:()=>{
    presentation.setBusy(true);
    setTimeout(()=>{flag(dialObject.def.unlockFlag);flag('dialUnlocked');playSe('unlock');render();presentation.message(data.messages.dialUnlocked);
      setTimeout(()=>{presentation.setBusy(false);presentation.close(false);},1100);
    },1000);
  }});
  // The painting's tiles go into any free hole and can be moved again.
  const painting=objects.get('painting'), tiles=Object.keys(painting.def.answer), placed=()=>state.placements.painting ?? {};
  const frame=new THREE.Shape([[-.04,-.04],[.04,-.04],[.04,.04],[-.04,.04]].map(p=>new THREE.Vector2(...p)));
  frame.holes.push(new THREE.Path([[-.032,-.032],[-.032,.032],[.032,.032],[.032,-.032]].map(p=>new THREE.Vector2(...p))));
  const paintingDrag=createPropDrag({prop:painting.prop,state,ids:tiles,layer,camera:viewCamera,depth:.024,outline:new THREE.ShapeGeometry(frame),
    row:id=>new THREE.Vector3((tiles.indexOf(id)-1)*.116,-.41,.07),
    shown:id=>state.items.includes(id),
    cellOf:id=>placed()[id] ?? null,
    takes:(cell,id)=>!Object.entries(placed()).some(([k,v])=>k!==id && v===cell),
    commit:(plate,cell)=>interact('painting',cell===null?{plate,remove:true,inWorld:true}:{plate,cell,inWorld:true})});
  // The lift's medals fit only their own places, and stay there.
  const panel=objects.get('rightLift'), medals=panel.def.slots.map(s=>s.item), inserted=id=>(state.inserted.rightLift ?? []).includes(id);
  const medallionDrag=createPropDrag({prop:panel.prop,state,ids:medals,layer,camera:viewCamera,depth:.022,outline:new THREE.TorusGeometry(.048,.0015,8,64),
    row(id){   // in portrait clear of both buttons, in landscape on either side of the narrow housing
      const i=medals.indexOf(id);
      return innerWidth<innerHeight?new THREE.Vector3((i-1)*.116,-.615,.07):new THREE.Vector3(i===2?.20:-.20,i===1?-.45:-.29,.07);
    },
    shown:id=>state.items.includes(id) || inserted(id),
    movable:id=>state.items.includes(id),
    cellOf:id=>inserted(id)?medals.indexOf(id):null,
    takes:(cell,id)=>medals[cell]===id && !inserted(id),
    commit(medal,cell){if(cell!==null)interact('rightLift',{medal,cell,inWorld:true});}});
  let debugPanel;
  if(debug){
    debugPanel=document.createElement('details');debugPanel.id='gameDebug';debugPanel.innerHTML='<summary>Debug</summary><pre></pre>';
    const button=(label,run)=>{const b=document.createElement('button');b.textContent=label;b.onclick=run;debugPanel.append(b);return b;};
    for(const [label,pose] of Object.entries(data.jumps))button(label,()=>jump(...pose));
    button('Blackout + flashlight',startBlackout).id='debugBlackout';ui.append(debugPanel);
  }
  render();
  const boxes=[...objects.values()].filter(o=>o.def.model==='box203'), flickerMaterials=new Set();
  rooms[207].root.traverse(o=>{if(o.isMesh)for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m.name==='CircusFlicker')flickerMaterials.add(m);});
  // The first time the player walks up to the courtyard window, the shadow event starts by itself.
  const AUTO_WINDOW_DISTANCE=1.5, autoWindowPoint=new THREE.Vector3();let autoWindowBox=null, autoWindowTried=false;
  function autoCourtyardWindow(){
    if(autoWindowTried || state.flags.includes('shadowSeen'))return;
    const o=objects.get('courtyardWindow');if(!o)return;
    if(!autoWindowBox){o.hit.updateWorldMatrix(true,false);autoWindowBox=new THREE.Box3().setFromObject(o.hit);}
    autoWindowPoint.copy(camera.position);autoWindowPoint.y=THREE.MathUtils.clamp(autoWindowPoint.y,autoWindowBox.min.y,autoWindowBox.max.y);
    if(autoWindowBox.distanceToPoint(autoWindowPoint)<AUTO_WINDOW_DISTANCE && interact('courtyardWindow'))autoWindowTried=true;   // once only, even if the event is backed out of
  }
  // On the way out of room 205 with its key card: a noise behind the player, and whoever looks round finds that the other toys have turned.
  let noiseAt=null;
  function turnToys(){
    if(noiseAt!==null && performance.now()>=noiseAt){noiseAt=null;say(data.messages.toysNoise,true);}
    if(!state.flags.includes('cardFound') || state.flags.includes('toysTurned') || doorMessage || presentation.active)return;
    const {x,z}=camera.position,[dx,dz]=rooms[207].door.center;
    if(z>dz || Math.hypot(x-dx,z-dz)>1.3 || inPicture(rooms[207].toys.balls()))return;
    playSe('toys',.3);flag('toysTurned');render();noiseAt=performance.now()+350;
  }
  function update(t) {
    updateBlackout();
    turnToys();
    showObjective();
    corridorDecor.update(t);
    // Only what changes is written: the page watches these attributes (message-text.js).
    const busy=blackoutPhase!=='idle' || doorMessage || presentation.active || settingsUI.open, alone=busy || inventoryPhase!=='closed';
    if(bagButton.hidden!==busy)bagButton.hidden=busy;
    for(const b of [hintButton,settingsUI.button])if(b.hidden!==alone)b.hidden=alone;
    presentation.update(t);
    autoCourtyardWindow();
    if(liftOpening && doorObjects.get('leftLift').t===1){liftOpening=false;liftOpenedAt=performance.now();}   // real time: game time is frozen during the lift event
    if(liftOpenedAt!==null && performance.now()-liftOpenedAt>=1500){liftOpenedAt=null;liftMsgStep=1;presentation.message(data.messages.clownReveal);presentation.setBusy(false);}
    eventFigure.userData.update?.(t);
    paintingDrag.update();
    medallionDrag.update();
    for(const o of boxes)o.prop.update();
    if(!rooms[207].root.visible)return;
    const phase=t%9.7, gain=phase>8.7 && (Math.sin(t*51)>.2) ? .06 : 1;
    for(const m of flickerMaterials)m.color.setRGB(.18*gain,.125*gain,.062*gain);
  }
  // Back to a saved moment, whatever is going on now.
  function restore(saved){
    objectiveAt=liftOpenedAt=noiseAt=null;liftEventActive=liftOpening=false;liftMsgStep=0;
    say('');closeInventory();settingsUI.close();
    Object.assign(state,structuredClone(saved));
    blackoutPhase='idle';blackoutFade.style.opacity='0';if(state.items.includes('flashlight'))flashlight.restore();
    for(const o of objects.values())o.prop?.restore?.(state);
    render(true);
  }
  function debugStartChase(){
    if(!debug || ending() || state.flags.includes('leftElevatorOpened'))return;
    if(!state.items.includes('card'))state.items.push('card');
    beforeLeftLift();markUsed('card');apply(objects.get('leftLift').def.result);
  }
  return {
    ready:Promise.all([...objects.values()].map(o=>o.prop?.ready)),
    update,interact,select,unlock,say,queueObjective,has,relabel,restore,debugStartChase,
    objects,presentation,corridorDecor,showDecor:corridorDecor.show,eventFigure,paintingDrag,medallionDrag,dialControl,
    opens:id=>{const d=data.doors[id];return !d || !d.broken && (state.flags.includes(d.unlockFlag) || has(d.requires));},   // a door the player could open now
    reachable:id=>{const d=objects.get(id)?.def;return !!d && canReach(d.position,d.room);},
    snapshot:()=>structuredClone(state),
    onEvent:fn=>listeners.add(fn),
    get liftEventActive(){return liftEventActive;},
    get blackoutActive(){return blackoutPhase!=='idle';},
    // timeStopped: the hotel stands still. paused: the player cannot walk or tap, but time may go on.
    get timeStopped(){return settingsUI.open || doorMessage || liftEventActive || blackoutPhase!=='idle';},
    get paused(){return settingsUI.open || blackoutPhase!=='idle' || ending() || doorMessage || presentation.active || inventoryPhase!=='closed';},
  };
}
