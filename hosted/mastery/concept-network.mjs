// 개념 연결망: which concepts appear together in the same problem. Pure; counts only, no titles or statements.
// Nodes = concepts, edge strength = cosine of co-occurrence: n(a,b) / sqrt(n(a)·n(b)), so a concept in many problems does
// not connect to everything. Drawn edges = the maximum spanning tree (every concept stays reachable) plus each concept's
// strongest KEEP links. Groups = modularity (Louvain, local moves + merging) on all edges. Bridge = betweenness (Brandes)
// on the drawn edges, with length 1/strength. Co-occurrence is not a prerequisite order.
const TRUSTED=new Set(['approved','ai_reviewed','predicted']);
export const NETWORK_KEEP=2,NETWORK_MIN_PROBLEMS=5;
const pairKey=(a,b)=>a<b?a+'\0'+b:b+'\0'+a;

export function cooccurrence(problems){
  const nodes=new Map(),pairs=new Map();
  for(const p of problems){
    const ids=[...new Set((p.concepts??[]).filter(c=>TRUSTED.has(c.status)&&c.id).map(c=>c.id))].sort();
    for(const id of ids){const n=nodes.get(id)??{id,problems:0,platforms:{}};n.problems++;n.platforms[p.platform]=(n.platforms[p.platform]??0)+1;nodes.set(id,n);}
    for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){const k=pairKey(ids[i],ids[j]);pairs.set(k,(pairs.get(k)??0)+1);}
  }
  return {nodes,pairs};
}

/** Louvain on a weighted undirected graph; ids in sorted order, so the same graph always gives the same groups. */
export function communities(ids,edges){
  let groupOf=new Map(ids.map((id,i)=>[id,i])),nodes=ids.map((_,i)=>i),links=edges.map(e=>[groupOf.get(e.a),groupOf.get(e.b),e.weight]);
  for(let level=0;level<10;level++){
    const near=new Map(nodes.map(n=>[n,new Map()])),degree=new Map(nodes.map(n=>[n,0]));let total=0;
    for(const [a,b,w]of links){total+=w;degree.set(a,degree.get(a)+w);degree.set(b,degree.get(b)+w);
      if(a!==b){near.get(a).set(b,(near.get(a).get(b)??0)+w);near.get(b).set(a,(near.get(b).get(a)??0)+w);}}
    if(!total)break;
    const comm=new Map(nodes.map(n=>[n,n])),sum=new Map(degree);let moved=false,again=true;
    for(let pass=0;again&&pass<50;pass++){again=false;
      for(const n of nodes){
        const own=comm.get(n),to=new Map([[own,0]]);for(const [m,w]of near.get(n))to.set(comm.get(m),(to.get(comm.get(m))??0)+w);
        sum.set(own,sum.get(own)-degree.get(n));
        const gain=c=>to.get(c)-sum.get(c)*degree.get(n)/(2*total);let best=own;
        for(const c of [...to.keys()].sort((x,y)=>x-y))if(gain(c)>gain(best)+1e-12)best=c;
        sum.set(best,sum.get(best)+degree.get(n));if(best!==own){comm.set(n,best);moved=again=true;}
      }
    }
    if(!moved)break;
    for(const [id,g]of groupOf)groupOf.set(id,comm.get(g));
    const merged=new Map();for(const [a,b,w]of links){const x=Math.min(comm.get(a),comm.get(b)),y=Math.max(comm.get(a),comm.get(b)),k=x+':'+y,r=merged.get(k)??[x,y,0];r[2]+=w;merged.set(k,r);}
    links=[...merged.values()];nodes=[...new Set(comm.values())].sort((a,b)=>a-b);
  }
  return groupOf;
}

const adjacency=(ids,edges)=>{const near=new Map(ids.map(id=>[id,[]]));
  for(const e of edges){near.get(e.a).push([e.b,1/e.weight]);near.get(e.b).push([e.a,1/e.weight]);}return near;};
