import {FACTOR_COLORS} from './colors.ts';
import type {Item} from './model.ts';
export const REASON_SYMBOLS={
 // Every glyph is a white stroke on the category fill (like the overdue/review/base nodes). A thin dark
 // halo under the stroke keeps the white mark legible on the light fills (lime, cyan).
 D:{label:'난이도 적합',color:FACTOR_COLORS.D,ink:'#FFFFFF',path:'M-5 5V2M0 5V-1M5 5V-5'},
 I:{label:'불확실성 반영',color:FACTOR_COLORS.I,ink:'#FFFFFF',path:'M0 -6V1M-4 -2.5H4M-4 5H4'},
 C:{label:'새 태그 조합',color:FACTOR_COLORS.C,ink:'#FFFFFF',path:'M-6 -4.5H1.5L6 0L1.5 4.5H-6ZM-3.5 0H.5M-1.5 -2V2'},
 F:{label:'보완 연습',color:FACTOR_COLORS.F,ink:'#FFFFFF',path:'M-3.5 0H3.5M-3.5 -4V4M3.5 -4V4M-6 -2V2M6 -2V2'},
 K:{label:'학습 연속성',color:FACTOR_COLORS.K,ink:'#FFFFFF',path:'M-5.5 -4.5L-1 0L-5.5 4.5M1 -4.5L5.5 0L1 4.5'},
 S:{label:'학습 순서',color:FACTOR_COLORS.S,ink:'#FFFFFF',path:'M-5.5 5H-2V1.5H1.5V-2H5V-5.5'},
 L:{label:'레벨 맞음',color:FACTOR_COLORS.L,ink:'#FFFFFF',path:'M-5 5V2M0 5V-1M5 5V-5'},
 P:{label:'많이 푼 문제',color:FACTOR_COLORS.P,ink:'#FFFFFF',path:'M-5.5 0L-1.5 4L5.5 -4'},
 company_share:{label:'회사 목록의 개념 분포',color:'#525252',ink:'#FFFFFF',path:'M-5 6V-5H5V6M-2.5 -2H-1.5M1.5 -2H2.5M-2.5 1H-1.5M1.5 1H2.5M-1 6V4H1V6'},
 zero:{label:'기여값 모두 0',color:'#525252',ink:'#FFFFFF',path:'M-5 0H5'},
 unknown:{label:'계산값 미확인',color:'#525252',ink:'#FFFFFF',path:'M-2.5 -3.5A2.5 2.5 0 1 1 1.5 -1Q0 0 0 2M0 5H.01'},
} as const;
/** Dark halo drawn under the white glyph stroke. */
export const GLYPH_HALO='#161616';
export type ReasonSymbolId=keyof typeof REASON_SYMBOLS;
/** Symbols summarize verified positive contributions, never a generated narrative. */
export function reasonSymbols(item:Item):ReasonSymbolId[]{
 const ids=item.factors.filter(f=>f.value>0).sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id)).slice(0,2).map(f=>f.id).filter((id):id is ReasonSymbolId=>id in REASON_SYMBOLS);
 return ids.length?ids:[item.scoreState==='available'?'zero':'unknown'];
}
/** Shared glyph factory ensures the legend is exactly the same encoding as the node. */
export function reasonGlyph(document:Document,id:ReasonSymbolId):SVGGElement{
 const namespace='http://www.w3.org/2000/svg',symbol=REASON_SYMBOLS[id],group=document.createElementNS(namespace,'g');
 group.dataset.reasonId=id;group.setAttribute('aria-hidden','true');
 const circle=document.createElementNS(namespace,'circle');circle.setAttribute('r','10');circle.setAttribute('fill',symbol.color);circle.setAttribute('stroke','#161616');circle.setAttribute('stroke-width','.6');
 const stroke=(color:string,width:string,opacity='1')=>{const path=document.createElementNS(namespace,'path');path.setAttribute('d',symbol.path);path.setAttribute('fill','none');path.setAttribute('stroke',color);path.setAttribute('stroke-width',width);path.setAttribute('stroke-opacity',opacity);path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');return path;};
 group.append(circle,stroke(GLYPH_HALO,'3','.55'),stroke(symbol.ink,'1.6'));return group;
}
