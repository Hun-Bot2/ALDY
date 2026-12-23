// 개념 연결망: concepts as nodes, "often in the same problem" as edges (hosted/mastery/concept-network.mjs).
// Area = number of problems, hue = group of concepts that occur together, filled = the learner has solved one.
// Positions: force layout from a fixed start (no randomness), so the map looks the same every time it opens.
import {strongestRoute} from '../../../hosted/mastery/concept-network.mjs';
import {icon} from '../../../hosted/public/ui.mjs';

export type NetNode={id:string;problems:number;platforms:Record<string,number>;group:number;bridge:number;solved:number};
export type NetEdge={a:string;b:string;together:number;weight:number;tree:boolean};
export type Network={nodes:NetNode[];edges:NetEdge[];groups:{index:number;lead:string;size:number}[];problems:number};
type Placed=NetNode&{x:number;y:number;r:number;w:number;label:string};
// Tableau 10 without the orange kept for today and the red kept for errors.
const HUES=['#4e79a7','#59a14f','#b07aa1','#76b7b2','#9c755f','#edc948','#ff9da7','#bab0ac'];
const PLATFORM:Record<string,string>={codeforces:'Codeforces',atcoder:'AtCoder',baekjoon:'백준'};
const NS='http://www.w3.org/2000/svg';
export const hueOf=(group:number)=>HUES[group%HUES.length];

/** Springs along edges, repulsion between all pairs, a pull to the group's place on an ellipse; then labels are pushed apart. */
export function layout(net:Network,width:number,height:number,label:(id:string)=>string):Placed[]{
 const max=Math.max(1,...net.nodes.map(n=>n.problems)),count=Math.max(1,net.groups.length);
 const home=(g:number)=>{const a=-Math.PI/2+2*Math.PI*g/count;return {x:width/2+Math.cos(a)*width*.27,y:height/2+Math.sin(a)*height*.25};};
 const nodes:Placed[]=net.nodes.map((n,i)=>{const c=home(n.group),a=i*2.399963,d=18+i*3.2;
  const text=label(n.id);return {...n,label:text,r:7+19*Math.sqrt(n.problems/max),w:text.length*7+8,x:c.x+Math.cos(a)*d,y:c.y+Math.sin(a)*d};});
 const at=new Map(nodes.map(n=>[n.id,n])),ideal=Math.sqrt(width*height/Math.max(1,nodes.length))*.72;
 for(let step=0;step<420;step++){
  const heat=1-step/420,move=new Map(nodes.map(n=>[n.id,{x:0,y:0}]));
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
   const a=nodes[i],b=nodes[j],dx=a.x-b.x||.01*(i-j),dy=a.y-b.y||.01,d2=dx*dx+dy*dy,d=Math.sqrt(d2),f=ideal*ideal/d2*9;
   const ma=move.get(a.id)!,mb=move.get(b.id)!;ma.x+=dx/d*f;ma.y+=dy/d*f;mb.x-=dx/d*f;mb.y-=dy/d*f;}
  for(const e of net.edges){const a=at.get(e.a)!,b=at.get(e.b)!,dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy)||1,f=(d-ideal)*.05*(.5+e.weight*2);
   const ma=move.get(a.id)!,mb=move.get(b.id)!;ma.x-=dx/d*f;ma.y-=dy/d*f;mb.x+=dx/d*f;mb.y+=dy/d*f;}
  for(const n of nodes){const c=home(n.group),m=move.get(n.id)!;m.x+=(c.x-n.x)*.035;m.y+=(c.y-n.y)*.045;
   const len=Math.hypot(m.x,m.y)||1,cap=Math.min(len,24*heat+.4);n.x+=m.x/len*cap;n.y+=m.y/len*cap;}
  separate(nodes,width,height);
 }
 for(let i=0;i<160;i++)separate(nodes,width,height);
 return nodes;
}
// Each node owns a box: its circle and the label under it. Overlapping boxes move apart along the shorter way out.
function separate(nodes:Placed[],width:number,height:number){
 for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
  const a=nodes[i],b=nodes[j],halfA=Math.max(a.r,a.w/2),halfB=Math.max(b.r,b.w/2);
  const ox=halfA+halfB+8-Math.abs(a.x-b.x),top=(n:Placed)=>n.y-n.r,bottom=(n:Placed)=>n.y+n.r+19,oy=Math.min(bottom(a),bottom(b))-Math.max(top(a),top(b))+6;
  if(ox<=0||oy<=0)continue;
  if(ox<oy){const s=(a.x<b.x?-1:1)*ox/2;a.x+=s;b.x-=s;}else{const s=(a.y<b.y?-1:1)*oy/2;a.y+=s;b.y-=s;}
 }
 for(const n of nodes){const half=Math.max(n.r,n.w/2);n.x=Math.max(half+8,Math.min(width-half-8,n.x));n.y=Math.max(n.r+8,Math.min(height-n.r-26,n.y));}
}

