import {loadGLTF, loadTexture} from './loaders.js';
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
// Far landmarks take their own weak haze instead of the corridor fog.
function hazy(material){
 material.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <fog_fragment>','#ifdef USE_FOG\ngl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,min(.12,vFogDepth*.000035));\n#endif');};
 material.customProgramCacheKey=()=>'seaLandmarkHaze';return material;
}
// Many small unlit parts -> one mesh that keeps their colours: one draw call instead of one per part.
function mergeParts(group){
 group.updateMatrixWorld(true);const parts=[];
 group.traverse(o=>{if(!o.isMesh)return;const g=(o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()).applyMatrix4(o.matrixWorld);for(const k of ['uv','normal'])g.deleteAttribute(k);
  const c=o.material.color;g.setAttribute('color',new THREE.Float32BufferAttribute(Array.from({length:g.attributes.position.count},()=>[c.r,c.g,c.b]).flat(),3));parts.push(g);o.geometry.dispose();});
 return new THREE.Mesh(mergeGeometries(parts),hazy(new THREE.MeshBasicMaterial({vertexColors:true})));
}
let clownAsset;
export function preloadClown(){
 if(!clownAsset)clownAsset=loadGLTF('models/clown.glb').catch(error=>{clownAsset=null;throw error;});
 return clownAsset;
}
// Shared world landmarks; silhouettes remain inexpensive.
export function buildEventProps(scene,rooms,data,renderer){
 const dark=new THREE.MeshBasicMaterial({color:0x080f16});
 const figure=new THREE.Group();figure.name='eventClown';figure.position.set(19.15,0,22.25);figure.rotation.y=Math.PI;rooms[220].root.add(figure);
 preloadClown().then(asset=>{
  const mixer=new THREE.AnimationMixer(asset.scene);let last;
  figure.add(asset.scene);mixer.clipAction(THREE.AnimationClip.findByName(asset.animations,'Idle')).play();mixer.update(0);
  figure.userData.actions=asset.animations.map(a=>a.name);
  figure.userData.update=t=>{if(last!==undefined && figure.visible && figure.parent.visible)mixer.update(Math.min(.1,t-last));last=t;};
 });
 // The lit cloth that shows the shadow: between the window's sashes (their inner face is at z 21.848) and the real sheer behind
 // it (court_detail.py; its folds reach forward to 21.91), over the whole width of the glass.
 const curtainPos=new THREE.Vector3(19.30,1.27,21.872),CLOTH=[3.32,2.40],SHADOW=2.40;
 // A small one-time shadow capture, softened on the fabric: no per-frame extra pass.
 const shadowTarget=new THREE.WebGLRenderTarget(128,256,{depthBuffer:true});
 const hazeMaterial=new THREE.ShaderMaterial({name:'220CurtainHaze',
  uniforms:{shadowMap:{value:shadowTarget.texture}},side:THREE.DoubleSide,transparent:false,depthWrite:true,
  vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform sampler2D shadowMap;varying vec2 vUv;const float WIDTH=${CLOTH[0].toFixed(2)},SHADOW=${SHADOW.toFixed(2)};
   void main(){float shadow=0.,x=(vUv.x-.5)*WIDTH;vec2 at=vec2(x/SHADOW+.5,vUv.y);for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
    vec2 offset=vec2(float(i)/128.,float(j)/256.)*1.6;
    shadow+=1.-texture2D(shadowMap,at+offset).r;}shadow/=25.;
    float folds=sin(x*31.+1.6*sin(x*3.7))*.030+sin(x*67.+sin(x*5.1))*.012;
    float glow=exp(-length((at-vec2(.63,.48))*vec2(2.,1.5))*2.)*.13;
    vec3 fabric=(vec3(.40,.37,.31)+folds+glow)*mix(1.,.16,smoothstep(.85,1.62,abs(x)));   // the drapes darken both ends
    gl_FragColor=vec4(fabric*(1.-shadow*.72),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
 const hazeCloth=new THREE.PlaneGeometry(...CLOTH);
 const haze=new THREE.Mesh(hazeCloth,hazeMaterial);haze.name='220CurtainHaze';haze.position.copy(curtainPos);scene.add(haze);figure.userData.haze=haze;
 preloadClown().then(()=>{
  const shadowScene=new THREE.Scene();shadowScene.background=new THREE.Color(0xffffff);
  shadowScene.overrideMaterial=new THREE.MeshBasicMaterial({color:0x000000});
  const shadowCamera=new THREE.OrthographicCamera(-1.20,1.20,1.20,-1.20,.01,5);
  shadowCamera.position.set(19.30,1.27,20.5);shadowCamera.lookAt(19.30,1.27,22.25);
  shadowScene.add(figure);shadowScene.updateMatrixWorld(true);
  const previous=renderer.getRenderTarget();renderer.setRenderTarget(shadowTarget);renderer.render(shadowScene,shadowCamera);renderer.setRenderTarget(previous);
  rooms[220].root.add(figure);shadowScene.overrideMaterial.dispose();
 });
 // A thin round beam from a to b.
 const branch=(group,a,b,r)=>{
  const from=new THREE.Vector3(...a),to=new THREE.Vector3(...b),along=to.clone().sub(from);
  const m=new THREE.Mesh(new THREE.CylinderGeometry(r*.65,r,along.length(),5),dark);
  m.position.copy(from).add(to).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),along.normalize());group.add(m);
 };
 const island=new THREE.Group();
 for(const [x,y,z,sx,sy,sz] of [[0,1,0,12,2.6,5],[-9,.4,1,6,1.3,3],[9,.3,-1,7,1.2,3],[-3,2,0,5,2.4,4],[5,1.6,0,4,2,3]]){const m=new THREE.Mesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshBasicMaterial({color:0x101b24}));m.position.set(x,y,z);m.scale.set(sx,sy,sz);island.add(m);}
 // Crooked wind-bent pines, with uneven rounded needle clusters.
 for(const [x,h,lean] of [[-7,5,-1.4],[-2,7,-2.1],[5,5.5,-1.6]]){
  const points=[[x,2,0],[x+.35,h*.48,0],[x+lean*.45,h*.72,.1],[x+lean,h+1.5,0]];
  for(let i=1;i<points.length;i++)branch(island,points[i-1],points[i],.25-i*.045);
  for(const [j,t,reach,rise] of [[0,.46,-2.0,.3],[1,.61,1.7,.6],[2,.77,-2.5,.45],[3,.91,1.2,.25],[4,1,-1.1,.5]]){
   const y=2+(h-.5)*t,stem=x+lean*t*t,tip=stem+reach;
   branch(island,[stem,y,0],[tip,y+rise,0],.09);
   for(let k=0;k<5;k++){
    const leaf=new THREE.Mesh(new THREE.IcosahedronGeometry(1,1),dark);
    leaf.position.set(tip+(k-2)*.48,y+rise+Math.sin(k*2.3+j)*.23,(k%2)*.35);
    leaf.scale.set(.65+(k%3)*.16,.36+(k%2)*.2,.55);leaf.rotation.z=(k-2)*.17;
    island.add(leaf);
   }
  }
 }
 const land=mergeParts(island);land.rotation.y=Math.PI/2;land.name='seaIsland';land.position.set(-90,-4.2,4.8);scene.add(land);
 const ship=new THREE.Group(),side=new THREE.Shape([[-4,.6],[4,.6],[3.2,-.35],[-2.7,-.4]].map(p=>new THREE.Vector2(...p)));
 const hull=new THREE.Mesh(new THREE.ExtrudeGeometry(side,{depth:1.5,bevelEnabled:false}),dark);hull.position.z=-.75;ship.add(hull);
 const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.9,.7,1.2),dark);cabin.position.set(1.4,.9,0);ship.add(cabin);
 for(const [x,h] of [[-1.7,6],[.8,6.7]]){branch(ship,[x,.5,0],[x,h,0],.055);branch(ship,[x-1.5,1.1,0],[x+1.6,1.1,0],.04);for(const end of [-3.5,3.5])branch(ship,[x,h,0],[end,.6,.45],.012);}
 branch(ship,[-4,.6,0],[-5,1.1,0],.045);
 const boat=mergeParts(ship);boat.name='seaShip';boat.rotation.y=Math.PI/2;boat.position.set(-24,-4.2,16.5);boat.scale.setScalar(.65);
 const glow=new THREE.Mesh(new THREE.PlaneGeometry(.22,.25),hazy(new THREE.MeshBasicMaterial({color:0xffca69,toneMapped:false,side:THREE.DoubleSide})));glow.position.set(1.5,.93,.61);boat.add(glow);scene.add(boat);
 const d=data.interactables.find(d=>d.id==='hieroglyph');const texture=loadTexture('textures/props2_hieroglyph.jpg');texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
 const g=new THREE.Group(),wood=new THREE.MeshBasicMaterial({color:0x302018}),edge=new THREE.MeshBasicMaterial({color:0x513a27});
 const box=(w,h,t,x,y,z,mat)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,t),mat);m.position.set(x,y,z);g.add(m);};
 box(.99,.685,.0575,0,0,-.00625,wood);const art=new THREE.Mesh(new THREE.PlaneGeometry(.90,.604),new THREE.MeshBasicMaterial({map:texture}));art.position.z=.026;g.add(art);
 for(const x of [-.466,.466]){box(.036,.65,.04,x,0,.028,wood);box(.006,.612,.008,x-Math.sign(x)*.018,0,.049,edge);}
 for(const y of [-.321,.321]){box(.9,.036,.04,0,y,.028,wood);box(.9,.006,.008,0,y-Math.sign(y)*.018,.049,edge);}
 g.position.fromArray(d.position);g.rotation.y=d.rotation;rooms[d.room].root.add(g);
 return figure;
}
