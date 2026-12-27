import {icon,sidePanelHeading} from '../../../hosted/public/ui.mjs';
import {candidateAllocation,topContributions,pipelineGeometry,contributionBands,nodeFootprint} from './presentation.ts';
import {reasonGlyph,reasonSymbols,REASON_SYMBOLS} from './symbols.ts';
import {NodeMotion} from './motion.ts';
import {countChange,REGION_COLORS,type CountComparison,type Point} from './swarm.ts';
import {linkHorizontal} from 'd3-shape';
import {koreanReason,reviewCopy} from '../../../hosted/public/recommendation-copy.mjs';
import {fill} from '../../../hosted/public/locale.mjs';
import {canvasCandidates} from './canvas.ts';
import {decodeItem,sourceRecords,record,type Item,type Data} from './model.ts';
import {createTargetFit,rowConcepts} from './target-fit.ts';
import {factorGlyph,scoreSentence,topCriteria} from './evidence.ts';
import {createConceptView,conceptRows,createBojGroup,bojLane} from './insight.ts';
export type Region='overdue'|'reviews'|'sources'|'today';
export function pipelineEvidence(plan:unknown,records:unknown[]=[],excluded:string[]=[]){
 const candidates=canvasCandidates(plan,excluded);
 return candidates.map(raw=>{const candidate=raw.snapshot_candidate_index!==undefined;
  const item=decodeItem(raw,plan,Number(raw.snapshot_candidate_index??raw.snapshot_slot_index),candidate?'/progression/recommendation_candidates':'/slots')!;
  return {raw,item,sources:sourceRecords(item,records)};
 });
}
/** Project only explicitly identified source problems; never infer a problem from a missing observation. */
export function baseProblemEvidence(sources:ReturnType<typeof sourceRecords>){
 const byProblem=new Map<string,{id:string;title:string;references:typeof sources;weight:null}>();
 for(const source of sources){if(!source.problemKey)continue;const known=byProblem.get(source.problemKey);
  if(known)known.references.push(source);else byProblem.set(source.problemKey,{id:source.problemKey,title:source.title,references:[source],weight:null});
 }
 return [...byProblem.values()];
}
/** Saved AI prose (L3) is off while the AI API is being removed; stored explanations stay untouched. */
export const AI_EXPLANATION=false;
export function conciseReason(item:Item){
 // engine-1 (and its pre-release name progression-v3) scores C as learning need, F as explicit review, K as concept links.
 const engine=item.raw.policy==='aldy-engine-1'||item.raw.policy==='aldy-engine-3'||item.raw.policy==='aldy-engine-4'||item.raw.policy==='progression-v3';
 const labels:Record<string,string>={D:'난이도 적합',I:'불확실성 반영',C:engine?'학습 필요':'새 태그 조합',F:engine?'복습 필요':'보완 연습',K:engine?'개념 연결':'학습 연속성',G:'목표 부족 개념',
  S:'학습 순서',L:'레벨 맞음',P:'많이 푼 문제',company_share:'회사 개념 분포'};
 const strongest=item.leading.length?item.leading:item.factors.filter(f=>f.value>0).sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id)).slice(0,2);
 return strongest.length?strongest.map(f=>labels[f.id]??f.label).join(' · '):item.scoreState==='available'?'기여값 모두 0':'계산값 미확인';
}
// The last Baekjoon lane per dashboard. A redraw paints it at once, so the section does not vanish until the reply comes.
const lastBojLane=new WeakMap<Document,ReturnType<typeof bojLane>>();

