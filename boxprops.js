import {loadGLTF} from './loaders.js';
import {buildDialLock} from './dialprops.js';
import * as THREE from 'three';

import {buildKey,loadKeyModel} from './keyprops.js';
import {buildMedallionPickup} from './liftprops.js';
import {hallEnv} from './hallenv.js';

const assets=new Map();
function loadBox(name){
 if(!assets.has(name))assets.set(name,(async()=>{
  return (await loadGLTF(`models/${name}.glb`)).scene;
 })().catch(error=>{assets.delete(name);throw error;}));
 return assets.get(name);
}
export function preloadBoxProps(){return Promise.all(['box203','steelbox'].map(loadBox).concat(['key205','emergency'].map(loadKeyModel)));}
// A key lying on the floor of its box, towards the back (-z) where the front wall does not hide it from the player.
// The exit key is modelled upright, facing +z, so it is laid on its back.
const KEY_IN_BOX={key205:{at:[.012,.013,-.04],turn:-.5,tip:0},emergency:{at:[-.004,.0215,-.034],turn:.32,tip:-Math.PI/2}};
function buildBoxKey(renderer,d){
 const group=new THREE.Group(),holder=new THREE.Group(),{at,turn,tip}=KEY_IN_BOX[d.itemModel];holder.position.set(...at);holder.rotation.y=turn;group.add(holder);
 const ready=buildKey(d.itemModel,renderer).then(k=>{k.rotation.x=tip;holder.add(k);});
 return {group,ready,sync:state=>{holder.visible=!state.flags.includes(d.takenFlag);}};
}
// The rooms' light is baked, so a box shows its own colours whatever stands around it; bare steel also mirrors the hall.
function boxMaterial(m,steel,renderer){
 const {name,map,color,side,transparent,opacity}=m;
 return steel&&m.metalness>.5
  ?new THREE.MeshStandardMaterial({name,map,color,metalness:.85,roughness:.42,envMap:hallEnv(renderer),envMapIntensity:1.5,emissive:color,emissiveMap:map,emissiveIntensity:.22})
  :new THREE.MeshBasicMaterial({name,map,color,side,transparent,opacity});
}
// A lidded box with a key or a medal inside. `ready` resolves when it can be shown; the game waits for that before it starts.
export function buildBox(renderer, d) {
 const group=new THREE.Group(), hit=new THREE.Mesh(new THREE.BoxGeometry(...(d.kind==='dial'?[.38,.32,.24]:[.33,.17,.23])),new THREE.MeshBasicMaterial({visible:false}));
 hit.position.y=.075;group.add(hit);
 const key=d.itemModel in KEY_IN_BOX, content=key?buildBoxKey(renderer,d):buildMedallionPickup(renderer,{motif:d.motif,diameter:.075,once:d.takenFlag});
 content.group.name=d.id+(key?'_key':'_medallion');if(!key)content.group.position.y=.012;group.add(content.group);
 const dial=d.id==='dialBox'?buildDialLock(renderer):null;if(dial)group.add(dial.group);
 let lid=null, lamp=null, latest={flags:[]}, progress=0, opening=null, started=0, resolveOpen;
 const setAngle=()=>{if(lid)lid.rotation.x=-progress*Math.PI*.58;};
 const prop={
  group,hit,dial,
  restore(state){progress=state.flags.includes(d.openedFlag)?1:0;opening=null;setAngle();},
  presenting(active){content.group.visible=!active;},
  sync(state){
   const unlocked=state.flags.includes(d.unlockFlag);latest=state;
   dial?.sync(unlocked);content.sync(state);if(lamp)lamp.material.color.setHex(unlocked?0x18ed48:0x640908);
   if(state.flags.includes(d.openedFlag)){progress=1;setAngle();}
  },
  open(){
   if(progress===1)return Promise.resolve();
   if(!opening){started=performance.now();opening=new Promise(resolve=>{resolveOpen=resolve;});}
   return opening;
  },
  update(){
   dial?.update();if(!opening)return;
   progress=Math.min(1,(performance.now()-started)/400);setAngle();
   if(progress===1){opening=null;resolveOpen();}
  },
 };
 prop.ready=Promise.all([loadBox(d.boxModel??'box203'),content.ready]).then(([source])=>{
  const model=source.clone(true), materials=new Map();
  const own=m=>{if(!materials.has(m))materials.set(m,boxMaterial(m,d.boxModel==='steelbox',renderer));return materials.get(m);};
  model.traverse(o=>{if(o.isMesh)o.material=Array.isArray(o.material)?o.material.map(own):own(o.material);});
  group.add(model);lid=model.getObjectByName('lid');lamp=model.getObjectByName('lamp');
  prop.assetsReady=true;prop.sync(latest);setAngle();
 });
 return prop;
}
