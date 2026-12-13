import {type Data,type Factor} from './model.ts';
import {centeredSwarm,verticalColumn,type Point} from './swarm.ts';
/** Display-only capacity policy, never a score, duration or mastery estimate. */
export function candidateAllocation(rows:Data[],width:number,height:number){
 const roomy=width>=900&&height>=850;
 const targets={easy:5,medium:roomy?4:3,hard:roomy?2:1,unknown:3};
 let used=0,count=0;
 for(const row of rows.slice(0,5)){
  const platform=String(row.platform??String(row.problem_key??'').split(':')[0]),level=String(row.level??row.difficulty??'').toLowerCase();
  const category=platform==='leetcode'?(['1','easy'].includes(level)?'easy':['2','medium'].includes(level)?'medium':['3','hard'].includes(level)?'hard':'unknown'):'unknown';
  const cost=1/targets[category];if(count&&used+cost>1+1e-9)break;used+=cost;count++;
 }
 return {count,used,targets};
}
export function topContributions(factors:Factor[],k=3){
 const ordered=factors.filter(f=>Number.isFinite(f.value)&&f.value>0).map(f=>({...f})).sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id));
 const head=ordered.slice(0,Math.max(1,Math.floor(k))),rest=ordered.slice(head.length);
 return {shown:head,other:rest.reduce((sum,f)=>sum+f.value,0),otherFactors:rest,total:ordered.reduce((sum,f)=>sum+f.value,0)};
}
export const NODE_LAYOUT={target:44,gap:72,baseReasonGap:72,padding:30,candidateTop:34,candidateBottom:42} as const;
export function nodeFootprint(_region:string,_cell:number){return {width:NODE_LAYOUT.target,height:NODE_LAYOUT.target};}

/** Visible footprints, not just center coordinates, determine outer padding. */
export function pipelineGeometry(width:number,counts:number[],_baseCount:number){
 const cell=width/4,{gap,padding,target,candidateTop,candidateBottom}=NODE_LAYOUT;
 const half=target/2,padX=Math.min(padding+half,cell/2),columns=Math.max(1,Math.floor((cell-2*padX)/gap)+1);
 const reviewHeight=Math.max(0,Math.ceil(Math.max(counts[0],counts[1],1)/columns)-1)*gap+target+2*padding;
 const sourceHeight=Math.max(0,counts[2]-1)*gap+half+32+2*padding;
 const candidateHeight=Math.max(0,counts[3]-1)*gap+candidateTop+candidateBottom+2*padding;
 const height=Math.max(230,reviewHeight,sourceHeight,candidateHeight);
 const positions:Point[][]=counts.map((count,i)=>{
  if(i<2)return centeredSwarm(count,{left:i*cell+padX,right:(i+1)*cell-padX,top:padding+half,bottom:height-padding-half},gap);
  return verticalColumn(count,(i+.5)*cell,i===3?height/2+(candidateTop-candidateBottom)/2:height/2-5,gap);
 });
 return {cell,height,positions};
}

/** Parallel edge strips conserve total width and original additive contributions. */
export function contributionBands(factors:Factor[],k:number,width:number){
 const top=topContributions(factors,k),terms=top.shown.map(f=>({id:f.id,label:f.label,color:f.color,value:f.value}));
 if(top.other>0)terms.push({id:'other',label:'기타 기준 합계',color:'#525252',value:top.other});
 let cursor=-width/2;
 return terms.map(term=>{const thickness=top.total>0?width*term.value/top.total:0,offset=cursor+thickness/2;cursor+=thickness;return {...term,width:thickness,offset};});
}
/** Matches D3 linkHorizontal's cubic control geometry; t is a curve parameter. */
export function edgePoint(source:Point,target:Point,t:number):Point{
 const q=1-t,middle=(source.x+target.x)/2;
 return {x:q*q*q*source.x+3*q*q*t*middle+3*q*t*t*middle+t*t*t*target.x,
  y:q*q*q*source.y+3*q*q*t*source.y+3*q*t*t*target.y+t*t*t*target.y};
}
