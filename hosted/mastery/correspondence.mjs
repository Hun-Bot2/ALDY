// Owner-approved community correspondence between solved.ac tiers and CF/AtCoder ratings.
// R32: labelled cold-start prior for a learner. R33: problem difficulty conversion (convertLevel), labelled, native value kept.
import table from './platform-correspondence.v1.json' with {type:'json'};
export const CORRESPONDENCE=table;
const OPEN_WIDTH=400;
const span=([lo,hi])=>[lo,hi??lo+OPEN_WIDTH];
// solved.ac level (1–31) → prior on a CF or AtCoder rating scale.
export function ratingPriorFromLevel(platform,level){
  if(!['codeforces','atcoder'].includes(platform)||!Number.isInteger(level)||level<1)return null;
  const row=table.rows.find(r=>level>=r.level[0]&&level<=r.level[1]);if(!row)return null;
  const [lo,hi]=span(row[platform].range),floor=platform==='codeforces'?350:400;
  return {mean:Math.round((lo+hi)/2),sd:Math.max(floor,(hi-lo)/2+200),source:'community_correspondence',at:null,row:row.boj};
}
// CF or AtCoder rating → solved.ac level (middle of the matching row), for the BOJ lane's cold start.
export function levelFromRating(platform,rating){
  if(!['codeforces','atcoder'].includes(platform)||!Number.isInteger(rating)||rating<0)return null;
  const row=table.rows.find(r=>{const [lo,hi]=r[platform].range;return rating>=lo&&(hi===null||rating<=hi);});
  return row?{level:Math.round((row.level[0]+row.level[1])/2),row:row.boj}:null;
}

// R33: solved.ac problem level (1–31) → CF or AtCoder difficulty. All three scales mean "right for a learner of this
// strength", so the learner table is reused per level: linear inside each row (the level's share of the row's range),
// not one value per row. Platform floors: CF problem ratings start at 800; AtCoder rows start at 0.
export const CONVERSION_METHOD='correspondence-interp-v1';
const FLOOR={codeforces:800,atcoder:0},MIN_HALF_BAND={codeforces:100,atcoder:100};
export function convertLevel(platform,level){
  if(!['codeforces','atcoder'].includes(platform)||!Number.isInteger(level)||level<1)return null;
  const row=table.rows.find(r=>level>=r.level[0]&&level<=r.level[1]);if(!row)return null;
  const [a,b]=row.level,[lo0,hi]=span(row[platform].range),lo=Math.max(lo0,FLOOR[platform]),top=Math.max(hi+1,lo+1);
  const step=(top-lo)/(b-a+1),value=Math.round(lo+(level-a+0.5)*step),half=Math.max(MIN_HALF_BAND[platform],Math.round(step));
  return {platform,value,band:[value-half,value+half],native:{scale:'solvedac_level',value:level},
    source:'converted',method:CONVERSION_METHOD,table:table.version};
}

// R33 common scale = Codeforces rating. AtCoder difficulty maps piecewise-linearly between the table's row starts
// (row 1 starts at the CF floor 800; negative AtCoder difficulties extend below it); solved.ac levels use convertLevel. Native values stay with the caller.
const AC_ANCHORS=(()=>{const a=table.rows.map(r=>[r.atcoder.range[0],Math.max(FLOOR.codeforces,r.codeforces.range[0])]);return a.filter((x,i)=>i===0||x[1]>a[i-1][1]);})();
export function toCommonScale(platform,value){
  if(!Number.isFinite(value))return null;
  if(platform==='codeforces')return {value:Math.round(value),method:'native'};
  if(platform==='baekjoon'){const c=convertLevel('codeforces',value);return c&&{value:c.value,method:CONVERSION_METHOD};}
  if(platform!=='atcoder')return null;
  const a=AC_ANCHORS;let i=a.findIndex(x=>x[0]>value);
  if(i===0){const [x0,y0]=a[0],[x1,y1]=a[1];return {value:Math.round(y0+(value-x0)*(y1-y0)/(x1-x0)),method:CONVERSION_METHOD};} // below 0: first row's slope
  if(i===-1){const [x0,y0]=a.at(-2),[x1,y1]=a.at(-1);return {value:Math.round(y1+(value-x1)*(y1-y0)/(x1-x0)),method:CONVERSION_METHOD};}
  const [x0,y0]=a[i-1],[x1,y1]=a[i];return {value:Math.round(y0+(value-x0)*(y1-y0)/(x1-x0)),method:CONVERSION_METHOD};
}
