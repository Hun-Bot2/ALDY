// Recommendation feedback and consent (specs/recommendation-feedback). Evaluation labels only:
// nothing here is read by the planner or included in a snapshot key. Worker-safe (no Node APIs).
import {activeEntries,FEEDBACK_NOTICE_VERSION} from './side-ledger.mjs';

const byKind=(entries,kind)=>entries.filter(e=>e.payload?.kind===kind);

/** Latest consent decision, or null when the learner has not decided yet. */
export function feedbackConsent(entries) {
  const latest=activeEntries(byKind(entries,'consent')).at(-1);
  return latest?{state:latest.payload.consent,notice_version:latest.payload.notice_version,decided_at:latest.recorded_at}:null;
}

/** Active (non-superseded) feedback per problem for one snapshot. */
export function feedbackFor(entries,snapshotRef) {
  const out={};
  for (const e of activeEntries(byKind(entries,'feedback')))
    if (e.payload.snapshot_ref===snapshotRef) out[e.payload.problem_key]={verdict:e.payload.verdict,reason:e.payload.reason,entry_id:e.entry_id};
  return out;
}

/** Whether a problem has an answer from any day other than `snapshotRef`: each problem is asked about once. */
export function answeredElsewhere(entries,problemKey,snapshotRef) {
  return activeEntries(byKind(entries,'feedback')).some(e=>e.payload.problem_key===problemKey && e.payload.snapshot_ref!==snapshotRef);
}

export function consentEntry({learnerId,consent,id,at}) {
  return {schema_version:1,entry_id:id,learner_id:learnerId,occurred_at:at,recorded_at:at,source:'manual',supersedes:null,
    payload:{kind:'consent',consent,notice_version:FEEDBACK_NOTICE_VERSION}};
}

/** A new answer supersedes the active answer for the same snapshot and problem. Requires granted consent. */
export function feedbackEntry(entries,{learnerId,input,id,at}) {
  const consent=feedbackConsent(entries);
  if (consent?.state!=='granted') { const error=new Error('feedback consent required'); error.status=409; throw error; }
  const fields=['snapshot_ref','problem_key','slot_kind','verdict','reason','policy_version'];
  if (!input || typeof input!=='object' || Object.keys(input).some(k=>!fields.includes(k))) throw new Error('invalid recommendation feedback');
  const payload={kind:'feedback',snapshot_ref:input.snapshot_ref,problem_key:input.problem_key,slot_kind:input.slot_kind,verdict:input.verdict,
    reason:input.reason??null,policy_version:input.policy_version??null};
  const prior=feedbackFor(entries,payload.snapshot_ref)[payload.problem_key];
  return {schema_version:1,entry_id:id,learner_id:learnerId,occurred_at:at,recorded_at:at,source:'manual',supersedes:prior?.entry_id??null,payload};
}
