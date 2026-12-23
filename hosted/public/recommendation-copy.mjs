/** Shared deterministic Korean wording; no AI calls, ranking or state changes. */
/** A review of study-review-v1 (R47): one line for a list, why it comes now, what ends this step, and the value the
 * sentences name (short: the one of the list). The caller translates the sentence and fills {value1}. null for any other slot. */
export function reviewCopy(slot){
  if(slot?.review_policy!=='study-review-v1')return null;
  const failed=slot.review_cause==='failed';
  if(slot.review_step==='same')return {value:slot.stuck_on,short:String(slot.stuck_on).slice(5),
    line:failed?'{value1}에 못 푼 문제':'{value1}에 도움 받은 문제',
    reason:failed?'{value1}에 혼자 풀지 못했어요. 이번에는 혼자 풀어 보세요.':'{value1}에 도움을 받아 풀었어요. 이번에는 혼자 풀어 보세요.',next:'풀고 나서 "혼자 풀었어요"를 고르면 다음 단계로 넘어가요.'};
  const next='풀고 나서 "혼자 풀었어요"를 고르면 복습이 끝나요.';
  return slot.problem_key===slot.review_of?{value:slot.stuck_on,short:'',line:'며칠 뒤 한 번 더 확인',reason:'며칠 뒤에도 혼자 풀 수 있는지 한 번 더 확인해요.',next}
    :{value:slot.review_of_title,short:slot.review_of_title,line:'‘{value1}’ 문제와 비슷한 문제',reason:'‘{value1}’ 문제를 혼자 다시 풀었어요. 비슷한 문제로 한 번 더 확인해요.',next};
}
export function koreanReason(slot){
  const review=reviewCopy(slot);if(review)return review.reason.replace('{value1}',review.value);
  if(slot.semantic_only)return '제목의 의미가 비슷한 미풀이 후보예요.';
  if(slot.kind==='review')return slot.review_priority==='priority'
    ? '미해결 기록이 있어 우선 복습으로 골랐어요. 다시 풀어서 해결해 보세요.'
    : '복습 일정에 따라 다시 풀어볼 문제예요. 이전 풀이를 덮고 해결해 보세요.';
  if(slot.kind==='remediation')return '최근 풀이 기록을 반영해 보완 연습으로 골랐어요. 이번 시도의 결과를 기록하면 다음 학습 순서에 반영돼요.';
  if(slot.kind==='transfer')return '현재 학습 단계에서 다른 문제에 개념을 적용해 보는 연습으로 골랐어요.';
  return '현재 풀이 기록과 학습 단계에 따라 다음 연습 문제로 골랐어요. 해결 여부를 기록하면 다음 추천에 반영돼요.';
}

export function learningStageLabel(slot){return ({step_up:'난이도 높이기',step_down:'기초 점검',consolidate:'개념 다지기',transfer:'전이 연습',retain:'유지 복습',retention:'지연 복습',practice:'연습',review:'복습',stretch:'도전 연습',remediation:'보완 연습'})[slot.stage||slot.action||slot.kind]??'단계 미기록';}
