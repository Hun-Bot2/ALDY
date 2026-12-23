import {sidePanelHeading} from './ui.mjs';
import {uiText} from './locale.mjs';
/** Shared DOM overlay lifecycle. Native dialog supplies inertness and modal Tab containment. */
let serial=0;
const node=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text!=null)n.textContent=text;return n;};
const fieldValue=n=>n.type==='checkbox'||n.type==='radio'?n.checked:n.value;
/** Fields the person edited whose value differs from before their first edit. Values the app fills in later
 *  (saved handles, catalog lists) are not edits; fields saved by their own button are reset with markDialogSaved. */
const changedNodes=d=>[...(d._touched??new Map())].filter(([n,before])=>n.isConnected&&fieldValue(n)!==before).map(([n])=>n);
/** Marks fields as saved (e.g. after their own 저장 button) so closing the dialog does not ask about them. */
export function markDialogSaved(d,...nodes){for(const n of nodes)if(d?._touched?.has(n))d._touched.set(n,fieldValue(n));}
const fieldName=n=>(n.closest('label')?.querySelector('span')?.textContent??n.closest('label')?.childNodes[0]?.textContent
 ??n.getAttribute('aria-label')??n.placeholder??n.id).trim();
function restore(origin){const target=origin?.isConnected?origin:document.querySelector('.page-heading h1, #main, #open-problem');if(target){if(!target.matches('button,a,input,select,textarea,[tabindex]'))target.tabIndex=-1;target.focus({preventScroll:true});}}
/** What an edited field now holds, as the person would read it. Secrets show as ****. */
function shownValue(n){
 if(n.type==='password')return n.value?'****':'';
 if(n.type==='checkbox'||n.type==='radio')return uiText(n.checked?'켬':'끔');
 if(n.tagName==='SELECT')return n.selectedOptions[0]?.textContent.trim()??'';
 const v=String(n.value??'').replace(/\s+/g,' ').trim();return v.length>40?v.slice(0,39)+'…':v;
}
/** A small confirmation over the dialog: which fields would be lost, keep writing (default) or close without saving.
 *  The edited fields are outlined behind it, so the person sees what the question is about. */
