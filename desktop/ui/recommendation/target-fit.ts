/**
 * Dashboard views A + B (InfoVis redesign, phase 1).
 * A  target fit: predicted solve probability p on one common 0–1 position axis, its interval as a line mark,
 *    the target τ as a reference line with the band where the difficulty-fit term D ≥ 0.8. Filled point = estimate
 *    from the learner's own records; hollow point = survey / correspondence / default prior (provenance).
 * B  score composition: aligned stacked bars on one common length scale across candidates (hue = reason).
 *    Choosing a reason moves its segment to the baseline and re-sorts by it.
 * Rows are shared by A and B (juxtaposed views). Values come from the stored plan only; nothing is recomputed
 * except the band edges, which follow the engine's own D formula.
 */
import {record,type Data,type Item} from './model.ts';

export type FitRow={item:Item;raw:Data};
export type Estimate={p:number|null;lo:number|null;hi:number|null;prior:string};
/** engine.config.json `tau`; a test keeps the two equal. */
export const DEFAULT_TAU=0.7;
export const PRIOR_LABELS:Record<string,string>={learner:'내 풀이 기록',self_report:'설문 레이팅',community_correspondence:'티어 대응표',authored:'기본값',unknown:'추정 없음'};
// Short names keep every sort criterion on one line; the full name is in the tooltip.
const SHORT_LABEL:Record<string,string>={G:'목표 부족 개념',D:'난이도 적합',C:'학습 필요',F:'복습 필요',K:'개념 연결'};
const FACTOR_ORDER=['G','D','I','C','F','K','company_share'];

/** τ from the stored profile; without a survey the policy default from the shipped config. */
/** ⓘ with the detail lines in a tooltip (hover / keyboard focus); keeps the first-glance text to marks and labels. */
/** A click opens or closes the panel (hover alone does nothing on a trackpad tap); a click elsewhere or Escape closes it. */
export function toggleOnClick(doc:Document,wrap:HTMLElement,button:HTMLElement,place:()=>void=()=>{}){
 button.setAttribute('aria-expanded','false');
 const set=(open:boolean)=>{wrap.classList.toggle('is-open',open);button.setAttribute('aria-expanded',String(open));if(open)place();};
 button.addEventListener('click',event=>{event.stopPropagation();set(!wrap.classList.contains('is-open'));});
 doc.addEventListener('click',event=>{if(!wrap.contains(event.target as Node))set(false);});
 button.addEventListener('keydown',event=>{if((event as KeyboardEvent).key==='Escape')set(false);});
}
export function infoTip(doc:Document,lines:string[],label:string){
 const wrap=doc.createElement('span');wrap.className='info-tip';
 const button=doc.createElement('button');button.type='button';button.className='info-tip-button';button.textContent='i';button.setAttribute('aria-label',label);
 const id='info-tip-'+Math.random().toString(36).slice(2,9),panel=doc.createElement('span');panel.className='info-tip-panel';panel.id=id;panel.setAttribute('role','tooltip');
 for(const line of lines){const row=doc.createElement('span');row.textContent=line;panel.append(row);}
 // Keep the panel inside its column (or the window): shift it left by the overflow once it is shown.
 const place=()=>{panel.style.left='';requestAnimationFrame(()=>{const r=panel.getBoundingClientRect();if(!r.width)return;const host=wrap.closest('.insight-grid,section,aside'),edge=Math.min(host?host.getBoundingClientRect().right:Infinity,(doc.defaultView?.innerWidth??Infinity)-8);const over=r.right-edge;if(over>0)panel.style.left=`${-8-over}px`;});};
 wrap.addEventListener('mouseenter',place);button.addEventListener('focus',place);
 toggleOnClick(doc,wrap,button,place);
 button.setAttribute('aria-describedby',id);wrap.append(button,panel);return wrap;
}
export function targetOf(plan:unknown):{tau:number;source:'profile'|'default'}{
 const profile=record(record(record(plan).progression).profile),tau=profile.tau;
 return typeof tau==='number'&&Number.isFinite(tau)?{tau,source:'profile'}:{tau:DEFAULT_TAU,source:'default'};
}
/** D = 1 − |p − τ| / max(τ, 1 − τ) (aldy-engine-1). The band is where D ≥ 0.8. */
export function fitBand(tau:number,minimum=.8){const half=(1-minimum)*Math.max(tau,1-tau);return {lo:Math.max(0,tau-half),hi:Math.min(1,tau+half)};}
const unit=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1?v:null;
export function estimateOf(raw:Data):Estimate{
 const e=record(raw.estimate),interval=Array.isArray(e.interval)?e.interval:[];
 const p=unit(e.p),lo=unit(interval[0]),hi=unit(interval[1]);
 return {p,lo:p===null?null:lo,hi:p===null?null:hi,prior:typeof e.prior==='string'?e.prior:'unknown'};
}
/** Segment order: the aligned reason first (common baseline), the rest in the fixed policy order. */
export function segmentOrder(item:Item,align:string|null){
 const factors=item.factors.filter(f=>Number.isFinite(f.value)&&f.value>0).sort((a,b)=>FACTOR_ORDER.indexOf(a.id)-FACTOR_ORDER.indexOf(b.id));
 if(!align)return factors;const first=factors.filter(f=>f.id===align);return [...first,...factors.filter(f=>f.id!==align)];
}
export function sortRows(rows:FitRow[],align:string|null){
 const value=(r:FitRow)=>align?r.item.factors.find(f=>f.id===align)?.value??0:r.item.score??0;
 return [...rows].sort((a,b)=>value(b)-value(a)||(b.item.score??0)-(a.item.score??0)||a.item.problemKey.localeCompare(b.item.problemKey));
}

