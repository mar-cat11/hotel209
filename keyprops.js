// The room key and the emergency-exit key (models/key205.glb, models/emergency.glb, made by work/keys/make_keys.py).
// In a box in the dark nothing but a blurred hall lights them, so there every material also glows a little in its own colours.
import {ownResources} from './resources.js';
import {loadGLTF} from './loaders.js';
import * as THREE from 'three';
import {hallEnv} from './hallenv.js';
const GLOW={Brass:.26,Tag:.45,Steel:.28,TagBody:.5,TagFace:.6};
const sources=new Map();
export function loadKeyModel(id){
 if(!sources.has(id))sources.set(id,loadGLTF(`models/${id}.glb`).then(a=>a.scene).catch(error=>{sources.delete(id);throw error;}));
 return sources.get(id);
}
// Resolves to a Group that owns only its materials. lit: shown where the scene has lights of its own (held up, or drawn for the bag).
export async function buildKey(id,renderer,lit=false){
 const model=(await loadKeyModel(id)).clone(true),env=renderer?hallEnv(renderer):null,done=new Map();
 model.traverse(o=>{if(!o.isMesh)return;
  if(!done.has(o.material)){
   const m=o.material.clone();
   Object.assign(m,{envMap:env,emissive:m.map?new THREE.Color(1,1,1):m.color.clone(),emissiveMap:m.map,emissiveIntensity:lit?0:GLOW[m.name]});done.set(o.material,m);
  }
  o.material=done.get(o.material);});
 return ownResources(model);
}
