import {decodeItem, record, sourceRecords, type Item} from './model.ts';

export type ExplanationState = {calculationOpen: boolean; graphOpen: boolean};
export const createExplanationState = (): ExplanationState => ({calculationOpen: false, graphOpen: false});
type Options = {root: HTMLElement; item: unknown; plan?: unknown; index?: number;
  state: ExplanationState; translate: (s: string) => string;
  records?: unknown[]; onSource?: (entry: unknown) => void;collection?:string};

/** Add evidence to an existing selected-problem inspector, without owning its dashboard. */
export function renderRecommendationExplanation(options: Options): {mount: () => void; dispose: () => void; showVisualizations:()=>void} {
  const {root, state, translate: t} = options;
  let active = true, disposeGraph = () => {}, disposeChart = () => {};
  const item: Item | null = decodeItem(options.item, record(options.plan), options.index ?? -1,options.collection);
  const empty = {mount() {}, dispose() {},showVisualizations(){}};
  if (!item) return empty;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', value?: string, raw = false): HTMLElementTagNameMap[K] => {
    const n = document.createElement(tag); n.className = cls;
    if (value !== undefined) n.textContent = raw ? value : t(value);
    return n;
  };
  const button = (label: string, action: () => void, cls = 'rec-text-button') => {
    const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', () => {b.focus({preventScroll: true}); action();}); return b;
  };
  const why = el('section', 'rec-explanation'); root.append(why);
  const whyBody = el('div', 'rec-why-body'); why.append(whyBody);
  const strong = [...item.factors].filter(f => f.value > 0).sort((a, b) => b.value - a.value).slice(0, 2);
  const summary = item.review && item.dueDate && item.raw.selection_source !== 'manual'
    ? t('저장된 복습 기한')+' · '+item.dueDate+'. '+t('복습 일정에 따라 포함된 문제예요.')
    : !item.review && item.leading.length ? t('다른 후보보다 앞선 기준')+' · '+item.leading.map(f=>t(f.label)).join(' · ')
    : !item.review && item.scoreState === 'available' && Array.isArray(item.raw.reason_factors) ? t(item.summary)
    : !item.review && strong.length ? t('선정 점수에 반영된 기준')+' · '+strong.map(f=>t(f.label)).join(' · ') : t(item.summary);
  whyBody.append(el('h2', 'rec-section-title', item.review ? '복습 이유' : '추천 이유'),el('p','recommendation-summary',summary,true));
  const sources=sourceRecords(item,options.records);
  const sourceSection=el('section','rec-source-records');sourceSection.append(el('h3','','기반 문제 · 풀이 기록'));
  for(const source of sources){
    const row=el('div','rec-source-record');row.dataset.sourceField=source.field;
    const color=item.factors.find(f=>f.id===source.factor)?.color;if(color)row.style.borderLeftColor=color;
    row.append(el('p','rec-secondary',source.label));
    if(source.entry&&options.onSource)row.append(button(source.title+ (source.date?' · '+source.date:''),()=>options.onSource!(source.entry),'rec-text-button rec-source-open'));
    else {row.append(el('p','',source.title,true));if(source.url){const link=el('a','rec-text-button','문제 열기 ↗');link.href=source.url;link.target='_blank';link.rel='noopener noreferrer';row.append(link);}else if(!source.problemKey)row.append(el('p','rec-secondary','기록 ID는 저장돼 있어요. 원본 기록은 다른 화면에서 확인해 주세요.'));}
    const trace=el('details','rec-source-trace');trace.append(el('summary','','기록 연결 정보'),el('p','rec-source-pointer',source.field+' · '+source.id,true));row.append(trace);sourceSection.append(row);
  }
  if(sources.length)whyBody.append(sourceSection);
  const relations=el('details','rec-relations');relations.open=state.graphOpen;
  relations.append(el('summary','','근거 관계 보기'));
  const graphHost = el('div', 'rec-graph-host');
  const factorList = el('ul', 'rec-factor-list');
  if (strong.length) for (const factor of strong) {
    const row = el('li'); row.append(el('strong', '', factor.label), el('p', '', factor.description)); factorList.append(row);
  } else if (item.review && item.dueDate) {
    const row = el('li'); row.append(el('strong', '', '복습 기한'), el('p', '', item.dueDate, true)); factorList.append(row);
  } else if(item.scoreState==='available'&&item.score===0)factorList.append(el('li','','저장된 기여도가 모두 0이에요. 계산 내역에서 기준값과 가중치를 확인할 수 있어요.'));
  else factorList.append(el('li', '', '원래 선정 문구를 확인할 수 있어요.'));
  if(item.scoreState==='available'&&item.score!==null&&item.score>0){const descriptions=el('details','rec-factor-descriptions');descriptions.append(el('summary','','기준 설명'),factorList);relations.append(graphHost,descriptions);}else relations.append(factorList,graphHost);
  whyBody.append(relations);
  if (!item.evidence.length && !item.factors.some(f => f.pointer)) relations.append(el('p', 'rec-secondary', '연결 그래프는 원본 항목 위치가 저장된 추천에서 볼 수 있어요.'));
  const notes = el('div', 'rec-explanation-notes');
  for (const note of item.conditions) notes.append(el('p', '', note));
  let graphRequested = false;
  function loadGraph() {
    if (graphRequested || !active) return; graphRequested = true;
    import('./graph.ts').then(module => {
      if (!active || !graphHost.isConnected) return;
      disposeGraph = module.renderEvidenceGraph(graphHost, item!, t);
      if (state.calculationOpen) {disposeChart();disposeChart = module.renderContributionChart(chartHost, item!, t);}
    }).catch(() => {if (active && graphHost.isConnected) graphHost.append(el('p', 'rec-secondary', '시각화 불러오기가 실패했어요. 위의 텍스트와 아래 계산 내역에서 근거를 확인할 수 있어요.'));});
  }
  relations.addEventListener('toggle',()=>{if(!active||!relations.isConnected)return;state.graphOpen=relations.open;if(relations.open)loadGraph();});
  const calculation = el('details', 'rec-calculation'); calculation.open = state.calculationOpen;
  calculation.append(el('summary', '', '선정 과정 · 계산 내역'));
  const calculationBody = el('div', 'rec-calculation-body'), chartHost = el('div', 'rec-chart-host');
  calculationBody.append(chartHost,notes);
  if (item.scoreState === 'available') {
    calculationBody.append(el('p', 'rec-secondary', '각 기준값에 가중치를 곱한 값을 합산해요. 후보 제외, 선수 조건, 동점 처리도 별도로 적용돼요.'));
    const table = el('table', 'rec-factor-table'); table.append(el('caption', 'sr-only', '저장된 선정 점수 계산'));
    const head = el('thead'), headerRow = el('tr'); for (const label of ['기준', '기준값', '가중치', '기여도']) headerRow.append(el('th', '', label)); head.append(headerRow);
    const body = el('tbody'); for (const f of item.factors) {const row = el('tr'); row.append(el('th', '', f.label), el('td', '', f.raw.toFixed(3), true), el('td', '', f.coefficient.toFixed(3), true), el('td', '', f.value.toFixed(3), true)); body.append(row);}
    const foot = el('tfoot'), total = el('tr'); total.append(el('th', '', '합계')); const amount = el('td', '', item.score!.toFixed(3), true); amount.colSpan = 3; total.append(amount); foot.append(total);
    table.append(head, body, foot); calculationBody.append(table, el('p', 'rec-secondary', '표시값은 반올림했으며, 합계는 반올림 전 값으로 확인했어요. 단위는 정책 점수예요.'));
  } else if (item.scoreState === 'invalid') calculationBody.append(el('p', 'rec-secondary', '점수 시각화는 저장된 점수 항목을 검증할 수 있을 때 보여요.'));
  else if (item.review) calculationBody.append(el('p', 'rec-secondary', '복습은 기한과 우선순위로 정해요.'));
  const localTime = (v?: string | null) => v && Number.isFinite(Date.parse(v)) ? new Intl.DateTimeFormat('sv-SE', {dateStyle: 'short', timeStyle: 'short'}).format(new Date(v)) : v;
  const trace = el('dl', 'rec-source-facts');
  for (const [name, value] of [['정책', item.policy], ['계획 날짜', item.date], ['근거 기준 시각', localTime(item.cutoff)]]) {
    if (value) trace.append(el('dt', '', name!), el('dd', '', value, true));
  }
  if (trace.children.length) calculationBody.append(trace);
  if (item.hasUnidentifiedAlternatives) calculationBody.append(el('p', 'rec-secondary', '문제별 점수 비교는 다른 후보의 문제 식별자가 저장된 추천에서 볼 수 있어요.'));
  calculation.append(calculationBody); whyBody.append(calculation);
  calculation.addEventListener('toggle', () => {if (!calculation.isConnected) return; state.calculationOpen = calculation.open; if (calculation.open && chartHost.getClientRects().length) {
    import('./graph.ts').then(module => {if (active && chartHost.isConnected) {disposeChart();disposeChart = module.renderContributionChart(chartHost, item!, t);}}).catch(() => {});
  }});
  return {
    showVisualizations(){loadGraph();import('./graph.ts').then(module=>{if(active&&chartHost.isConnected){disposeChart();disposeChart=module.renderContributionChart(chartHost,item!,t);}}).catch(()=>{});},
    mount() {if (active && root.isConnected && state.graphOpen) loadGraph();},
    dispose() {state.graphOpen=relations.open;state.calculationOpen=calculation.open;active = false; disposeGraph();disposeChart();}
  };
}

export {problemUrl} from './model.ts';
export {renderRecommendationCanvas} from './canvas.ts';
export {renderDashboardPipeline,AI_EXPLANATION} from './pipeline.ts';
export {infoTip} from './target-fit.ts';