/** Shortest routes from `from`: distance, predecessors, visiting order and route counts (Dijkstra). */
function shortest(near,from){
  const dist=new Map([[from,0]]),previous=new Map([[from,[]]]),paths=new Map([[from,1]]),done=new Set(),order=[];
  for(;;){
    let at=null;for(const [id,d]of dist)if(!done.has(id)&&(at===null||d<dist.get(at)))at=id;
    if(at===null)return {dist,previous,paths,order};done.add(at);order.push(at);
    for(const [to,w]of near.get(at)){const d=dist.get(at)+w,old=dist.get(to);
      if(old===undefined||d<old-1e-12){dist.set(to,d);previous.set(to,[at]);paths.set(to,paths.get(at));}
      else if(Math.abs(d-old)<=1e-12&&!done.has(to)){previous.get(to).push(at);paths.set(to,paths.get(to)+paths.get(at));}}
  }
}
export function betweenness(ids,edges){
  const near=adjacency(ids,edges),score=new Map(ids.map(id=>[id,0]));
  for(const s of ids){const {previous,paths,order}=shortest(near,s),share=new Map(ids.map(id=>[id,0]));
    for(const w of [...order].reverse()){for(const v of previous.get(w))share.set(v,share.get(v)+paths.get(v)/paths.get(w)*(1+share.get(w)));if(w!==s)score.set(w,score.get(w)+share.get(w));}}
  const pairs=(ids.length-1)*(ids.length-2);return new Map([...score].map(([id,v])=>[id,pairs>0?v/pairs:0]));
}
/** The most strongly linked chain of concepts between two concepts on the drawn edges; [] when there is none. */
export function strongestRoute(nodes,edges,from,to){
  const ids=nodes.map(n=>n.id);if(!ids.includes(from)||!ids.includes(to))return [];
  const {previous}=shortest(adjacency(ids,edges),from);if(!previous.has(to))return [];
  const route=[to];while(route[0]!==from)route.unshift(previous.get(route[0])[0]);return route;
}

export function conceptNetwork(problems,{solvedByConcept={},minProblems=NETWORK_MIN_PROBLEMS,keep=NETWORK_KEEP}={}){
  const {nodes:all,pairs}=cooccurrence(problems),ids=[...all.values()].filter(n=>n.problems>=minProblems).map(n=>n.id).sort(),kept=new Set(ids);
  const every=[...pairs].map(([k,together])=>{const [a,b]=k.split('\0');return {a,b,together,weight:together/Math.sqrt(all.get(a)?.problems*all.get(b)?.problems)};})
    .filter(e=>kept.has(e.a)&&kept.has(e.b)).sort((x,y)=>y.weight-x.weight||pairKey(x.a,x.b).localeCompare(pairKey(y.a,y.b)));
  const root=new Map(ids.map(id=>[id,id])),find=x=>root.get(x)===x?x:find(root.get(x)),links=new Map(ids.map(id=>[id,0])),edges=[];
  for(const e of every){
    const joins=find(e.a)!==find(e.b),strong=links.get(e.a)<keep||links.get(e.b)<keep;
    if(joins)root.set(find(e.a),find(e.b));if(!joins&&!strong)continue;
    links.set(e.a,links.get(e.a)+1);links.set(e.b,links.get(e.b)+1);edges.push({...e,tree:joins});
  }
  const groupOf=communities(ids,every),bridge=betweenness(ids,edges);
  const bySize=new Map();for(const id of ids){const g=groupOf.get(id);bySize.set(g,[...(bySize.get(g)??[]),id]);}
  const size=list=>list.reduce((n,id)=>n+all.get(id).problems,0);
  const groups=[...bySize.values()].sort((a,b)=>size(b)-size(a)||a[0].localeCompare(b[0])).map((members,index)=>({index,
    members:[...members].sort((a,b)=>all.get(b).problems-all.get(a).problems||a.localeCompare(b))}));
  const index=new Map(groups.flatMap(g=>g.members.map(id=>[id,g.index])));
  return {nodes:ids.map(id=>({...all.get(id),group:index.get(id),bridge:bridge.get(id),solved:solvedByConcept[id]??0})),edges,
    groups:groups.map(g=>({index:g.index,lead:g.members[0],size:g.members.length})),problems:problems.length};
}
