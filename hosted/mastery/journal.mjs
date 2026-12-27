import {studyProblem} from './study-record.mjs';
import {problemLabel} from './study-review.mjs';
import {withPredictionTags} from './prediction-tags.mjs';
// Local journal composes the existing planner, ledger, immutable snapshots and catalog.
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {canonicalJson} from '../contest-history.mjs';
import {appendEvents,getPreferences} from '../core/store.mjs';
import {timestamp,timerState} from '../core/events.mjs';
import {seoulDate} from '../core/policy.mjs';
import {readLedger,getSnapshot,saveSnapshot,solvedView,SOLVED_OUTCOMES} from './ledger.mjs';
import {attachCatalog,loadCatalog} from './catalog.mjs';
import {planDay,problemStates,weekInfo} from './planner.mjs';
import {reviewQueue} from './reviews.mjs';
import {buildWeeklyReport} from './weekly.mjs';
import {canonicalKey,trustedConcepts} from './related.mjs';
import interview from './interview-curriculum.v1.json' with {type:'json'};
import patternConfig from './progression-pattern.v1.json' with {type:'json'};
import {planProgression} from './progression.mjs';
import {defaultConfig,loadProgressionConfig} from './engine-config.mjs';
import {canonicalConfigHash} from './progression-hash.mjs';
import {journalPlanBaselineB,journalPlanEngine1,journalPlanEngine3,journalPlanEngine4,v2ReviewQueue,v2Transitions,studyReviews,reservedBy,
  reviewLoad,lanePolicyOf,passedOver} from './journal-plan.mjs';
import {skips} from './pick-skip.mjs';
import {companyScope} from './company.mjs';
import {ratingsOfAccounts} from './ratings.mjs';
import {planBojDaily} from './boj-plan.mjs';
import {mockExposurePlans,isMockSnapshotKind} from './mock-contest.mjs';

const digest=value=>createHash('sha256').update(canonicalJson(value)).digest('hex');
const sources=files=>Object.fromEntries(files.map(path=>[path,readFileSync(new URL(path,import.meta.url),'utf8')]));
const BASELINE_B_FILES=['./journal.mjs','./journal-plan.mjs','./baseline-b.mjs','./observations.mjs','./beta-math.mjs','./engine-config.mjs',
  './progression-hash.mjs','./reviews-v2.mjs','./related.mjs','./reviews.mjs','./interview-curriculum.v1.json','./calibration.mjs',
  '../core/policy.mjs'];
// Every file the engine runs, so that an update which changes one makes a new plan (hosted/test/engine-inputs.test.mjs checks the imports).
const ENGINE1_FILES=['./engine-1.mjs','./study-record.mjs','./prediction-tags.mjs','./observations.mjs','./journal-plan.mjs','./solvedac-tags.mjs',
  './solvedac-tag-map.v2.json','./correspondence.mjs','./platform-correspondence.v1.json','./boj-lane.mjs','./boj-lane-v4.mjs','./boj-plan.mjs','./boj-steps.v1.json','./exam-types.v1.json',
  './study-review.mjs','./goal-plan.mjs','./pick-skip.mjs','./site-level.mjs','./placement.mjs','./engine.config.json','../core/seoul-date.mjs'];
