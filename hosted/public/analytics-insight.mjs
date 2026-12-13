import {uiFormat,uiText} from './locale.mjs';
import {aggregateInsight,durationLabel,recordedSeconds} from './analytics-data.mjs';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=uiText(String(text));return n;};
const measures={problems:'고유 문제 수',records:'풀이 기록 수',days:'활동 일수',average:'평균 기록 시간'};
const palette=['var(--data-primary)','#b19350','#7f9e90','#9690ac','#99a5b0'];
function button(text,action,cls='text-button'){const n=el('button',cls,text);n.type='button';n.addEventListener('click',action);return n;}
export function renderInsight({rows,options,onChange,onDrill}){
 const layout=el('section','insight-layout'),controls=el('div','insight-options'),groups=aggregateInsight(rows,options),average=options.measure==='average';
 const format=value=>value===null?'미기록':average?durationLabel(value):String(value);
 const control=(label,key,choices)=>{
  const wrap=el('label','insight-control'),labelText=el('span','',label),select=el('select');select.setAttribute('aria-label',label);
  for(const [value,text]of choices){const o=el('option','',text);o.value=value;select.append(o);}select.value=options[key];select.addEventListener('change',()=>onChange(key,select.value));wrap.append(labelText,select);controls.append(wrap);
 };
 control('셀 값','measure',Object.entries(measures));
 control('나눌 기준','dimension',[['platform','플랫폼'],['topic','태그'],['difficulty','플랫폼별 난이도'],['status','기록 결과'],['month','월별']]);
 control('색 구분','segment',[['platform','플랫폼'],['review','명시된 복습 여부']]);
 const check=el('label','insight-toggle'),input=el('input');input.type='checkbox';input.checked=options.hideMissing;input.setAttribute('aria-label',uiText('미기록 숨기기'));input.addEventListener('change',()=>onChange('hideMissing',input.checked));check.append(input,document.createTextNode(uiText('미기록 숨기기')));check.title=uiText('분류 또는 집계값이 미기록인 항목을 숨깁니다. 복습 여부는 명시된 기록만 구분합니다.');
 layout.append(controls);
 const main=el('div','insight-main'),meta=el('div','insight-result-meta');meta.append(el('span','',uiFormat("{value1}개 풀이 기록 · {value2}개 분류", {value1: rows.length, value2: groups.length})),check);main.append(meta);
 const redundantSegment=options.dimension==='platform'&&options.segment==='platform',segmentKeys=redundantSegment?[]:[...new Set(groups.flatMap(g=>g.segments.map(s=>s.key)))];
 const known=groups.filter(g=>g.value!==null),canCompare=known.length>1&&known.some(g=>g.value>0),chart=el('div','insight-chart');chart.setAttribute('role','group');chart.setAttribute('aria-label',uiText('집계 분포'));
 if(canCompare){
  const max=Math.max(1,...groups.flatMap(g=>[g.value??0,...g.segments.map(s=>s.value??0)]));
  if(segmentKeys.length){const legend=el('div','insight-legend');segmentKeys.forEach((key,i)=>{const item=el('span'),mark=el('i');mark.style.background=palette[i%palette.length];item.append(mark,document.createTextNode(' '+uiText(key)));legend.append(item);});main.append(legend);}
  for(const g of groups){
   const b=button('',()=>onDrill?.(g.key,g.rows),'insight-column');b.title=`${uiText(g.key)} · ${uiText(measures[options.measure])} ${format(g.value)}`;b.setAttribute('aria-label',b.title);
   const label=el('span','insight-category',g.key),plot=el('span','insight-column-plot');label.title=g.key;
   if(redundantSegment){const bar=el('i','insight-total-bar');bar.style.width=`${(g.value??0)/max*100}%`;plot.append(bar);}
   else if(options.measure==='records'){
    plot.classList.add('stacked');for(const s of g.segments){const mark=el('i');mark.style.width=`${(s.value??0)/max*100}%`;mark.style.background=palette[segmentKeys.indexOf(s.key)%palette.length];mark.title=`${s.key} · ${format(s.value)}`;plot.append(mark);}
   }else{
    plot.classList.add('grouped');for(const s of g.segments){const mark=el('i');mark.style.width=`${(s.value??0)/max*100}%`;mark.style.background=palette[segmentKeys.indexOf(s.key)%palette.length];mark.title=`${s.key} · ${format(s.value)}`;plot.append(mark);}
   }
   b.append(label,plot,el('span','insight-value',format(g.value)));chart.append(b);
  }
  main.append(chart);
 }else if(groups.length===1){
  const single=el('div','insight-single');single.append(el('span','',groups[0].key),el('strong','',format(groups[0].value)),el('span','meta',measures[options.measure]));main.append(single);
 }else{chart.classList.add('is-empty');chart.append(el('p','empty-state compact',groups.length?'아래 표에서 기록을 확인하세요.':'선택 범위의 집계 대상 기록 0건'));main.append(chart);}
 const notes=[];if(options.dimension==='topic')notes.push('여러 태그의 기록은 각 태그에 포함되므로 분류 합계와 전체 수는 다를 수 있습니다.');if(segmentKeys.length&&options.measure!=='records')notes.push('고유 문제·활동일·평균 시간은 분할마다 따로 셉니다.');if(average)notes.push('시간을 직접 기록한 풀이만 평균에 포함합니다.');
 if(notes.length)main.append(el('p','chart-note',notes.join(' ')));
 const table=el('table','insight-table'),caption=el('caption','sr-only',uiFormat("{value1} · 시각화와 동일한 필터 및 분류", {value1: uiText(measures[options.measure])}));table.append(caption);
 const thead=el('thead'),head=el('tr'),sort=button(`${uiText(measures[options.measure])} ${options.descending?'↓':'↑'}`,()=>onChange('descending',!options.descending));sort.setAttribute('aria-label',uiText('값 정렬'));
 const headers=[{text:'분류',cls:'group-label'},{node:sort,cls:'measure-value'},...(options.measure==='records'?[]:[{text:'풀이 기록',cls:'record-count'}]),{text:'시간 기록 / 전체',cls:'time-coverage'},...segmentKeys.map(key=>({text:key,cls:'segment-value'}))];
 for(const column of headers){const th=el('th',column.cls,column.text);th.scope='col';if(column.node){th.append(column.node);th.setAttribute('aria-sort',options.descending?'descending':'ascending');}head.append(th);}thead.append(head);table.append(thead);
 const tbody=el('tbody');
 for(const g of groups){
  const tr=el('tr'),name=el('th','group-label');name.scope='row';const link=button(g.key,()=>onDrill?.(g.key,g.rows));link.title=g.key;name.append(link);tr.append(name,el('td','measure-value',format(g.value)));
  if(options.measure!=='records')tr.append(el('td','record-count',g.rows.length));tr.append(el('td','time-coverage',`${g.rows.filter(r=>recordedSeconds(r)!==null).length} / ${g.rows.length}`));
  for(const key of segmentKeys)tr.append(el('td','segment-value',format(g.segments.find(s=>s.key===key)?.value??(average?null:0))));tbody.append(tr);
 }table.append(tbody);
 const foot=el('tfoot'),footRow=el('tr'),footCell=el('td','',uiFormat("현재 필터: {value1}개 풀이 기록 · 시간 미기록 {value2}회", {value1: rows.length, value2: rows.filter(r=>recordedSeconds(r)===null).length}));footCell.colSpan=headers.length;footRow.append(footCell);foot.append(footRow);table.append(foot);main.append(table);layout.append(main);return layout;
}
