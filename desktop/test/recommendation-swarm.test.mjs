import test from 'node:test';
import assert from 'node:assert/strict';
import {centeredSwarm,REGION_COLORS} from '../ui/recommendation/swarm.ts';

test('bounded center attraction preserves 44px targets, spacing and deterministic geometry across window widths',()=>{
 for(const cellWidth of [95,120,145,220,310])for(const n of [0,1,2,3,6,8,11]){
  const cols=Math.max(1,Math.floor((cellWidth-60)/50)+1),height=Math.max(230,Math.ceil(n/cols)*50+36);
  const bounds={left:30,right:cellWidth-30,top:30,bottom:height-30},points=centeredSwarm(n,bounds);
  assert.deepEqual(points,centeredSwarm(n,bounds));assert.equal(points.length,n);
  for(const [i,p]of points.entries()){
   assert.ok(p.x>=bounds.left-.001&&p.x<=bounds.right+.001);assert.ok(p.y>=bounds.top-.001&&p.y<=bounds.bottom+.001);
   for(const q of points.slice(i+1))assert.ok(Math.max(Math.abs(p.x-q.x),Math.abs(p.y-q.y))>=49.999,`collision: ${cellWidth}/${n}`);
  }
  if(n){const x=points.reduce((sum,p)=>sum+p.x,0)/n,y=points.reduce((sum,p)=>sum+p.y,0)/n;
   assert.ok(Math.abs(x-cellWidth/2)<26);assert.ok(Math.abs(y-height/2)<26);
  }
 }
});
test('layout refuses impossible capacity instead of silently overlapping or changing the data',()=>{
 assert.throws(()=>centeredSwarm(20,{left:0,right:0,top:0,bottom:0}),/capacity/);
 assert.throws(()=>centeredSwarm(-1,{left:0,right:100,top:0,bottom:100}),/Invalid/);
 assert.deepEqual(Object.values(REGION_COLORS),['#DA1E28','#0F62FE','#525252','#76B7B2']);
});
test('all region text pairs exceed WCAG normal text contrast',()=>{
 const luminance=hex=>{const channels=hex.match(/[a-f\d]{2}/gi).map(c=>parseInt(c,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;};
 for(const [key,color]of Object.entries(REGION_COLORS)){
  const a=luminance(color.slice(1)),b=luminance(key==='today'?'161616':'FFFFFF');
  assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,key);
 }
});

const {verticalColumn,countChange}=await import('../ui/recommendation/swarm.ts');
test('evidence and candidates use centered vertical columns with preserved order and target clearance',()=>{
 for(const count of [0,1,3,8,11]){
  const points=verticalColumn(count,440,300);assert.equal(points.length,count);
  for(const [i,p]of points.entries()){assert.equal(p.x,440);if(i)assert.equal(p.y-points[i-1].y,50);}
  if(count)assert.equal((points[0].y+points.at(-1).y)/2,300);
 }
});
test('count trends require traced baseline, preserve missingness, and handle zero honestly',()=>{
 const baseline=count=>({count,date:'2026-11-05',source:'stored snapshot'});
 assert.deepEqual(countChange(3),{state:'missing'});
 assert.equal(countChange(3,baseline(2)).percent,50);
 assert.equal(countChange(1,baseline(2)).percent,-50);
 assert.equal(countChange(0,baseline(0)).percent,0);
 assert.equal(countChange(3,baseline(0)).state,'new');
 assert.equal(countChange(3,baseline(0)).percent,undefined);
 assert.equal(countChange(3,{...baseline(2),source:''}).state,'missing');
});