export function renderDashboardPipeline({conceptLabel=(id:string)=>id,loadBoj,refreshBoj,openProblem,root,legendRoot,explanationRoot,conceptRoot,plan,records,overdue,reviews,comparisons={},excluded=[],translate:t,regionList,onRegion,detailMeta,detailActions,aiSection,openFull,onDetailSelect,onDetailClose,onBeforeDetailChange}: {
 conceptLabel?:(id:string)=>string;loadBoj?:()=>Promise<unknown>;refreshBoj?:()=>Promise<unknown>;openProblem?:(problem:{platform:string;id:string;url:string;title:string})=>void;
 root:HTMLElement;legendRoot?:HTMLElement;explanationRoot?:HTMLElement;conceptRoot:Node;comparisons?:Partial<Record<Region,CountComparison>>;plan:unknown;records:unknown[];overdue:Data[];reviews:Data[];excluded?:string[];
 translate:(s:string)=>string;/** The problems of a region as list rows, for the side panel. */regionList:(region:Region,items:Data[],reasons:string[])=>Node;onRegion?:(region:Region|null)=>void;
 detailMeta?:(raw:Data)=>string|Node;detailActions?:(raw:Data)=>HTMLElement|null;aiSection?:(raw:Data)=>HTMLElement|null;openFull?:(raw:Data)=>void;onDetailSelect?:(raw:Data)=>void;onDetailClose?:()=>void;onBeforeDetailChange?:()=>void;
}){
 const rows=pipelineEvidence(plan,records,excluded);let contextFrame:number|null=null;let expanded=false,explanationOpen=false;
 const el=(tag:string,cls:string,text?:string)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=t(text);return n;};
 const legend=el('div','canvas-legend-items pipeline-legend');
 const lineItem=(label:string,dashed:boolean)=>{const item=el('span','canvas-legend-item'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 18 8');svg.classList.add('pipeline-legend-line');svg.setAttribute('aria-hidden','true');const line=document.createElementNS(svg.namespaceURI,'line');for(const [k,v]of Object.entries({x1:'1',x2:'17',y1:'4',y2:'4',stroke:dashed?'#525252':'#8D8D8D','stroke-width':dashed?'1':'3','stroke-dasharray':dashed?'3 3':'','stroke-linecap':'round'}))if(v)line.setAttribute(k,v);svg.append(line);item.append(svg,document.createTextNode(t(label)));legend.append(item);};
 lineItem('Base 참조',true);
 // One key per criterion: its glyph carries the same colour as its ribbon strand, so a criterion is listed once
 // (glyph + the criterion's own label) for both encodings. Glyphs that are not criteria (0, unknown) follow.
 const symbolItem=(id:keyof typeof REASON_SYMBOLS,label:string)=>{const item=el('span','canvas-legend-item'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','-12 -12 24 24');svg.classList.add('pipeline-legend-symbol');svg.setAttribute('aria-hidden','true');svg.append(reasonGlyph(root.ownerDocument,id));item.append(svg,document.createTextNode(t(label)));legend.append(item);};
 const factorKeys=new Map<string,{label:string,color:string}>();for(const row of rows)for(const f of row.item.factors)if(f.color&&!factorKeys.has(f.id))factorKeys.set(f.id,{label:f.label,color:f.color});
 // Strands without a glyph (the goal gap) are named in 목표 적합도와 점수 구성 and on the strand itself.
 for(const [id,{label}] of factorKeys){
  if(id in REASON_SYMBOLS)symbolItem(id as keyof typeof REASON_SYMBOLS,label);
 }
 if(factorKeys.size)legend.append(el('span','canvas-legend-item pipeline-legend-note','선 굵기 = 기여도'));
 const usedSymbols=[...new Set(rows.flatMap(row=>reasonSymbols(row.item)))].filter(id=>!factorKeys.has(id));
 for(const id of usedSymbols)symbolItem(id,REASON_SYMBOLS[id].label);legendRoot?.replaceChildren(legend);
 // Same glyphs as the graph nodes and legend, reused in the detail panel (one encoding everywhere).
 const glyph=(id:string)=>factorGlyph(root.ownerDocument,id);
 const section=el('section','learning-pipeline'),head=el('div','section-heading');head.append(el('h2','','오늘의 학습'),el('span','meta','구역을 누르면 그 구역의 문제 목록이 열립니다.'));section.append(head);
 const reset=el('button','pipeline-reset rec-text-button','배치 초기화') as HTMLButtonElement;reset.type='button';reset.disabled=true;
 // The legend is one line of its own under the title unless a host is given.
 if(!legendRoot){legend.classList.add('pipeline-legend-inline');}head.append(reset);if(!legendRoot)head.append(legend);
 const moveHelp=el('p','pipeline-move-help','노드 드래그 · 포커스 후 방향키로 이동 · Shift로 크게 이동 · 배치 초기화로 이동 경로 되돌리기');moveHelp.id='pipeline-move-help';section.append(moveHelp);
 const frame=el('div','pipeline-frame'),groups=el('div','pipeline-regions');frame.append(groups);section.append(frame);
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('pipeline-svg');svg.setAttribute('viewBox','0 0 880 300');svg.setAttribute('role','group');svg.setAttribute('aria-label',t('복습 문제와 추천 근거 탐색'));frame.append(svg);
 let refreshEdges=()=>{};
 const motion=new NodeMotion(svg,()=>refreshEdges(),(moving,dirty)=>{reset.disabled=moving||!dirty;reset.textContent=t(moving?'돌아오는 중…':'배치 초기화');reset.setAttribute('aria-busy',String(moving));frame.dataset.returning=String(moving);});
 reset.onclick=()=>motion.reset();
 const hint=el('p','pipeline-hover');hint.setAttribute('role','status');hint.setAttribute('aria-live','polite');section.append(hint);
 const note=el('p','meta pipeline-provenance','흐름은 관계만 보여 줍니다. 선 색은 추천 이유, 점선은 Base Problem 참조입니다. 점수 크기는 아래 목표 적합도와 점수 구성에서 비교합니다.');section.append(note);
 const more=el('button','pipeline-more','추천 후보 더 보기') as HTMLButtonElement;more.type='button';more.onclick=()=>{expanded=!expanded;more.textContent=t(expanded?'추천 후보 접기':'추천 후보 더 보기');more.setAttribute('aria-expanded',String(expanded));draw();};more.setAttribute('aria-expanded','false');more.hidden=rows.length<=candidateAllocation(rows.map(r=>r.raw),880,root.ownerDocument.defaultView!.innerHeight).count;
 // Inside the graph box (footer bar), so the box ends cleanly above 목표 적합도와 점수 구성.
 more.classList.add('pipeline-more-inline');frame.append(more);root.append(section);
 const byRegion=()=>({overdue,reviews,sources:rows.map(r=>r.raw),today:rows.map(r=>r.raw)});
 const regionOf=(raw:Data):Region|null=>(['overdue','reviews','today'] as const).find(key=>byRegion()[key].some(x=>x.problem_key===raw.problem_key))??null;
 /** Marks the region the side panel shows; none while it is closed. */
 function select(next:Region|null){for(const b of groups.querySelectorAll<HTMLButtonElement>('button'))b.setAttribute('aria-pressed',String(b.dataset.region===next));}
 /** Base · 추천 근거 counts source problems in the graph but lists recommendations here, so its title has no number. */
 const regionTitle=(region:Region,name:string,count:number)=>region==='sources'?name:name+' · '+count;
 /** A region opens its problems in the side panel, next to where it was pressed; pressing it again closes them. */
 function pressRegion(next:Region){if(explanationOpen&&explanationRoot?.dataset.region===next)closePanel();else openRegion(next);}
 function openRegion(next:Region){
  select(next);if(!explanationRoot)return;onBeforeDetailChange?.();
  const [,label]=labels.find(([key])=>key===next)!,items=byRegion()[next];
  openPanel(next,'');const head=sidePanelHeading(regionTitle(next,t(label),items.length),{level:'h3',onClose:closePanel});
  head.classList.add('pipeline-panel-header');head.querySelector('.side-panel-title')!.classList.add('pipeline-explanation-title');head.querySelector('button')!.className='pipeline-explanation-close';
  explanationRoot.append(head,regionList(next,items,next==='sources'?rows.map(r=>topCriteria(r.item,t)):[]));fit.select(null);onRegion?.(next);fitPanel();
 }
 function openPanel(list:Region|'',key:string){
  if(!explanationRoot)return;explanationOpen=true;explanationRoot.hidden=false;explanationRoot.dataset.open='true';
  explanationRoot.dataset.region=list;if(list)explanationRoot.style.setProperty('--region-color',REGION_COLORS[list]);explanationRoot.dataset.problemKey=key;explanationRoot.replaceChildren();explanationRoot.scrollTop=0;
 }
 function closePanel(){
  if(!explanationRoot)return;const key=explanationRoot.dataset.problemKey??'',list=explanationRoot.dataset.region;
  explanationOpen=false;explanationRoot.hidden=true;explanationRoot.dataset.open='false';explanationRoot.dataset.region='';select(null);onRegion?.(null);onDetailClose?.();
  const from=list?groups.querySelector<HTMLElement>('[data-region="'+list+'"]'):svg.querySelector<SVGGElement>('[data-node-id="candidate:'+CSS.escape(key)+'"]');from?.focus({preventScroll:true});
 }
 /** The panel ends at the bottom of the window and scrolls inside. */
 function fitPanel(){
  const win=root.ownerDocument.defaultView!;if(!explanationRoot||win.innerWidth<=900){if(explanationRoot)explanationRoot.style.maxHeight='';return;}
  const top=explanationRoot.getBoundingClientRect().top;explanationRoot.style.maxHeight=Math.max(160,win.innerHeight-Math.max(14,top)-16)+'px';
 }
 const labels: [Region,string][]=[['overdue','밀린 문제'],['reviews','오늘 복습'],['sources','Base · 추천 근거'],['today','추천 후보']];
 for(const [key,label]of labels){const b=el('button','pipeline-region') as HTMLButtonElement;b.type='button';b.dataset.region=key;b.style.setProperty('--region-color',REGION_COLORS[key]);const name=el('span','pipeline-region-name'),dot=el('i','pipeline-region-dot');dot.setAttribute('aria-hidden','true');name.append(dot,document.createTextNode(t(label)));b.append(name);const count=key==='sources'?new Set(rows.flatMap(r=>baseProblemEvidence(r.sources).map(s=>s.id))).size:byRegion()[key].length;b.toggleAttribute('data-empty',!count);b.append(el('strong','',String(count)));
  const change=countChange(count,comparisons[key]),trend=el('span','pipeline-trend');
  const value=el('span','pipeline-trend-value',change.state==='missing'?'—':change.state==='new'?'+'+change.delta+'개':(change.percent>0?'+':'')+new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(change.percent)+'%');
  trend.append(value,el('span','pipeline-trend-label',change.state==='missing'?'비교 기록 0건':'이전 기록 대비'));
  if(change.state!=='missing')trend.title=change.date+' · '+change.source;
  b.append(trend);b.onclick=()=>pressRegion(key);groups.append(b);}
 // Layered selection detail: the panel answers "why now?" from stored fields only;
 // the score table and the source records are in the full window, one click away.
 function showExplanation(raw:Data){
  if(!explanationRoot)return;onBeforeDetailChange?.();const from=regionOf(raw);select(from);
  openPanel('',String(raw.problem_key??''));onRegion?.(null);
  const selected=rows.find(r=>r.raw.problem_key===raw.problem_key),item=selected?.item,review=!item&&(raw.kind==='review'||raw.due_date!==undefined);
  // Where this problem belongs, and the way back to that list.
  if(from){
   const [,label]=labels.find(([key])=>key===from)!,back=el('button','pipeline-detail-kind') as HTMLButtonElement;back.type='button';
   back.append(icon('chevronLeft'),regionTitle(from,t(label),byRegion()[from].length));back.setAttribute('aria-label',fill(t('{value1} 목록으로'),{value1:t(label)}));back.onclick=()=>openRegion(from);explanationRoot.append(back);
  }
  fit.select(item?String(raw.problem_key??''):null);
  const panelHead=sidePanelHeading(String(raw.title??raw.problem_key),{level:'h3',onClose:closePanel});panelHead.classList.add('pipeline-panel-header');const titleNode=(panelHead.querySelector('.side-panel-title') as HTMLElement);titleNode.classList.add('pipeline-explanation-title');titleNode.title=titleNode.textContent??'';const panelClose=panelHead.querySelector('button');if(panelClose)panelClose.className='pipeline-explanation-close';explanationRoot.append(panelHead);
  const meta=detailMeta?detailMeta(raw):[raw.platform,raw.difficulty].filter(v=>v!==undefined&&v!==null&&v!=='').join(' · ');if(meta){const m=el('p','meta pipeline-detail-meta');m.append(meta);explanationRoot.append(m);}
  const actions=detailActions?.(raw);if(actions){actions.classList.add('pipeline-detail-actions');explanationRoot.append(actions);}
  // L1: why now
  const why=el('section','pipeline-detail-why');why.append(el('h4','',review||item?.review?'복습하는 이유':'추천하는 이유'));explanationRoot.append(why);
  const refs=selected?baseProblemEvidence(selected.sources):[];
  if(item){
   const strongest=item.factors.filter(f=>f.value>0).sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id)).slice(0,2);
   const sentence=el('p','pipeline-readable-reason');
   sentence.textContent=scoreSentence(item,t,refs.map(r=>r.title))||t(koreanReason(raw));
   const icons=el('div','pipeline-detail-symbols');for(const f of strongest){const g=glyph(f.id);if(g)icons.append(g);}if(icons.childElementCount)why.append(icons);
   why.append(sentence);
   if(item.scoreState==='available'&&item.score!==null){
    const total=Math.max(item.score,1e-9),bar=el('div','pipeline-score-bar');bar.setAttribute('role','img');
    const positive=item.factors.filter(f=>f.value>0);bar.setAttribute('aria-label',t('점수 구성')+' · '+positive.map(f=>t(f.label)+' '+f.value.toFixed(3)).join(' · '));
    // Same grouping as the chips below: top contributions in factor colors, the rest as one grey 기타 segment.
    const grouped=topContributions(item.factors),segments=[...grouped.shown.map(f=>({label:t(f.label),value:f.value,color:f.color})),...(grouped.other>0?[{label:t('기타'),value:grouped.other,color:'#525252'}]:[])];
    for(const f of segments){const seg=el('span','pipeline-score-segment');seg.style.width=(f.value/total*100)+'%';seg.style.backgroundColor=f.color;seg.title=f.label+' · '+f.value.toFixed(3);bar.append(seg);}
    const row=el('div','pipeline-score-row');const value=el('strong','pipeline-score-total');value.textContent=item.score.toFixed(3);row.append(bar,value);why.append(row);
    const contributions=topContributions(item.factors),chips=el('div','pipeline-score-components');
    for(const f of contributions.shown){const chip=el('span','pipeline-score-chip',t(f.label)+' '+f.value.toFixed(3));chip.style.setProperty('--factor-color',f.color);const g=glyph(f.id);if(g){chip.classList.add('has-symbol');chip.prepend(g);}chips.append(chip);}
    if(contributions.other>0)chips.append(el('span','pipeline-score-chip',t('기타')+' '+contributions.other.toFixed(3)));why.append(chips);
   }
  }else{
   const due=typeof raw.due_date==='string'?raw.due_date:null,today=typeof (plan as Data|undefined)?.date==='string'?String((plan as Data).date):null;
   const late=due&&today?Math.round((Date.parse(today)-Date.parse(due))/864e5):null;
   const last=(records as Data[]).filter(r=>r?.layer==='actual'&&r.problem_key===raw.problem_key&&r.status!=='superseded').map(r=>String(r.date??'')).filter(Boolean).sort().at(-1);
   const sentence=el('p','pipeline-readable-reason'),stepCopy=reviewCopy(raw);
   sentence.textContent=stepCopy?fill(t(stepCopy.reason),{value1:stepCopy.value}):review?[due?t('복습 기한')+' '+due+(late!==null&&late>0?' · '+late+t('일 지남'):late===0?' · '+t('오늘'):''):t('기한 미기록'),last?t('마지막 기록')+' '+last:null].filter(Boolean).join(' · '):raw.carried_from?t('추천한 날')+' '+raw.carried_from+' · '+t('아직 풀이 기록이 없어 오늘로 옮겼어요.'):t('저장된 계획과 일정에 따라 표시된 문제입니다.');
   why.append(sentence);
   if(review)why.append(el('p','meta',stepCopy?.next??'복습은 저장된 기한과 우선순위로 정해집니다.'));
  }
  // Feedback sits in L1, right after the reason it rates (specs/recommendation-feedback).
  // Everything behind the reason is one press away: 전체 상세 보기 has the score table.
  const actionRow=el('div','pipeline-detail-more');explanationRoot.append(actionRow);
  // L3: saved AI prose, never evidence
  const ai=AI_EXPLANATION?aiSection?.(raw):null;if(ai){const layer=el('details','pipeline-detail-layer pipeline-detail-ai');layer.append(el('summary','','AI 설명'),ai);explanationRoot.append(layer);}
  if(openFull){const full=el('button','pipeline-detail-action pipeline-detail-full','전체 상세 보기') as HTMLButtonElement;full.type='button';full.onclick=()=>{full.focus({preventScroll:true});openFull(raw);};actionRow.append(full);}
  onDetailSelect?.(raw);fitPanel();
 }
 const s=(tag:string,attrs:Record<string,string>={},text?:string)=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;};
 // Views D (overview band), A+B (C is in the side panel), then the Baekjoon level group (own axis, no conversion).
 const fit=createTargetFit({plan,translate:t,detailMeta,conceptLabel,onClearConcept:()=>concepts.clear(),
  onPick:row=>showExplanation(row.raw),
  onHover:key=>{for(const n of svg.querySelectorAll<SVGGElement>('[data-node-id^="candidate:"]'))n.classList.toggle('is-linked',key!==null&&n.dataset.nodeId==='candidate:'+key);concepts.highlight(new Set(key?fit.conceptsOf(key):[]));}});
 const concepts=createConceptView({translate:t,label:conceptLabel,onFilter:id=>fit.filter(id),countOf:()=>fit.visibleCount(),onHover:id=>fit.highlightConcept(id)});
 const boj=createBojGroup({translate:t,onOpen:openProblem,onRefresh:refreshBoj?async()=>{const result=await refreshBoj() as {error?:unknown}|null;if(result&&typeof result.error==='string')throw new Error(result.error);
  // Nothing new was asked: the same step and level were searched less than a day ago.
  const calls=record(record(result).calls);showBoj(result,calls.search===0&&Number(calls.reused)>0?t('오늘 받은 추천이에요. 단계나 레벨이 바뀌거나 하루가 지나면 새로 받아요.'):'');}:undefined});
 const showBoj=(value:unknown,note='')=>{const lane=bojLane(value);lastBojLane.set(root.ownerDocument,lane);boj.update(lane,note);};
 // Candidates (A+B), then the Baekjoon lane as its own block; the all-platform concept mastery (C) closes the side panel.
 const insight=el('div','insight-grid'),main=el('div','insight-main');// Baekjoon picks have a solved.ac level and no solve probability: their chart is the level chart, not the probability chart.
 const bojOnly=record(record(plan).progression).platform_scope==='baekjoon';
 if(bojOnly)insight.classList.add('is-boj');main.append(bojOnly?boj.element:fit.element);insight.append(main);conceptRoot.appendChild(concepts.element);
 section.append(insight);if(!bojOnly)section.append(boj.element);
 concepts.update(conceptRows(plan,rows.map(r=>rowConcepts(r.raw))));
 const drawn=lastBojLane.get(root.ownerDocument);if(loadBoj&&drawn)boj.update(drawn);
 loadBoj?.().then(showBoj).catch(()=>showBoj(null));
 function draw(){
  const focused=(document.activeElement as SVGElement|null)?.getAttribute('data-node-id');
  const viewportWidth=Math.max(360,Math.round(svg.getBoundingClientRect().width||root.clientWidth||880));
  const allocation=candidateAllocation(rows.map(r=>r.raw),viewportWidth,root.ownerDocument.defaultView!.innerHeight);
  more.hidden=rows.length<=allocation.count;
  svg.replaceChildren();const visible=rows.slice(0,expanded?8:allocation.count),edges=s('g',{'aria-hidden':'true'}),nodes=s('g');
  const countLabel=groups.querySelector('[data-region="today"] strong');if(countLabel){countLabel.textContent=visible.length+' / '+rows.length;countLabel.setAttribute('aria-label',t('표시')+' '+visible.length+' · '+t('전체 후보')+' '+rows.length);}
  const path=linkHorizontal<{source:[number,number];target:[number,number]},[number,number]>().x(d=>d[0]).y(d=>d[1]);
  const sources=[...new Map(visible.flatMap(r=>baseProblemEvidence(r.sources).map(source=>[source.id,source] as const))).values()].slice(0,5);
  // Use actual CSS pixels: equal header cells and SVG cells share boundaries,
  // and invisible node interaction targets remain 44px at every window width.
  const counts=[Math.min(6,overdue.length),Math.min(6,reviews.length),sources.length+visible.length,visible.length];
  const {cell,height,positions}=pipelineGeometry(viewportWidth,counts,sources.length);
  svg.setAttribute('viewBox',`0 0 ${viewportWidth} ${height}`);svg.style.height=height+'px';
  motion.begin(viewportWidth,height);const edgeUpdates:(()=>void)[]=[];
  for(let i=0;i<4;i++){const rect=s('rect',{x:String(i*cell),y:'0',width:String(cell),height:String(height),fill:'#FFFFFF',class:'pipeline-cell','data-region':labels[i][0]});rect.addEventListener('click',()=>pressRegion(labels[i][0]));svg.append(rect);}
  for(let i=1;i<4;i++)svg.append(s('line',{x1:String(i*cell),x2:String(i*cell),y1:'0',y2:String(height),class:'pipeline-divider','aria-hidden':'true'}));
  svg.append(edges,nodes);
  const followEdge=(originId:string,targetId:string,edge:Element,label:Element,originRadius:number,labelOffset:number)=>{
   edgeUpdates.push(()=>{const origin=motion.point(originId),target=motion.point(targetId),direction=target.x>=origin.x?1:-1;
    edge.setAttribute('d',path({source:[origin.x+direction*originRadius,origin.y],target:[target.x-direction*14,target.y]})??'');
    label.setAttribute('x',String((origin.x+target.x)/2));label.setAttribute('y',String((origin.y+target.y)/2+labelOffset));
   });
  };


  const node=(point:Point,label:string,description:string,action:()=>void,key:Region,id:string,symbols:ReturnType<typeof reasonSymbols>=[])=>{
   const reason=symbols.length>0;
   const {x,y}=point,color=REGION_COLORS[key];
   const g=s('g',{class:'pipeline-node',transform:`translate(${x},${y})`,'data-region':key,'data-node-id':id,'data-node-kind':reason?'reason':key==='sources'?'base':'problem',role:'button',tabindex:'0','aria-label':description});
   const footprint=nodeFootprint(key,cell);
   g.append(s('rect',{x:'-22',y:'-22',width:String(footprint.width),height:String(footprint.height),rx:'22',fill:'transparent',class:'pipeline-target'}));
   if(reason){const mark=s('g',{class:'pipeline-mark pipeline-reason-symbols'});symbols.forEach((id,index)=>{const glyph=reasonGlyph(root.ownerDocument,id);glyph.setAttribute('transform',`translate(${symbols.length===1?0:(index===0?-12:12)},0)`);mark.append(glyph);});g.append(mark);}
   else{
    const shape=key==='today'?s('path',{d:'M0 -14L14 0L0 14L-14 0Z',fill:color,stroke:'#161616','stroke-width':'1.5'}):s('circle',{r:'12',fill:color,stroke:'#161616','stroke-width':'1.5'});shape.classList.add('pipeline-mark');g.append(shape);
    if(key!=='today'){
     const glyph=key==='overdue'?'M0 -7V0L4 3M-1 -9H1':key==='reviews'?'M6 -3A7 7 0 1 0 6 4M6 -8V-3H1':'M-5 -7H2L6 -3V7H-5ZM1 -7V-2H6M-2 1H3M-2 4H3';
     g.append(s('path',{d:glyph,fill:'none',stroke:'#FFFFFF','stroke-width':'1.5','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}));
    }
    if(key==='sources'||key==='today'){const foreign=s('foreignObject',{x:String(-cell/2+12),y:key==='today'?'26':'16',width:String(cell-24),height:'16','aria-hidden':'true'}),name=el('div',key==='sources'?'pipeline-base-name':'pipeline-problem-name',label);name.title=label;foreign.append(name);g.append(foreign);}
   }
   g.append(s('title',{},description));
   g.addEventListener('mouseenter',()=>{hint.textContent=description;if(id.startsWith('candidate:')){fit.highlight(id.slice(10));concepts.highlight(new Set(fit.conceptsOf(id.slice(10))));}});g.addEventListener('mouseleave',()=>{if(id.startsWith('candidate:')){fit.highlight(null);concepts.highlight(new Set());}});g.addEventListener('focus',()=>{hint.textContent=description;});const activate=()=>{action();if(root.ownerDocument.defaultView!.innerWidth<=760&&explanationOpen)g.scrollIntoView({block:'center',behavior:'instant'});};g.addEventListener('click',activate);g.addEventListener('keydown',event=>{const e=event as KeyboardEvent;if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}});nodes.append(g);motion.bind(id,g as SVGGElement,point);
  };
  for(const [index,items,key]of [[0,overdue,'overdue'],[1,reviews,'reviews']] as const){items.slice(0,6).forEach((item,i)=>node(positions[index][i],String(i+1),`${t(key==='overdue'?'밀린 문제':'오늘 복습')} · ${item.title??item.problem_key} · ${item.due_date??t('기한 미기록')}`,()=>showExplanation(item),key,key+':'+item.problem_key));if(!items.length)nodes.append(s('text',{x:String((index+.5)*cell),y:String(height/2),'text-anchor':'middle',class:'pipeline-empty'},t('해당 문제 0건')));}
  const sourcePosition=new Map(sources.map((source,i)=>[source.id,positions[2][i]]));
  sources.forEach(source=>node(sourcePosition.get(source.id)!,source.title,`${t('Base Problem')} · ${source.title} · ${source.references.map(ref=>ref.field).join(' · ')} · ${t('문제별 가중치 미제공')}`,()=>{const linked=rows.find(r=>baseProblemEvidence(r.sources).some(s=>s.id===source.id));if(linked)showExplanation(linked.raw);},'sources','source:'+source.id));
  const reasonPosition=new Map(visible.map((row,i)=>[row.item.problemKey,positions[2][sources.length+i]]));
  visible.forEach(row=>node(reasonPosition.get(row.item.problemKey)!,conciseReason(row.item),`${row.item.title} · ${conciseReason(row.item)} · ${row.item.summary}`,()=>showExplanation(row.raw),'sources','reason:'+row.item.problemKey,reasonSymbols(row.item)));
  visible.forEach((row,i)=>{const target=positions[3][i];node(target,row.item.title,`${row.item.title} · ${row.item.score===null?t('계산 근거 미제공'):t('정책 점수')+' '+row.item.score.toFixed(3)}`,()=>showExplanation(row.raw),'today','candidate:'+row.item.problemKey);
   if(row.item.scoreState==='available'&&row.item.score!>0){
    const port=reasonSymbols(row.item).length>1?22:10,k=row.item.factors.length;
    // One ribbon per candidate: each criterion is a strand in its factor colour (same hue as its bar segment),
    // strand thickness ∝ its contribution (value × weight); the whole ribbon ∝ the policy score on its full scale.
    const scoreMax=Object.values(record(row.raw.weights)).reduce((n:number,v)=>n+(typeof v==='number'&&v>0?v:0),0)||1.5;
    // Strands are at least 3 px and separated by a 1 px gap so each criterion reads as its own line.
    const ribbon=Math.max(10,24*Math.min(1,(row.item.score??0)/scoreMax));
    const raw=contributionBands(row.item.factors,k,ribbon).filter(band=>band.width>0),gap=1,total=raw.reduce((n,b)=>n+Math.max(3,b.width),0)+gap*Math.max(0,raw.length-1);
    let cursor=-total/2;
    const bands=raw.map(band=>{const width=Math.max(3,band.width),offset=cursor+width/2;cursor+=width+gap;return {...band,width,offset};}),flow=s('g',{class:'pipeline-contribution-flow','data-candidate':row.item.problemKey});edges.append(flow);
    bands.forEach((band,index)=>{
     const edge=s('path',{class:'pipeline-reason-edge pipeline-contribution-band',fill:'none',stroke:band.color,'stroke-opacity':'1','stroke-width':String(band.width),'data-factor':band.id,'data-value':String(band.value)});
     edge.append(s('title',{},t(band.label)+' · '+String(band.value)+' · '+row.item.title));
     flow.append(edge);
     edgeUpdates.push(()=>{
      const origin=motion.point('reason:'+row.item.problemKey),target=motion.point('candidate:'+row.item.problemKey),direction=target.x>=origin.x?1:-1;
      const from={x:origin.x+direction*port,y:origin.y+band.offset},to={x:target.x-direction*Math.max(4,14-Math.abs(band.offset)),y:target.y+band.offset};
      edge.setAttribute('d',path({source:[from.x,from.y],target:[to.x,to.y]})??'');

     });
    });
   }
   for(const source of baseProblemEvidence(row.sources)){const origin=sourcePosition.get(source.id);if(!origin)continue;
    const p=s('path',{class:'pipeline-reference-edge',d:path({source:[origin.x+12,origin.y],target:[target.x-14,target.y]})??'',fill:'none',stroke:'#525252','stroke-width':'1','stroke-dasharray':'4 5'});p.append(s('title',{},source.title+' → '+row.item.title+' · '+t('참조 관계 · 문제별 가중치 미제공')));edges.append(p);
    const label=s('text',{x:String((origin.x+target.x)/2),y:String((origin.y+target.y)/2-5),'text-anchor':'middle',class:'pipeline-edge-label','display':'none'},t('참조'));edges.append(label);followEdge('source:'+source.id,'candidate:'+row.item.problemKey,p,label,12,-5);
   }
  });
  refreshEdges=()=>{for(const update of edgeUpdates)update();};motion.finish();
  hint.textContent=t(sources.length?'점이나 도형에 마우스를 올리거나 키보드로 포커스하면 정보를 확인할 수 있습니다.':'설명 노드는 저장된 점수 기준의 요약입니다.');
  if(!sources.length)nodes.append(s('text',{x:String(cell*2.5),y:'18','text-anchor':'middle',class:'pipeline-empty'},t('기반 문제 미확인')));
  if(!visible.length)nodes.append(s('text',{x:String(cell*3.5),y:String(height/2),'text-anchor':'middle',class:'pipeline-node-label'},t('저장된 추천 0건')));
  if(focused)[...nodes.querySelectorAll<SVGElement>('[data-node-id]')].find(n=>n.dataset.nodeId===focused)?.focus({preventScroll:true});
  fit.update(visible);
  if(explanationOpen&&explanationRoot){
   const key=explanationRoot.dataset.problemKey;
    if(contextFrame!==null)root.ownerDocument.defaultView!.cancelAnimationFrame(contextFrame);
    contextFrame=root.ownerDocument.defaultView!.requestAnimationFrame(()=>{contextFrame=null;const win=root.ownerDocument.defaultView!;
     if(win.innerWidth<=900){explanationRoot!.style.maxHeight='';const selected=key?nodes.querySelector<SVGGElement>('[data-node-id="candidate:'+CSS.escape(key)+'"]'):null;if(selected){const box=selected.getBoundingClientRect();win.scrollBy({top:box.top+box.height/2-win.innerHeight*.35,behavior:'instant'});}}
     else fitPanel();
    });
  }

 }
 draw();select(null);let lastWidth=svg.getBoundingClientRect().width,lastHeight=root.ownerDocument.defaultView!.innerHeight;
 const observer=new ResizeObserver(()=>{const next=svg.getBoundingClientRect().width,h=root.ownerDocument.defaultView!.innerHeight;if(next>0&&(Math.abs(next-lastWidth)>1||h!==lastHeight)){lastWidth=next;lastHeight=h;draw();}});observer.observe(svg);const resized=()=>{const h=root.ownerDocument.defaultView!.innerHeight;if(h!==lastHeight){lastHeight=h;draw();}};root.ownerDocument.defaultView!.addEventListener('resize',resized);
 const dispose=()=>{if(contextFrame!==null)root.ownerDocument.defaultView!.cancelAnimationFrame(contextFrame);observer.disconnect();root.ownerDocument.defaultView!.removeEventListener('resize',resized);motion.dispose();section.remove();};
 /** List rows select through the same panel as graph nodes (one selection, one detail location). */
 return Object.assign(dispose,{show:showExplanation,openRegion,/** The problems behind each region, for the list below. */regions:byRegion(),colors:REGION_COLORS,
  /** Re-open a selection after a data refresh re-rendered the dashboard; false when the problem is gone. */
  showKey:(key:string)=>{const raw=[...rows.map(r=>r.raw),...overdue,...reviews].find(x=>x.problem_key===key);if(raw)showExplanation(raw);return !!raw;}});
}
