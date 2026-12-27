/** Read-only presentation of frozen slots. No policy replay or prose-derived facts. */
import {FACTOR_COLORS} from './colors.ts';
export type Data = Record<string, unknown>;
export type Factor = { id: string; label: string; description: string; raw: number;
  coefficient: number; value: number; color: string; pointer: string };
export type EvidenceNode = { id: string; label: string; value: string; pointer: string };
export type Item = { key: string; raw: Data; problemKey: string; title: string;
  platform: string; difficulty: string; activity: string; review: boolean;
  reason: string; summary: string; dueDate: string | null; date: string | null;
  snapshotId: string | null; factors: Factor[]; evidence: EvidenceNode[];
  score: number | null; scoreState: 'available' | 'missing' | 'invalid';
  policy: string | null; cutoff: string | null; config: string | null;
  /** Exceptions the plan made for this pick, in words. */
  conditions: string[]; url: string | null;
  /** Factors on which the pick leads the candidates ranked below it (engine-1); empty when the slot does not say. */
  leading: Factor[] };

export const record = (value: unknown): Data => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Data : {};

/** Flows conserve validated contribution totals, never coefficient magnitudes. */
export function contributionFlow(item: Item) {
  if(item.review||item.scoreState!=='available'||item.score===null||item.score<=0)return null;
  if(item.factors.some(f=>!Number.isFinite(f.value)||f.value<0))return null;
  const factors=item.factors.filter(f=>f.value>0),sum=factors.reduce((n,f)=>n+f.value,0);
  if(Math.abs(sum-item.score)>1e-9*Math.max(1,item.score))return null;
  return {nodes:[...factors.map(f=>({id:f.id})),{id:'selected-problem'}],
    links:factors.map(f=>({source:f.id,target:'selected-problem',value:f.value,factor:f}))};
}

export function sourceRecords(item: Item, values: unknown[] = []) {
  const refs: {id:string;field:string;label:string;factor:string;problem:boolean}[]=[];
  const follow=record(item.raw.follow_up),components=record(item.raw.components);
  if(typeof components.source_key==='string'&&components.source_key)refs.push({id:components.source_key,field:'/components/source_key',label:'저장된 기반 문제',factor:'',problem:true});
  if(typeof follow.failed_observation_id==='string'&&follow.failed_observation_id)refs.push({id:follow.failed_observation_id,field:'/follow_up/failed_observation_id',label:'보완 연습 판단에 참조한 기록',factor:'F',problem:false});
  if(item.review&&typeof item.raw.last_observation_id==='string'&&item.raw.last_observation_id)refs.push({id:item.raw.last_observation_id,field:'/last_observation_id',label:'복습 일정의 기준 기록',factor:'',problem:false});
  const records=values.map(record).filter(r=>r.layer==='actual'||r.type==='attempt');
  return refs.map(ref=>{
    // A problem reference identifies a problem, not one inferred historical attempt.
    const matches=records.filter(r=>ref.problem?r.problem_key===ref.id:r.id===ref.id);
    const exact=ref.problem?null:matches.length===1?matches[0]:null;
    const metadata=ref.problem?matches[0]:exact;
    return {...ref,entry:exact,title:typeof metadata?.title==='string'?metadata.title:ref.id,
      problemKey:ref.problem?ref.id:typeof exact?.problem_key==='string'?exact.problem_key:null,
      url:problemUrl(metadata?.url),date:typeof exact?.date==='string'?exact.date:null};
  });
}
// Snapshots saved before the public release name the engine progression-v3.
const isEnginePolicy = (policy: unknown) => policy === 'aldy-engine-1' || policy === 'aldy-engine-3' || policy === 'aldy-engine-4' || policy === 'progression-v3';
/** The Baekjoon lane (R38, R52), with other sites for a coding test (R55): the next step or type, level and solver count; no probability. */
const isLanePolicy = (policy: unknown) => ['boj-lane-v5', 'boj-lane-v4', 'boj-lane-v3'].includes(String(policy));
const laneTerms = [
  ['S', 'step', '학습 순서', '다음에 배울 단계나 시험 전에 풀어 둘 유형의 문제인지 나타내요.', FACTOR_COLORS.S],
  ['L', 'level', '레벨 맞음', '지금 내 추정 레벨에 얼마나 가까운 문제인지 나타내요.', FACTOR_COLORS.L],
  ['P', 'solvers', '많이 푼 문제', 'solved.ac에서 많은 사람이 푼 문제일수록 커져요.', FACTOR_COLORS.P],
] as const;
const isEstimatePolicy = (policy: unknown) => policy === 'progression-v2' || isEnginePolicy(policy);
const text = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value : null;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const date = (value: unknown): string | null => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
export function problemUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && ['leetcode.com', 'codeforces.com', 'atcoder.jp', 'www.acmicpc.net'].includes(u.hostname)
      && !u.username && !u.password && !u.port && !u.search && !u.hash && u.pathname !== '/' ? u.href : null;
  } catch { return null; }
}

