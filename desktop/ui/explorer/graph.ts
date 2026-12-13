// 문제 탐색 graph: today's recommendations and the concepts they come from.
// Each concept is a hub with its recommendations around it; a problem in two concepts sits between their hubs.
// No physics simulation (same data, same picture), greedy label de-overlap with hidden labels shown on hover
// (Been et al. 2006 style, as in Embedding Atlas), and focus + context on hover.
import {icon} from '../../../hosted/public/ui.mjs';
import {decodeItem} from '../recommendation/model.ts';
import {PLATFORM_LABELS,difficultyGroup,difficultyText,type Problem} from './discovery.ts';

type Point={x:number;y:number};
type Neighbor={source:string;concept:string;item:Problem};
type Rec={key:string;item:Problem;concepts:string[];reasons:{id:string;label:string;value:number}[];at:Point;rank:number};

const CONCEPT_REASONS=['C','F','K'];
const W=1280,H=640,CENTER={x:640,y:322};

// AtCoder colour bands (info.atcoder.jp: 400-point steps; colours from atcoder.jp base.css .user-* classes).
const AC_BANDS=['gray','brown','green','cyan','blue','yellow','orange','red'],AC_NAMES=['Gray','Brown','Green','Cyan','Blue','Yellow','Orange','Red'];
const acBand=(p:Problem)=>{const v=p.difficulty_value,n=Number(v);
 if(v===null||v===undefined||v===''||!Number.isFinite(n)||n===-10000)return -1;return Math.max(0,Math.min(7,Math.floor(n/400)));};

