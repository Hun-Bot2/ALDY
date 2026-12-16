// Survey widgets (R29): solved.ac tier grid, target-date calendar with presets, minutes stepper.
// Values live in plain inputs (#profile-tier, #profile-date, #profile-minutes) so the form stays the single source.
import {uiFormat,uiText} from '../../hosted/public/locale.mjs';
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
 const open=()=>{onOpen();panel.hidden=false;trigger.setAttribute('aria-expanded','true');panel.querySelector('[aria-selected="true"],[aria-current="date"],button')?.focus();};
 trigger.addEventListener('click',()=>panel.hidden?open():close());
 panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}});
 document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!trigger.contains(e.target))close();});
 return {close};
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

 // Target date: month calendar + quick presets + D-day.
 const dateInput=$('profile-date'),dateButton=$('profile-date-button'),cal=$('profile-calendar');let view=null;
 const syncDate=()=>{
  const v=dateInput.value,t=today();$('profile-date-text').textContent=v||uiText('날짜 고르기');
  const days=v?daysUntil(v,t):null;$('profile-date-dday').textContent=days===null?'':days>0?'D-'+days:days===0?'D-day':'D+'+(-days);
  for(const b of document.querySelectorAll('#profile-dialog [data-months]'))b.setAttribute('aria-pressed',String(!!v&&v===addMonths(t,Number(b.dataset.months))));
 };
 const renderCalendar=()=>{
  const t=today(),sel=dateInput.value,[y,m]=view;const first=new Date(y,m,1),start=first.getDay(),days=new Date(y,m+1,0).getDate();
  const head=document.createElement('div');head.className='cal-head';
  const prev=document.createElement('button');prev.type='button';prev.className='cal-nav';prev.append(icon('chevronLeft'));prev.setAttribute('aria-label',uiText('이전 달'));prev.dataset.nav='-1';
  const next=document.createElement('button');next.type='button';next.className='cal-nav';next.append(icon('chevron'));next.setAttribute('aria-label',uiText('다음 달'));next.dataset.nav='1';
  const title=document.createElement('strong');title.textContent=uiFormat('{value1}년 {value2}월',{value1:y,value2:m+1});title.setAttribute('aria-live','polite');
  head.append(prev,title,next);
  const grid=document.createElement('div');grid.className='cal-grid';grid.setAttribute('role','grid');
  for(const d of ['일','월','화','수','목','금','토']){const c=document.createElement('span');c.className='cal-dow';c.textContent=uiText(d);grid.append(c);}
  for(let i=0;i<start;i++)grid.append(document.createElement('span'));
  for(let d=1;d<=days;d++){
   const iso=`${y}-${pad(m+1)}-${pad(d)}`,b=document.createElement('button');b.type='button';b.className='cal-day';b.textContent=String(d);b.dataset.date=iso;
   if(iso<t){b.disabled=true;}if(iso===t)b.classList.add('today');if(iso===sel)b.setAttribute('aria-current','date');b.setAttribute('aria-label',iso);
   b.tabIndex=iso===(sel&&sel.startsWith(`${y}-${pad(m+1)}`)?sel:t)?0:-1;grid.append(b);
  }
  const foot=document.createElement('div');foot.className='cal-foot';
  const clear=document.createElement('button');clear.type='button';clear.dataset.clear='1';clear.textContent=uiText('날짜 지우기');foot.append(clear);
  cal.replaceChildren(head,grid,foot);
 };
 const openCalendar=()=>{const base=(dateInput.value||today()).split('-').map(Number);view=[base[0],base[1]-1];renderCalendar();};
 const calPop=popover(dateButton,cal,openCalendar);
 const setDate=v=>{dateInput.value=v;syncDate();};
 cal.addEventListener('click',e=>{
  const nav=e.target.closest('[data-nav]');if(nav){const d=new Date(view[0],view[1]+Number(nav.dataset.nav),1);view=[d.getFullYear(),d.getMonth()];cal.dataset.dir=nav.dataset.nav;renderCalendar();cal.querySelector(`[data-nav="${nav.dataset.nav}"]`).focus();return;}
  if(e.target.closest('[data-clear]')){setDate('');calPop.close(true);return;}
  const day=e.target.closest('.cal-day');if(day&&!day.disabled){setDate(day.dataset.date);calPop.close(true);}
 });
 cal.addEventListener('keydown',e=>{
  const day=document.activeElement?.closest?.('.cal-day');const step={ArrowRight:1,ArrowLeft:-1,ArrowDown:7,ArrowUp:-7}[e.key];if(!day||!step)return;e.preventDefault();
  const [y,m,d]=day.dataset.date.split('-').map(Number),target=isoDate(new Date(y,m-1,d+step));
  if(!cal.querySelector(`[data-date="${target}"]`)){view=[Number(target.slice(0,4)),Number(target.slice(5,7))-1];renderCalendar();}
  cal.querySelector(`[data-date="${target}"]`)?.focus();
 });
 for(const b of document.querySelectorAll('#profile-dialog [data-months]'))b.addEventListener('click',()=>setDate(addMonths(today(),Number(b.dataset.months))));

 // Minutes: stepper and presets around the number input.
 const minutes=$('profile-minutes');
 const syncMinutes=()=>{for(const b of document.querySelectorAll('#profile-dialog [data-minutes]'))b.setAttribute('aria-pressed',String(b.dataset.minutes===minutes.value));};
 for(const b of document.querySelectorAll('#profile-dialog [data-step]'))b.addEventListener('click',()=>{minutes.value=String(Math.max(15,Math.min(480,(Number(minutes.value)||60)+Number(b.dataset.step))));syncMinutes();});
 for(const b of document.querySelectorAll('#profile-dialog [data-minutes]'))b.addEventListener('click',()=>{minutes.value=b.dataset.minutes;syncMinutes();});
 minutes.addEventListener('input',syncMinutes);

 // Selected cards animate their check; the dialog closes popovers on its own close.
 $('profile-dialog').addEventListener('close',()=>{tiers.forEach(x=>x.close());calPop.close();});
 const scope=()=>{$('profile-form').dataset.scope=document.querySelector('[name=platform_scope]:checked')?.value??'all';};
 for(const r of document.querySelectorAll('[name=platform_scope]'))r.addEventListener('change',scope);
 const sync=()=>{scope();tiers.forEach(x=>x.sync());syncDate();syncMinutes();};
 return {sync};
}