const terms = [
  ['D', 'challenge_fit', '난이도 적합도', '예상 해결 가능성이 정책 목표에 얼마나 맞는지 나타내는 기준이에요.', FACTOR_COLORS.D],
  ['I', 'information', '정보량 기준', '추정의 불확실성을 다루는 정책 기준이에요.', FACTOR_COLORS.I],
  ['C', 'coverage', '새로운 태그 조합', '기존 기록에서 처음 보는 태그 조합인지 확인하는 기준이에요.', FACTOR_COLORS.C],
  ['F', 'follow_up', '보완 연습', '해당 개념에 대해 보완 연습 기간이 열려 있는지 나타내요.', FACTOR_COLORS.F],
  ['K', 'continuity', '학습 연속성', '최근 다룬 개념과 현재 단계의 연결을 반영하는 정책 기준이에요.', FACTOR_COLORS.K],
] as const;

export function decodeItem(value: unknown, planValue: unknown = {}, index = -1,collection='/slots'): Item | null {
  const raw = record(value), plan = record(planValue), problemKey = text(raw.problem_key);
  if (!problemKey) return null;
  const review = raw.kind === 'review', components = record(raw.components), weights = record(raw.weights);
  const factors: Factor[] = [], evidence: EvidenceNode[] = [];
  let scoreState: Item['scoreState'] = 'missing', score: number | null = null;
  const pointer = index >= 0 ? `${collection}/${index}` : '';
  if (isEstimatePolicy(raw.policy)) {
    const company = text(record(raw.scope).kind) === 'company';
    // engine-1 adds G (goal) only when the learner set a target rating and date.
    const goal = isEnginePolicy(raw.policy) && 'G' in components;
    const expected = [...terms.map(t => t[0]), ...(company ? ['company_share'] : []), ...(goal ? ['G'] : [])];
    const known = Object.keys(components).length === expected.length && expected.every(k => finite(components[k]));
    const validWeights = terms.every(t => finite(weights[t[1]]) && (weights[t[1]] as number) >= 0)
      && (!company || finite(weights.company_share) && (weights.company_share as number) >= 0)
      && (!goal || finite(weights.goal) && (weights.goal as number) >= 0);
    if (known && validWeights && finite(raw.benefit_proxy)) {
      for (const [id, weight, label, description, color] of terms) {
        const studyLabels: Record<string, [string,string]> = {
          C:['학습 필요성','명시 태그·난이도·실제 기록 시간·누적 성공 이력에서 추정한 학습 필요성이에요.'],
          F:['명시적 복습 필요','사용자가 표시한 복습 필요성을 반영해요.'],
          K:['기록과의 개념 연결','기존 성공 기록과 추천 후보가 공유하는 개념을 반영해요.'],
        };
        const wording = isEnginePolicy(raw.policy) ? studyLabels[id] : null;
        factors.push({id, label:wording?.[0] ?? label, description:wording?.[1] ?? description, raw: components[id] as number,
          coefficient: weights[weight] as number, value: (components[id] as number) * (weights[weight] as number),
          color, pointer: pointer ? `${pointer}/components/${id}` : ''});
      }
      if (company) factors.push({id: 'company_share', label: '회사 목록의 개념 분포',
        description: '해당 회사 목록 안의 상대적인 개념 분포예요.',
        raw: components.company_share as number, coefficient: weights.company_share as number,
        value: (components.company_share as number) * (weights.company_share as number), color: '#525252',
        pointer: pointer ? `${pointer}/components/company_share` : ''});
      if (goal) factors.push({id: 'G', label: '목표 대회 대비 부족 개념',
        description: '목표 레이팅 근처 대회에 자주 나오는 개념 중 지금 실력이 목표 난이도에 못 미치는 정도예요.',
        raw: components.G as number, coefficient: weights.goal as number,
        value: (components.G as number) * (weights.goal as number), color: FACTOR_COLORS.G,
        pointer: pointer ? `${pointer}/components/G` : ''});
      const sum = factors.reduce((n, f) => n + f.value, 0);
      if (factors.every(f => Number.isFinite(f.value) && f.value >= 0)
        && Math.abs(sum - raw.benefit_proxy) <= 1e-9 * Math.max(1, Math.abs(raw.benefit_proxy))) {
        scoreState = 'available'; score = raw.benefit_proxy;
      } else scoreState = 'invalid';
    } else if ('benefit_proxy' in raw || 'components' in raw || 'weights' in raw) scoreState = 'invalid';
  }
  if (isLanePolicy(raw.policy)) {
    // A pick from Codeforces or AtCoder (R55) has no number of solvers.
    const used = laneTerms.filter(([id]) => id !== 'P' || raw.platform === 'baekjoon' || id in components);
    const valid = used.every(([id, w]) => finite(components[id]) && finite(weights[w]) && (weights[w] as number) >= 0);
    if (valid && finite(raw.benefit_proxy)) {
      for (const [id, weight, label, description, color] of used) factors.push({id, label, description, raw: components[id] as number,
        coefficient: weights[weight] as number, value: (components[id] as number) * (weights[weight] as number), color,
        pointer: pointer ? `${pointer}/components/${id}` : ''});
      const sum = factors.reduce((n, f) => n + f.value, 0);
      if (Math.abs(sum - raw.benefit_proxy) <= 1e-9 * Math.max(1, Math.abs(raw.benefit_proxy))) { scoreState = 'available'; score = raw.benefit_proxy; }
      else scoreState = 'invalid';
    } else scoreState = 'invalid';
  }
  const dueDate = date(raw.due_date), snapshotId = text(raw.snapshot_id) ?? text(plan.snapshot_id);
  if (review && dueDate && pointer) evidence.push({id: 'due', label: '복습 기한', value: dueDate, pointer: `${pointer}/due_date`});
  if (review && pointer && ['priority', 'normal'].includes(String(raw.review_priority))) evidence.push({id: 'priority', label: '복습 순서',
    value: raw.review_priority === 'priority' ? '우선 복습' : '일반 복습', pointer: `${pointer}/review_priority`});
  const strong = scoreState === 'available' ? [...factors].filter(f => f.value > 0).sort((a, b) => b.value - a.value).slice(0, 2) : [];
  const summary = review && raw.selection_source === 'manual'
    ? '직접 복습 대상으로 지정한 문제예요.'
    : review && dueDate
    ? `저장된 복습 기한은 ${dueDate}입니다. 복습 일정에 따라 포함된 문제예요.`
    : Array.isArray(raw.reason_factors) && raw.reason_factors.length && scoreState === 'available'
      ? '다른 후보보다 앞선 기준: ' + raw.reason_factors.map(id => factors.find(f => f.id === id)?.label).filter(Boolean).join(' · ')
    : Array.isArray(raw.reason_factors) && scoreState === 'available' && !review
      ? '점수가 같은 후보가 있어 문제 번호 순서로 골랐어요.'
    : strong.length ? strong.map(f => f.label).join(' · ') + ' 기준이 선정 점수에 반영됐어요.'
      : review ? '복습 대상으로 포함된 문제예요.' : '저장된 학습 계획에 포함된 문제예요.';
  const platform = text(raw.platform) ?? problemKey.split(':')[0];
  const difficulty = raw.difficulty ?? raw.level ?? raw.rating;
  const level = platform === 'leetcode' ? ({'1': 'Easy', '2': 'Medium', '3': 'Hard'}[String(difficulty)] ?? difficulty) : difficulty;
  const stages: Record<string, string> = {review: '복습', step_up: '난이도 확장', step_down: '기초 점검',
    consolidate: '개념 다지기', transfer: '다른 플랫폼 응용', stretch: '도전 연습', practice: '개념 연습', remediation: '보완 연습'};
  const conditions: string[] = [], readiness = record(raw.readiness);
  if (readiness.waiver === 'candidate_coverage_deadlock') conditions.push('후보를 넓히려고 선수 조건 예외를 적용했어요.');
  if (Array.isArray(readiness.prerequisites) && readiness.prerequisites.some(p => record(p).state === 'bypassed')) conditions.push('목표 개념 설정에 따라 선수 조건을 건너뛰었어요.');
  return {key: `${snapshotId ?? ''}|${problemKey}|${text(raw.concept) ?? ''}|${text(raw.action) ?? ''}`, raw, problemKey,
    title: text(raw.title) ?? problemKey, platform, difficulty: typeof level === 'number' || typeof level === 'string' ? String(level) : '난이도 미기록',
    activity: stages[String(raw.action ?? raw.kind)] ?? '연습', review, reason: text(raw.reason) ?? '', summary, dueDate,
    date: date(raw.date) ?? date(plan.date), snapshotId, factors: scoreState === 'available' ? factors : [], evidence,
    score, scoreState, policy: text(raw.policy) ?? text(plan.policy_bundle), cutoff: text(plan.event_cutoff),
    config: text(raw.config_sha256) ?? text(plan.progression_config_sha256), conditions,
    url: problemUrl(raw.url),
    leading: scoreState === 'available' && Array.isArray(raw.reason_factors)
      ? raw.reason_factors.map(id => factors.find(f => f.id === id)).filter((f): f is Factor => Boolean(f)) : []};
}