export function renderRecommendationGraph({root,plan,candidates,neighbors,translate:t,topicLabel,onSelect}:{root:HTMLElement;plan:unknown;
 candidates:Problem[];neighbors:Neighbor[];translate:(s:string)=>string;topicLabel:(s:string)=>string;onSelect:(p:Problem)=>void}){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 svg.classList.add('concept-exploration','recommendation-graph');svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.setAttribute('role','group');
 svg.setAttribute('aria-label',t('추천 문제와 개념 그래프'));root.classList.add('graph-canvas');root.tabIndex=0;root.append(svg);
 const make=(tag:string,attrs:Record<string,string>,text?:string)=>{const e=document.createElementNS(ns,tag);
  for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);if(text)e.textContent=text;return e;};
 const scene=make('g',{class:'graph-scene'});
 // Arrowhead drawn in the line's own colour (context-stroke), sized relative to the line width.
 const defs=make('defs',{}),marker=make('marker',{id:'graph-arrow',viewBox:'0 0 10 10',refX:'8',refY:'5',markerWidth:'4',markerHeight:'4',orient:'auto-start-reverse'});
 marker.append(make('path',{d:'M0,1 L9,5 L0,9 Z',class:'graph-arrowhead'}));defs.append(marker);svg.append(defs,scene);

 // Recommendations with their concept-level reasons (dashboard factors C, F, K; value = component × weight).
 const recs:Rec[]=[];
 candidates.slice(0,10).forEach((raw,rank)=>{
  const decoded=decodeItem(raw,plan,rank,'/progression/recommendation_candidates'),concepts=(Array.isArray(raw.concepts)?raw.concepts:[raw.concept]).map(String).filter(c=>c&&c!=='undefined');
  if(!concepts.length)return;
  const reasons=(decoded?.factors??[]).filter(f=>CONCEPT_REASONS.includes(f.id)).map(f=>({id:f.id,label:f.label,value:f.value}));
  recs.push({key:String(raw.problem_key??raw.key),item:{...raw,key:String(raw.problem_key??raw.key)},concepts,reasons,at:{...CENTER},rank});
 });

 // Concept order on the ring: start from the top recommendation, then always place the concept sharing most problems with the last one.
 const all=[...new Set(recs.flatMap(r=>r.concepts))],together=(a:string,b:string)=>recs.filter(r=>r.concepts.includes(a)&&r.concepts.includes(b)).length;
 const order:string[]=[];const left=new Set(all);
 while(left.size){const last=order[order.length-1];const next=[...left].sort((a,b)=>(last?together(last,b)-together(last,a):0)||all.indexOf(a)-all.indexOf(b))[0];order.push(next);left.delete(next);}
 // Each concept is a group: its hub in the middle, its own recommendations on a ring, nearby problems just outside.
 // Groups sit side by side (one or two) or on an ellipse; spacing grows with each group's size so groups do not overlap.
 const hubOf=new Map<string,string>();for(const r of recs)if(r.concepts.length===1)hubOf.set(r.key,r.concepts[0]);
 const own=(c:string)=>recs.filter(r=>hubOf.get(r.key)===c);
 const inner=(c:string)=>Math.max(64,own(c).length*58/(2*Math.PI)),outer=(c:string)=>inner(c)+(neighbors.length?64:30);
 const concept=new Map<string,Point>();
 if(order.length<=2){let x=0;order.forEach((c,i)=>{if(i)x+=outer(order[i-1])+outer(c)+70;concept.set(c,{x,y:CENTER.y});});
  const shift=CENTER.x-x/2;for(const p of concept.values())p.x+=shift;}
 else{const n=order.length,need=Math.max(...order.map((c,i)=>(outer(c)+outer(order[(i+1)%n])+50)/(2*Math.sin(Math.PI/n))));
  order.forEach((c,i)=>{const a=-Math.PI/2+i*2*Math.PI/n;concept.set(c,{x:CENTER.x+Math.cos(a)*need*1.35,y:CENTER.y+Math.sin(a)*need});});}
 const angleOf=new Map<string,number>();
 for(const c of order){const p=concept.get(c)!,list=own(c),r1=inner(c);
  list.forEach((r,k)=>{const a=-Math.PI/2+k*2*Math.PI/Math.max(1,list.length)+(list.length===1?Math.PI/2:0);angleOf.set(r.key,a);
   r.at={x:p.x+Math.cos(a)*r1*1.2,y:p.y+Math.sin(a)*r1};});}
 // A recommendation in two concepts sits between their hubs, where the two groups overlap.
 const shared=new Map<string,number>();
 for(const r of recs){if(r.concepts.length<2)continue;const ps=r.concepts.map(c=>concept.get(c)!);
  const m={x:ps.reduce((n,p)=>n+p.x,0)/ps.length,y:ps.reduce((n,p)=>n+p.y,0)/ps.length};
  const id=[...r.concepts].sort().join('|'),k=shared.get(id)??0;shared.set(id,k+1);const dx=ps[1].x-ps[0].x,dy=ps[1].y-ps[0].y,len=Math.hypot(dx,dy)||1;
  const off=(k%2?1:-1)*Math.ceil(k/2)*40;r.at={x:m.x-dy/len*off,y:m.y+dx/len*off};angleOf.set(r.key,Math.atan2(r.at.y-CENTER.y,r.at.x-CENTER.x));}
 // Nearby problems sit just outside the recommendation they were found for.
 const near=new Map<string,{n:Neighbor;at:Point;from:Rec}>(),hung=new Map<string,number>();
 for(const n of neighbors){const from=recs.find(r=>r.key===n.source),key=String(n.item.key);if(!from||near.has(key))continue;
  const k=hung.get(from.key)??0;hung.set(from.key,k+1);const a=(angleOf.get(from.key)??0)+(k?.22:-.22);
  near.set(key,{n,from,at:{x:from.at.x+Math.cos(a)*56,y:from.at.y+Math.sin(a)*44}});}
 const score=(r:Rec)=>Number.isFinite(Number(r.item.benefit_proxy))?Number(r.item.benefit_proxy):1;
 const topScore=Math.max(.0001,...recs.map(score)),size=(r:Rec)=>7+6*Math.sqrt(Math.max(0,score(r))/topScore);
 const movable=[...recs.map(r=>({p:r.at,r:size(r)+10})),...[...near.values()].map(v=>({p:v.at,r:11}))],fixed=[...concept.values()].map(p=>({p,r:30}));
 for(let pass=0;pass<60;pass++)for(let i=0;i<movable.length;i++){
  for(const other of [...movable.slice(i+1),...fixed]){const a=movable[i],dx=other.p.x-a.p.x,dy=other.p.y-a.p.y,d=Math.hypot(dx,dy)||.01,min=a.r+other.r;
   if(d>=min)continue;const push=(min-d)/(fixed.includes(other)?1:2),ux=dx/d,uy=dy/d;a.p.x-=ux*push;a.p.y-=uy*push;if(!fixed.includes(other)){other.p.x+=ux*push;other.p.y+=uy*push;}}
 }

 const edges=make('g',{class:'graph-memberships'}),nodes=make('g',{class:'graph-nodes'}),labels=make('g',{class:'graph-labels'});scene.append(edges,nodes,labels);
 const links=new Map<string,Set<Element>>(),ends=new Map<Element,[string,string]>(),link=(id:string,e:Element)=>{if(!links.has(id))links.set(id,new Set());links.get(id)!.add(e);};
 const maxValue=Math.max(.0001,...recs.flatMap(r=>r.reasons.map(x=>x.value)));
 for(const r of recs)for(const c of r.concepts){
  const top=[...r.reasons].sort((a,b)=>b.value-a.value)[0],has=top&&top.value>0,p=concept.get(c)!;
  // Edge = concept → problem, ending at the mark's edge so the arrow stays visible. Reason = line pattern, contribution = width.
  const dx=r.at.x-p.x,dy=r.at.y-p.y,len=Math.hypot(dx,dy)||1,stop=size(r)*1.25+3;
  const line=make('line',{x1:String(p.x+dx/len*10),y1:String(p.y+dy/len*10),x2:String(r.at.x-dx/len*stop),y2:String(r.at.y-dy/len*stop),
   class:'graph-edge'+(has?' reason-'+top.id:' is-plain'),'stroke-width':String(has?.8+1.6*top.value/maxValue:1),...(has?{'marker-end':'url(#graph-arrow)'}:{})});
  if(has)line.append(make('title',{},`${topicLabel(c)} → ${String(r.item.title??r.key)} · ${t(top.label)}`));
  edges.append(line);link('c:'+c,line);link('p:'+r.key,line);ends.set(line,['c:'+c,'p:'+r.key]);
 }
 for(const [key,{at,from}]of near){const line=make('line',{x1:String(from.at.x),y1:String(from.at.y),x2:String(at.x),y2:String(at.y),class:'graph-edge is-near'});
  edges.append(line);link('p:'+from.key,line);link('p:'+key,line);ends.set(line,['p:'+from.key,'p:'+key]);}

 // Labels: greedy placement right, then left; a label that still collides is shown only on hover.
 const placed:{x:number;y:number;w:number;h:number}[]=[...[...concept.values(),...recs.map(r=>r.at)].map(p=>({x:p.x-12,y:p.y-12,w:24,h:24}))];
 const hit=(b:{x:number;y:number;w:number;h:number})=>placed.some(o=>b.x<o.x+o.w&&o.x<b.x+b.w&&b.y<o.y+o.h&&o.y<b.y+b.h);
 const width=(s:string,size:number)=>[...s].reduce((n,ch)=>n+(/[　-￿]/.test(ch)?size:size*.56),0);
 const label=(owner:Element,text:string,at:Point,r:number,size:number,cls:string,prefer:'right'|'left'|'hover'|'above',hoverSide:'left'|'right'='right')=>{
  if(prefer==='above'){
   // A concept label goes on the side (above, below, left, right) whose direction is furthest from every edge leaving the dot.
   const dirs=[...recs.map(x=>x.at),...[...near.values()].map(v=>v.at)].filter(q=>Math.hypot(q.x-at.x,q.y-at.y)<220)
    .map(q=>Math.atan2(q.y-at.y,q.x-at.x)),gap=(a:number)=>Math.min(Math.PI,...dirs.map(d=>{const g=Math.abs(a-d)%(2*Math.PI);return g>Math.PI?2*Math.PI-g:g;}));
   const sides:[string,number][]=[['above',-Math.PI/2],['below',Math.PI/2],['left',Math.PI],['right',0]];
   const side=sides.reduce((best,cur)=>gap(cur[1])>gap(best[1])+.01?cur:best)[0],w=width(text,size);
   const x=side==='left'?at.x-r-8:side==='right'?at.x+r+8:at.x,y=side==='above'?at.y-r-8:side==='below'?at.y+r+8+size*.8:at.y+size*.36;
   const box={x:side==='left'?x-w:side==='right'?x:x-w/2,y:y-size,w,h:size+2};placed.push(box);
   const e=make('text',{x:String(x),y:String(y),class:cls,'text-anchor':side==='left'?'end':side==='right'?'start':'middle'},text);
   labels.append(e);owner.setAttribute('data-label','shown');return e;}
  if(prefer==='hover'){owner.setAttribute('data-label','hover');const left=hoverSide==='left';
   const e=make('text',{x:String(left?at.x-r-6:at.x+r+6),y:String(at.y+size*.36),class:cls+' is-hover-only','text-anchor':left?'end':'start'},text);labels.append(e);return e;}
  const w=width(text,size),h=size+4,sides=prefer==='left'?['left','right','above','below']:['right','left','above','below'];
  for(const side of sides){
   const box=side==='right'?{x:at.x+r+6,y:at.y-h/2,w,h}:side==='left'?{x:at.x-r-6-w,y:at.y-h/2,w,h}
    :{x:at.x-w/2,y:side==='above'?at.y-r-4-h:at.y+r+4,w,h};
   if(hit(box))continue;placed.push(box);
   const anchor=side==='right'?'start':side==='left'?'end':'middle',tx=side==='right'?at.x+r+6:side==='left'?at.x-r-6:at.x;
   const e=make('text',{x:String(tx),y:String(box.y+h/2+size*.36),class:cls,'text-anchor':anchor},text);
   labels.append(e);owner.setAttribute('data-label','shown');return e;}
  owner.setAttribute('data-label','hover');const e=make('text',{x:String(at.x+r+6),y:String(at.y+size*.36),class:cls+' is-hover-only'},text);labels.append(e);return e;
 };
 const platformClass=(p:Problem)=>({codeforces:'platform-cf',atcoder:'platform-ac',baekjoon:'platform-boj'} as Record<string,string>)[String(p.platform)]??'platform-ac';
 const problemNode=(key:string,item:Problem,at:Point,r:number,cls:string,text:string,side:'left'|'right')=>{
  const title=String(item.title??key),g=make('g',{transform:`translate(${at.x},${at.y})`,tabindex:'0',role:'button',class:'concept-problem '+cls,'data-key':key,
   'aria-label':`${title} · ${PLATFORM_LABELS[String(item.platform)]??item.platform} · ${difficultyText(item,t)}`});
  // Platform is shape as well as colour: Codeforces ●, AtCoder ■ (its rating colour), Baekjoon ◆ (its solved.ac tier colour).
  const tier=item.platform==='baekjoon'&&difficultyGroup(item).key!=='unknown'?difficultyGroup(item).label.toLowerCase():'';
  const mark=item.platform==='atcoder'?make('rect',{x:String(-r*.9),y:String(-r*.9),width:String(r*1.8),height:String(r*1.8),rx:String(r*.25)})
   :item.platform==='baekjoon'?make('polygon',{points:`0,${-r*1.2} ${r*1.2},0 0,${r*1.2} ${-r*1.2},0`}):make('circle',{r:String(r)});
  mark.setAttribute('class','problem-mark '+platformClass(item));if(tier)mark.setAttribute('data-tier',tier);
  if(item.platform==='atcoder'&&acBand(item)>=0)mark.setAttribute('data-band',AC_BANDS[acBand(item)]);
  g.append(mark,make('title',{},g.getAttribute('aria-label')!));
  nodes.append(g);const l=label(g,text,at,r,cls==='is-recommended'?12.5:11,'tree-label'+(cls==='is-recommended'?'':' tree-leaf-near'),cls==='is-near'?'hover':side,side);
   link('p:'+key,l);link('p:'+key,g);
  const select=()=>{nodes.querySelectorAll('[aria-pressed]').forEach(n=>n.setAttribute('aria-pressed','false'));g.setAttribute('aria-pressed','true');onSelect(item);};
  g.addEventListener('click',select);g.addEventListener('keydown',event=>{const e=event as KeyboardEvent;if(['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();select();}});
  return g;
 };
 for(const [c,at]of concept){const g=make('g',{transform:`translate(${at.x},${at.y})`,class:'graph-concept','data-concept':c});
  g.append(make('circle',{r:'8',class:'concept-hub'}),make('title',{},topicLabel(c)));
  nodes.append(g);link('c:'+c,g);const l=label(g,topicLabel(c),at,8,13.5,'tree-label concept-label','above');link('c:'+c,l);}
 for(const r of recs){const short=String(r.item.title??r.key);const hub=concept.get(hubOf.get(r.key)??'')??CENTER;
  problemNode(r.key,r.item,r.at,size(r),'is-recommended',`${r.rank+1}. ${short.length>34?short.slice(0,33)+'…':short}`,r.at.x<hub.x-2?'left':'right');}
 for(const [key,{n,at,from}]of near){const short=String(n.item.title??key);
  problemNode(key,n.item,at,4.5,'is-near',short.length>28?short.slice(0,27)+'…':short,at.x<from.at.x?'left':'right');}

 // Focus + context: hovering a node keeps it, its edges and its direct neighbours; everything else fades.
 const neighborsOf=(id:string)=>{const keep=new Set<Element>(links.get(id)??[]);
  for(const e of links.get(id)??[]){const pair=ends.get(e);if(!pair)continue;const other=pair[0]===id?pair[1]:pair[0];for(const x of links.get(other)??[])if(!ends.has(x))keep.add(x);}
  return keep;};
 const focus=(id:string|null)=>{svg.classList.toggle('is-focus',Boolean(id));
  scene.querySelectorAll('.is-kept').forEach(e=>e.classList.remove('is-kept'));if(id)for(const e of neighborsOf(id))e.classList.add('is-kept');};
 nodes.querySelectorAll('g').forEach(g=>{const id=g.classList.contains('graph-concept')?'c:'+g.getAttribute('data-concept'):'p:'+g.getAttribute('data-key');
  g.addEventListener('pointerenter',()=>focus(id));g.addEventListener('pointerleave',()=>focus(null));g.addEventListener('focus',()=>focus(id));g.addEventListener('blur',()=>focus(null));});

 // View: fit everything, zoom with buttons or ⌘/Ctrl + wheel, pan by dragging the background.
 const xs=[...placed.flatMap(b=>[b.x,b.x+b.w]),...[...concept.values()].map(p=>p.x)],ys=[...placed.flatMap(b=>[b.y,b.y+b.h]),...[...concept.values()].map(p=>p.y)];
 const box={left:Math.min(...xs,CENTER.x)-36,right:Math.max(...xs,CENTER.x)+36,top:Math.min(...ys,CENTER.y)-36,bottom:Math.max(...ys,CENTER.y)+36};
 let scale=1,tx=0,ty=0;const apply=()=>{scene.setAttribute('transform',`translate(${tx},${ty}) translate(${W/2},${H/2}) scale(${scale}) translate(${-W/2},${-H/2})`);};
 const fit=()=>{scale=Math.min(1.35,(W-8)/Math.max(1,box.right-box.left),(H-8)/Math.max(1,box.bottom-box.top));tx=(W/2-(box.left+box.right)/2)*scale;ty=(H/2-(box.top+box.bottom)/2)*scale;
  apply();};fit();
 const controls=document.createElement('div');controls.className='graph-zoom-controls';controls.setAttribute('role','group');controls.setAttribute('aria-label',t('그래프 보기'));
 const control=(name:string,text:string,run:()=>void)=>{const b=document.createElement('button');b.type='button';b.title=t(text);
  b.append(icon(name),Object.assign(document.createElement('span'),{textContent:t(text)}));b.addEventListener('click',run);controls.append(b);};
 control('plus','확대',()=>{scale=Math.min(4,scale*1.25);apply();});
 control('minus','축소',()=>{scale=Math.max(.4,scale*.8);apply();});control('fit','화면에 맞추기',fit);root.append(controls);
 const wheel=(event:WheelEvent)=>{if(!event.ctrlKey&&!event.metaKey)return;event.preventDefault();scale=Math.max(.4,Math.min(4,scale*(event.deltaY<0?1.08:1/1.08)));apply();};
 svg.addEventListener('wheel',wheel,{passive:false});
 let drag:{x:number;y:number;tx:number;ty:number}|null=null;
 svg.addEventListener('pointerdown',event=>{
  if(event.button!==0||(event.target as Element).closest('.concept-problem'))return;
  drag={x:event.clientX,y:event.clientY,tx,ty};svg.setPointerCapture(event.pointerId);svg.classList.add('is-panning');});
 svg.addEventListener('pointermove',event=>{
  if(!drag)return;const rect=svg.getBoundingClientRect();tx=drag.tx+(event.clientX-drag.x)*W/rect.width;ty=drag.ty+(event.clientY-drag.y)*H/rect.height;apply();});
 const stop=()=>{drag=null;svg.classList.remove('is-panning');};svg.addEventListener('pointerup',stop);svg.addEventListener('pointercancel',stop);

 // Legend: mark = platform (shape + the site's colour; Baekjoon: solved.ac tier colour), line pattern = why it was recommended.
 const legend=document.createElement('div');legend.className='graph-legend';legend.append(Object.assign(document.createElement('strong'),{textContent:t('범례')}));
 const row=(cls:string,text:string,style?:string)=>{const d=document.createElement('div'),i=document.createElement('i');
  i.className=cls;if(style)i.setAttribute('style',style);d.append(i,document.createTextNode(text));legend.append(d);};
 const present=new Set([...recs.map(r=>String(r.item.platform)),...[...near.values()].map(v=>String(v.n.item.platform))]);
 if(present.has('codeforces'))row('platform-cf',PLATFORM_LABELS.codeforces);
 const marks=[...recs.map(r=>r.item),...[...near.values()].map(v=>v.n.item)];
 if(present.has('atcoder')){row('platform-ac',t('AtCoder · 색은 난이도의 레이팅 색'));
  const bands=[...new Set(marks.filter(p=>p.platform==='atcoder').map(acBand).filter(b=>b>=0))].sort((a,b)=>a-b);
  const box=document.createElement('div');box.className='graph-legend-tiers';
  for(const b of bands){const d=document.createElement('div'),i=document.createElement('i');i.className='platform-ac';i.dataset.band=AC_BANDS[b];
   d.append(i,document.createTextNode(`${AC_NAMES[b]} ${b*400}${b<7?'–'+(b*400+399):'+'}`));box.append(d);}
  if(bands.length)legend.append(box);}
 if(present.has('baekjoon')){row('platform-boj',t('백준 · 색은 solved.ac 티어'));
  const all=marks.filter(p=>p.platform==='baekjoon');
  const tiers=[...new Map(all.map(p=>difficultyGroup(p)).filter(g=>g.key!=='unknown').map(g=>[g.order,g.label])).entries()].sort((a,b)=>a[0]-b[0]);
  const box=document.createElement('div');box.className='graph-legend-tiers';
  for(const [,name]of tiers){const d=document.createElement('div'),i=document.createElement('i');i.className='platform-boj';i.dataset.tier=name.toLowerCase();
   d.append(i,document.createTextNode(name));box.append(d);}
  if(tiers.length)legend.append(box);}
 row('concept-hub',t('개념'));
 const reasons=new Map<string,{label:string}>();for(const r of recs)for(const x of r.reasons)if(x.value>0&&!reasons.has(x.id))reasons.set(x.id,{label:x.label});
 for(const id of CONCEPT_REASONS){const x=reasons.get(id);if(x){row('legend-edge reason-'+id,'');legend.lastElementChild!.append(t(x.label));}}
 row('legend-edge is-near','',undefined);legend.lastElementChild!.append(t('같은 개념의 다른 문제'));
 legend.append(Object.assign(document.createElement('div'),{className:'graph-zoom-hint',
  textContent:t('표시 크기 = 추천 점수 · 화살표 = 개념 → 추천 문제 · 선 굵기 = 이유의 기여')}));
 root.append(legend);
 if(!recs.length){
  const empty=document.createElement('p');empty.className='meta graph-empty';empty.textContent=t('오늘의 추천이 아직 없어요. 대시보드에서 추천을 받으면 여기에 그래프로 보여요.');root.append(empty);}
 return ()=>{svg.remove();controls.remove();legend.remove();};
}
