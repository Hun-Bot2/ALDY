import {scaleLinear} from 'd3-scale';
import {linkHorizontal, linkVertical} from 'd3-shape';
import {contributionFlow, type Item} from './model.ts';
import {sankey, sankeyLinkHorizontal} from 'd3-sankey';

const NS = 'http://www.w3.org/2000/svg';
const svgNode = <K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number> = {}, text?: string) => {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
};
function lines(value: string, limit: number, maxLines = 3): string[] {
  const chars = Array.from(value), out: string[] = [];
  while (chars.length && out.length < maxLines) out.push(chars.splice(0, limit).join(''));
  if (chars.length) out[out.length - 1] = out[out.length - 1].slice(0, -1) + '…';
  return out;
}

export function renderEvidenceGraph(host: HTMLElement, item: Item, t: (s: string) => string): () => void {
  if (!item.snapshotId) return () => {};
  if (contributionFlow(item) && item.factors.every(f=>Boolean(f.pointer))) return renderContributionSankey(host,item,t);
  const factors = item.factors.filter(f => f.value > 0 && f.pointer).sort((a, b) => b.value - a.value).slice(0, 2);
  const evidence = item.evidence.slice(0, 2);
  const branches = factors.length ? factors.map(f => ({id: f.id, source: '저장된 기준값', raw: f.raw.toFixed(3),
    factor: f.label, detail: `${t(f.label)} · ${f.raw.toFixed(3)} × ${f.coefficient.toFixed(3)} = ${f.value.toFixed(3)} · ${f.pointer}`}))
    : evidence.map(e => ({id: e.id, source: e.label, raw: t(e.value), factor: e.id === 'due' ? '복습 일정' : '복습 순서', detail: `${t(e.label)} · ${t(e.value)} · ${e.pointer}`}));
  if (!branches.length) return () => {};
  host.replaceChildren();
  const render = () => {
    const width = Math.max(280, Math.floor(host.clientWidth || host.parentElement?.clientWidth || 280)), vertical = width < 640;
    const boxWidth = vertical ? Math.min(220, (width - 36) / branches.length) : Math.min(208, (width - 108) / 3);
    const boxHeight = 76, height = vertical ? 366 : branches.length === 1 ? 140 : 230;
    const svg = svgNode('svg', {viewBox: `0 0 ${width} ${height}`, width: '100%', role: 'group', 'aria-label': t('저장된 선정 기준과 문제의 연결')});
    svg.classList.add('rec-evidence-svg');
    const readout = document.createElement('p'); readout.className = 'rec-graph-readout'; readout.setAttribute('role', 'status');
    readout.textContent = t('항목을 선택하면 저장된 기준값과 위치를 확인할 수 있어요.');
    const centerX = width / 2, problem = vertical ? {x: centerX - boxWidth / 2, y: 274} : {x: width - boxWidth - 2, y: height / 2 - boxHeight / 2};
    function node(x: number, y: number, label: string, value: string, detail: string, selectedProblem = false) {
      const g = svgNode('g', {transform: `translate(${x},${y})`, tabindex: 0, role: 'button', 'aria-label': detail});
      g.classList.add('rec-evidence-node');
      if (selectedProblem) g.classList.add('rec-evidence-problem');
      g.append(svgNode('title', {}, detail), svgNode('rect', {width: boxWidth, height: boxHeight, rx: 3}));
      const labelNode = svgNode('text', {x: 14, y: 24, class: 'rec-node-label'}, t(label));
      const valueNode = svgNode('text', {x: 14, y: 45, class: 'rec-node-value'});
      lines(value, Math.max(12, Math.floor((boxWidth - 28) / 12)), 2).forEach((line, index) => valueNode.append(svgNode('tspan', {x: 14, dy: index ? 17 : 0}, line)));
      g.append(labelNode, valueNode);
      const select = () => {for (const sibling of svg.querySelectorAll('.rec-evidence-node')) sibling.removeAttribute('data-selected'); g.dataset.selected = 'true'; readout.textContent = detail;};
      g.addEventListener('click', select); g.addEventListener('keydown', event => {if (event.key === 'Enter' || event.key === ' ') {event.preventDefault(); select();}});
      svg.append(g);
    }
    const horizontalPath = linkHorizontal(), verticalPath = linkVertical();
    function edge(a: [number, number], b: [number, number]) {
      const path = vertical ? verticalPath({source: a, target: b}) : horizontalPath({source: a, target: b});
      const edgeNode = svgNode('path', {d: path ?? '', class: 'rec-evidence-edge'});
      edgeNode.append(svgNode('title', {}, t(item.review ? '복습 순서에 사용' : '선정 점수에 반영'))); svg.append(edgeNode);
    }
    const positioned = branches.map((branch, i) => {
      const x = vertical ? (width - branches.length * boxWidth - (branches.length - 1) * 16) / 2 + i * (boxWidth + 16) : 2;
      const y = vertical ? 12 : 14 + i * 118;
      const factorX = vertical ? x : (width - boxWidth) / 2, factorY = vertical ? 142 : y;
      edge(vertical ? [x + boxWidth / 2, y + boxHeight] : [x + boxWidth, y + boxHeight / 2],
        vertical ? [factorX + boxWidth / 2, factorY] : [factorX, factorY + boxHeight / 2]);
      edge(vertical ? [factorX + boxWidth / 2, factorY + boxHeight] : [factorX + boxWidth, factorY + boxHeight / 2],
        vertical ? [problem.x + boxWidth / 2, problem.y] : [problem.x, problem.y + boxHeight / 2]);
      return {branch, x, y, factorX, factorY};
    });
    for (const {branch, x, y, factorX, factorY} of positioned) {
      node(x, y, branch.source, branch.raw, branch.detail);
      node(factorX, factorY, branch.factor, item.review ? t('일정에 반영') : t('점수에 반영'), branch.detail);
    }
    node(problem.x, problem.y, '선택한 문제', item.title, item.title, true);
    const note = document.createElement('p'); note.className = 'rec-secondary rec-graph-note';
    note.textContent = t('저장된 선정 항목의 연결이에요.');
    host.replaceChildren(svg, readout, note);
  };
  render();
  let previousWidth = host.clientWidth;
  const observer = new ResizeObserver(() => {
    if (!host.isConnected) {observer.disconnect(); return;}
    if (host.clientWidth > 0 && previousWidth !== host.clientWidth) {previousWidth = host.clientWidth; render();}
  });
  observer.observe(host);
  return () => observer.disconnect();
}

