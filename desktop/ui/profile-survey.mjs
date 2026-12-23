// Survey widgets (R29): solved.ac tier grid, target-date calendar with presets, minutes stepper.
// Values live in plain inputs (#profile-tier, #profile-date, #profile-minutes) so the form stays the single source.
import {getLocale,uiText} from '../../hosted/public/locale.mjs';
import {icon} from '../../hosted/public/ui.mjs';

export const TIER_FAMILIES=[['bronze','Bronze'],['silver','Silver'],['gold','Gold'],['platinum','Platinum'],['diamond','Diamond'],['ruby','Ruby']];
const ROMAN=['V','IV','III','II','I'];
export function tierName(value){
 if(!value)return null;if(value==='unrated')return 'Unrated';if(value==='master')return 'Master';
 const m=/^([a-z]+)([1-5])$/.exec(value);const family=TIER_FAMILIES.find(([k])=>k===m?.[1]);
 return family?family[1]+' '+ROMAN[5-Number(m[2])]:null;
}
/** solved.ac level of a survey value: unrated 0, bronze5 1 … ruby1 30, master 31; null when not chosen. Icons exist for 0–30. */
export function tierLevel(value){
 if(value==='unrated')return 0;if(value==='master')return 31;
 const m=/^([a-z]+)([1-5])$/.exec(value??''),i=TIER_FAMILIES.findIndex(([k])=>k===m?.[1]);
 return i<0?null:i*5+6-Number(m[2]);
}
const pad=n=>String(n).padStart(2,'0');
export const isoDate=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
export function addMonths(iso,months){
 const [y,m,d]=iso.split('-').map(Number),target=new Date(y,m-1+months,1),last=new Date(target.getFullYear(),target.getMonth()+1,0).getDate();
 target.setDate(Math.min(d,last));return isoDate(target);
}
export function daysUntil(iso,today){return Math.round((Date.parse(iso+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);}

function popover(trigger,panel,onOpen){
 const close=(focus=false)=>{if(panel.hidden)return;panel.hidden=true;trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus();};
 // The panel hangs from its card's right edge; it starts at the left edge instead when it would leave the dialog.
 const place=()=>{
  const card=panel.offsetParent?.getBoundingClientRect(),box=trigger.closest('dialog')?.getBoundingClientRect();
  if(card&&box)panel.classList.toggle('from-left',card.right-panel.offsetWidth<box.left+12);
 };
 const open=()=>{
  onOpen();panel.hidden=false;trigger.setAttribute('aria-expanded','true');place();
  const at=['[aria-selected="true"]','[aria-pressed="true"]:not(:disabled)','.cal-day[tabindex="0"]','button:not(:disabled)'];
  at.map(q=>panel.querySelector(q)).find(Boolean)?.focus({preventScroll:true});
  panel.scrollIntoView?.({block:'nearest'});
 };
 globalThis.addEventListener?.('resize',()=>{if(!panel.hidden)place();});
 trigger.addEventListener('click',()=>panel.hidden?open():close());
 panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}});
 document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!trigger.contains(e.target))close();});
 return {close};
}

/** A month calendar on a hidden input (#id), its button (#id-button) and its presets ([data-months] in the same field).
 * Same look and week as the study calendar: Monday first, Saturday blue, Sunday red, today orange.
 * min, max: functions giving the first and the last day that can be picked. dday: show D-n on the button. */