export const ENGINE_POLICY_FILES=Object.freeze([...new Set([...BASELINE_B_FILES,...ENGINE1_FILES])]);
const BASELINE_B_POLICY_CODE_HASH=digest(sources(BASELINE_B_FILES));
const ENGINE1_POLICY_CODE_HASH=digest({base:BASELINE_B_POLICY_CODE_HASH,files:sources(ENGINE1_FILES)});
// Frozen at v2 integration so selecting v1 preserves its historical fingerprint.
const POLICY_CODE_HASH='12f8632a5039d051bd87b685b892148a021d4364801568ec868325c3298f2669';
export const JOURNAL_VERSION='journal-v1';
export function activeLocalCatalog(db,ledger,root) {
  const switches=ledger.catalog_switches ?? [],current=switches.at(-1);
  if (!current) throw new Error('no active catalog: run node hosted/cli.mjs catalog use --version aldy-cfatbjlc-v1');
  const info=attachCatalog(db.sqlite,join(root,current.payload.to_version,`${current.payload.to_version}.sqlite3`));
  if(info.sha256!==current.payload.catalog_sha256)throw new Error('active catalog file differs from the logged switch');
  const catalog=loadCatalog(db.sqlite);catalog.sha256=info.sha256;catalog.base_version=switches[0].payload.to_version;return catalog;
}
const level=p=>p?.platform==='leetcode'?({1:'Easy',2:'Medium',3:'Hard'}[p.difficulty_value] ?? p.difficulty_value):p?.difficulty_value ?? null;
const stageRows=p=>p.concepts?Object.entries(p.concepts).map(([pattern,s])=>({...s,status:s.status ?? (s.readiness ? s.readiness.eligible ? 'in_progress' : 'blocked_prerequisite' : undefined),pattern,stage:s.next_stage ?? s.stage ?? s.best_action ?? s.stages?.[s.stage_index]?.id ?? null})):p.patterns ?? p.stages ?? [];
const nextCandidate=p=>p.next ?? p.candidate ?? stageRows(p).find(x=>x.candidate)?.candidate ?? null;

/** Engine ids; v1/v2/v3 stay accepted as aliases for older options and scripts. */
export const ENGINE_ALIASES=Object.freeze({v1:'baseline-a',v2:'baseline-b',v3:'engine-1'});
export const engineId=v=>ENGINE_ALIASES[v]??v;
/** engine-1, engine-3 and engine-4 share the success-only study path; they differ only in the ability outcome (R35, R36). */
export const isStudyEngine=v=>v==='engine-1'||v==='engine-3'||v==='engine-4';
export function journalPlan({date,now,ledger,catalog,preferences,priorPlans=[],progressionVersion:requested='baseline-b',progressionConfig=defaultConfig,learnerId='local-owner',scope=null,boj=null,keep=null}) {
  const progressionVersion=engineId(requested);
  if(progressionVersion==='engine-1')return journalPlanEngine1({date,now,ledger,catalog,preferences,priorPlans,learnerId,boj,config:progressionConfig,implementationHash:ENGINE1_POLICY_CODE_HASH});
  if(progressionVersion==='engine-3')return journalPlanEngine3({date,now,ledger,catalog,preferences,priorPlans,learnerId,boj,config:progressionConfig,implementationHash:ENGINE1_POLICY_CODE_HASH});
  if(progressionVersion==='engine-4')return journalPlanEngine4({date,now,ledger,catalog,preferences,priorPlans,learnerId,boj,keep,config:progressionConfig,implementationHash:ENGINE1_POLICY_CODE_HASH});
  if(progressionVersion==='baseline-b')return journalPlanBaselineB({date,now,ledger,catalog,preferences,priorPlans,learnerId,scope,config:progressionConfig,implementationHash:BASELINE_B_POLICY_CODE_HASH});
  if(progressionVersion!=='baseline-a')throw new Error('unknown progression version');
  const rhythm=[...preferences.weekly_rhythm],day=weekInfo(date).weekday;
  const contestDay=['virtual','upsolve'].includes(rhythm[day]);
  if(contestDay)rhythm[day]='practice';
  const base=planDay({date,now,ledger,catalog,preferences:{...preferences,weekly_rhythm:rhythm},priorPlans});
  if(contestDay)base.notes.push('Journal keeps review/curriculum available; contest rhythm remains in Today/Contests and the legacy CLI plan.');
  const progression=planProgression({date,ledger,catalog,priorPlans,config:{...patternConfig,...interview,version:patternConfig.version,target_concepts:preferences.mastery?.target_concepts ?? []}});
  const budget=preferences.weekday_minutes,slots=base.slots.filter(s=>s.kind==='review');
  let used=slots.reduce((s,x)=>s+x.estimated_minutes,0);
  let next=nextCandidate(progression);
  const latest=new Map(ledger.attempts.map(a=>[canonicalKey(catalog,a.problem_key),a]));
  const advancedFailure=[...latest].some(([key,a])=>catalog.problems.get(key)?.platform==='leetcode' && catalog.problems.get(key)?.difficulty_value===3 && ['failed','assisted'].includes(a.outcome));
  const advancedRepair=base.slots.find(s=>s.kind==='remediation');
  if(advancedFailure && advancedRepair && next?.status!=='remediation'){
    next={...advancedRepair,status:'remediation',stage:'advanced_repair',reason:'Advanced challenge needs targeted repair; Easy/Medium evidence is preserved. '+advancedRepair.reason};
    base.focus_override={pattern:advancedRepair.components?.concept,stage:'advanced_repair',status:'remediation',reason:next.reason};
  }
  if(next && used+30<=budget) {
    const key=next.problem_key ?? next.key,p=catalog.problems.get(key);
    slots.push({...next,kind:next.status==='remediation'?'remediation':next.stage==='cross_platform_transfer'?'transfer':next.kind ?? 'practice',problem_key:key,title:p?.title ?? key,platform:p?.platform ?? next.platform,url:p?.url ?? null,
      difficulty:level(p),concepts:[...trustedConcepts(p)],reason:next.reason ?? progression.reason ?? 'Next curriculum evidence needed.',estimated_minutes:30});
  }
  if(next && used+30>budget)base.notes.push(`Next curriculum activity needs 30 minutes; ${Math.max(0,budget-used)} minutes remain after reviews.`);
  // If a pattern has no eligible next candidate, do not silently replace its stage with arbitrary practice.
  for(const slot of slots)slot.difficulty=level(catalog.problems.get(slot.problem_key));
  return {...base,policy_bundle:JOURNAL_VERSION,slots,progression,
    notes:[...base.notes,...(!next?['No supported next curriculum candidate; review or adjust prerequisites/variation coverage.']:[])],
    budget_minutes:budget,curriculum_version:interview.version,progression_config_sha256:digest({interview,patternConfig}),implementation_sha256:POLICY_CODE_HASH};
}