export function renderNetwork({root,network,recommended=[],translate:t,topicLabel,problemsOf,onOpen}:{root:HTMLElement;network:Network;recommended?:string[];
 translate:(s:string)=>string;topicLabel:(s:string)=>string;
 /** Problems to solve for a concept, as rows. */problemsOf?:(concept:string)=>Promise<HTMLElement[]>;onOpen:(concept:string)=>void}){
 const fmt=(text:string,values:Record<string,string|number>)=>Object.entries(values).reduce((s,[k,v])=>s.replace('{'+k+'}',String(v)),t(text));
 const el=(tag:string,cls:string,text?:string)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const make=(tag:string,attrs:Record<string,string|number>,text?:string)=>{
   const e=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,String(v));if(text)e.textContent=text;return e;};
 const stage=el('div','net-stage'),side=el('aside','net-side');root.classList.add('concept-network');root.append(stage,side);side.setAttribute('aria-live','polite');
 const svg=document.createElementNS(NS,'svg');svg.classList.add('net-svg');svg.setAttribute('role','group');svg.setAttribute('aria-label',t('개념 연결망'));
 const canvas=el('div','net-canvas');canvas.append(svg);stage.append(canvas);
 const today=new Set(recommended),byId=new Map(network.nodes.map(n=>[n.id,n])),strongest=Math.max(.0001,...network.edges.map(e=>e.weight));
 const linksOf=(id:string)=>network.edges.filter(e=>e.a===id||e.b===id).sort((x,y)=>y.weight-x.weight);
 const other=(e:NetEdge,id:string)=>e.a===id?e.b:e.a;
 let selected:string|null=null,edgeEls:{e:NetEdge;n:Element}[]=[],nodeEls=new Map<string,Element>();

 // Highlight raises the chosen lines and nodes; every label keeps full contrast (nothing is faded to grey).
 const mark=(id:string|null,route:string[]=[])=>{
  const near=new Set(id?[id,...linksOf(id).map(e=>other(e,id))]:[]),onRoute=(e:NetEdge)=>route.some((c,i)=>i>0&&(e.a===c&&e.b===route[i-1]||e.b===c&&e.a===route[i-1]));
  svg.classList.toggle('has-focus',Boolean(id));
  for(const {e,n}of edgeEls){n.classList.toggle('is-on',Boolean(id)&&(route.length?onRoute(e):e.a===id||e.b===id));}
  for(const [key,n]of nodeEls){n.classList.toggle('is-on',route.length?route.includes(key):near.has(key));n.setAttribute('aria-pressed',String(key===selected));}
 };
 const select=(id:string|null)=>{selected=id;mark(id);panel();};
 const chip=(id:string,note='')=>{const b=el('button','net-chip') as HTMLButtonElement;b.type='button';const dot=el('i','');dot.style.background=hueOf(byId.get(id)!.group);
  b.append(dot,document.createTextNode(topicLabel(id)));if(note)b.append(el('small','',note));
   b.onclick=()=>{select(id);(nodeEls.get(id) as SVGElement|undefined)?.focus({preventScroll:true});};return b;};
 const group=(title:string,...children:Node[])=>{const s=el('section','net-group');s.append(el('h3','',t(title)),...children);return s;};
 const chips=(list:HTMLElement[])=>{const d=el('div','net-chips');d.append(...list);return d;};
 function panel(){
  side.replaceChildren();
  if(!selected){
   side.append(el('h2','',t('개념 연결망')),el('p','meta',t('같은 문제에 자주 함께 나오는 개념을 선으로 이었어요. 개념을 누르면 연결과 문제를 볼 수 있어요.')));
   if(today.size)side.append(group('오늘의 추천 개념',chips([...today].filter(id=>byId.has(id)).slice(0,6).map(id=>chip(id)))));
   side.append(group('함께 나오는 개념 묶음',chips(network.groups.map(g=>chip(g.lead,fmt('개념 {n}개',{n:g.size}))))));
   const bridges=[...network.nodes].filter(n=>n.bridge>0).sort((a,b)=>b.bridge-a.bridge).slice(0,3);
   if(bridges.length)side.append(group('여러 분야를 잇는 개념',chips(bridges.map(n=>chip(n.id)))));
   return;
  }
  const n=byId.get(selected)!,head=el('div','net-side-head'),back=el('button','net-back',t('전체 보기')) as HTMLButtonElement;back.type='button';back.onclick=()=>select(null);
  const title=el('h2','');const dot=el('i','');dot.style.background=hueOf(n.group);title.append(dot,document.createTextNode(topicLabel(n.id)));head.append(title,back);
  const platforms=Object.entries(n.platforms).sort((a,b)=>b[1]-a[1]).map(([p,c])=>t(PLATFORM[p]??p)+' '+c.toLocaleString()).join(' · ');
  const open=el('button','net-open') as HTMLButtonElement;open.type='button';
   open.append(icon('search'),document.createTextNode(fmt('이 개념 문제 {n}개 모두 보기',{n:n.problems.toLocaleString()})));open.onclick=()=>onOpen(n.id);
  side.append(head,el('p','meta',platforms),el('p','net-solved',n.solved?fmt('내가 푼 문제 {n}개',{n:n.solved}):t('아직 푼 기록 0개')));
  if(problemsOf){
   const list=el('div','net-problems'),chosen=n.id;list.append(el('p','meta',t('불러오는 중…')));side.append(group('풀어 볼 문제',list));
   problemsOf(chosen).then(rows=>{if(selected===chosen)list.replaceChildren(...rows.length?rows:[el('p','meta',t('안 푼 문제 0개'))]);})
    .catch(()=>{if(selected===chosen)list.replaceChildren(el('p','meta',t('문제를 불러오지 못했어요.')));});
  }
  side.append(open);
  if(linksOf(n.id).length)side.append(group('자주 함께 나오는 개념',chips(linksOf(n.id).slice(0,6).map(e=>chip(other(e,n.id),fmt('{n}문제',{n:e.together.toLocaleString()}))))));
  // From the concept the learner has solved most to this one, along the strongest links.
  const from=[...network.nodes].filter(x=>x.solved>0&&x.id!==n.id).sort((a,b)=>b.solved-a.solved||a.id.localeCompare(b.id))[0];
  const route=from?strongestRoute(network.nodes,network.edges,from.id,n.id):[];
  if(route.length>2){const list=el('ol','net-route');for(const id of route){const li=el('li','');li.append(chip(id));list.append(li);}
   const s=group('내가 푼 개념에서 이어지는 길',list);s.addEventListener('pointerenter',()=>mark(n.id,route));s.addEventListener('pointerleave',()=>mark(n.id));side.append(s);}
 }
 let size='';
 const draw=()=>{
  const W=canvas.clientWidth,H=canvas.clientHeight;if(!W||!H||size===W+'x'+H)return;size=W+'x'+H;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  const placed=layout(network,W,H,topicLabel),at=new Map(placed.map(n=>[n.id,n])),lines=make('g',{class:'net-edges'}),dots=make('g',{class:'net-nodes'});edgeEls=[];nodeEls=new Map();
  for(const e of network.edges){const a=at.get(e.a)!,b=at.get(e.b)!,mx=(a.x+b.x)/2,my=(a.y+b.y)/2,bend=.12;
   const n=make('path',{d:`M${a.x},${a.y} Q${mx-(b.y-a.y)*bend},${my+(b.x-a.x)*bend} ${b.x},${b.y}`,class:'net-edge','stroke-width':(1+5*e.weight/strongest).toFixed(2)});
   (n as SVGElement).style.stroke=a.group===b.group?hueOf(a.group):'var(--net-between)';
   n.append(make('title',{},`${a.label} – ${b.label} · ${fmt('함께 나온 문제 {n}개',{n:e.together.toLocaleString()})}`));lines.append(n);edgeEls.push({e,n});}
  for(const n of placed){
   const g=make('g',{class:'net-node'+(n.solved?' is-solved':''),transform:`translate(${n.x},${n.y})`,tabindex:0,role:'button','aria-pressed':'false','data-concept':n.id,
    'aria-label':`${n.label} · ${fmt('{n}문제',{n:n.problems.toLocaleString()})} · ${n.solved?fmt('내가 푼 문제 {n}개',{n:n.solved}):t('아직 푼 기록 0개')}`});
   (g as SVGElement).style.setProperty('--hue',hueOf(n.group));
   if(today.has(n.id))g.append(make('circle',{r:n.r+5,class:'net-today'}));
   g.append(make('circle',{r:n.r,class:'net-dot'}),make('text',{y:n.r+14,'text-anchor':'middle',class:'net-label'},n.label));
   g.addEventListener('click',()=>select(selected===n.id?null:n.id));g.addEventListener('pointerenter',()=>mark(n.id));g.addEventListener('pointerleave',()=>mark(selected));
   g.addEventListener('keydown',event=>{const k=(event as KeyboardEvent).key;if(k==='Enter'||k===' '){event.preventDefault();select(n.id);}else if(k==='Escape')select(null);});
   dots.append(g);nodeEls.set(n.id,g);}
  svg.replaceChildren(lines,dots);mark(selected);
 };
 const legend=el('div','net-legend');const item=(cls:string,text:string)=>{const s=el('span','');s.append(el('i',cls),document.createTextNode(t(text)));legend.append(s);};
 item('net-key-size','원 크기 = 문제 수');item('net-key-line','선 굵기 = 함께 나오는 정도');
  item('net-key-solved','푼 기록 있음');item('net-key-open','푼 기록 0개');if(today.size)item('net-key-today','오늘의 추천');
 stage.append(legend);svg.addEventListener('click',event=>{if(event.target===svg)select(null);});
 panel();const watch=new ResizeObserver(draw);watch.observe(canvas);draw();
 return ()=>{watch.disconnect();root.replaceChildren();root.classList.remove('concept-network');};
}
