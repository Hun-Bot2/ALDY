import {messages,normalizeLocale,translate,setLocale,applyLocale} from '../../hosted/public/locale.mjs';
export {messages,normalizeLocale,translate};
export function installLocale(document,storage){
 let locale='ko';try{locale=normalizeLocale(storage.getItem('aldy.locale'));}catch{}
 const bindings={'open-today':'today','today-markdown-help':'todayHelp','account-login':'login','account-logout':'logout','account-retry':'retry','github-sign-out':'logout','start-github-sign-out':'logout','account-heading':'account','settings-title':'settings','refresh-files':'refresh','open-problem':'add','save':'save'};
 for(const [id,key] of Object.entries(bindings)){
  const element=document.getElementById(id);if(!element)continue;
  const text=[...element.childNodes].find(node=>node.nodeType===3&&node.textContent.trim());
  if(text){const span=document.createElement('span');span.dataset.i18n=key;text.replaceWith(span);}
 }
 const apply=()=>{
  setLocale(locale);
  applyLocale(document);
  document.querySelectorAll('[data-i18n]').forEach(el=>{el.textContent=translate(locale,el.dataset.i18n);});
  const search=document.getElementById('file-search');if(search){search.placeholder=translate(locale,'search');search.setAttribute('aria-label',translate(locale,'search'));}
  const heading=document.querySelector('.code-heading h1');if(heading)heading.textContent=translate(locale,'code');
  for(const id of ['account-login','account-logout','github-sign-out','start-github-sign-out']){const el=document.getElementById(id);if(el){const label=translate(locale,id.includes('login')?'login':'logout');el.setAttribute('aria-label',label);el.title=label;}}
  document.querySelectorAll('[data-locale]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.locale===locale)));
  const current=document.querySelector(`[data-locale="${locale}"]`),label=document.getElementById('ui-language-label');if(current&&label)label.textContent=current.textContent;
 };
 const trigger=document.getElementById('ui-language'),menu=document.getElementById('language-menu');
 const close=()=>{menu.hidden=true;trigger.setAttribute('aria-expanded','false');};
 trigger.addEventListener('click',()=>{menu.hidden=!menu.hidden;trigger.setAttribute('aria-expanded',String(!menu.hidden));});
 menu.addEventListener('click',event=>{
  const choice=event.target.closest('[data-locale]');if(!choice)return;
  locale=normalizeLocale(choice.dataset.locale);
  try{storage.setItem('aldy.locale',locale);}catch{}
  apply();close();trigger.focus();
 });
 document.addEventListener('click',event=>{if(!trigger.parentElement.contains(event.target))close();});
 trigger.parentElement.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();trigger.focus();}
  if(event.key==='ArrowDown'&&event.target===trigger){event.preventDefault();menu.hidden=false;trigger.setAttribute('aria-expanded','true');menu.querySelector('[aria-pressed="true"]').focus();}
 });
 apply();
}
