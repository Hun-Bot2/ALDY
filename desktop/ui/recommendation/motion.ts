import type {Point} from './swarm.ts';
export const RETURN_DURATION=2000;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
/** Cumulative-distance sampling preserves bends instead of lerping endpoints. */
export function tracePrefix(points:readonly Point[],fraction:number):Point[]{
 if(!points.length)return [];
 const progress=Math.max(0,Math.min(1,fraction));
 if(progress===0)return [{...points[0]}];
 if(progress===1)return points.map(p=>({...p}));
 const lengths=points.slice(1).map((p,i)=>distance(points[i],p)),total=lengths.reduce((a,b)=>a+b,0);
 if(total===0)return [{...points[0]}];
 let remaining=total*progress;const out=[{...points[0]}];
 for(let i=0;i<lengths.length;i++){
  const length=lengths[i];if(!length)continue;
  if(remaining>=length){out.push({...points[i+1]});remaining-=length;}
  else{const a=points[i],b=points[i+1],ratio=remaining/length;out.push({x:a.x+(b.x-a.x)*ratio,y:a.y+(b.y-a.y)*ratio});break;}
 }
 return out;
}
export function rebaseTrace(points:readonly Point[],oldHome:Point,newHome:Point):Point[]{
 return points.map(p=>({x:p.x+newHome.x-oldHome.x,y:p.y+newHome.y-oldHome.y}));
}
type State={home:Point;trace:Point[]};
export class NodeMotion {
 private states=new Map<string,State>();
 private elements=new Map<string,SVGGElement>();
 private cleanups:(()=>void)[]=[];
 private width=1;private height=1;private frame:number|null=null;private disposed=false;
 private pointerActive=false;
 private view:Window;private svg:SVGSVGElement;private onUpdate:()=>void;private onStatus:(moving:boolean,dirty:boolean)=>void;
 constructor(svg:SVGSVGElement,onUpdate:()=>void,onStatus:(moving:boolean,dirty:boolean)=>void){this.svg=svg;this.onUpdate=onUpdate;this.onStatus=onStatus;this.view=svg.ownerDocument.defaultView!;}
 private normalize(p:Point){return {x:p.x/this.width,y:p.y/this.height};}
 private pixels(p:Point){return {x:p.x*this.width,y:p.y*this.height};}
 private clamp(p:Point){return {x:Math.max(22,Math.min(this.width-22,p.x)),y:Math.max(22,Math.min(this.height-22,p.y))};}
 get moving(){return this.frame!==null;}
 get dirty(){return [...this.states.values()].some(s=>s.trace.length>1);}
 point(id:string):Point{const state=this.states.get(id);return state?this.pixels(state.trace.at(-1)!):{x:0,y:0};}
 private paint(){for(const [id,element]of this.elements){const p=this.point(id);element.setAttribute('transform',`translate(${p.x},${p.y})`);}this.onUpdate();this.onStatus(this.moving,this.dirty);}
 private stop(){if(this.frame!==null){this.view.cancelAnimationFrame(this.frame);this.frame=null;}this.onStatus(false,this.dirty);}
 /** Rebind redraws, preserving normalized offsets relative to each new home. */
 begin(width:number,height:number){this.stop();this.unbind();this.width=width;this.height=height;}
 bind(id:string,element:SVGGElement,home:Point){
  const normalized=this.normalize(home),existing=this.states.get(id);
  if(existing){existing.trace=rebaseTrace(existing.trace,existing.home,normalized).map(p=>this.normalize(this.clamp(this.pixels(p))));existing.home=normalized;existing.trace[0]={...normalized};}
  else this.states.set(id,{home:normalized,trace:[normalized]});
  this.elements.set(id,element);element.setAttribute('aria-describedby','pipeline-move-help');
  let pointerId:number|null=null,anchor={x:0,y:0},offset={x:0,y:0},dragged=false,suppressUntil=0;
  const local=(event:PointerEvent)=>{
   const matrix=this.svg.getScreenCTM();return matrix?new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()):{x:0,y:0};
  };
  const down=(event:PointerEvent)=>{
   if(event.button!==0||!event.isPrimary||this.pointerActive)return;
   this.stop();this.pointerActive=true;pointerId=event.pointerId;anchor={x:event.clientX,y:event.clientY};dragged=false;
   const cursor=local(event),current=this.point(id);offset={x:current.x-cursor.x,y:current.y-cursor.y};
   element.setPointerCapture(event.pointerId);element.focus({preventScroll:true});
  };
  const move=(event:PointerEvent)=>{
   if(event.pointerId!==pointerId)return;
   if(!dragged&&Math.hypot(event.clientX-anchor.x,event.clientY-anchor.y)<4)return;
   dragged=true;event.preventDefault();element.classList.add('is-dragging');
   const p=local(event);this.move(id,{x:p.x+offset.x,y:p.y+offset.y});
  };
  const end=(event:PointerEvent)=>{
   if(event.pointerId!==pointerId)return;
   if(dragged){suppressUntil=this.view.performance.now()+500;event.preventDefault();}
   if(element.hasPointerCapture(event.pointerId))element.releasePointerCapture(event.pointerId);
   pointerId=null;this.pointerActive=false;element.classList.remove('is-dragging');
  };
  const click=(event:MouseEvent)=>{if(this.view.performance.now()<suppressUntil){event.preventDefault();event.stopImmediatePropagation();}};
  const key=(event:KeyboardEvent)=>{
   const vector:Record<string,Point>={ArrowLeft:{x:-1,y:0},ArrowRight:{x:1,y:0},ArrowUp:{x:0,y:-1},ArrowDown:{x:0,y:1}};
   const delta=vector[event.key];if(!delta)return;
   event.preventDefault();event.stopPropagation();this.stop();const p=this.point(id),step=event.shiftKey?30:10;this.move(id,{x:p.x+delta.x*step,y:p.y+delta.y*step});
  };
  element.addEventListener('pointerdown',down);element.addEventListener('pointermove',move);element.addEventListener('pointerup',end);element.addEventListener('pointercancel',end);element.addEventListener('lostpointercapture',end);element.addEventListener('click',click,true);element.addEventListener('keydown',key);
  this.cleanups.push(()=>{
   element.removeEventListener('pointerdown',down);element.removeEventListener('pointermove',move);element.removeEventListener('pointerup',end);element.removeEventListener('pointercancel',end);element.removeEventListener('lostpointercapture',end);element.removeEventListener('click',click,true);element.removeEventListener('keydown',key);
   if(pointerId!==null&&element.hasPointerCapture(pointerId))element.releasePointerCapture(pointerId);pointerId=null;this.pointerActive=false;
  });
 }
 private move(id:string,p:Point){
  const state=this.states.get(id)!;const next=this.normalize(this.clamp(p));
  if(distance(this.pixels(next),this.pixels(state.trace.at(-1)!))<.5)return;
  state.trace.push(next);
  // Retain a bounded sampled history across repeated gestures; preserve endpoints.
  if(state.trace.length>4096)state.trace=state.trace.filter((_,i,a)=>i%2===0||i===a.length-1);
  this.paint();
 }
 finish(){this.paint();}
 reset(){
  this.stop();if(!this.dirty||this.disposed)return;
  // Reset is immediate: nodes jump home (the 2 s replay of the drag path read as lag).
  for(const state of this.states.values())state.trace=[{...state.home}];this.paint();this.onStatus(false,false);
 }
 private unbind(){for(const cleanup of this.cleanups)cleanup();this.cleanups=[];this.elements.clear();}
 dispose(){this.disposed=true;this.stop();this.unbind();this.states.clear();}
}