export const rowConcepts=(raw:Data)=>Array.isArray(raw.concepts)?raw.concepts.filter((c):c is string=>typeof c==='string'):[];

export function createTargetFit({plan,translate:t,onPick,onHover,detailMeta,conceptLabel=(id:string)=>id,onClearConcept}:{plan:unknown;translate:(s:string)=>string;onPick:(row:FitRow)=>void;onHover:(key:string|null)=>void;detailMeta?:(raw:Data)=>string|Node;conceptLabel?:(id:string)=>string;onClearConcept?:()=>void}){
 const doc=document,el=(tag:string,cls:string,text?:string)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=t(text);return n;};
 const fmt=(v:number,d=2)=>v.toFixed(d),pct=(v:number)=>(Math.max(0,Math.min(1,v))*100).toFixed(2)+'%';
 const {tau,source}=targetOf(plan),band=fitBand(tau);
 const section=el('section','target-fit');section.setAttribute('aria-label',t('목표 적합도와 점수 구성'));
 const head=el('div','section-heading'),headMeta=el('span','meta');head.append(el('h2','','목표 적합도와 점수 구성'),headMeta);section.append(head);
 const legend=el('div','target-fit-legend');section.append(legend);
 const grid=el('div','target-fit-grid');grid.setAttribute('role','list');section.append(grid);
 let all:FitRow[]=[],rows:FitRow[]=[],align:string|null=null,selected:string|null=null,concept:string|null=null;
 const applyFilter=()=>{rows=concept?all.filter(r=>rowConcepts(r.raw).includes(concept!)):all;};

 /** Highest score the policy can give: Σ weights (each criterion is 0–1). Bars and ticks share this full scale. */
 function scoreMax(){let m=0;for(const r of all){const w=record(r.raw.weights);const sum=Object.values(w).reduce((n:number,v)=>n+(typeof v==='number'&&Number.isFinite(v)&&v>0?v:0),0);m=Math.max(m,sum);}return m>0?m:Math.max(1,...all.map(r=>r.item.score??0));}
 function renderLegend(){
  legend.replaceChildren();
  const target=el('span','fit-legend-item');const line=el('i','fit-legend-target');line.setAttribute('aria-hidden','true');
  // Marks and channels only; the numbers and their meaning sit behind the ⓘ.
  target.append(line,doc.createTextNode(t('목표')+' τ '+fmt(tau)));
  const inside=el('span','fit-legend-item');const blue=el('i','fit-dot is-fit');blue.setAttribute('aria-hidden','true');inside.append(blue,doc.createTextNode(t('적합 범위 안')));
  const filled=el('span','fit-legend-item');const dot=el('i','fit-dot');dot.setAttribute('aria-hidden','true');filled.append(dot,doc.createTextNode(t('내 기록')));
  const hollow=el('span','fit-legend-item');const ring=el('i','fit-dot is-prior');ring.setAttribute('aria-hidden','true');hollow.append(ring,doc.createTextNode(t('사전값')));
  const tip=infoTip(doc,[t(source==='profile'?'목표 풀이 확률':'기본 목표 풀이 확률')+' τ '+fmt(tau)+' · '+t('적합 범위')+' '+fmt(band.lo)+'–'+fmt(band.hi),
   t('예상 풀이 확률')+': '+t('0 = 못 풂 · 1 = 반드시 풂'),t('꽉 찬 점')+' = '+t('내 풀이 기록으로 추정')+' · '+t('속 빈 점')+' = '+t('설문 · 대응표 · 기본값으로 추정'),
   t('정책 점수')+' = '+t('기준별 값 × 가중치의 합'),t('행을 누르면 근거가 열립니다.')],t('목표 적합도 읽는 법'));
  const reasons=el('div','fit-reasons');reasons.setAttribute('role','group');reasons.setAttribute('aria-label',t('정렬 기준'));
  reasons.append(el('span','meta','정렬 기준'));
  {const b=el('button','fit-reason fit-reason-total') as HTMLButtonElement;b.type='button';b.textContent=t('총점');b.setAttribute('aria-pressed',String(align===null));b.onclick=()=>{if(align===null)return;align=null;renderLegend();renderRows(true);};reasons.append(b);}
  const seen=new Map<string,{label:string;color:string}>();for(const r of rows)for(const f of r.item.factors)if(!seen.has(f.id)&&f.value>0)seen.set(f.id,{label:f.label,color:f.color});
  for(const id of FACTOR_ORDER.filter(id=>seen.has(id))){const f=seen.get(id)!,b=el('button','fit-reason') as HTMLButtonElement;b.type='button';b.dataset.factor=id;b.style.setProperty('--factor-color',f.color);
   const sw=el('i','fit-swatch');sw.setAttribute('aria-hidden','true');b.append(sw,doc.createTextNode(t(SHORT_LABEL[id]??f.label)));b.setAttribute('aria-pressed',String(align===id));
   b.title=t(f.label)+' · '+t('이 이유를 막대 맨 앞으로 옮기고 그 값으로 정렬');b.onclick=()=>{align=align===id?null:id;renderLegend();renderRows(true);};reasons.append(b);}
  legend.append(target,inside,filled,hollow,tip,reasons);
  headMeta.textContent=concept?t('개념 필터')+': '+conceptLabel(concept)+' · '+t('후보')+' '+rows.length:'';
 }

 function axis(){
  const row=el('div','fit-row fit-axis');row.setAttribute('aria-hidden','true');
  // End ticks sit inside their track (first left-aligned, last right-aligned) so neighbouring axes never touch.
  const ticks=(host:HTMLElement,values:number[],scale:number,digits:number)=>values.forEach((v,i)=>{const tick=el('span','fit-tick'+(i===0?' is-start':i===values.length-1?' is-end':''));tick.style.left=(v/scale*100)+'%';tick.textContent=fmt(v,digits);host.append(tick);});
  const a=el('div','fit-a');ticks(a,[0,.25,.5,.75,1],1,2);
  const b=el('div','fit-b'),full=scoreMax();ticks(b,[0,full/2,full],full,2);
  row.append(el('span','fit-name-head','문제'),a,b,el('span','fit-score-head','점수'));
  // τ gets its own labelled marker row above the probability ticks, never on top of a tick.
  // One caption row: each axis name sits over its own track, τ marker on the probability track.
  const tauRow=el('div','fit-row fit-tau-row');tauRow.setAttribute('aria-hidden','true');const tauHost=el('div','fit-a');
  const tauMark=el('span','fit-tau-label');tauMark.style.left=pct(tau);tauMark.textContent='τ '+fmt(tau);
  tauHost.append(el('span','fit-axis-name',t('예상 풀이 확률')),tauMark);
  tauRow.append(el('span',''),tauHost,el('span','fit-axis-name',t('정책 점수 (만점')+' '+fmt(full)+')'),el('span',''));
  return [tauRow,row];
 }

 function renderRows(animate=false){
  const before=new Map<string,number>();if(animate)for(const n of grid.querySelectorAll<HTMLElement>('.fit-item'))before.set(n.dataset.key!,n.getBoundingClientRect().top);
  const ordered=sortRows(rows,align),max=scoreMax();
  grid.replaceChildren(...axis());
  if(!ordered.length){grid.append(el('p','meta fit-empty','이 개념을 겨냥한 후보 0건 · 다른 개념을 고르거나 전체 보기를 눌러 주세요.'));}
  for(const row of ordered){
   const {item,raw}=row,est=estimateOf(raw),b=el('button','fit-row fit-item') as HTMLButtonElement;b.type='button';b.dataset.key=item.problemKey;b.setAttribute('role','listitem');
   b.setAttribute('aria-pressed',String(selected===item.problemKey));
   const name=el('span','fit-name');const title=el('strong','');title.textContent=item.title;title.title=item.title;const meta=el('small','meta');meta.append(detailMeta?.(raw)??item.platform);if(est.p!==null)meta.append(' · '+t('예상')+' '+fmt(est.p));name.append(title,meta);
   const a=el('span','fit-a');const zone=el('i','fit-band');zone.style.left=pct(band.lo);zone.style.width=pct(band.hi-band.lo);const tl=el('i','fit-tau');tl.style.left=pct(tau);a.append(zone,tl);
   if(est.p===null)a.append(el('span','fit-missing meta','확률 추정 없음'));
   else{
    if(est.lo!==null&&est.hi!==null){const iv=el('i','fit-interval');iv.style.left=pct(est.lo);iv.style.width=pct(est.hi-est.lo);a.append(iv);}
    const fits=est.p>=band.lo&&est.p<=band.hi,dot=el('i','fit-dot'+(est.prior==='learner'?'':' is-prior')+(fits?' is-fit':''));dot.style.left=pct(est.p);dot.dataset.p=String(est.p);dot.dataset.prior=est.prior;a.append(dot);
   }
   const bars=el('span','fit-b');
   for(const f of segmentOrder(item,align)){const seg=el('i','fit-seg');seg.dataset.factor=f.id;seg.style.width=(f.value/max*100)+'%';seg.style.backgroundColor=f.color;seg.title=t(f.label)+' '+fmt(f.value,3);bars.append(seg);}
   const score=el('span','fit-score');score.textContent=item.score===null?'—':fmt(item.score,2);score.title=t('정책 점수')+' '+(item.score===null?'—':fmt(item.score,3))+' / '+fmt(max);
   const pText=est.p===null?t('확률 추정 없음'):t('예상 풀이 확률')+' '+fmt(est.p)+(est.lo!==null&&est.hi!==null?' ('+fmt(est.lo)+'–'+fmt(est.hi)+')':'')+' · '+t(PRIOR_LABELS[est.prior]??est.prior);
   b.setAttribute('aria-label',[item.title,pText,t('목표 풀이 확률')+' '+fmt(tau),t('정책 점수')+' '+(item.score===null?'—':fmt(item.score,3))].join(' · '));b.title=pText;
   b.append(name,a,bars,score);
   b.addEventListener('click',()=>{selected=item.problemKey;for(const n of grid.querySelectorAll('.fit-item'))n.setAttribute('aria-pressed',String((n as HTMLElement).dataset.key===selected));onPick(row);});
   b.addEventListener('mouseenter',()=>onHover(item.problemKey));b.addEventListener('mouseleave',()=>onHover(null));b.addEventListener('focus',()=>onHover(item.problemKey));b.addEventListener('blur',()=>onHover(null));
   grid.append(b);
  }
  // Object constancy on re-sort (FLIP): rows glide from their old position; skipped under reduced motion.
  if(animate&&before.size&&!doc.defaultView!.matchMedia('(prefers-reduced-motion: reduce)').matches)for(const n of grid.querySelectorAll<HTMLElement>('.fit-item')){
   const old=before.get(n.dataset.key!);if(old===undefined)continue;const dy=old-n.getBoundingClientRect().top;if(!dy)continue;
   n.style.transform=`translateY(${dy}px)`;n.style.transition='none';requestAnimationFrame(()=>{n.style.transition='transform 260ms cubic-bezier(.2,.8,.2,1)';n.style.transform='';});
  }
 }
 return {element:section,
  update(next:FitRow[]){all=next.filter(r=>!r.item.review);applyFilter();section.hidden=!all.length;renderLegend();renderRows();},
  visibleCount(){return rows.length;},
  filter(id:string|null){concept=id;applyFilter();renderLegend();renderRows(true);},
  highlightConcept(id:string|null){for(const n of grid.querySelectorAll<HTMLElement>('.fit-item')){const row=all.find(r=>r.item.problemKey===n.dataset.key);n.classList.toggle('is-linked',id!==null&&!!row&&rowConcepts(row.raw).includes(id));}},
  conceptsOf(key:string){const row=all.find(r=>r.item.problemKey===key);return row?rowConcepts(row.raw):[];},
  select(key:string|null){selected=key;for(const n of grid.querySelectorAll('.fit-item'))n.setAttribute('aria-pressed',String((n as HTMLElement).dataset.key===key));},
  highlight(key:string|null){for(const n of grid.querySelectorAll<HTMLElement>('.fit-item'))n.classList.toggle('is-linked',n.dataset.key===key);}};
}