export function renderContributionChart(host: HTMLElement, item: Item, t: (s: string) => string): () => void {
  if (item.scoreState !== 'available') return () => {};
  if(item.score===0){const note=document.createElement('p');note.className='rec-secondary';note.textContent=t('저장된 기여도가 모두 0이에요. 계산 내역에서 기준값과 가중치를 확인할 수 있어요.');host.replaceChildren(note);return ()=>{};}
  const render=()=>{
  const width = Math.max(280, host.clientWidth || host.parentElement?.clientWidth || 700);
  const labelWidth = Math.min(174, Math.max(110, width * 0.31)), right = 54, plotWidth = width - labelWidth - right;
  const scale = scaleLinear().domain([0, Math.max(0.001, ...item.factors.map(f => f.value))]).nice().range([0, plotWidth]);
  const height = item.factors.length * 40 + 42;
  const description = item.factors.map(f => `${t(f.label)} ${f.value.toFixed(3)}`).join(', ');
  const svg = svgNode('svg', {viewBox: `0 0 ${width} ${height}`, width: '100%', role: 'img', 'aria-label': description});
  svg.classList.add('rec-contribution-svg'); svg.append(svgNode('title', {}, t('기준별 선정 점수 기여도')));
  for (const tick of scale.ticks(4)) {
    const x = labelWidth + scale(tick); svg.append(svgNode('line', {x1: x, x2: x, y1: 8, y2: height - 28, class: 'rec-chart-grid'}),
      svgNode('text', {x, y: height - 8, 'text-anchor': 'middle', class: 'rec-chart-label'}, tick.toFixed(2)));
  }
  item.factors.forEach((f, i) => {
    const y = i * 40 + 12;
    const label=svgNode('text', {x: 0, y: y + 17, class: 'rec-chart-label'});
    label.append(svgNode('title', {}, t(f.label)));
    lines(t(f.label), Math.max(8, Math.floor(labelWidth / 12)), 2).forEach((text, index)=>label.append(svgNode('tspan',{x:0,dy:index?14:0},text)));
    svg.append(label);
    if (f.value > 0) svg.append(svgNode('rect', {x: labelWidth, y, width: scale(f.value), height: 23, fill: f.color, stroke: '#525252', 'stroke-width': 1}));
    svg.append(svgNode('text', {x: width - 2, y: y + 17, 'text-anchor': 'end', class: 'rec-chart-label'}, f.value.toFixed(3)));
  });
  host.replaceChildren(svg);
  };
  render();let previousWidth=host.clientWidth;
  const observer=new ResizeObserver(()=>{if(!host.isConnected){observer.disconnect();return;}if(host.clientWidth>0&&previousWidth!==host.clientWidth){previousWidth=host.clientWidth;render();}});
  observer.observe(host);return ()=>observer.disconnect();
}

