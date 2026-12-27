// 문제 탐색 graph: today's recommendations and the concepts they come from, laid out in three columns
// (concept → recommendation → other problems of the same concept), like a layered (Sugiyama) drawing.
// Recommendations keep their rank order top to bottom; each concept sits at the mean height of its problems
// (barycentre ordering), which keeps edge crossings low. Rows never overlap, so every label is shown, sits
// beside its mark, never on top of another mark, and is part of the click target.
import {icon} from '../../../hosted/public/ui.mjs';
import {fill} from '../../../hosted/public/locale.mjs';
import {decodeItem} from '../recommendation/model.ts';
import {PLATFORM_LABELS,difficultyText,type Problem} from './discovery.ts';
import {PLATFORM_LEVELS,levelOf} from '../../../hosted/public/platform-levels.mjs';

import {hueOf} from './network.ts';

type Point={x:number;y:number};
// 난이도 표시하기 off: no tier icon and no rating colour may give the level away; marks then show the platform only.
const levelsHidden=()=>document.documentElement.dataset.hideDifficulty==='true';
type Neighbor={source:string;concept:string;item:Problem};
type Reason={id:string;label:string;value:number};
type Rec={key:string;item:Problem;concepts:string[];reasons:Reason[];at:Point;rank:number;near:{key:string;item:Problem;at:Point}[]};

const CONCEPT_REASONS=['C','F','K'];
const TOP=64,NEAR_ROW=22,REC_ROW=40,CONCEPT_GAP=30;

// Each platform's mark is coloured on its own scale (platform-levels.mjs): Codeforces rank colours, AtCoder colour bands,
// 백준 the solved.ac tier icon itself. Unknown difficulty = outlined mark.
type Level={id:string;label:string;range:string;color:string};
// Plan candidates carry `difficulty`, catalog rows `difficulty_value` (same native value).
const native=(p:Problem)=>p.difficulty_value??p.difficulty;
const levelFor=(p:Problem):Level|null=>levelOf(String(p.platform),native(p)) as Level|null;
const bojLevel=(p:Problem)=>{const n=Number(native(p));return Number.isInteger(n)&&n>=1&&n<=30?n:0;};
const PLATFORM_CLASS:Record<string,string>={codeforces:'platform-cf',atcoder:'platform-ac',baekjoon:'platform-boj'};
const textWidth=(s:string,size:number)=>[...s].reduce((n,ch)=>n+(/[　-￿]/.test(ch)?size:size*.56),0);
const clip=(s:string,max:number)=>s.length>max?s.slice(0,max-1)+'…':s;

