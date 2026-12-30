import {layout} from './layout.js';
import * as THREE from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {preloadClown} from './eventprops.js';
import {playSe,setLoopVolume,BGM_VOLUME} from './bgm.js';
import {collides} from './collision.js';
import {createEndings} from './endings.js';

// A 25 cm navigation grid shares the player's static walls and moving door boxes.
// Static cells and edges are built once; dynamic doors are checked only on replans.
export async function createChase({scene,camera,world,game,doors,specialDoors,sealRooms,jump,debug,messages}) {
  const asset=await preloadClown(), figure=clone(asset.scene), {pace,walk,sound}=layout.chase;
  // Baked hall lighting cannot illuminate a moving model. Give its albedo a
  // modest base illumination; the existing flashlight shader still controls blackout.
  figure.traverse(o=>{if(o.isMesh){const prepare=m=>{m=m.clone();m.emissive.copy(m.color);m.emissiveMap=m.map;m.emissiveIntensity=.32;return m;};o.material=Array.isArray(o.material)?o.material.map(prepare):prepare(o.material);}});
  figure.name='chasingClown';figure.visible=false;scene.add(figure);
  const mixer=new THREE.AnimationMixer(figure);
  const action=name=>{const clip=THREE.AnimationClip.findByName(asset.animations,name);if(!clip)throw new Error('clown.glb: '+name+' is missing');return mixer.clipAction(clip);};
  const idleAction=action('Idle'), walkAction=action('Walk'), rushAction=action('Rush');
  // idle -> walk -> rush by weight; walk and rush share one phase (`cycle`) and are posed by time, never played.
  function blend(moving,rush){idleAction.setEffectiveWeight(1-moving);walkAction.setEffectiveWeight(moving*(1-rush));rushAction.setEffectiveWeight(moving*rush);}
  function pose(phase){for(const a of [walkAction,rushAction])a.time=phase*a.getClip().duration;}
  function playAll(){for(const a of [idleAction,walkAction,rushAction])a.reset().play();walkAction.timeScale=rushAction.timeScale=0;}
  playAll();blend(1,0);mixer.update(0);
  const {spawn,grid,clear:clearBounds}=layout.chase, {step,width,height,playerRadius}=grid, count=width*height;
  const navWorld={...world,playerRadius}, emptyWorld={playerRadius,obstacles:[]};
  const points=Array.from({length:count},(_,i)=>[i%width*step,Math.floor(i/width)*step]);
  const inside=(x,z)=>layout.chase.corridors.some(([x1,z1,x2,z2])=>x>=x1&&x<=x2&&z>=z1&&z<=z2) ||
    Object.values(world.rooms).some(r=>x>=r.bounds[0]&&x<=r.bounds[2]&&z>=r.bounds[1]&&z<=r.bounds[3]);
  function clear(a,b,boxes=[],w=navWorld) {
    const n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.08));
    for(let i=0;i<=n;i++)if(collides(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n,w,boxes))return false;
    return true;
  }
  const free=points.map(([x,z])=>inside(x,z)&&!collides(x,z,navWorld));
  const edges=points.map((p,i)=>free[i]?[i-1,i+1,i-width,i+width].filter(j=>j>=0&&j<count&&free[j]&&Math.hypot(points[j][0]-p[0],points[j][1]-p[1])<.26&&clear(p,points[j])):[]);
  let active=false, ended=false, saved=null, path=[], replan=0, detour=0, elapsed=0, movieTime=0, phase='idle', cycle=0, moving=0, hurry=0, music=false, film=null, view=null;
  const endings=createEndings(asset,specialDoors.get('leftLift').leaves,footstep);
  // Pose from distance moved. Each half cycle plants a foot: its sound follows the metres left between clown and player.
  function stride(metres,gap,dt){
    const target=dt?THREE.MathUtils.clamp((metres/dt-walk.mix[0])/(walk.mix[1]-walk.mix[0]),0,1):0;
    hurry+=(target-hurry)*(1-Math.exp(-dt*4));moving=Math.min(1,moving+dt/.4);blend(moving,hurry);
    const before=Math.floor(cycle*2);cycle+=metres/(walk.stride+(walk.rushStride-walk.stride)*hurry);pose(cycle%1);
    if(Math.floor(cycle*2)!==before)footstep(gap);
  }
  function footstep(gap){const v=sound.step*Math.max(0,1-gap/sound.reach)**1.6;if(v>.01)playSe('clown',v,.95+Math.random()*.1);}
  function setMusic(chasing,bgm=chasing?0:BGM_VOLUME){music=chasing;setLoopVolume('chase',chasing?sound.music:0);setLoopVolume('bgm',bgm);}
  const overlay=document.createElement('div');overlay.id='chaseEnding';overlay.hidden=true;
  overlay.innerHTML=messages.endingUI;document.body.append(overlay);
  const button=overlay.querySelector('button'),restart=overlay.querySelector('.restart');
  restart.onclick=e=>{e.preventDefault();e.stopPropagation();location.reload();};
  // Retry always starts where the lift-event camera stood, facing the left lift (not where the card was used).
  function checkpoint(){saved={state:game.snapshot(),pose:[...layout.chase.startPose],doors:doors.save()};}
  function start(){if(active||ended)return;if(!saved)checkpoint();
    jump(...layout.chase.startPose);   // first start and retries both begin where the lift-event camera stood
    // Seal guest rooms immediately, including leaves partway through an animation.
    sealRooms();
    specialDoors.get('rightLift')?.closeDoor?.();
    mixer.stopAllAction();cycle=hurry=0;moving=game.liftEventActive?0:1;playAll();blend(moving,0);pose(0);mixer.update(0);
    setMusic(false,0);   // the BGM stops as the door opens; the chase music comes in when the clown starts walking
    active=true;figure.position.set(spawn[0],0,spawn[1]);figure.rotation.y=-Math.PI/2;figure.visible=true;path=[];replan=0;elapsed=0;
  }
  game.onEvent(e=>{if(e==='leftElevatorOpened')start();});
  function showResult(win){
    phase='result';setMusic(false);overlay.style.backgroundColor='#000';overlay.dataset.phase=phase;
    const label=overlay.querySelector('div');if(win)label.innerHTML=messages.clearResult;else label.textContent=messages.caughtResult;
    button.hidden=win;restart.hidden=!win;if(!win)button.focus({preventScroll:true});
  }
  // The chase is over: either way out has its film (endings.js), drawn under the overlay, then the result.
  function end(won){
    ended=true;active=false;figure.visible=false;document.body.classList.add('chaseEnded');
    phase=overlay.dataset.phase='movie';overlay.dataset.result=won?'clear':'caught';overlay.hidden=false;overlay.classList.add('shown');
    overlay.querySelector('div').textContent='';button.hidden=true;
    film=won?endings.escaped:endings.caught;movieTime=0;film.start?.(camera);if(!won)setMusic(false,0);playFilm(0);
  }
  function playFilm(dt){
    movieTime+=dt;const frame=film.frame(movieTime,camera);view=frame.view;
    if(view){view.camera.aspect=camera.aspect;view.camera.updateProjectionMatrix();}
    overlay.style.backgroundColor=`rgba(0,0,0,${THREE.MathUtils.clamp(frame.black,0,1)})`;
    if(music&&movieTime>=film.shut){setMusic(false,0);playSe('lift');}   // the doors shut on the chase music
    if(movieTime>=film.length)showResult(film===endings.escaped);
  }
  // Retry: back to the moment before the lift was opened.
  button.onclick=e=>{
    e.preventDefault();e.stopPropagation();if(phase!=='result'||overlay.dataset.result!=='caught')return;
    game.restore(saved.state);doors.restore(saved.doors);jump(...saved.pose);
    figure.visible=ended=active=false;phase='idle';path=[];
    overlay.hidden=true;overlay.classList.remove('shown');overlay.style.backgroundColor='';document.body.classList.remove('chaseEnded');
  };
  // loose: the clown itself may stand slightly inside a collision margin; then take the closest free cell within 1.5 m.
  function nearest(p,boxes,loose=false){let best=-1,distance=.8;for(let i=0;i<count;i++){if(!free[i])continue;const q=points[i],d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<distance&&clear(p,q,boxes)){best=i;distance=d;}}
    if(best<0&&loose&&collides(p[0],p[1],navWorld,boxes)){distance=1.5;for(let i=0;i<count;i++){if(!free[i])continue;const q=points[i],d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<distance){best=i;distance=d;}}}
    return best;}
  function route(boxes){
    const a=[figure.position.x,figure.position.z], b=[camera.position.x,camera.position.z];
    if(clear(a,b,boxes)){path=[b];return;}
    const from=nearest(a,boxes,true),to=nearest(b,boxes);path=[];if(from<0||to<0)return;
    const parent=new Int32Array(count).fill(-1),queue=new Int32Array(count);let head=0,tail=1;queue[0]=from;parent[from]=from;
    while(head<tail&&parent[to]<0){const i=queue[head++];for(const j of edges[i])if(parent[j]<0&&clear(points[i],points[j],boxes,emptyWorld)){parent[j]=i;queue[tail++]=j;}}
    if(parent[to]<0)return;
    let i=to;const ids=[i];while(i!==from){i=parent[i];ids.push(i);}ids.reverse();
    const raw=[...ids.map(i=>points[i]),b];let current=a,k=0;
    // After a blocked shortcut (corner clipping), follow the grid cell by cell for a moment.
    if(detour>0){path=raw;return;}
    while(k<raw.length){let next=k;while(next+1<raw.length&&clear(current,raw[next+1],boxes))next++;path.push(raw[next]);current=raw[next];k=next+1;}
  }
  function update(dt,realDt=dt){
    if(phase==='movie'){playFilm(dt);return;}
    if(active && game.liftEventActive){mixer.update(realDt);return;}
    if(active && !music)setMusic(true);
    if(!active||game.paused)return;
    // The figure waits inside until the sliding door is completely open.
    if(specialDoors.get('leftLift').t<1)return;
    elapsed+=dt;replan-=dt;detour-=dt;const boxes=[...doors.obstacles.values()];
    // Exit doors (room doors stay sealed during the chase) open by themselves when the clown reaches them.
    const exits=['exitNorth','exitSouth'].filter(id=>game.has({flags:[id+'Unlocked']})).map(id=>specialDoors.get(id));
    for(const d of exits)if(!d.dir&&Math.hypot(d.center[0]-figure.position.x,d.center[1]-figure.position.z)<1.3)d.openDoor();
    const me=[figure.position.x,figure.position.z],you=[camera.position.x,camera.position.z];
    // Within 3 m and in sight: head straight for the player every frame (grid replans lag behind side-steps).
    if(Math.hypot(me[0]-you[0],me[1]-you[1])<3&&clear(me,you,boxes))path=[you];
    else if(replan<=0){const shut=new Set(exits.filter(d=>!d.open).map(d=>d.box()));route(boxes.filter(b=>!shut.has(b)));replan=.35;}
    let gap=0,from=me;for(const q of path){gap+=Math.hypot(q[0]-from[0],q[1]-from[1]);from=q;}
    const ramp=Math.min(1,.12+.88*elapsed/5);   // slow first steps, full speed after 5 s
    const speed=pace.near+(pace.far-pace.near)*THREE.MathUtils.clamp((gap-pace.nearGap)/(pace.farGap-pace.nearGap),0,1);
    let travel=speed*ramp*dt;const planned=travel;
    while(travel>0&&path.length){const q=path[0],p=[figure.position.x,figure.position.z],distance=Math.hypot(q[0]-p[0],q[1]-p[1]);if(distance<.01){path.shift();continue;}
      const amount=Math.min(travel,distance),x=p[0]+(q[0]-p[0])*amount/distance,z=p[1]+(q[1]-p[1])*amount/distance;
      if(!collides(p[0],p[1],navWorld,boxes)&&!clear(p,[x,z],boxes)){path=[];replan=0;detour=1;break;}
      figure.rotation.y=Math.atan2(q[0]-p[0],q[1]-p[1])+Math.PI;figure.position.set(x,0,z);travel-=amount;
    }
    stride(Math.max(planned-travel,.3*dt),gap,dt);mixer.update(dt);   // shuffle on the spot while a door opens
    const a=[figure.position.x,figure.position.z],b=[camera.position.x,camera.position.z];
    if(Math.hypot(a[0]-b[0],a[1]-b[1])<1.2&&clear(a,b,boxes)){end(false);return;}
    if(camera.position.x<clearBounds.maxX&&camera.position.x>clearBounds.minX&&Math.abs(camera.position.z-clearBounds.z)<clearBounds.halfDepth)end(true);
  }
  if(debug){const b=document.createElement('button');b.id='debugChase';b.textContent=messages.debugChase;b.onclick=()=>{if(active||ended)return;game.debugStartChase();};document.querySelector('#gameDebug').append(b);}
  return {
    figure,update,checkpoint,
    get savedCheckpoint(){return saved?structuredClone(saved):null;},
    get movie(){return phase==='movie'?view:null;},   // {scene,camera} to draw instead of the hotel
    get active(){return active;},
    get ended(){return ended;},
    stats:()=>({active,ended,phase,elapsed,movieTime,position:figure.position.toArray(),path:path.map(p=>[...p]),animation:game.liftEventActive?'Idle':'Walk'}),
  };
}
