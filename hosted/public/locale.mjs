import catalogs from './locale-catalog.mjs';
export const LOCALE_KEY='aldy.locale';
export const normalizeLocale=value=>Object.hasOwn(catalogs,value)?value:'ko';
let locale='ko';
if(typeof window!=='undefined')try{locale=normalizeLocale(window.localStorage?.getItem(LOCALE_KEY));}catch{}
export const getLocale=()=>locale;
export const messages=catalogs;
export const translate=(language,key)=>catalogs[normalizeLocale(language)][key]??catalogs.ko[key]??key;
/** Puts the values into a translated text; the only place that does so. {name} is the value, kept verbatim (titles, notes,
 * identifiers). {name|day|days} is the word that goes with it: 1 day, 2 days. */
export const fill=(template,values)=>template.replace(/\{([A-Za-z][A-Za-z0-9_]*)(?:\|([^{}|]*)\|([^{}|]*))?\}/g,(match,key,one,many)=>
 !Object.hasOwn(values,key)?match:one===undefined?String(values[key]):String(values[key])==='1'?one:many);
/** Explicit UI formatting only. */
export function uiFormat(source,values={}){
 return fill(catalogs[locale]['ui:'+source]??source,values);
}
const countTemplates=Object.keys(catalogs.ko).filter(key=>key.startsWith('ui:')&&key.includes('{count}')).map(key=>({key,parts:key.slice(3).split('{count}')}));
export function uiText(text){
 if(typeof text!=='string')return text;
 const direct=catalogs[locale]['ui:'+text];if(direct!==undefined)return direct;
 for(const {key,parts:[before,after]} of countTemplates){
  if(!text.startsWith(before)||!text.endsWith(after))continue;
  const count=text.slice(before.length,after?text.length-after.length:undefined);
  if(!/^[0-9][0-9,]*$/.test(count))continue;
  return fill(translate(locale,key),{count});
 }
 return text;
}
export function applyLocale(root){
 root.documentElement?.setAttribute?.('lang',locale);
 if(typeof root.querySelectorAll!=='function')return;
 root.querySelectorAll('[data-ui-phrase]').forEach(el=>{el.textContent=uiText(el.dataset.uiPhrase);});
 for(const attr of ['title','aria-label','placeholder'])root.querySelectorAll(`[data-ui-${attr}]`).forEach(el=>{el.setAttribute(attr,uiText(el.getAttribute(`data-ui-${attr}`)));});
 // Generated navigation labels are authored UI, not problem titles or notes.
 root.querySelectorAll('.nav-item[data-view] .nav-label').forEach(el=>{const source=el.dataset.uiSource??el.textContent;el.dataset.uiSource=source;el.textContent=uiText(source);});
}
export function setLocale(value,{notify=true}={}){
 locale=normalizeLocale(value);
 if(typeof window!=='undefined')try{window.localStorage?.setItem(LOCALE_KEY,locale);}catch{}
 if(typeof document!=='undefined'){
  applyLocale(document);
  window.dispatchEvent(new CustomEvent('aldy:locale',{detail:locale}));
  if(notify)for(const frame of document.querySelectorAll('iframe'))frame.contentWindow?.postMessage({type:'aldy:locale',locale},window.location.origin);
 }
 return locale;
}
if(typeof window!=='undefined'){
 window.addEventListener('message',event=>{if(event.origin!==window.location.origin||event.source!==window.parent||event.data?.type!=='aldy:locale')return;setLocale(event.data.locale,{notify:false});});
 window.addEventListener('storage',event=>{if(event.key===LOCALE_KEY)setLocale(event.newValue,{notify:false});});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>applyLocale(document),{once:true});else applyLocale(document);
}
