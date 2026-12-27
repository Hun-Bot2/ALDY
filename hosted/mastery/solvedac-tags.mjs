// Roadmap B3: solved.ac tags reach concepts only through this explicit map, and only once the owner approves it.
// Tier (`level`) stays on its own sac_level scale; nothing here converts it to Codeforces/AtCoder ratings.
import map from './solvedac-tag-map.v2.json' with {type:'json'};
export const SOLVEDAC_TAG_MAP=map;
// catalog.concept_map-shaped rows. Until review.status is 'approved' nothing is active (missing stays unknown).
const made=new WeakMap(); // the list of one map is the same object each time
export function solvedacTagEntries(doc=map){
  if(doc.review?.status!=='approved')return [];
  if(!made.has(doc))made.set(doc,doc.mappings.map(m=>({platform:'baekjoon',native_tag:m.native_tag,concept_id:m.concept_id,evidence_status:'approved',judgment_ref:`${doc.version}:${m.native_tag}`})));
  return made.get(doc);
}
