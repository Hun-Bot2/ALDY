import {learningStageLabel} from '../../../hosted/public/recommendation-copy.mjs';
import {scaleLinear} from 'd3-scale';
import {decodeItem,record,problemUrl,type Data} from './model.ts';

export function canvasCandidates(planValue:unknown,excluded:string[]=[]):Data[]{
 const plan=record(planValue),progression=record(plan.progression),seen=new Set(excluded),out:Data[]=[];
 const candidates=Array.isArray(progression.recommendation_candidates)?progression.recommendation_candidates:[];
 const slots=Array.isArray(plan.slots)?plan.slots:[];
 // the engine's candidates; plan slots it does not list (the Baekjoon pick, R38 보충) come first
 const listed=new Set(candidates.map(c=>record(c).problem_key));
 const extra=candidates.length?slots.map((value,index)=>({value,index,candidate:false})).filter(x=>!listed.has(record(x.value).problem_key)):[];
 const input=candidates.length?[...extra,...candidates.map((value,index)=>({value,index,candidate:true}))]:slots.map((value,index)=>({value,index,candidate:false}));
 for(const {value,index,candidate}of input){
  const row=record(value),key=row.problem_key;
  if(typeof key!=='string'||!key||seen.has(key)||row.kind==='review')continue;seen.add(key);
  const storedSlot=slots.map(record).find(s=>s.problem_key===key&&s.kind===row.kind);
  out.push({...row,layer:'plan',date:plan.date,snapshot_id:plan.snapshot_id,recommended:true,
    ...(storedSlot?.explanation?{explanation:storedSlot.explanation}:{}),
    ...(candidate?{snapshot_candidate_index:index}:{snapshot_slot_index:index})});
 }
 return out.slice(0,16);
}

export function alternativeLimit(width:number,height=Infinity){
 const byWidth=width>=1000?8:width>=740?6:width>=480?4:2;
 const columns=width<640?1:2,rows=Number.isFinite(height)?Math.max(1,Math.floor((height-400)/150)):Infinity;
 return Math.min(byWidth,columns*rows);
}

