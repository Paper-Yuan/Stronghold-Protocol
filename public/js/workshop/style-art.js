import {STYLES} from '/client-shared/workshop-map.js';
import { t } from '../../../shared/i18n.js';
export const artPath=(key,kind)=>'/workshop/art/'+key+'-'+kind+'.webp';
const cache=new Map();
export async function imageAt(url){
  const img=new Image();
  img.crossOrigin='anonymous';
  img.src=url;
  await img.decode();
  return img;
}
export function loadStyleImages(key){
  if(!Object.hasOwn(STYLES,key)||key==='metal')return Promise.reject(Error(t('未知材质')));
  if(!cache.has(key))cache.set(key,Promise.all([imageAt(artPath(key,'atlas')),imageAt(artPath(key,'environment'))]).then(([D,BG])=>({D,BG})).catch(e=>{cache.delete(key);throw e;}));
  return cache.get(key);
}

let marks;
export function effectOverlays(){
  if(!marks)marks=Promise.all(['infection','mire','deepsea','smog','speedup','duelGrass'].map(async k=>[k,await imageAt(artPath('overlay',k))])).then(Object.fromEntries).catch(e=>{marks=null;throw e;});
  return marks;
}
