// Native Preferences keeps the slot outside WebView storage.
export const SAVE_KEY='hotel-save';
function preferences(){const c=window.Capacitor;if(!c?.isNativePlatform?.())return null;return c.Plugins?.Preferences??(c.isPluginAvailable?.('Preferences')?c.registerPlugin?.('Preferences'):null);}
export async function get(key){try{const p=preferences();return p?(await p.get({key})).value:localStorage.getItem(key);}catch{return null;}}
export async function set(key,value){try{const p=preferences();if(p)await p.set({key,value});else localStorage.setItem(key,value);return true;}catch(error){console.error(error);return false;}}
export async function readSave(){
  try{
    const s=JSON.parse(await get(SAVE_KEY)), {items,flags,used,placements,inserted}=s.state;
    const pose=!s.checkpoint || s.pose.length===4 && s.pose.every(Number.isFinite);   // a checkpoint also says where the player stands
    return s.version===1 && [items,flags,used].every(Array.isArray) && placements && inserted && pose?s:null;
  }catch{return null;}
}
