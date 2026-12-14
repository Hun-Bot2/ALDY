import {icon} from '../../../hosted/public/ui.mjs';
export {canvasCandidates as discoveryCandidates} from '../recommendation/canvas.ts';
export type Problem={key?:string;problem_key?:string;title?:string;platform?:string;difficulty_value?:unknown;difficulty?:unknown;level?:unknown;[key:string]:unknown};
export function difficultyGroup(p:Problem){
 const value=p.difficulty_value??p.difficulty??p.level;
 if(p.platform==='baekjoon'){
  // solved.ac level 1–30 → tier family band (no conversion to other scales); 0 = Unrated.
  const n=Number(value),family=Number.isInteger(n)&&n>=1&&n<=30?Math.floor((n-1)/5):-1,names=['Bronze','Silver','Gold','Platinum','Diamond','Ruby'];
  return family<0?{key:'unknown',label:'난이도 미기록',order:Infinity}:{key:'tier'+family,label:names[family],order:family};
 }
 if(p.platform==='leetcode'){
  const n=Number(value);return {key:[1,2,3].includes(n)?String(n):'unknown',label:({1:'Easy',2:'Medium',3:'Hard'} as Record<number,string>)[n]??'난이도 미기록',order:[1,2,3].includes(n)?n:Infinity};
 }
 if(value===null||value===undefined||value===''||!Number.isFinite(Number(value))||p.platform==='atcoder'&&Number(value)===-10000)return {key:'unknown',label:'난이도 미기록',order:Infinity};
 const n=Number(value),lo=Math.floor(n/400)*400;return {key:String(lo),label:`${lo}–${lo+399}`,order:lo};
}
export const PLATFORM_LABELS:Record<string,string>={leetcode:'LeetCode',atcoder:'AtCoder',codeforces:'Codeforces',baekjoon:'백준'};
const TIER_STEPS=['V','IV','III','II','I'];
/** Native difficulty text per platform: CF/AtCoder numbers, solved.ac tier names, never converted. */
export function difficultyText(p:Problem,t:(s:string)=>string=s=>s){
 const v=Number(p.difficulty_value??p.difficulty??p.level);
 if(p.platform==='baekjoon'&&Number.isInteger(v)&&v>=1&&v<=30)return difficultyGroup(p).label+' '+TIER_STEPS[(v-1)%5];
 const raw=p.difficulty_value??p.difficulty;return raw===null||raw===undefined||raw===''?t('난이도 미기록'):String(raw);
}
/** Difficulty bands with packed marks and intrinsic height; no similarity coordinates. */
export function discoveryLayout(items:Problem[],width:number){
 const platforms=[...new Set(items.map(p=>String(p.platform??'unknown')))];let y=0;
 const nodes:{item:Problem;rank:number;x:number;y:number;width:number}[]=[],groups:{label:string;x:number;y:number;width:number}[]=[],headings:{label:string;y:number}[]=[];
 const safeWidth=Math.max(180,width);
 for(const platform of platforms){
  headings.push({label:platform,y:y+17});y+=30;
  const rows=items.map((item,rank)=>({item,rank,...difficultyGroup(item)})).filter(r=>String(r.item.platform??'unknown')===platform);
  const buckets=[...new Set(rows.map(r=>r.key))].map(key=>({key,rows:rows.filter(r=>r.key===key)})).sort((a,b)=>a.rows[0].order-b.rows[0].order);
  for(const bucket of buckets){
   groups.push({label:bucket.rows[0].label,x:4,y:y+31,width:88});
   const available=safeWidth-100;let x=100,row=0;
   for(const r of bucket.rows){
    const title=String(r.item.title??r.item.key??r.item.problem_key??''),textWidth=[...title].reduce((n,c)=>n+(/[\u3000-\uffff]/.test(c)?12:7),0);
    const tile=Math.min(available-8,Math.max(120,Math.min(270,textWidth+62)));
    if(x>100&&x+tile>safeWidth-4){row++;x=100;}
    nodes.push({item:r.item,rank:r.rank,x,y:y+4+row*54,width:tile});x+=tile+8;
   }
   y+=(row+1)*54+8;
  }
 }
 return {width:safeWidth,height:y,nodes,groups,headings};
}
export function renderDiscovery({root,items,translate:t,onSelect,recommended=false}:{root:HTMLElement;items:Problem[];translate:(s:string)=>string;onSelect:(item:Problem)=>void;recommended?:boolean}){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('discovery-board');svg.setAttribute('role','group');svg.setAttribute('aria-label',t(recommended?'추천 후보 난이도 탐색':'플랫폼별 난이도 탐색'));root.append(svg);
 const make=(tag:string,attrs:Record<string,string>,text?:string)=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;};
 const nodeCache=new Map<string,SVGGElement>();let previousWidth=-1,disposed=false;
 function draw(){
  if(disposed||!root.isConnected)return;const width=Math.floor(root.getBoundingClientRect().width);if(width===previousWidth)return;previousWidth=width;
  const focus=svg.querySelector(':focus')?.getAttribute('data-key'),layout=discoveryLayout(items,width);svg.setAttribute('viewBox',`0 0 ${layout.width} ${layout.height}`);svg.style.height=layout.height+'px';svg.replaceChildren();
  for(const h of layout.headings)svg.append(make('text',{x:'4',y:String(h.y),class:'discovery-platform'},({leetcode:'LeetCode',atcoder:'AtCoder',codeforces:'Codeforces',baekjoon:'백준'} as Record<string,string>)[h.label]??h.label));
  for(const g of layout.groups){svg.append(make('text',{x:String(g.x),y:String(g.y),class:'discovery-difficulty'},t(g.label)));}
  for(const n of layout.nodes){
   const key=String(n.item.key??n.item.problem_key),title=String(n.item.title??key),label=(recommended?`${n.rank+1}. `:'')+title;
   const group=nodeCache.get(key)??make('g',{transform:`translate(${n.x},${n.y})`,tabindex:'0',role:'button','data-key':key,'aria-label':label+' · '+String(n.item.platform)+' · '+t(difficultyGroup(n.item).label),class:'discovery-problem'}) as SVGGElement;nodeCache.set(key,group);group.setAttribute('transform',`translate(${n.x},${n.y})`);group.replaceChildren();
   group.append(make('title',{},label),make('rect',{width:String(n.width),height:'46',rx:'3'}),make('circle',{cx:'14',cy:'23',r:'4'}));
   const text=label;
   const textNode=make('text',{x:'26',y:'28'},text) as SVGTextElement;group.append(textNode);
   const select=()=>{group.focus({preventScroll:true});svg.querySelectorAll('[aria-pressed]').forEach(n=>n.setAttribute('aria-pressed','false'));group.setAttribute('aria-pressed','true');onSelect(n.item);};
   group.onclick=select;group.onkeydown=event=>{const e=event as KeyboardEvent;if(e.key==='Enter'||e.key===' '){e.preventDefault();select();}};svg.append(group);
   while(textNode.getComputedTextLength()>n.width-36&&textNode.textContent!.length>2)textNode.textContent=textNode.textContent!.slice(0,-2)+'…';
  }
  if(focus)Array.from(svg.querySelectorAll<SVGGElement>('[data-key]')).find(n=>n.dataset.key===focus)?.focus({preventScroll:true});
 }
 const observer=new ResizeObserver(draw);observer.observe(root);draw();void root.ownerDocument.fonts.ready.then(()=>{if(!disposed){previousWidth=-1;draw();}});
 return ()=>{disposed=true;observer.disconnect();svg.remove();};
}

