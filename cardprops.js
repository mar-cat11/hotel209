import {ownResources} from './resources.js';
import * as THREE from 'three';
import {hallEnv} from './hallenv.js';
// ISO ID-1 dimensions in metres; radius 3.18 mm, thickness 0.8 mm.
const W=.0856,H=.054,R=.00318,T=.0008;
let faces;
function drawFaces(){
 const draw=paint=>{const c=document.createElement('canvas');c.width=856;c.height=540;const g=c.getContext('2d');g.fillStyle='#f5f0e3';g.fillRect(0,0,856,540);paint(g);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;};
 const front=draw(g=>{
  g.strokeStyle='#b49c65';g.lineWidth=5;g.strokeRect(30,30,796,480);g.fillStyle='#493719';g.font='42px Georgia';g.textAlign='center';g.fillText('◇',428,135);
  g.font='bold 72px Georgia';g.fillText('HOTEL',428,208);g.font='20px sans-serif';g.fillText('GUEST KEY',428,250);
  g.fillStyle='#c5ae70';g.beginPath();g.roundRect(100,315,100,75,10);g.fill();g.strokeStyle='#8e794d';g.lineWidth=3;g.stroke();   // chip
  g.beginPath();for(const y of [340,365]){g.moveTo(100,y);g.lineTo(200,y);}for(const x of [130,170]){g.moveTo(x,315);g.lineTo(x,390);}g.stroke();
  g.fillStyle='#493719';g.font='34px sans-serif';g.fillText('→',722,440);});
 const back=draw(g=>{
  const stripe=g.createLinearGradient(0,60,0,190);stripe.addColorStop(0,'#2b241e');stripe.addColorStop(.5,'#171310');stripe.addColorStop(1,'#241e19');g.fillStyle=stripe;g.fillRect(0,60,856,130);
  g.strokeStyle='#cfc4a6';g.lineWidth=3;for(const y of [330,372,414]){g.beginPath();g.moveTo(70,y);g.lineTo(560,y);g.stroke();}
  g.fillStyle='#493719';g.font='42px Georgia';g.textAlign='center';g.fillText('◇',700,385);});
 return [front,back];
}
export function buildCard(renderer){
 const s=new THREE.Shape(),x=-W/2,y=-H/2;s.moveTo(x+R,y);s.lineTo(x+W-R,y);s.quadraticCurveTo(x+W,y,x+W,y+R);s.lineTo(x+W,y+H-R);s.quadraticCurveTo(x+W,y+H,x+W-R,y+H);s.lineTo(x+R,y+H);s.quadraticCurveTo(x,y+H,x,y+H-R);s.lineTo(x,y+R);s.quadraticCurveTo(x,y,x+R,y);
 const plastic=(name,extra)=>Object.assign(new THREE.MeshStandardMaterial({roughness:.32,envMap:renderer?hallEnv(renderer):null,envMapIntensity:.6,...extra}),{name});
 const g=new THREE.Group();g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s,{depth:T,bevelEnabled:false,curveSegments:8}),plastic('CircusCard',{color:0xd8d0bd})));
 const face=new THREE.ShapeGeometry(s,16),pos=face.attributes.position,uv=face.attributes.uv;for(let i=0;i<pos.count;i++)uv.setXY(i,(pos.getX(i)+W/2)/W,(pos.getY(i)+H/2)/H);
 faces??=drawFaces();
 faces.forEach((map,i)=>{const m=new THREE.Mesh(face,plastic('CircusCard',{map}));m.position.z=i?-.00001:T+.00001;m.rotation.y=i?Math.PI:0;g.add(m);});
 return ownResources(g,{geometry:true});
}