function askDiscard(d){
 const doc=d.ownerDocument;if(d._discard?.open){d._discard.querySelector('button')?.focus();return;}
 const changed=changedNodes(d);for(const n of changed)n.classList.add('unsaved-field');
 const ask=node('dialog','discard-dialog'),title=node('h2','',uiText('입력한 내용을 저장하지 않고 닫을까요?'));
 title.id=`discard-title-${++serial}`;ask.setAttribute('aria-labelledby',title.id);ask.setAttribute('role','alertdialog');
 const list=node('ul','discard-fields');
 for(const n of changed){const li=node('li');li.append(node('span','discard-name',fieldName(n)));const v=shownValue(n);if(v)li.append(node('span','discard-value',v));list.append(li);}
 const actions=node('div','actions'),keep=node('button','button primary',uiText('계속 작성')),drop=node('button','button secondary discard-drop',uiText('저장 안 하고 닫기'));
 keep.type=drop.type='button';keep.dataset.uiPhrase='계속 작성';drop.dataset.uiPhrase='저장 안 하고 닫기';actions.append(keep,drop);
 const done=discard=>{d._discard=null;ask.close();ask.remove();if(discard){d.close();return;}
  const first=changed.find(n=>n.isConnected&&!n.disabled&&n.getClientRects().length);
  (first??d.querySelector('[role=tab][aria-selected=true]')??d.querySelector('button:not(:disabled)'))?.focus();
  setTimeout(()=>{for(const n of changed)n.classList.remove('unsaved-field');},1600);};
 keep.onclick=()=>done(false);drop.onclick=()=>done(true);
 ask.addEventListener('cancel',e=>{e.preventDefault();done(false);});
 ask.addEventListener('click',e=>{if(e.target===ask){const r=ask.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)done(false);}});
 ask.append(title,list,actions);doc.body.append(ask);d._discard=ask;ask.showModal();keep.focus();
}
export function requestDialogClose(d){
 if(!d?.open)return true;
 if(d.querySelector('[aria-busy="true"]')||d.querySelector('form:not([data-unavailable]) button[type="submit"]:disabled')){d.querySelector('[role=alert]')?.focus();return false;}
 if(changedNodes(d).length){askDiscard(d);return false;}
 d.close();return true;
}
export function configureDialog(d){
 if(d._configured)return d;d._configured=true;const show=d.showModal.bind(d);
 d.showModal=()=>{for(const old of document.querySelectorAll('dialog[open]'))if(old!==d&&!requestDialogClose(old))return false;d._origin=document.activeElement;d._suppressReturn=false;d._touched=new Map();show();return true;};
 // Remember a field's value when the person first focuses it (before typing); trusted events only.
 const remember=e=>{const n=e.target;if(!e.isTrusted||!n?.matches?.('input,textarea,select')||n.matches('[data-autosave]')||d._touched?.has(n))return;(d._touched??=new Map()).set(n,d._focused?.get(n)??fieldValue(n));};
 d.addEventListener('focusin',e=>{const n=e.target;if(e.isTrusted&&n?.matches?.('input,textarea,select'))(d._focused??=new WeakMap()).set(n,fieldValue(n));});
 for(const type of ['beforeinput','input','change'])d.addEventListener(type,remember,true);
 d.addEventListener('cancel',e=>{e.preventDefault();requestDialogClose(d);});
 d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)requestDialogClose(d);}});
 d.addEventListener('close',()=>{if(d._discard){d._discard.close();d._discard.remove();d._discard=null;}
  for(const n of d.querySelectorAll('.unsaved-field'))n.classList.remove('unsaved-field');if(!d._suppressReturn&&!document.querySelector('dialog[open]'))restore(d._origin);});
 d.addEventListener('submit',()=>{ // Successful callers still explicitly close; input remains guarded on errors.
  for(const n of d.querySelectorAll('.unsaved-field'))n.classList.remove('unsaved-field');
 });
 return d;
}
function closeForReplacement(d){d._suppressReturn=true;const closed=requestDialogClose(d);if(!closed)d._suppressReturn=false;return closed;}
export function openDialog(title,content,{wide=false,sourceUrl=null,titleIcon=null}={}){
 for(const old of document.querySelectorAll('dialog[open]'))if(!closeForReplacement(old))return null;
 const d=configureDialog(node('dialog',`workspace-dialog${wide?' wide':''}`)),head=node('header','dialog-head'),group=node('div','dialog-title'),heading=node('h2','',title);heading.id=`dialog-title-${++serial}`;heading.tabIndex=-1;group.append(heading);if(titleIcon)group.prepend(titleIcon);
 if(sourceUrl){try{const u=new URL(sourceUrl);if(u.protocol==='https:'&&!u.username&&!u.password){const a=node('a','problem-source-link','↗');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';a.setAttribute('aria-label','문제 원문 열기 (새 탭)');group.append(a);}}catch{}}
 const close=node('button','dialog-close','×');close.type='button';close.setAttribute('aria-label','대화상자 닫기');close.onclick=()=>requestDialogClose(d);head.append(group,close);const body=node('div','dialog-body');body.append(content);d.append(head,body);d.setAttribute('aria-labelledby',heading.id);d.setAttribute('aria-modal','true');document.body.append(d);d.addEventListener('close',()=>{d.remove();if(!document.querySelector('dialog[open]'))document.body.classList.remove('dialog-open');},{once:true});
 d.showModal();document.body.classList.add('dialog-open');(content.querySelector('input:not([readonly]):not([disabled]),select,textarea')||heading).focus();return d;
}
export function closeInspector({returnFocus=true}={}){const old=document.querySelector('.problem-inspector');if(!old)return;const origin=old._origin;old._onClose?.();old.parentElement?.classList.remove('pipeline-detail-expanded');const shell=old.closest('dialog.inspector-dialog');old.remove();if(shell){shell._closing=true;if(shell.open)shell.close();shell.remove();}document.body.classList.remove('inspector-open');if(returnFocus)restore(origin);}
export function openInspector(title,content,{sourceUrl=null,metadata='',actions=null,onClose=null,container=null,modal=false}={}){
 for(const d of document.querySelectorAll('dialog[open]'))if(!closeForReplacement(d))return null;
 const old=document.querySelector('.problem-inspector'),origin=old?.contains(document.activeElement)?old._origin:document.activeElement;closeInspector({returnFocus:false});
 const pane=node('aside','problem-inspector');pane._origin=origin;pane._onClose=onClose;pane.setAttribute('aria-label','문제 및 활동 상세');const head=sidePanelHeading(title,{caption:'상세 정보',onClose:()=>closeInspector()});head.classList.add('inspector-header');const h=head.querySelector('.side-panel-title');h.id=`inspector-title-${++serial}`;h.tabIndex=-1;pane.setAttribute('aria-labelledby',h.id);if(metadata){const line=node('p','meta');line.append(metadata);head.append(line);};
 if(sourceUrl){try{const u=new URL(sourceUrl);if(u.protocol==='https:'&&!u.username&&!u.password){const a=node('a','external-link',uiText('문제 원문 ↗'));a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';if(actions?.childElementCount){a.classList.add('button','secondary');actions.prepend(a);}else head.append(a);}}catch{}}
 if(actions)head.append(actions);const body=node('div','inspector-body');body.append(content);pane.append(head,body);
 // modal: the same inspector inside a centred dialog (Esc / backdrop / 닫기 close it).
 if(modal){const shell=document.createElement('dialog');shell.className='inspector-dialog';shell.setAttribute('aria-labelledby',h.id);shell.append(pane);document.body.append(shell);shell.addEventListener('close',()=>{if(!shell._closing)closeInspector();});shell.addEventListener('click',e=>{if(e.target===shell)closeInspector();});shell.showModal();h.focus({preventScroll:true});return pane;}
 if(container?.isConnected){pane.classList.add('inspector-inline');container.classList.add('pipeline-detail-expanded');container.append(pane);container.scrollTop=0;}else{document.body.append(pane);document.body.classList.add('inspector-open');}
 h.focus({preventScroll:true});return pane;
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&document.querySelector('.problem-inspector')){e.preventDefault();closeInspector();}});
