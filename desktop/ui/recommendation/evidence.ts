/**
 * Why a problem was picked, in one table: criterion, value × weight, and its share of the score as a bar.
 * Every number is stored engine output; nothing is recomputed, and nothing is folded.
 */
import type {Data,Item} from './model.ts';
import {reasonGlyph,REASON_SYMBOLS} from './symbols.ts';
import {estimateOf,targetOf,fitBand} from './target-fit.ts';

type T=(s:string)=>string;
/** The glyph of a criterion, the same as on the graph and in its legend; null for a criterion without one. */
export function factorGlyph(doc:Document,id:string,cls='pipeline-inline-symbol'):SVGSVGElement|null{
 if(!(id in REASON_SYMBOLS))return null;
 const icon=doc.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','-12 -12 24 24');icon.classList.add(cls);icon.setAttribute('aria-hidden','true');
 icon.append(reasonGlyph(doc,id as keyof typeof REASON_SYMBOLS));return icon;
}
const number=(v:number)=>new Intl.NumberFormat(undefined,{minimumFractionDigits:2,maximumFractionDigits:3}).format(v);
/** The two criteria that count most in a pick's score. */
export const topCriteria=(item:Item,t:T)=>item.factors.filter(f=>f.value>0).sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id)).slice(0,2).map(f=>t(f.label)).join(' · ');
/** The sentence for a scored pick: what it leads on, or the criteria that count most. */
export function scoreSentence(item:Item,t:T,sources:string[]=[]):string{
 if(item.scoreState!=='available')return '';
 if(item.leading.length)return t('다른 후보보다 앞선 기준')+' · '+item.leading.map(f=>t(f.label)).join(' · ');
 const top=topCriteria(item,t);if(!top)return '';
 return (sources.length?sources.join(' · ')+' '+t('기록을 바탕으로')+', ':'')+top+' '+t('기준이 가장 크게 반영됐어요.');
}
/** 예상 풀이 확률 beside the goal; empty for a pick without an estimate (Baekjoon levels carry no probability). */
export function chanceLine(raw:Data,plan:unknown,t:T):string{
 const est=estimateOf(raw);if(est.p===null)return '';
 const goal=targetOf(plan),band=fitBand(goal.tau),inside=est.p>=band.lo&&est.p<=band.hi;
 return [t('예상 풀이 확률')+' '+est.p.toFixed(2),t('목표')+' '+goal.tau.toFixed(2),t(inside?'적합 범위 안':'적합 범위 밖')+' ('+band.lo.toFixed(2)+'–'+band.hi.toFixed(2)+')'].join(' · ');
}
export function scoreTable(doc:Document,item:Item,t:T):HTMLTableElement|null{
 if(item.scoreState!=='available'||item.score===null)return null;
 const el=(tag:string,cls='',text?:string)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const table=el('table','evidence-table evidence-calc') as HTMLTableElement,head=el('tr'),body=el('tbody');
 for(const name of ['기준','값 × 가중치','기여도']){const th=el('th','',t(name));th.setAttribute('scope','col');head.append(th);}
 // The best a pick can score: every value is 0–1, so it is the sum of the weights.
 const full=item.factors.reduce((n,f)=>n+(Number.isFinite(f.coefficient)?f.coefficient:0),0)||1;
 for(const f of item.factors){
  const row=el('tr'),name=el('th'),label=el('span','evidence-factor'),share=el('span','evidence-share'),bar=el('i');
  name.setAttribute('scope','row');label.append(factorGlyph(doc,f.id)??el('i','fit-swatch'),t(f.label));label.style.setProperty('--factor-color',f.color);
  name.append(label,el('small','meta',t(f.description)));
  bar.style.width=(Math.max(0,f.value)/full*100)+'%';bar.style.backgroundColor=f.color;share.append(bar,el('span','',number(f.value)));
  const amount=el('td');amount.append(share);row.append(name,el('td','',number(f.raw)+' × '+number(f.coefficient)),amount);body.append(row);
 }
 const total=el('tr','is-total'),name=el('th','',t('합계'));name.setAttribute('scope','row');
 total.append(name,el('td'),el('td','',number(item.score)+' / '+number(full)));body.append(total);
 const top=el('thead');top.append(head);table.append(top,body);return table;
}