/** One conserved flow per actual additive term; source-record references are not flow allocations. */
export function renderContributionSankey(host:HTMLElement,item:Item,t:(s:string)=>string):()=>void {
  const flow=contributionFlow(item);if(!flow)return ()=>{};
  const render=()=>{
    const width=Math.max(280,host.clientWidth||host.parentElement?.clientWidth||280),height=Math.max(290,flow.links.length*76+72);
    const graph=sankey<{id:string}, {factor:Item['factors'][number]}>().nodeId(n=>n.id).nodeWidth(10).nodePadding(42).nodeSort(()=>0)
      .extent([[138,60],[width-18,height-28]])({nodes:flow.nodes.map(n=>({...n})),links:flow.links.map(l=>({...l}))});
    const svg=svgNode('svg',{viewBox:`0 0 ${width} ${height}`,width:'100%',role:'group','aria-label':t('기준별 선정 점수 기여도')});
    svg.classList.add('rec-evidence-svg','rec-sankey-svg');
    const readout=document.createElement('p');readout.className='rec-graph-readout';readout.setAttribute('role','status');readout.textContent=t('색은 기준 종류, 흐름 두께는 기준값과 가중치를 곱한 기여도입니다.');
    const select=(id:string,detail:string)=>{for(const link of svg.querySelectorAll<SVGPathElement>('.rec-sankey-link'))link.style.opacity=link.dataset.factor===id?'0.9':'0.16';readout.textContent=detail;};
    const path=sankeyLinkHorizontal();
    for(const link of graph.links){
      const f=link.factor,detail=`${t(f.label)} · ${f.raw.toFixed(3)} × ${f.coefficient.toFixed(3)} = ${f.value.toFixed(3)} · ${f.pointer}`;
      const edge=svgNode('path',{d:path(link)??'',fill:'none',stroke:f.color,'stroke-width':link.width??0,tabindex:0,role:'button','aria-label':detail,class:'rec-sankey-link'});edge.dataset.factor=f.id;
      edge.append(svgNode('title',{},detail));edge.addEventListener('click',()=>select(f.id,detail));edge.addEventListener('focus',()=>select(f.id,detail));
      edge.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select(f.id,detail);}});svg.append(edge);
    }
    svg.append(svgNode('text',{x:0,y:20,class:'rec-node-label'},t('기준값 × 가중치')),
      svgNode('text',{x:width-4,y:20,'text-anchor':'end',class:'rec-node-label'},t('선택한 문제')),
      svgNode('text',{x:width-4,y:39,'text-anchor':'end',class:'rec-node-value'},item.score!.toFixed(3)));
    for(const n of graph.nodes){
      const factor=item.factors.find(f=>f.id===n.id),color=factor?.color??'#161616';
      const detail=factor?`${t(factor.label)} · ${factor.raw.toFixed(3)} × ${factor.coefficient.toFixed(3)} = ${factor.value.toFixed(3)} · ${factor.pointer}`:item.title;
      const g=svgNode('g',{class:'rec-evidence-node rec-sankey-node',tabindex:0,role:'button','aria-label':detail});g.style.setProperty('--factor-color',color);
      g.append(svgNode('title',{},detail),svgNode('rect',{x:n.x0!,y:n.y0!,width:n.x1!-n.x0!,height:n.y1!-n.y0!}));
      if(factor){const y=(n.y0!+n.y1!)/2;g.append(svgNode('text',{x:0,y:y-8,class:'rec-node-label'},t(factor.label)),svgNode('text',{x:0,y:y+12,class:'rec-sankey-number'},`${factor.raw.toFixed(3)} × ${factor.coefficient.toFixed(3)}`));}
      const activate=()=>{select(factor?.id??'',detail);g.dataset.selected='true';};g.addEventListener('click',activate);g.addEventListener('focus',activate);g.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();activate();}});svg.append(g);
    }
    const name=svgNode('text',{x:width-4,y:height-6,'text-anchor':'end',class:'rec-node-label'});name.append(svgNode('title',{},item.title));name.textContent=lines(item.title,Math.max(12,Math.floor(width/10)),1)[0];svg.append(name);
    const note=document.createElement('p');note.className='rec-secondary rec-graph-note';note.textContent=t('기여도 합계는 저장된 선정 점수입니다.');
    host.replaceChildren(svg,readout,note);
    const zero=item.factors.filter(f=>f.value===0);if(zero.length){const zeros=document.createElement('p');zeros.className='rec-secondary';zeros.textContent=t('기여도 0')+': '+zero.map(f=>t(f.label)).join(' · ');host.append(zeros);}
  };
  render();let previous=host.clientWidth;const observer=new ResizeObserver(()=>{if(!host.isConnected){observer.disconnect();return;}if(host.clientWidth>0&&host.clientWidth!==previous){previous=host.clientWidth;render();}});observer.observe(host);return ()=>observer.disconnect();
}
