// The two films that end the chase. The clown walks up out of the dark with one light on its face:
//   caught   until its face fills the picture
//   escaped  the player turns round in the lift, and the doors shut just before it gets there
// They have a scene of their own, so the hotel's flashlight and blackout do not touch them.
import * as THREE from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {layout} from './layout.js';
import {SLIDE} from './liftdoors.js';

const {clamp, lerp, smoothstep, euclideanModulo} = THREE.MathUtils;
const STRIDE = layout.chase.walk.stride, PACE = .8;   // metres in one cycle of the clown's walk; m/s up to the lift
const TURN = .7;                           // escaped, in seconds: facing the doors,
const CLOSING = 1.2, SHUT = 5.6;           //   the doors start to close, and meet,
const FADE = 6.4;                          //   and the picture begins to go
const DOORS = 1.3, REACH = .72;            // metres: camera to doors, how far the clown's hands are ahead of it

export function createEndings(asset, leaves, onStep) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, .01, 30); scene.background = new THREE.Color(0);
  const figure = clone(asset.scene), mixer = new THREE.AnimationMixer(figure), walk = mixer.clipAction(THREE.AnimationClip.findByName(asset.animations, 'Walk'));
  figure.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.emissiveIntensity = 0; } });
  figure.rotation.y = Math.PI; scene.add(figure); walk.timeScale = 0; walk.play(); mixer.update(0);   // the rig faces local -Z
  const head = figure.getObjectByName('head'), face = new THREE.Vector3();
  const light = new THREE.SpotLight(0xe7d9cf, 3, 12, .25, .85, 1); scene.add(light, light.target, new THREE.HemisphereLight(0x8593ab, 0x030304, .009));
  const doors = new THREE.Group(); doors.rotation.y = Math.PI / 2; doors.position.z = -DOORS; scene.add(doors);
  for (const leaf of leaves) {
    const own = leaf.clone(); own.position.set(0, 0, 0); doors.add(own);
    own.traverse(o => {
      if (!o.isMesh) return;
      const {map, name} = o.material, metal = name === 'DoorMetal';   // a trace of its own light shows the doors before they reach the beam
      o.material = new THREE.MeshStandardMaterial({map, color: metal ? 0x6c767f : 0x0c0c0c, roughness: .55, metalness: metal ? .5 : 0, emissive: metal ? 0x3c4248 : 0, emissiveMap: map, emissiveIntensity: .3});
    });
  }
  let from, steps;
  // The clown `away` metres from the camera, at `phase` of its walk, with the light on its face from `side`.
  function clown(away, phase, height, side) {
    figure.position.z = -away; walk.time = euclideanModulo(phase, 1) * walk.getClip().duration; mixer.update(0);
    figure.updateMatrixWorld(true); head.getWorldPosition(face);
    camera.position.set(0, face.y + height, .12); camera.lookAt(0, face.y + height - .02, -6);
    light.position.set(side, camera.position.y + .25, .5); light.target.position.set(face.x, face.y + .02, face.z);
    const distance = light.position.distanceTo(light.target.position);
    light.angle = Math.min(.75, Math.atan(.7 / distance)); light.intensity = distance * .55;
  }
  return {
    // Which of them plays at t seconds: {scene, camera} to draw instead of the hotel (null: still the hotel), and how black it is over it.
    caught: {length: 5.7, frame(t) {
      const left = 5.28 * (1 - clamp((t - .8) / 4.3, 0, 1));   // it stops at the point of the walk (.91) where the rolling head comes upright
      doors.visible = false; light.penumbra = .85; camera.fov = 45; clown(.27 + left, .91 - left / STRIDE, .12, -.35);
      return {view: t < .45 ? null : {scene, camera}, black: t < .8 ? t / .45 : t < 1.15 ? 1 - (t - .8) / .35 : (t - 5.1) / .45};
    }},
    escaped: {length: FADE + 1.6 + 2, shut: SHUT, start(player) {
      from = {yaw: player.rotation.y, pitch: player.rotation.x, turn: euclideanModulo(Math.PI / 2 - player.rotation.y, 2 * Math.PI) - Math.PI}; steps = 0;   // the shorter way round to face the doors
    }, frame(t, player) {
      const k = smoothstep(t, 0, TURN); player.rotation.set(lerp(from.pitch, 0, k), from.yaw + from.turn * k, 0);
      const left = PACE * Math.max(0, SHUT - t), phase = .91 - left / STRIDE, half = SLIDE * (1 - clamp((t - CLOSING) / (SHUT - CLOSING), 0, 1) ** 1.15);
      doors.visible = true; light.penumbra = 1; doors.children.forEach((leaf, i) => { leaf.position.z = (i ? 1 : -1) * half; });
      clown(DOORS + REACH + left, phase, .04, -.18); camera.fov = lerp(50, 30, smoothstep(t, .8, SHUT));
      if (t > SHUT) camera.rotation.x += .004 * Math.exp((SHUT - t) * 9) * Math.sin((t - SHUT) * 42);   // the doors meet with a jolt
      const step = Math.floor(phase * 2); if (t > TURN && t < SHUT && step !== steps) onStep(left); steps = step;
      return {view: t < TURN ? null : {scene, camera}, black: t < TURN + .1 ? (t - .15) / .4 : t < 1.2 ? 1 - (t - TURN - .1) / .4 : (t - FADE) / 1.6};
    }},
  };
}
