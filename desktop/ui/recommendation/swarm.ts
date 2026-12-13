/** Deterministic, bounded center attraction with collision projection.
 * Positions are display geometry, not a quantitative data axis.
 * Center energy: sum ||p_i-c||²; constraints: L-infinity distance >= spacing,
 * and each 44px interaction target stays inside its region.
 */
export type Point={x:number;y:number};
export type Bounds={left:number;right:number;top:number;bottom:number};
export function centeredSwarm(count:number,bounds:Bounds,spacing=50):Point[]{
 if(!Number.isInteger(count)||count<0||![bounds.left,bounds.right,bounds.top,bounds.bottom,spacing].every(Number.isFinite)||spacing<44)throw new Error('Invalid swarm geometry');
 const cx=(bounds.left+bounds.right)/2,cy=(bounds.top+bounds.bottom)/2;
 if(bounds.right<bounds.left||bounds.bottom<bounds.top)throw new Error('Invalid swarm bounds');
 // A centered grid is a feasible deterministic seed and an exact fallback if
 // projected attraction cannot converge to a collision-free arrangement.
 const columns=Math.max(1,Math.floor((bounds.right-bounds.left)/spacing)+1),rows=Math.max(1,Math.floor((bounds.bottom-bounds.top)/spacing)+1);
 if(count>columns*rows)throw new Error('Swarm capacity exceeded');
 const lattice:Point[]=[];
 for(let j=0;j<rows;j++)for(let i=0;i<columns;i++)lattice.push({x:cx+(i-(columns-1)/2)*spacing,y:cy+(j-(rows-1)/2)*spacing});
 lattice.sort((a,b)=>Math.hypot(a.x-cx,a.y-cy)-Math.hypot(b.x-cx,b.y-cy)||a.y-b.y||a.x-b.x);
 const seed=lattice.slice(0,count),points=seed.map(p=>({...p}));
 if(!count)return points;
 const clamp=()=>{for(const p of points){p.x=Math.max(bounds.left,Math.min(bounds.right,p.x));p.y=Math.max(bounds.top,Math.min(bounds.bottom,p.y));}};
 const recenter=()=>{const dx=cx-points.reduce((sum,p)=>sum+p.x,0)/count,dy=cy-points.reduce((sum,p)=>sum+p.y,0)/count;for(const p of points){p.x+=dx;p.y+=dy;}clamp();};
 const collide=()=>{for(let i=0;i<count;i++)for(let j=i+1;j<count;j++){
  const a=points[i],b=points[j],dx=b.x-a.x,dy=b.y-a.y;
  // Project the full rectangular interaction footprint, not just the tiny dot.
  // Circle-only collision can leave two diagonal 44px hit boxes overlapping.
  if(Math.abs(dx)<spacing&&Math.abs(dy)<spacing){
   if(Math.abs(dx)>Math.abs(dy)){const delta=(spacing-Math.abs(dx))/2+.00001,sign=dx<0?-1:1;a.x-=sign*delta;b.x+=sign*delta;}
   else{const delta=(spacing-Math.abs(dy))/2+.00001,sign=dy<0?-1:1;a.y-=sign*delta;b.y+=sign*delta;}
  }
 }clamp();};
 for(let step=0;step<160;step++){
  const gravity=.025*(1-step/160);
  for(const p of points){p.x+=(cx-p.x)*gravity;p.y+=(cy-p.y)*gravity;}
  for(let pass=0;pass<6;pass++)collide();recenter();
 }
 for(let pass=0;pass<120;pass++)collide();
 // Hard verification keeps click targets disjoint, even in a very narrow cell.
 const overlaps=points.some((p,i)=>points.slice(i+1).some(q=>Math.abs(p.x-q.x)<spacing-.001&&Math.abs(p.y-q.y)<spacing-.001));
 if(overlaps){const dx=cx-seed.reduce((sum,p)=>sum+p.x,0)/count,dy=cy-seed.reduce((sum,p)=>sum+p.y,0)/count;
  const moveX=Math.max(bounds.left-Math.min(...seed.map(p=>p.x)),Math.min(bounds.right-Math.max(...seed.map(p=>p.x)),dx));
  const moveY=Math.max(bounds.top-Math.min(...seed.map(p=>p.y)),Math.min(bounds.bottom-Math.max(...seed.map(p=>p.y)),dy));
  return seed.map(p=>({x:p.x+moveX,y:p.y+moveY}));
 }
 return points;
}
export const REGION_COLORS={overdue:'#DA1E28',reviews:'#0F62FE',sources:'#525252',today:'#76B7B2'} as const;

/** Single centered column; order follows stored evidence/candidate order. */
export function verticalColumn(count:number,cx:number,cy:number,step=50):Point[]{
 if(!Number.isInteger(count)||count<0||![cx,cy,step].every(Number.isFinite)||step<44)throw new Error('Invalid column geometry');
 return Array.from({length:count},(_,i)=>({x:cx,y:cy+(i-(count-1)/2)*step}));
}
export type CountComparison={count:number;date:string;source:string};
/** No zero imputation for missing baselines and no division by zero. */
export function countChange(current:number,previous?:CountComparison){
 if(!Number.isInteger(current)||current<0||!previous||!Number.isInteger(previous.count)||previous.count<0||!/^\d{4}-\d{2}-\d{2}$/.test(previous.date)||!previous.source.trim())return {state:'missing' as const};
 const delta=current-previous.count;
 if(previous.count===0&&current!==0)return {state:'new' as const,delta,date:previous.date,source:previous.source};
 return {state:'available' as const,delta,percent:previous.count===0?0:delta/previous.count*100,date:previous.date,source:previous.source};
}
