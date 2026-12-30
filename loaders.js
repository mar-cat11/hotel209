import {LoadingManager, ImageLoader, RedFormat, ShaderChunk, Source, SRGBColorSpace, Texture, TextureLoader} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {assetUrl} from './version.js';
// Every baked light picture (textures/lm_*) holds the square root of the light, so that dark places keep fine steps:
// stored plainly, the dim corridor ceiling broke up into coloured blotches. Squared again here, for all materials.
const LIGHT='lightMapTexel.rgb * lightMapIntensity';
if(!ShaderChunk.lights_fragment_maps.includes(LIGHT))throw new Error('three.js changed how it reads light maps');
ShaderChunk.lights_fragment_maps=ShaderChunk.lights_fragment_maps.replace(LIGHT,'lightMapTexel.rgb * lightMapTexel.rgb * lightMapIntensity');
const manager=new LoadingManager().setURLModifier(url=>/^(blob:|data:)/.test(url)||/[?&]v=/.test(url)?url:assetUrl(url));
const decoder=new DRACOLoader(manager).setDecoderPath('./vendor/three/addons/libs/draco/gltf/').setWorkerLimit(2);
// Safari keeps bitmaps and canvases in its graphics process, and iOS may end that while the app is in the background. Everything
// comes back only from pictures the page itself holds: so the ones inside models are loaded as images, not as bitmaps (three.js's
// choice), and what is drawn on a canvas is kept as plain pixels.
export const gltfLoader=new GLTFLoader(manager).setDRACOLoader(decoder)
  .register(parser=>{parser.textureLoader=new TextureLoader(manager);return {name:'images, not bitmaps'};});
export function drawnTexture(canvas,colorSpace=SRGBColorSpace) {
  const t=new Texture(canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height));
  t.colorSpace=colorSpace;t.anisotropy=4;t.needsUpdate=true;return t;
}
export const loadGLTF=url=>gltfLoader.loadAsync(assetUrl(url));

// One decoded image per URL. Sampler transforms belong to Texture, pixels to Source.
// gray: a black-and-white picture stays one in the graphics memory, where it takes a quarter of a coloured one.
const images=new Map(), imageLoader=new ImageLoader(manager);
export function loadTexture(url,{gray=false,onLoad}={}) {
  const key=new URL(manager.resolveURL(url),document.baseURI).href, texture=new Texture();
  let entry=images.get(key);
  if(!entry){
    entry={source:new Source()};images.set(key,entry);
    entry.loaded=imageLoader.loadAsync(key).then(image=>{entry.source.data=image;});
    entry.loaded.catch(()=>images.delete(key));
  }
  texture.source=entry.source;if(gray)texture.format=RedFormat;
  entry.loaded.then(()=>{texture.needsUpdate=true;onLoad?.(texture);},()=>{});
  return texture;
}
// Resolves once every picture asked for so far can be drawn; rejects as soon as one of them cannot be read.
export const texturesReady=()=>Promise.all([...images.values()].map(entry=>entry.loaded));