function dateField(id,{min=()=>'',max=()=>'9999-12-31',dday=false}){
 const $=name=>document.getElementById(name),input=$(id),button=$(`${id}-button`),cal=$(`${id}-calendar`);
 const presets=button.closest('.date-field').querySelectorAll('[data-months]'),today=()=>isoDate(new Date(`${min()||max()}T00:00:00`));
 let view=null;
 const sync=()=>{
  const v=input.value,t=today();$(`${id}-text`).textContent=v||uiText('날짜 고르기');
  if(dday){const days=v?daysUntil(v,t):null;$(`${id}-dday`).textContent=days===null?'':days>0?'D-'+days:days===0?'D-day':'D+'+(-days);}
  for(const b of presets)b.setAttribute('aria-pressed',String(!!v&&v===addMonths(t,Number(b.dataset.months))));
 };
 const allowed=iso=>iso>=min()&&iso<=max();
 const nav=(step,glyph,label)=>{
  const b=document.createElement('button'),[y,m]=view;b.type='button';b.className='cal-nav';b.append(icon(glyph));b.setAttribute('aria-label',uiText(label));b.dataset.nav=String(step);
  b.disabled=step<0?isoDate(new Date(y,m,0))<min():isoDate(new Date(y,m+1,1))>max();return b;
 };
 const render=()=>{
  const t=today(),sel=input.value,[y,m]=view,start=(new Date(y,m,1).getDay()+6)%7,days=new Date(y,m+1,0).getDate();
  const head=document.createElement('div');head.className='cal-head';
  const title=document.createElement('strong');title.setAttribute('aria-live','polite');
  title.textContent=new Intl.DateTimeFormat(getLocale(),{year:'numeric',month:'long'}).format(new Date(y,m,1));
  head.append(nav(-1,'chevronLeft','이전 달'),title,nav(1,'chevron','다음 달'));
  const grid=document.createElement('div');grid.className='cal-grid';grid.setAttribute('role','grid');
  const weekend=i=>i%7===5?' sat':i%7===6?' sun':'';
  ['월','화','수','목','금','토','일'].forEach((d,i)=>{const c=document.createElement('span');c.className='cal-dow'+weekend(i);c.textContent=uiText(d);grid.append(c);});
  for(let i=0;i<start;i++)grid.append(document.createElement('span'));
  const first=`${y}-${pad(m+1)}-`,tab=[sel,t].find(d=>d?.startsWith(first)&&allowed(d));
  for(let d=1;d<=days;d++){
   const iso=first+pad(d),b=document.createElement('button');b.type='button';b.className='cal-day'+weekend(start+d-1);b.textContent=String(d);b.dataset.date=iso;
   b.disabled=!allowed(iso);b.setAttribute('aria-pressed',String(iso===sel));if(iso===t){b.classList.add('today');b.setAttribute('aria-current','date');}
   b.setAttribute('aria-label',iso);b.tabIndex=iso===tab?0:-1;grid.append(b);
  }
  if(!tab){const open=grid.querySelector('.cal-day:not(:disabled)');if(open)open.tabIndex=0;}
  const foot=document.createElement('div');foot.className='cal-foot';
  const clear=document.createElement('button');clear.type='button';clear.dataset.clear='1';clear.textContent=uiText('날짜 지우기');foot.append(clear);
  cal.replaceChildren(head,grid,foot);
 };
 const pop=popover(button,cal,()=>{const [y,m]=(input.value||today()).split('-').map(Number);view=[y,m-1];delete cal.dataset.dir;render();});
 const set=v=>{input.value=v;sync();};
 cal.addEventListener('click',e=>{
  const step=e.target.closest('[data-nav]')?.dataset.nav;
  if(step){
   const d=new Date(view[0],view[1]+Number(step),1);view=[d.getFullYear(),d.getMonth()];cal.dataset.dir=step;render();
   (cal.querySelector(`[data-nav="${step}"]:not(:disabled)`)??cal.querySelector('.cal-day[tabindex="0"]'))?.focus();return;
  }
  if(e.target.closest('[data-clear]')){set('');pop.close(true);return;}
  const day=e.target.closest('.cal-day');if(day&&!day.disabled){set(day.dataset.date);pop.close(true);}
 });
 cal.addEventListener('keydown',e=>{
  const day=document.activeElement?.closest?.('.cal-day'),step={ArrowRight:1,ArrowLeft:-1,ArrowDown:7,ArrowUp:-7}[e.key];if(!day||!step)return;e.preventDefault();
  const [y,m,d]=day.dataset.date.split('-').map(Number),target=isoDate(new Date(y,m-1,d+step));if(!allowed(target))return;
  if(!cal.querySelector(`[data-date="${target}"]`)){view=[Number(target.slice(0,4)),Number(target.slice(5,7))-1];render();}
  cal.querySelector(`[data-date="${target}"]`)?.focus();
 });
 for(const b of presets)b.addEventListener('click',()=>set(addMonths(today(),Number(b.dataset.months))));
 return {sync,close:()=>pop.close()};
}

