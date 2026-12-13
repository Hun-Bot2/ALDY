// Read-only derived predictions. Never loads problem text or a serialized model.
import {createHash} from 'node:crypto';
export function withPredictionTags(catalog,records,{asOf=null}={}){
  const problems=new Map([...catalog.problems].map(([k,p])=>[k,{...p,concepts:[...p.concepts]}]));
  const chosen=new Map();
  for(const r of records){
    if(!/^atcoder:[a-z0-9_]+$/.test(r.key??'')||r.platform!=='atcoder'||typeof r.model_version!=='string'||!r.model_version||!Number.isFinite(Date.parse(r.predicted_at)))throw new Error('invalid prediction identity');
    if(asOf&&Date.parse(r.predicted_at)>Date.parse(asOf))continue;
    if(!r.scores||Object.values(r.scores).some(v=>!Number.isFinite(v)||v<0||v>1))throw new Error('invalid prediction scores');
    if(!r.thresholds||Object.values(r.thresholds).some(v=>v!==null&&(!Number.isFinite(v)||v<0||v>1)))throw new Error('invalid prediction threshold');
    const prior=chosen.get(r.key);
    if(prior&&prior.predicted_at===r.predicted_at&&prior.model_version===r.model_version&&JSON.stringify(prior)!==JSON.stringify(r))throw new Error('conflicting prediction');
    if(!prior||`${r.predicted_at}|${r.model_version}`>`${prior.predicted_at}|${prior.model_version}`)chosen.set(r.key,r);
  }
  const used=[];
  for(const [key,r] of [...chosen].sort(([a],[b])=>a.localeCompare(b))){
    const p=problems.get(key);if(!p)continue;
    // Prefer the high-precision threshold if the frozen model supplied one. No top-k guessing.
    const names=Object.keys(r.thresholds).filter(k=>k.startsWith('selective_')&&r.thresholds[k]!==null).sort();
    const name=names.at(-1);if(!name)continue;
    const predictions=[];
    for(const [tag,score] of Object.entries(r.scores).sort(([a],[b])=>a.localeCompare(b))){
      if(score<r.thresholds[name])continue;
      const mapping=catalog.tagConceptMap?.filter(m=>m.platform==='codeforces'&&m.native_tag===tag&&['approved','ai_reviewed'].includes(m.evidence_status))??[];
      for(const m of mapping)predictions.push({id:m.concept_id,status:'predicted',via:'cf-atcoder-tagger',native_tag:tag,score,model_version:r.model_version,predicted_at:r.predicted_at,threshold:r.thresholds[name],threshold_source:r.threshold_source??'unknown'});
    }
    p.concepts.push(...predictions);p.prediction_tags=predictions;
    used.push({key,model_version:r.model_version,predicted_at:r.predicted_at,scores:r.scores,thresholds:r.thresholds,threshold_source:r.threshold_source??null});
  }
  const digest=createHash('sha256').update(JSON.stringify(used)).digest('hex');
  return {...catalog,problems,version:used.length?`${catalog.version}-pred-${digest.slice(0,12)}`:catalog.version,prediction_sha256:digest};
}
export const candidateConcepts=p=>new Set((p?.concepts??[]).filter(c=>['approved','ai_reviewed','predicted'].includes(c.status)).map(c=>c.id));
