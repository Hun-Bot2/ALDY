import {scaleLinear} from 'd3-scale';
import {fill} from '../../../hosted/public/locale.mjs';

type Group = {key: string; count: number};
export type Distribution = {basis: string; total: number; missing_tags: number;
  topics: Group[]; topic_count: number; platforms: Group[]};
export function renderDistribution({root,facets,dimension,selected,limit=6,translate:t,label,onSelect,onMore}: {
  root: HTMLElement; facets: Distribution; dimension: 'topics'|'platforms'; selected: string; limit?: number;
  translate: (s: string) => string; label: (s: string) => string;
  onSelect: (key: string) => void; onMore: () => void;
}): void {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', value?: string) => {
    const n = document.createElement(tag); n.className = cls;if (value !== undefined)n.textContent = t(value);return n;
  };
  const groups = facets[dimension].filter(g => typeof g.key === 'string' && Number.isFinite(g.count) && g.count >= 0);
  if (!groups.length) {root.append(el('p','explorer-distribution-empty','이 검색 범위의 분류 정보 0건'));return;}
  const scale = scaleLinear().domain([0,Math.max(1,...groups.map(g=>g.count))]).range([0,100]);
  const rows = groups.slice(0,limit);
  // Keep an active selection visible even when it falls outside the initial top six.
  const active = groups.find(g=>g.key===selected);if(active && !rows.includes(active))rows.push(active);
  for (const group of rows) {
    const b = el('button','explorer-distribution-row');b.type='button';b.dataset.value=group.key;b.dataset.count=String(group.count);
    b.dataset.focus='distribution:'+dimension+':'+group.key;b.setAttribute('aria-pressed',String(group.key===selected));
    const name = el('span','explorer-distribution-label');name.textContent=label(group.key);name.title=group.key;
    const bar = document.createElementNS('http://www.w3.org/2000/svg','svg');
    bar.setAttribute('viewBox','0 0 100 12');bar.setAttribute('preserveAspectRatio','none');bar.setAttribute('aria-hidden','true');
    const fill = document.createElementNS(bar.namespaceURI,'rect');fill.setAttribute('width',String(scale(group.count)));fill.setAttribute('height','12');bar.append(fill);
    b.append(name,bar,el('span','explorer-distribution-count',String(group.count)));
    b.addEventListener('click',()=>{b.focus({preventScroll:true});onSelect(group.key);});root.append(b);
  }
  if(groups.length>limit){const more=el('button','text-button','분류 더 보기');more.type='button';more.dataset.focus='distribution:more';more.addEventListener('click',onMore);root.append(more);}
  const note=dimension==='topics'
    ? fill(t('주제 미기록 {n}개 · 여러 주제가 있는 문제는 각 주제에 한 번씩 집계합니다.'),{n:facets.missing_tags.toLocaleString()})
    : '플랫폼별 문제 수입니다. 난이도는 플랫폼마다 따로 봅니다.';
  root.append(el('p','chart-note',note));
  if(dimension==='topics'&&facets.topic_count>facets.topics.length)root.append(el('p','chart-note','분류가 많아 상위 200개만 표시합니다. 문제 목록과 검색은 전체를 유지합니다.'));
}

export {renderDiscovery,discoveryCandidates} from './discovery.ts';
export {renderRecommendationGraph} from './graph.ts';
export {renderNetwork} from './network.ts';