export function installSurvey({today}){
 const $=id=>document.getElementById(id);
 for(const el of document.querySelectorAll('#profile-dialog [data-icon]'))if(!el.firstChild)el.append(icon(el.dataset.icon));

 // solved.ac tier: a 6×5 grid (family × division) plus Unrated / Master, instead of a 32-row list.
 const tierField=id=>{
 const tierInput=$(id),tierButton=$(id+'-button'),picker=$(id+'-picker');
 const syncTier=()=>{
  const v=tierInput.value,family=v==='master'?'master':(/^[a-z]+/.exec(v)?.[0]??'');
  const badge=$(id+'-badge'),level=tierLevel(v);badge.dataset.tier=v?family:'';badge.classList.toggle('has-icon',level!=null&&level<=30);
  if(level==null||level>30)badge.replaceChildren();else{const img=document.createElement('img');img.src='/solvedac-tier/'+level+'.svg';img.alt='';badge.replaceChildren(img);}
  $(id+'-text').textContent=tierName(v)??uiText('고르지 않음');
 };
 const tierCell=(value,label,family)=>{const b=document.createElement('button');b.type='button';b.className='tier-cell';b.dataset.value=value;b.dataset.tier=family;b.textContent=label;b.title=tierName(value)??label;b.setAttribute('aria-label',tierName(value)??label);return b;};
 const renderPicker=()=>{
  const grid=document.createElement('div');grid.className='tier-grid';grid.setAttribute('role','grid');
  for(const [key,name] of TIER_FAMILIES){const row=document.createElement('div');row.className='tier-row';row.setAttribute('role','row');const head=document.createElement('span');head.className='tier-family';head.dataset.tier=key;head.textContent=name;row.append(head,...[5,4,3,2,1].map(n=>tierCell(key+n,ROMAN[5-n],key)));grid.append(row);}
  const extra=document.createElement('div');extra.className='tier-extra';
  const clear=tierCell('',uiText('고르지 않음'),'');clear.classList.add('tier-wide');
  extra.append(tierCell('unrated','Unrated','unrated'),tierCell('master','Master','master'),clear);
  for(const cell of [...grid.querySelectorAll('.tier-cell'),...extra.children])cell.setAttribute('aria-selected',String(cell.dataset.value===tierInput.value));
  picker.replaceChildren(grid,extra);
 };
 const tierPop=popover(tierButton,picker,renderPicker);
 picker.addEventListener('click',e=>{const cell=e.target.closest('.tier-cell');if(!cell)return;tierInput.value=cell.dataset.value;syncTier();tierPop.close(true);tierButton.classList.remove('pulse');void tierButton.offsetWidth;tierButton.classList.add('pulse');});
 picker.addEventListener('keydown',e=>{
  const cells=[...picker.querySelectorAll('.tier-cell')],i=cells.indexOf(document.activeElement);if(i<0)return;
  const step={ArrowRight:1,ArrowLeft:-1,ArrowDown:5,ArrowUp:-5}[e.key];if(!step)return;e.preventDefault();cells[Math.max(0,Math.min(cells.length-1,i+step))].focus();
 });
  return {sync:syncTier,close:()=>tierPop.close()};
 };
 const tiers=[tierField('profile-tier'),tierField('profile-target-tier')];

 // The two dates of the survey share one calendar: the target date counts forward from today, the last solve without AI
 // help counts back from it.
 const dates=[dateField('profile-date',{min:today,dday:true}),dateField('profile-last-unaided',{max:today})];

 // Minutes: stepper and presets around the number input.
 const minutes=$('profile-minutes');
 const syncMinutes=()=>{for(const b of document.querySelectorAll('#profile-dialog [data-minutes]'))b.setAttribute('aria-pressed',String(b.dataset.minutes===minutes.value));};
 for(const b of document.querySelectorAll('#profile-dialog [data-step]'))b.addEventListener('click',()=>{minutes.value=String(Math.max(15,Math.min(480,(Number(minutes.value)||60)+Number(b.dataset.step))));syncMinutes();});
 for(const b of document.querySelectorAll('#profile-dialog [data-minutes]'))b.addEventListener('click',()=>{minutes.value=b.dataset.minutes;syncMinutes();});
 minutes.addEventListener('input',syncMinutes);

 // Selected cards animate their check; the dialog closes popovers on its own close.
 $('profile-dialog').addEventListener('close',()=>{for(const x of [...tiers,...dates])x.close();});
 const scope=()=>{$('profile-form').dataset.scope=document.querySelector('[name=platform_scope]:checked')?.value??'all';};
 for(const r of document.querySelectorAll('[name=platform_scope]'))r.addEventListener('change',scope);
 const sync=()=>{scope();for(const x of [...tiers,...dates])x.sync();syncMinutes();};
 return {sync};
}