/** A spatial comparison workspace with native actions, not an unbounded decorative graph. */
export function renderRecommendationCanvas({root,plan,excluded=[],translate:t,onInspect,legendRoot}: {
 root:HTMLElement;legendRoot?:HTMLElement;plan:unknown;excluded?:string[];translate:(s:string)=>string;onInspect:(item:Data)=>void;
}):()=>void {
 const candidates=canvasCandidates(plan,excluded),planData=record(plan);
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text?:string)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=t(text);return n;};
 const host=el('div','recommendation-canvas');root.append(host);let expanded=false,lastWidth=0,lastHeight=0;
 const frame=host.ownerDocument.defaultView,capacity=()=>alternativeLimit(host.clientWidth,frame?.innerHeight);
 const decoded=candidates.map(c=>decodeItem(c,planData,Number(c.snapshot_candidate_index??c.snapshot_slot_index),c.snapshot_candidate_index!==undefined?'/progression/recommendation_candidates':'/slots'));
 const valid=decoded.filter(x=>x?.scoreState==='available'),max=Math.max(0,...valid.map(x=>x!.score!));
 const scale=scaleLinear().domain([0,max||1]).range([0,100]);
 const nodes=new Map<string,HTMLElement>();
 function choice(item:Data,index:number,alternative=false){
  const key=String(item.problem_key);if(nodes.has(key))return nodes.get(key)!;
  const node=el('div',alternative?'recommendation-alternative':'dashboard-work-row recommendation-choice');node.dataset.problemKey=String(item.problem_key);
  const label=el('span','canvas-rank',alternative?'대안':'추천');label.append(document.createTextNode(' '+String(alternative?index-2:index+1)));node.append(label);
  const main=el('button','workspace-row canvas-problem');main.type='button';main.dataset.focus='dashboard-problem:'+item.problem_key;
  const text=el('span','row-text'),name=el('strong');name.textContent=String(item.title??item.problem_key);name.title=name.textContent;text.append(name);
  const platform=String(item.platform??''),difficulty=platform==='leetcode'?({'1':'Easy','2':'Medium','3':'Hard'}[String(item.difficulty)]??item.difficulty):item.difficulty;
  const scope=record(item.scope),meta=el('span','meta');meta.textContent=[({leetcode:'LeetCode',codeforces:'Codeforces',atcoder:'AtCoder'}[platform]??platform),difficulty,scope.company_name??scope.company_id,item.scope_match===false?t('일반 보충'):null].filter(v=>v!==undefined&&v!==null&&v!=='').join(' · ');text.append(meta);const schedule=el('span','meta canvas-schedule');schedule.textContent=[typeof item.date==='string'?item.date:null,t(learningStageLabel(item))].filter(Boolean).join(' · ');text.append(schedule);main.append(text);main.addEventListener('click',()=>{main.focus({preventScroll:true});onInspect(item);});node.append(main);
  const decodedItem=decoded[index];
  if(decodedItem?.scoreState==='available'){
   const chart=document.createElementNS('http://www.w3.org/2000/svg','svg');chart.classList.add('canvas-contributions');chart.setAttribute('viewBox','0 0 100 8');chart.setAttribute('preserveAspectRatio','none');chart.setAttribute('role','img');
   const description=decodedItem.factors.map(f=>`${t(f.label)} ${f.value.toFixed(3)}`).join(' · ');chart.setAttribute('aria-label',description);
   const title=document.createElementNS(chart.namespaceURI,'title');title.textContent=description;chart.append(title);let x=0;
   for(const f of decodedItem.factors){if(f.value<=0)continue;const bar=document.createElementNS(chart.namespaceURI,'rect');bar.setAttribute('x',String(scale(x)));bar.setAttribute('width',String(scale(f.value)));bar.setAttribute('height','8');bar.setAttribute('fill',f.color);chart.append(bar);x+=f.value;}
   node.append(chart);const score=el('span','canvas-score');score.textContent=t('정책 점수')+' '+decodedItem.score!.toFixed(3);node.append(score);
  }else node.append(el('span','meta','계산 근거 미제공'));
  const actions=el('div','canvas-actions'),url=problemUrl(item.url);
  if(url){const open=el('a','dashboard-open','문제 열기 ↗');open.href=url;open.target='_blank';open.rel='noopener noreferrer';actions.append(open);}
  node.append(actions);nodes.set(key,node);return node;
 }
 function draw(){
  const focus=document.activeElement instanceof HTMLElement?document.activeElement.dataset.focus:null;
  host.replaceChildren();
  const count=root.querySelector('.section-heading>.meta');if(count)count.textContent=t('추천')+' '+Math.min(3,candidates.length);
  if(!candidates.length){host.append(el('p','dashboard-empty','문제 탐색에서 다른 문제를 찾을 수 있어요.'));return;}
  host.append(el('p','canvas-caption','추천 중 하나를 골라 시작하세요.'));
  const primary=el('div','canvas-recommendations');candidates.slice(0,3).forEach((item,i)=>primary.append(choice(item,i)));host.append(primary);
  host.append(el('p','canvas-legend','같은 눈금의 정책 점수 기여도 · 색은 기준 종류'));
  const legend=el('div','canvas-legend-items'),seenFactors=new Set<string>();for(const item of decoded)for(const f of item?.factors??[]){if(seenFactors.has(f.id))continue;seenFactors.add(f.id);const label=el('span','canvas-legend-item'),mark=el('i');mark.style.backgroundColor=f.color;mark.setAttribute('aria-hidden','true');label.append(mark,document.createTextNode(t(f.label)));legend.append(label);}if(legendRoot)legendRoot.replaceChildren(legend);else host.append(legend);
  const alternatives=candidates.slice(3),limit=expanded?alternatives.length:capacity();
  if(alternatives.length){const secondary=el('section','canvas-alternatives');secondary.append(el('h3','','다른 선택지'));const list=el('div','canvas-alternative-grid');alternatives.slice(0,limit).forEach((item,i)=>list.append(choice(item,i+3,true)));secondary.append(list);
   const count=el('p','meta');count.textContent=t('대안')+' '+Math.min(limit,alternatives.length)+' / '+alternatives.length;secondary.append(count);
   if(alternatives.length>capacity()){const more=el('button','rec-text-button',expanded?'대안 접기':'대안 더 보기');more.type='button';more.dataset.focus='canvas-more';more.setAttribute('aria-expanded',String(expanded));more.addEventListener('click',()=>{expanded=!expanded;draw();});secondary.append(more);}host.append(secondary);
  }
  if(!Array.isArray(record(planData.progression).recommendation_candidates))host.append(el('p','meta','이전 추천은 저장된 계획만 표시합니다.'));
  if(focus)[...host.querySelectorAll<HTMLElement>('[data-focus]')].find(n=>n.dataset.focus===focus)?.focus({preventScroll:true});
 }
 draw();lastWidth=host.clientWidth;lastHeight=frame?.innerHeight??0;
 const refresh=()=>{if(!host.isConnected){observer.disconnect();return;}const h=frame?.innerHeight??0;if(host.clientWidth>0&&(Math.abs(host.clientWidth-lastWidth)>2||h!==lastHeight)){lastWidth=host.clientWidth;lastHeight=h;draw();}};
 const observer=new ResizeObserver(refresh);observer.observe(host);frame?.addEventListener('resize',refresh);return ()=>{observer.disconnect();frame?.removeEventListener('resize',refresh);};
}
