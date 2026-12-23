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
      const f=link.factor,detail=`${t(f.label)} · ${f.raw.toFixed(3)} × ${f.coefficient.toFixed(3)} = ${f.value.toFixed(3)}`;
      const edge=svgNode('path',{d:path(link)??'',fill:'none',stroke:f.color,'stroke-width':link.width??0,tabindex:0,role:'button','aria-label':detail,class:'rec-sankey-link'});edge.dataset.factor=f.id;
      edge.append(svgNode('title',{},detail));edge.addEventListener('click',()=>select(f.id,detail));edge.addEventListener('focus',()=>select(f.id,detail));
      edge.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select(f.id,detail);}});svg.append(edge);
    }
    svg.append(svgNode('text',{x:0,y:20,class:'rec-node-label'},t('기준값 × 가중치')),
      svgNode('text',{x:width-4,y:20,'text-anchor':'end',class:'rec-node-label'},t('선택한 문제')),
      svgNode('text',{x:width-4,y:39,'text-anchor':'end',class:'rec-node-value'},item.score!.toFixed(3)));
    for(const n of graph.nodes){
      const factor=item.factors.find(f=>f.id===n.id),color=factor?.color??'#161616';
      const detail=factor?`${t(factor.label)} · ${factor.raw.toFixed(3)} × ${factor.coefficient.toFixed(3)} = ${factor.value.toFixed(3)}`:item.title;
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