export function renderRecommendationGraph({root,plan,candidates,neighbors,limit=10,maxNear=2,translate:t,topicLabel,onSelect}:{root:HTMLElement;plan:unknown;
 candidates:Problem[];neighbors:Neighbor[];limit?:number;maxNear?:number;translate:(s:string)=>string;topicLabel:(s:string)=>string;onSelect:(p:Problem)=>void}){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 svg.classList.add('concept-exploration','recommendation-graph');svg.setAttribute('role','group');
 svg.setAttribute('aria-label',t('추천 문제와 개념 그래프'));root.classList.add('graph-canvas');root.tabIndex=0;root.append(svg);
 const make=(tag:string,attrs:Record<string,string>,text?:string)=>{const e=document.createElementNS(ns,tag);
  for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);if(text)e.textContent=text;return e;};
 const scene=make('g',{class:'graph-scene'});
 // Arrowhead drawn in the line's own colour, sized relative to the line width.
 const defs=make('defs',{}),marker=make('marker',{id:'graph-arrow',viewBox:'0 0 10 10',refX:'8',refY:'5',markerWidth:'4',markerHeight:'4',orient:'auto'});
 marker.append(make('path',{d:'M0,1 L9,5 L0,9 Z',class:'graph-arrowhead'}));defs.append(marker);svg.append(defs,scene);

 let W=root.clientWidth||1280,H=root.clientHeight||640;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
 // Persistent view (canvas, zoom, pan); draw() replaces only the scene and the legend, so the controls keep focus.
 let box={left:0,right:1,top:0,bottom:1},legendRef:HTMLElement|null=null,emptyRef:HTMLElement|null=null;
 // View: fit everything, zoom with buttons or ⌘/Ctrl + wheel, pan by dragging the background.
 // The toolbar (top, 56 px) and the legend (bottom, 40 px) overlay the canvas: the fit keeps content between them.
 const PAD_TOP=56,PAD_BOTTOM=40;
 let scale=1,tx=0,ty=0;
 const apply=()=>{scene.setAttribute('transform',`translate(${tx},${ty}) scale(${scale})`);};
 const fit=()=>{const room=Math.max(120,H-PAD_TOP-PAD_BOTTOM);
  scale=Math.min(1.15,W/Math.max(1,box.right-box.left),room/Math.max(1,box.bottom-box.top));
  tx=W/2-(box.left+box.right)/2*scale;ty=PAD_TOP+(room-(box.bottom-box.top)*scale)/2-box.top*scale;apply();};
 // The board is drawn before it is attached; refit once the canvas has its real size (and on every resize).
 const resize=new ResizeObserver(()=>{if(!root.clientWidth||!root.clientHeight)return;
  if(root.clientWidth===W&&root.clientHeight===H)return;W=root.clientWidth;H=root.clientHeight;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);fit();});
 resize.observe(root);
 const zoom=(factor:number)=>{const next=Math.max(.4,Math.min(4,scale*factor)),k=next/scale;tx=W/2-(W/2-tx)*k;ty=H/2-(H/2-ty)*k;scale=next;apply();};
 const controls=document.createElement('div');controls.className='graph-zoom-controls';controls.setAttribute('role','group');controls.setAttribute('aria-label',t('그래프 보기'));
 const control=(name:string,text:string,run:()=>void)=>{const b=document.createElement('button');b.type='button';b.title=t(text);
  b.append(icon(name),Object.assign(document.createElement('span'),{textContent:t(text)}));b.addEventListener('click',run);controls.append(b);};
 control('plus','확대',()=>zoom(1.25));
 control('minus','축소',()=>zoom(.8));control('fit','화면에 맞추기',fit);root.append(controls);
 const wheel=(event:WheelEvent)=>{if(!event.ctrlKey&&!event.metaKey)return;event.preventDefault();
  zoom(event.deltaY<0?1.08:1/1.08);};
 svg.addEventListener('wheel',wheel,{passive:false});
 let drag:{x:number;y:number;tx:number;ty:number}|null=null;
 svg.addEventListener('pointerdown',event=>{
  if(event.button!==0||(event.target as Element).closest('.concept-problem'))return;
  drag={x:event.clientX,y:event.clientY,tx,ty};svg.setPointerCapture(event.pointerId);svg.classList.add('is-panning');});
 svg.addEventListener('pointermove',event=>{if(!drag)return;const rect=svg.getBoundingClientRect(),k=Math.max(W/rect.width,H/rect.height);
  tx=drag.tx+(event.clientX-drag.x)*k;ty=drag.ty+(event.clientY-drag.y)*k;apply();});
 const stop=()=>{drag=null;svg.classList.remove('is-panning');};svg.addEventListener('pointerup',stop);svg.addEventListener('pointercancel',stop);

 const draw=(limit:number,maxNear:number)=>{
 scene.replaceChildren();legendRef?.remove();emptyRef?.remove();legendRef=null;emptyRef=null;
 // Recommendations with their concept-level reasons (dashboard factors C, F, K; value = component × weight).
 const recs:Rec[]=[];
 candidates.slice(0,limit).forEach((raw,rank)=>{
  const decoded=decodeItem(raw,plan,rank,'/progression/recommendation_candidates');
  const concepts=(Array.isArray(raw.concepts)?raw.concepts:[raw.concept]).map(String).filter(c=>c&&c!=='undefined');
  if(!concepts.length)return;
  const reasons=(decoded?.factors??[]).filter(f=>CONCEPT_REASONS.includes(f.id)).map(f=>({id:f.id,label:f.label,value:f.value}));
  const key=String(raw.problem_key??raw.key);
  recs.push({key,item:{...raw,key},concepts,reasons,at:{x:0,y:0},rank,near:[]});
 });
 // Other problems of the same concept hang on the recommendation they were found for (each problem once).
 const seen=new Set(recs.map(r=>r.key));
 for(const n of neighbors){const from=recs.find(r=>r.key===n.source),key=String(n.item.key);
  if(!from||seen.has(key)||from.near.length>=maxNear)continue;seen.add(key);from.near.push({key,item:n.item,at:{x:0,y:0}});}
 // Columns are placed from the measured label widths: concept names end at the hub, ranks + titles end before the third column.
 const recText=(r:Rec)=>`${r.rank+1}. ${clip(String(r.item.title??r.key),40)}`,nearText=(item:Problem,key:string)=>clip(String(item.title??key),36);
 const conceptIds=[...new Set(recs.flatMap(r=>r.concepts))];
 const conceptWidth=Math.max(60,...conceptIds.map(c=>textWidth(topicLabel(c),13.5)));
 const COLUMN={concept:24+conceptWidth+16,rec:0,near:0};COLUMN.rec=COLUMN.concept+150;
 COLUMN.near=COLUMN.rec+24+Math.max(120,...recs.map(r=>textWidth(recText(r),13)))+64;
 for(const r of recs){r.at.x=COLUMN.rec;for(const n of r.near)n.at.x=COLUMN.near;}

 // Rows: one per recommendation in rank order, tall enough for its nearby problems.
 let y=TOP;
 for(const r of recs){const h=Math.max(REC_ROW,r.near.length*NEAR_ROW);r.at.y=y+h/2;
  r.near.forEach((n,j)=>{n.at.y=r.at.y+(j-(r.near.length-1)/2)*NEAR_ROW;});y+=h+8;}
 // Concepts at the mean height of their recommendations, then pushed apart to a minimum gap, order kept.
 const concept=new Map<string,Point>(conceptIds.map(c=>{const ys=recs.filter(r=>r.concepts.includes(c)).map(r=>r.at.y);
  return [c,{x:COLUMN.concept,y:ys.reduce((a,b)=>a+b,0)/ys.length}];}));
 const stacked=[...concept.values()].sort((a,b)=>a.y-b.y);
 for(let i=1;i<stacked.length;i++)stacked[i].y=Math.max(stacked[i].y,stacked[i-1].y+CONCEPT_GAP);
 const bottom=Math.max(y,...stacked.map(p=>p.y+20));
 const contentRight=Math.max(COLUMN.near,...recs.flatMap(r=>r.near.map(n=>n.at.x+20+textWidth(nearText(n.item,n.key),11.5))),
  ...recs.map(r=>r.at.x+24+textWidth(recText(r),13)));
 // The SVG uses the canvas's own pixel size (1 unit = 1 px), so labels keep their font size; content is fitted inside.

 const score=(r:Rec)=>Number.isFinite(Number(r.item.benefit_proxy))?Number(r.item.benefit_proxy):1;
 const topScore=Math.max(.0001,...recs.map(score)),size=(r:Rec)=>6+5*Math.sqrt(Math.max(0,score(r))/topScore);

 const heads=make('g',{class:'graph-column-heads'}),edges=make('g',{class:'graph-memberships'}),nodes=make('g',{class:'graph-nodes'});
 scene.append(heads,edges,nodes);
 if(recs.length){
  heads.append(make('text',{x:String(COLUMN.concept+8),y:String(TOP-30),'text-anchor':'end',class:'graph-column-head'},t('개념')));
  heads.append(make('text',{x:String(COLUMN.rec-12),y:String(TOP-30),class:'graph-column-head'},t('오늘의 추천')));
  if(recs.some(r=>r.near.length))heads.append(make('text',{x:String(COLUMN.near-8),y:String(TOP-30),class:'graph-column-head'},t('같은 개념의 다른 문제')));
 }
 const links=new Map<string,Set<Element>>(),ends=new Map<Element,[string,string]>();
 const link=(id:string,e:Element)=>{if(!links.has(id))links.set(id,new Set());links.get(id)!.add(e);};
 const curve=(a:Point,b:Point)=>{const m=(a.x+b.x)/2;return `M${a.x},${a.y} C${m},${a.y} ${m},${b.y} ${b.x},${b.y}`;};

 // Edge = concept → problem. Reason = line pattern, contribution = width, arrow at the problem.
 const hue=new Map(conceptIds.map((c,i)=>[c,hueOf(i)]));
 const maxValue=Math.max(.0001,...recs.flatMap(r=>r.reasons.map(x=>x.value)));
 for(const r of recs)for(const c of r.concepts){
  const top=[...r.reasons].sort((a,b)=>b.value-a.value)[0],has=Boolean(top&&top.value>0),p=concept.get(c)!;
  const line=make('path',{d:curve({x:p.x+10,y:p.y},{x:r.at.x-size(r)-5,y:r.at.y}),class:'graph-edge'+(has?' reason-'+top.id:' is-plain'),
   'stroke-width':String(has?1.2+1.8*top.value/maxValue:1.2),...(has?{'marker-end':'url(#graph-arrow)'}:{})});
  (line as SVGElement).style.stroke=hue.get(c)!;
  if(has)line.append(make('title',{},`${topicLabel(c)} → ${String(r.item.title??r.key)} · ${t(top.label)}`));
  edges.append(line);link('c:'+c,line);link('p:'+r.key,line);ends.set(line,['c:'+c,'p:'+r.key]);
 }

 const select=(g:Element,item:Problem)=>{nodes.querySelectorAll('[aria-pressed]').forEach(n=>n.setAttribute('aria-pressed','false'));
  g.setAttribute('aria-pressed','true');onSelect(item);};
 // A problem is one target: mark + label + a transparent row behind both (at least 28 px tall), so the text is clickable.
 const problemNode=(key:string,item:Problem,at:Point,r:number,near:boolean,text:string)=>{
  const title=String(item.title??key),platform=String(item.platform);
  const g=make('g',{transform:`translate(${at.x},${at.y})`,tabindex:'0',role:'button',class:'concept-problem '+(near?'is-near':'is-recommended'),'data-key':key,
   'aria-label':`${title} · ${PLATFORM_LABELS[platform]??platform} · ${levelsHidden()?t('난이도 미표시'):difficultyText(item,t)}`});
  const font=near?11.5:13,width=textWidth(text,font),rowH=near?22:30;
  g.append(make('rect',{x:String(-r-6),y:String(-rowH/2),width:String(r*2+12+width+8),height:String(rowH),rx:'4',class:'graph-hit'}));
  // Shape = platform (Codeforces ●, AtCoder ■); colour = that platform's own difficulty colour. 백준 = its solved.ac tier icon (Unrated icon when unknown).
  const hidden=levelsHidden(),level=hidden?null:levelFor(item);
  const diamond=`M0,${-r*1.1} L${r},0 L0,${r*1.1} L${-r},0 Z`;
  const mark=platform==='baekjoon'&&hidden?make('path',{d:diamond}):platform==='baekjoon'
   ?make('image',{href:`/solvedac-tier/${bojLevel(item)}.svg`,x:String(-r*1.05),y:String(-r*1.35),width:String(r*2.1),height:String(r*2.7)})
   :platform==='atcoder'?make('rect',{x:String(-r*.9),y:String(-r*.9),width:String(r*1.8),height:String(r*1.8),rx:String(r*.25)}):make('circle',{r:String(r)});
  mark.setAttribute('class','problem-mark '+(PLATFORM_CLASS[platform]??'platform-ac')+(level||hidden||platform==='baekjoon'?'':' is-unrated'));
  if(level&&platform!=='baekjoon'){mark.setAttribute('data-level',level.id);(mark as SVGElement).style.fill=level.color;}
  const label=make('text',{x:String(r+8),y:String(font*.36),class:'tree-label tree-leaf'+(near?' tree-leaf-near':'')},text);
  g.append(mark,label,make('title',{},g.getAttribute('aria-label')!));nodes.append(g);link('p:'+key,g);
  g.addEventListener('click',()=>select(g,item));
  g.addEventListener('keydown',event=>{const e=event as KeyboardEvent;if(['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();select(g,item);}});
  return {g,end:at.x+r+8+width};
 };
 for(const [c,at]of concept){const name=topicLabel(c),g=make('g',{transform:`translate(${at.x},${at.y})`,class:'graph-concept','data-concept':c});
  g.append(make('rect',{x:String(-textWidth(name,13.5)-24),y:'-13',width:String(textWidth(name,13.5)+36),height:'26',rx:'4',class:'graph-hit'}));
  g.append(make('circle',{r:'8',class:'concept-hub'}),make('text',{x:'-16',y:'4.8','text-anchor':'end',class:'tree-label concept-label'},name));
  (g.querySelector('.concept-hub') as SVGElement).style.cssText=`fill:${hue.get(c)};stroke:${hue.get(c)}`;
  g.append(make('title',{},name));nodes.append(g);link('c:'+c,g);}
 for(const r of recs){
  const {end}=problemNode(r.key,r.item,r.at,size(r),false,recText(r));
  for(const n of r.near){
   // Nearby problems: a hairline from the end of the recommendation's label, so it never crosses text.
   const line=make('path',{d:curve({x:Math.min(end+10,COLUMN.near-40),y:r.at.y},{x:n.at.x-8,y:n.at.y}),class:'graph-edge is-near'});
   edges.append(line);link('p:'+r.key,line);link('p:'+n.key,line);ends.set(line,['p:'+r.key,'p:'+n.key]);
   problemNode(n.key,n.item,n.at,4.5,true,nearText(n.item,n.key));
  }
 }

 // Focus + context: hovering a node keeps it, its edges and its direct neighbours; everything else fades.
 const neighborsOf=(id:string)=>{const keep=new Set<Element>(links.get(id)??[]);
  for(const e of links.get(id)??[]){const pair=ends.get(e);if(!pair)continue;const other=pair[0]===id?pair[1]:pair[0];
   for(const x of links.get(other)??[])if(!ends.has(x))keep.add(x);}
  return keep;};
 const focus=(id:string|null)=>{svg.classList.toggle('is-focus',Boolean(id));
  scene.querySelectorAll('.is-kept').forEach(e=>e.classList.remove('is-kept'));if(id)for(const e of neighborsOf(id))e.classList.add('is-kept');};
 nodes.querySelectorAll(':scope>g').forEach(g=>{
  const id=g.classList.contains('graph-concept')?'c:'+g.getAttribute('data-concept'):'p:'+g.getAttribute('data-key');
  g.addEventListener('pointerenter',()=>focus(id));g.addEventListener('pointerleave',()=>focus(null));
  g.addEventListener('focus',()=>focus(id));g.addEventListener('blur',()=>focus(null));});

 box={left:8,right:contentRight+16,top:TOP-46,bottom:bottom+8};
 // Legend: every platform with its count on this map (0 included, so a single-platform map explains itself),
 // the platform's own difficulty colours when present, and the line patterns (why it was recommended).
 const legend=document.createElement('div');legendRef=legend;legend.className='graph-legend';
 const row=(parent:HTMLElement,cls:string,text:string,data?:[string,string])=>{const d=document.createElement('span'),i=document.createElement('i');
  i.className=cls;if(data)i.dataset[data[0]]=data[1];d.append(i,document.createTextNode(text));parent.append(d);return d;};
 const line=(cls:string)=>{const d=document.createElement('div');d.className='graph-legend-line '+cls;legend.append(d);return d;};
 const marks=[...recs.map(r=>r.item),...recs.flatMap(r=>r.near.map(n=>n.item))];
 const count=(platform:string)=>marks.filter(p=>p.platform===platform).length;
 const platforms=line('graph-legend-platforms');
 for(const [platform,cls] of Object.entries(PLATFORM_CLASS)){
  const d=row(platforms,cls,`${t(PLATFORM_LABELS[platform])} ${fill(t('{value1}문제'),{value1:count(platform)})}`);
  if(platform==='baekjoon'&&!levelsHidden()){
   const img=document.createElement('img');img.src='/solvedac-tier/11.svg';img.alt='';img.className='legend-tier-icon';d.querySelector('i')!.replaceWith(img);}
  if(!count(platform))d.classList.add('is-absent');}
 row(platforms,'concept-hub',t('개념'));
 // Difficulty colours present on this map, per platform on its own scale, in that platform's order.
 const present=(platform:string)=>PLATFORM_LEVELS[platform as keyof typeof PLATFORM_LEVELS].filter(l=>marks.some(p=>p.platform===platform&&levelFor(p)?.id===l.id));
 const unrated=marks.some(p=>p.platform!=='baekjoon'&&!levelFor(p));
 const levelRows:[string,string][]=[['codeforces','platform-cf'],['atcoder','platform-ac'],['baekjoon','platform-boj']];
 if(!levelsHidden())for(const [platform,cls] of levelRows){const levels=present(platform);if(!levels.length)continue;const colours=line('graph-legend-tiers');
  colours.append(Object.assign(document.createElement('strong'),{textContent:t(PLATFORM_LABELS[platform])}));
  for(const l of levels){const d=row(colours,cls,platform==='baekjoon'?l.label:`${l.label} ${l.range}`);
   if(platform==='baekjoon'){const img=document.createElement('img');img.src=`/solvedac-tier/${PLATFORM_LEVELS.baekjoon.indexOf(l as never)*5+3}.svg`;img.alt='';img.className='legend-tier-icon';d.querySelector('i')!.replaceWith(img);}
   else d.querySelector('i')!.style.background=l.color;}}
 if(unrated&&!levelsHidden()){const d=line('graph-legend-tiers');row(d,'platform-cf is-unrated',t('난이도 미기록'));}
 const reasons=new Map<string,string>();for(const r of recs)for(const x of r.reasons)if(x.value>0&&!reasons.has(x.id))reasons.set(x.id,x.label);
 const lines=line('graph-legend-edges');
 for(const id of CONCEPT_REASONS)if(reasons.has(id))row(lines,'legend-edge reason-'+id,t(reasons.get(id)!));
 if(recs.some(r=>r.near.length))row(lines,'legend-edge is-near',t('같은 개념의 다른 문제'));
 lines.append(Object.assign(document.createElement('span'),{className:'graph-zoom-hint',textContent:t('표시 크기 = 추천 점수 · 선 굵기 = 이유의 기여')}));
 root.append(legend);
 if(!recs.length){
  const empty=document.createElement('p');emptyRef=empty;empty.className='meta graph-empty';
  empty.textContent=t('오늘의 추천이 아직 없어요. 대시보드에서 추천을 받으면 여기에 그래프로 보여요.');root.append(empty);}
 fit();
 };
 draw(limit,maxNear);
 return Object.assign(()=>{resize.disconnect();svg.remove();controls.remove();legendRef?.remove();emptyRef?.remove();},{update:draw});
}
