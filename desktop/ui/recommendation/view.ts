import {contributionFlow,decodeItem,record,sourceRecords,type Item} from './model.ts';
import {chanceLine,scoreSentence,scoreTable} from './evidence.ts';
import {koreanReason,reviewCopy} from '../../../hosted/public/recommendation-copy.mjs';
import {fill} from '../../../hosted/public/locale.mjs';

type Options={root:HTMLElement;item:unknown;plan?:unknown;index?:number;collection?:string;
  translate:(s:string)=>string;records?:unknown[];onSource?:(entry:unknown)=>void};
// These picks say more about themselves than their score does.
const TOLD=['review','remediation','transfer'];

/** Why this problem, in the body of its detail window: the reason, the records behind it, the score. Nothing is folded. */
export function renderRecommendationExplanation({root,item:value,plan,index,collection,translate:t,records,onSource}:Options):
  {showFlow:((host:HTMLElement)=>void)|null;dispose:()=>void}{
  let active=true,disposeFlow=()=>{};
  const item:Item|null=decodeItem(value,record(plan),index??-1,collection);
  if(!item)return {showFlow:null,dispose(){}};
  const doc=root.ownerDocument;
  const el=(tag:string,cls='',text?:string)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const why=el('section','rec-explanation');why.append(el('h2','rec-section-title',t(item.review?'복습하는 이유':'추천하는 이유')));root.append(why);
  const line=(text:string)=>{if(text)why.append(el('p','recommendation-summary',text));};
  const review=reviewCopy(item.raw),told=item.raw.semantic_only===true||TOLD.includes(String(item.raw.kind));
  if(review){line(fill(t(review.reason),{value1:review.value}));line(t(review.next));}
  else if(told||item.scoreState!=='available')line(t(koreanReason(item.raw)));
  line(scoreSentence(item,t));
  // A plan saved without a score has only its own words.
  if(!told&&item.scoreState!=='available')line(item.reason);
  for(const note of item.conditions)line(t(note));
  const sources=sourceRecords(item,records).filter(source=>source.entry||source.problemKey);
  if(sources.length){
    const list=el('section','rec-source-records');list.append(el('h3','',t('기반 문제 · 풀이 기록')));
    for(const source of sources){
      const name=source.title+(source.date?' · '+source.date:'');
      if(source.entry&&onSource){
        const open=el('button','rec-text-button rec-source-open',name) as HTMLButtonElement;open.type='button';open.onclick=()=>onSource(source.entry);list.append(open);
      }else if(source.url){
        const open=el('a','rec-text-button',name+' ↗') as HTMLAnchorElement;open.href=source.url;open.target='_blank';open.rel='noopener noreferrer';list.append(open);
      }else list.append(el('p','',name));
    }
    why.append(list);
  }
  const table=scoreTable(doc,item,t);
  if(table){
    const chance=chanceLine(item.raw,plan,t);
    why.append(el('h2','rec-section-title',t('점수 계산')));if(chance)why.append(el('p','meta rec-chance',chance));why.append(table);
  }
  const flows=Boolean(item.snapshotId&&contributionFlow(item));
  return {
    showFlow:flows?host=>{void import('./graph.ts').then(module=>{if(!active||!host.isConnected)return;disposeFlow();disposeFlow=module.renderContributionSankey(host,item,t);}).catch(()=>{});}:null,
    dispose(){active=false;disposeFlow();},
  };
}

export {problemUrl} from './model.ts';
export {renderRecommendationCanvas} from './canvas.ts';
export {renderDashboardPipeline,AI_EXPLANATION} from './pipeline.ts';
export {infoTip} from './target-fit.ts';