export function createJournalService({db,catalogRoot,catalogProvider=null,progressionVersion:requested='baseline-b',progressionConfig=defaultConfig,
  companyProvider=null,predictionPath=null,bojCache=null}) {
  const progressionVersion=engineId(requested);
  if(!['baseline-a','baseline-b','engine-1','engine-3','engine-4'].includes(progressionVersion))throw new Error('unknown progression version');
  progressionConfig=loadProgressionConfig(progressionConfig);
  const load=async ledger=>{
    const catalog=await (catalogProvider?catalogProvider(ledger):activeLocalCatalog(db,ledger,catalogRoot));
    const path=predictionPath??(catalogRoot?join(dirname(catalogRoot),'cf-atcoder-tagger/prediction-log/predictions.jsonl'):null);
    return isStudyEngine(progressionVersion)&&path&&existsSync(path)?withPredictionTags(catalog,readFileSync(path,'utf8').split(/\r?\n/).filter(Boolean).map(JSON.parse),{asOf:ledger.cutoff}):catalog;
  };
  async function view(learnerId,clock=new Date()) {
    const at=timestamp(clock.toISOString()),date=seoulDate(clock),ledger=await readLedger(db,learnerId,{cutoff:at});
    let catalog;
    try{catalog=await load(ledger);}catch(error){if(error.message.startsWith('no active catalog'))return {available:false,reason:error.message};throw error;}
    const preferences=await getPreferences(db,learnerId);
    const companyLayer=progressionVersion==='baseline-b'&&companyProvider?await companyProvider(catalog):null;
    const scope=progressionVersion==='baseline-b'?companyScope(companyLayer,preferences.mastery?.company_focus):null;
    const prior=(await db.prepare('SELECT kind,local_date,payload FROM recommendation_snapshots WHERE learner_id=? ORDER BY local_date,kind').bind(learnerId).all()).results;
    // Mock contests are not plans (no slots); they only add exposures for new daily plans (specs/mock-contest R6.4).
    const rows=prior.map(r=>({...r,raw:JSON.parse(r.payload)})),isMock=r=>isMockSnapshotKind(r.kind) || isMockSnapshotKind(r.raw.original_kind);
    // Restored backups wrap them as inert archives: shown as history, never used as exposures (like archived plans).
    const mockContests=rows.filter(isMock).map(r=>isMockSnapshotKind(r.kind)?{...r.raw,archived:false}:{...r.raw.original_payload,local_date:r.local_date,archived:true});
    const historyPlans=rows.filter(r=>!isMock(r)).map(r=>{const raw=r.raw,archived=raw.archive_type==='recommendation_snapshot',p=archived?raw.original_payload:raw;return {...p,snapshot_id:p.snapshot_id ?? `${archived?raw.original_kind:r.kind}-${r.local_date}`,local_date:r.local_date,archived};});
    const plans=historyPlans.filter(p=>!p.archived);
    // A plan made again on the same day keeps the pick not yet tried: only one tried today gives way to the next.
    const triedToday=new Set(ledger.attempts.filter(a=>seoulDate(new Date(a.occurred_at))===date).map(a=>canonicalKey(catalog,a.problem_key)));
    const shown=isStudyEngine(progressionVersion)?plans.map(p=>(p.date??p.local_date)!==date?p
      :{...p,slots:(p.slots??[]).filter(s=>[s.problem_key,s.similar?.problem_key].some(k=>k&&triedToday.has(canonicalKey(catalog,k))))}):plans;
    // What only the screen uses stays out of the key, or pressing 안 푼 새 문제 비우기 or saving a time limit would make another
    // plan for today.
    const {backlog_reset_on,platform_accounts,time_limits,...planning}=preferences;
    ledger.rating_observations=ratingsOfAccounts(ledger.rating_observations,platform_accounts);
    // Fetched Baekjoon problems (R38 and its 2026-12-18 supplement): the plan changes when they change its picks,
    // not on every fetch.
    const boj=bojCache&&isStudyEngine(progressionVersion)?await bojCache():null;
    const picksOf=reserved=>planBojDaily({date,ledger,catalog,preferences,priorPlans:plans,cache:boj,reserved,lanePolicy:lanePolicyOf(progressionVersion)}).rows.map(r=>[r.problem_key,r.benefit_proxy]);
    // Everything the new problems rest on. A plan of today made from the same keeps them when only the review settings
    // changed (R49): saving how many reviews a day never swaps the problem the learner is about to solve.
    const {review:reviewSettings,...newProblemSettings}=planning;
    // A problem passed over (R54) makes another plan at once. Without one the plan keeps the id it had before.
    const passed=isStudyEngine(progressionVersion)?passedOver(ledger,date,catalog,preferences):[],skipped=passed.length?{skipped:passed}:{};
    const inputsKey=progressionVersion==='engine-4'?digest({...skipped,catalog:catalog.version,attempts:ledger.attempts,ratings:ledger.rating_observations,
      preferences:newProblemSettings,boj:boj?picksOf([]):null,implementation:ENGINE1_POLICY_CODE_HASH,config:canonicalConfigHash(progressionConfig)}):null;
    const keep=inputsKey?plans.find(p=>(p.date??p.local_date)===date&&p.inputs_key===inputsKey)??null:null;
    const reviews=isStudyEngine(progressionVersion)
      ?studyReviews({date,ledger,catalog,preferences,priorPlans:plans,boj,policy:progressionVersion,config:progressionConfig,keep}):null;
    const bojPicks=boj?[picksOf(reservedBy(reviews)),reservedBy(reviews)]:null;
    const key='journal-'+digest({...skipped,...(bojPicks?{boj:bojPicks}:{}),...(scope?{scope:{company_id:scope.company_id,window:scope.window,layer_sha256:scope.layer_sha256}}:{}),date,version:JOURNAL_VERSION,catalog:catalog.version,attempts:ledger.attempts,ratings:ledger.rating_observations,preferences:planning,interview,patternConfig,implementation:progressionVersion==='baseline-a'?POLICY_CODE_HASH:isStudyEngine(progressionVersion)?ENGINE1_POLICY_CODE_HASH:BASELINE_B_POLICY_CODE_HASH,...(progressionVersion==='baseline-b'||isStudyEngine(progressionVersion)?{progressionVersion,config_hash:canonicalConfigHash(progressionConfig)}:{})}).slice(0,40);
    let plan=await getSnapshot(db,learnerId,key,date);
    if(!plan){plan=journalPlan({date,now:at,ledger,catalog,preferences,learnerId,scope,boj,keep,progressionVersion,progressionConfig,priorPlans:[...shown,...mockExposurePlans(mockContests.filter(m=>!m.archived))]});plan.snapshot_id=key;if(inputsKey)plan.inputs_key=inputsKey;plan=await saveSnapshot(db,learnerId,key,date,plan);}
    const all=[...historyPlans.filter(p=>p.archived || p.snapshot_id!==key),plan];
    const queue=reviews??(progressionVersion==='baseline-b'?v2ReviewQueue(ledger,catalog,date,progressionConfig):reviewQueue(problemStates(ledger.attempts,catalog),catalog,date));
    const entries=[];
    for(const a of ledger.attempts){
      const pk=canonicalKey(catalog,a.problem_key),p=isStudyEngine(progressionVersion)?studyProblem({...a,problem_key:pk},catalog):catalog.problems.get(pk);
      const q=queue.find(r=>r.problem_key===pk);
      entries.push({id:a.id,type:'attempt',occurred_at:a.occurred_at,recorded_at:a.recorded_at,...(a.study?{completed_on:a.study.completed_on,record_date:a.study.record_date,completion_date_source:a.study.completed_on?'user':'unknown',review_needed:a.study.review_needed}:{}),problem_key:pk,title:problemLabel(pk,p,boj).title,platform:p?.platform ?? pk.split(':')[0],difficulty:level(p),pattern:[...trustedConcepts(p)].join(', '),
        activity_type:a.activity_type ?? null,transfer_from:a.transfer_from ?? null,evidence_kind:a.activity_type==='review'?'known_problem_review':a.activity_type==='transfer'?'transfer_claim':'practice',outcome:a.outcome,display_outcome:a.outcome==='independent'&&a.hints===false?'O':a.outcome==='reported_completion'?'?':'X',hints:a.hints,self_minutes:a.self_minutes,...(a.self_seconds!=null?{self_seconds:a.self_seconds}:{}),time_basis:a.self_minutes===null&&a.self_seconds==null?'not_recorded':'self_reported',priority:['failed','assisted'].includes(a.outcome)?'priority':'normal',evidence_source:a.evidence_source,...(a.submissions!=null?{platform_submissions:{count:a.submissions,failed_before_accept:a.failed_before_accept,accepted_at:a.accepted_at}}:{})});
    }
    // Corrections remove evidence from active replay, not from the chronological audit trail.
    const activeIds=new Set(ledger.attempts.map(a=>a.id));
    for(const [table,idField] of [['events','event_id'],['git_observations','entry_id']]){
      const raw=(await db.prepare(`SELECT canonical FROM ${table} WHERE learner_id=? AND sequence<=? ORDER BY sequence`).bind(learnerId,ledger.high_water[table] ?? 0).all()).results.map(r=>JSON.parse(r.canonical));
      for(const r of raw){
        if((table==='events'&&r.kind!=='attempt')||activeIds.has(r[idField])||r.occurred_at>at||r.recorded_at>at)continue;
        const p=catalog.problems.get(canonicalKey(catalog,r.payload.problem_key));
        entries.push({id:r[idField],type:'attempt',occurred_at:r.occurred_at,recorded_at:r.recorded_at,problem_key:r.payload.problem_key,title:problemLabel(r.payload.problem_key,p,boj).title,platform:p?.platform ?? r.payload.problem_key.split(':')[0],difficulty:level(p),pattern:[...trustedConcepts(p)].join(', '),activity_type:r.payload.activity_type ?? null,transfer_from:r.payload.transfer_from ?? null,...solvedView(r.payload.outcome,r.payload.hints),display_outcome:SOLVED_OUTCOMES.has(r.payload.outcome)?'O':'X',self_minutes:r.payload.self_minutes ?? null,...(r.payload.self_seconds!=null?{self_seconds:r.payload.self_seconds}:{}),priority:['failed','assisted'].includes(r.payload.outcome)?'priority':'normal',status:'superseded',reason:'Historical record corrected by an append-only successor; excluded from active mastery evidence.',superseded_by:raw.find(x=>x.supersedes===r[idField])?.[idField] ?? null});
      }
    }
    for(const p of all.filter(x=>x.snapshot_id))for(const [i,s] of p.slots.entries())entries.push({...s,id:(p.archived?'archive-':'')+p.snapshot_id+'-'+i,type:'recommendation',archived:Boolean(p.archived),occurred_at:p.prepared_at ?? p.event_cutoff ?? null,local_date:p.date ?? p.local_date,snapshot_id:p.snapshot_id,priority:s.review_priority ?? 'normal',pattern:(s.concepts ?? []).join(', ')});
    // Reproducible mastery changes are derived at evidence prefixes, not an editable second ledger.
    if(progressionVersion==='baseline-b')entries.push(...v2Transitions({ledger,catalog,preferences,learnerId,config:progressionConfig}));
    else if(progressionVersion==='baseline-a') {
    const initial=planProgression({date,catalog,ledger:{...ledger,attempts:[]},config:{...patternConfig,...interview,version:patternConfig.version},evidenceOnly:true});
    let previous=new Map(stageRows(initial).map(s=>[s.pattern,canonicalJson({stage:s.stage,status:s.status})]));
    for(let i=0;i<ledger.attempts.length;i++){
      const a=ledger.attempts[i],result=planProgression({date:seoulDate(new Date(a.occurred_at)),catalog,ledger:{...ledger,attempts:ledger.attempts.slice(0,i+1)},config:{...patternConfig,...interview,version:patternConfig.version},evidenceOnly:true});
      for(const state of stageRows(result)){
        const pattern=state.pattern ?? state.concept ?? state.id,signature=canonicalJson({stage:state.stage,status:state.status});
        if(previous.get(pattern)!==signature){entries.push({id:`mastery-${a.id}-${pattern}`,type:'mastery_change',occurred_at:a.occurred_at,pattern,stage:state.stage,status:state.status,reason:state.reason ?? 'Evidence-derived curriculum state changed.'});previous.set(pattern,signature);}
      }
    }
    }
    const intervals=timerState(ledger.events,at);
    for(const e of entries.filter(e=>e.type==='attempt')){
      const spans=intervals.filter(t=>t.problem_key===e.problem_key&&t.status==='confirmed'&&seoulDate(new Date(t.confirmed_end))===seoulDate(new Date(e.occurred_at)));
      e.confirmed_seconds=spans.length?spans.reduce((n,t)=>n+t.confirmed_seconds,0):null;
      if(e.confirmed_seconds!==null)e.time_basis='confirmed_intervals_same_day_not_attributed_to_attempt';
    }
    const byDate=new Map();
    for(const e of entries){const d=e.occurred_at?seoulDate(new Date(e.occurred_at)):e.local_date;if(!byDate.has(d))byDate.set(d,[]);byDate.get(d).push(e);}
    const patterns=stageRows(plan.progression);
    return {available:true,date,mock_contests:mockContests,focus:plan.focus_override ?? {pattern:plan.progression.next?.concept ?? plan.progression.focus?.pattern ?? plan.progression.focus ?? patterns.find(p=>p.candidate)?.pattern ?? null,stage:plan.progression.next?.stage ?? plan.progression.next?.action ?? plan.progression.stage ?? patterns.find(p=>p.candidate)?.stage ?? null,status:plan.progression.next?.status ?? plan.progression.status ?? null,reason:plan.slots.find(s=>s.kind!=='review')?.reason ?? plan.notes.at(-1)},
      plan,days:[...byDate].sort((a,b)=>b[0].localeCompare(a[0])).map(([date,entries])=>({date,entries:entries.sort((a,b)=>(b.occurred_at ?? '').localeCompare(a.occurred_at ?? '')||a.id.localeCompare(b.id))})),
      review_selections:(preferences.review_targets ?? []).map(t=>{const p=catalog.problems.get(t.problem_key);return {...t,...problemLabel(t.problem_key,p,boj),platform:p?.platform ?? t.problem_key.split(':')[0],difficulty:level(p)};}),
      skipped:skips(ledger),
      reviews:{priority:queue.filter(r=>r.review_priority==='priority'),normal:queue.filter(r=>r.review_priority!=='priority')},patterns,
      // Only the engine that follows the review settings says what it applied: the settings card needs it.
      ...(progressionVersion==='engine-4'?{review_load:reviewLoad(reviews,preferences)}:{}),
      weekly:buildWeeklyReport({ledger,catalog,plans:all.filter(p=>!p.archived),weekStart:weekInfo(date).weekStart,preferences}),upcoming:queue.filter(r=>!r.due).map(r=>({...r,date:r.due_from??r.due_date,kind:'review',reason:r.due_from?r.reason:`Scheduled ${r.review_priority} review; stage ${r.review_stage}.`})),
      limitations:['Outcomes are user reported, not judge-verified.','AI-reviewed concepts are not verified algorithm equivalence.','Policy tests do not establish educational effectiveness.']};
  }
  async function attempt(learnerId,input,clock=new Date()){
    const allowed=['event_id','problem_key','outcome','hints','activity_type','transfer_from','self_minutes','self_seconds','occurred_at','supersedes'];
    if(!input||Object.keys(input).some(k=>!allowed.includes(k)))throw new Error('invalid journal attempt');
    const ledger=await readLedger(db,learnerId),catalog=await load(ledger);
    const key=canonicalKey(catalog,input.problem_key);if(!catalog.problems.has(key))throw new Error('invalid journal problem');
    const existing=await db.prepare('SELECT canonical FROM events WHERE learner_id=? AND event_id=?').bind(learnerId,input.event_id).first();
    const old=existing?JSON.parse(existing.canonical):null;
    const now=old?.recorded_at ?? timestamp(clock.toISOString()),payload={problem_key:key,outcome:input.outcome,hints:input.hints,activity_type:input.activity_type ?? 'practice'};
    if(payload.activity_type==='transfer')payload.transfer_from=canonicalKey(catalog,input.transfer_from);
    if('self_minutes'in input)payload.self_minutes=input.self_minutes;
    if('self_seconds'in input)payload.self_seconds=input.self_seconds;
    const added=await appendEvents(db,learnerId,[{schema_version:1,event_id:input.event_id,learner_id:learnerId,kind:'attempt',source:'manual',occurred_at:input.occurred_at ?? old?.occurred_at ?? now,recorded_at:now,payload,supersedes:input.supersedes ?? null}]);
    return {added,journal:await view(learnerId,clock)};
  }
  return {view,attempt};
}
