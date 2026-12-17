// 알디, the second-hand android on the dashboard. Each recorded day repairs it a little; the total of recorded days
// decides the stage, so a day off takes nothing away. Original artwork, drawn here as plain SVG.
export const STAGES=Object.freeze([
  {days:0,name:'처음 만난 날'},{days:3,name:'나사 조이기'},{days:7,name:'새싹 안테나'},{days:14,name:'상처 수리'},
  {days:30,name:'새 헤드셋'},{days:60,name:'학사모'},{days:100,name:'빨간 망토'},{days:365,name:'꽃 핀 안테나'},
]);
/** Stage of a total of recorded days, and what comes next (null after the last one). */
export function companionStage(total){
  let index=0;while(index+1<STAGES.length&&total>=STAGES[index+1].days)index++;
  const next=STAGES[index+1]??null;
  return {index,name:STAGES[index].name,next:next&&{name:next.name,left:next.days-total,from:STAGES[index].days,to:next.days}};
}
/** happy: recorded today · moved: recorded today and a repair was finished · ok: since yesterday · charging: two days or more. */
export function companionMood({total,today_done,idle_days}){
  if(today_done)return STAGES.some(s=>s.days>0&&s.days===total)?'moved':'happy';
  return total===0||idle_days<=1?'ok':'charging';
}
export const LINES=Object.freeze({ok:'오늘은 어떤 문제를 풀까요?',happy:'오늘 기록, 잘 받았어요!',moved:'고쳐졌어요…! 고마워요!',
  charging:'충전 중이에요. 문제를 풀면 일어나요.',poke:'앗, 나사가…!'});

const INK='#3b3440',HAIR='#b3a9dc',HAIR_DARK='#8f84c2',SKIN='#ffeee2',SUIT='#eef1f6',STEEL='#b8c2d0',MINT='#63e6be';
const line=(w=3)=>`stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
const path=(d,fill='none',w=3,extra='')=>`<path d="${d}" fill="${fill}" ${line(w)} ${extra}/>`;
const leaf=(x,y,turn,size,fill)=>`<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size})">${path('M0 0C-15-8-15-27 0-36C15-27 15-8 0 0Z',fill)}</g>`;
const bolt=(x,y,r=4.5)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${STEEL}" ${line(2)}/>${path(`M${x-2} ${y+2}l4-4`,'none',1.6)}`;

// Open eyes in layers that never cross: white, iris, pupil, then two highlights inside the iris. The heavy upper lid
// with a flick at the outer corner and the brows raised toward the middle give the put-upon look; `wet` pools tears
// in the lower half of the eye. The left eye is drawn once and mirrored.
function openEye(wet){
  const x=77,y=115;
  const pool=wet?`<path d="M${x-11.4} ${y+4}q5.7-3.4 11.4 0t11.4 0A12 13 0 0 1 ${x-11.4} ${y+4}Z" fill="#a5d8ff" opacity=".9"/>`
    +`<path d="M${x-11.4} ${y+4}q5.7-3.4 11.4 0t11.4 0" fill="none" stroke="#4dabf7" stroke-width="1.4"/>`:'';
  return `<ellipse cx="${x}" cy="${y}" rx="12" ry="13" fill="#fff" ${line(1.8)}/>`
    +`<circle cx="${x}" cy="${y+2}" r="9.5" fill="#f59f00" stroke="#c76a00" stroke-width="1.4"/>`
    +`<circle cx="${x}" cy="${y+3}" r="4.5" fill="${INK}"/>`+pool
    +`<circle cx="${x-4.5}" cy="${y-2.5}" r="2.4" fill="#fff"/><circle cx="${x+5}" cy="${y+7}" r="1.3" fill="#fff"/>`
    +path(`M${x-15} ${y-1}Q${x-9} ${y-14} ${x+3} ${y-13.5}Q${x+9} ${y-13} ${x+12.5} ${y-8}`,'none',4.2)
    +path(`M${x-14.5} ${y-2}l-4.5-4`,'none',3);
}
function eyes(mood){
  const at=[77,123],y=114;
  if(mood==='happy')return at.map(x=>path(`M${x-11} ${y+4}q11-16 22 0`,'none',4)).join('');
  if(mood==='charging')return at.map(x=>path(`M${x-11} ${y}q11 11 22 0`,'none',4)).join('');
  const one=openEye(mood==='moved'||mood==='poke');
  return one+`<g transform="translate(200 0) scale(-1 1)">${one}</g>`;
}
const tear=(x,y,s=1)=>`<path transform="translate(${x} ${y}) scale(${s})" d="M0 0C-7 9-6 16 0 16S7 9 0 0Z" fill="#a5d8ff" stroke="#4dabf7" stroke-width="2"/>`;
function face(mood,stage){
  const brows=mood==='happy'||mood==='charging'?path('M66 93q8-6 17-4M134 93q-8-6-17-4','none',2.6)
    :path(mood==='poke'?'M63 90Q74 90 86 79M137 90Q126 90 114 79':'M64 89Q74 88 85 82M136 89Q126 88 115 82','none',3);
  const mouth={ok:stage<3?path('M92 136q8-6 16 0','none',2.8):path('M92 133q4 6 8 0q4 6 8 0','none',2.8),happy:path('M89 131q11 16 22 0z','#e8687a',2.6),
    moved:path('M88 138q3-9 12-9t12 9q-6-4-12-4t-12 4z','#e8687a',2.6),charging:`<ellipse cx="100" cy="135" rx="4" ry="3" fill="${INK}"/>`,
    poke:path('M88 136q4-5 8 0t8 0t8 0','none',2.8)}[mood];
  const drops=mood==='moved'?tear(62,124)+tear(138,124):mood==='poke'?tear(140,124,.8):mood==='ok'&&stage<2?tear(64,126,.7):'';
  return eyes(mood)+brows+mouth+'<g fill="#ff9aa8" opacity=".65"><ellipse cx="62" cy="131" rx="8" ry="4.5"/><ellipse cx="138" cy="131" rx="8" ry="4.5"/></g>'+drops;
}
function arms(mood){
  const up=mood==='happy'||mood==='moved',joint=(x,y)=>`<circle cx="${x}" cy="${y}" r="6" fill="${STEEL}" ${line(2.5)}/>`;
  const one=d=>`<path d="${d}" fill="none" stroke="${INK}" stroke-width="18" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${SUIT}" stroke-width="12" stroke-linecap="round"/>`;
  return up?one('M72 172Q50 168 44 146')+one('M128 172Q150 168 156 146')+joint(54,163)+joint(146,163)
    :one('M72 172Q58 180 58 198')+one('M128 172Q142 180 142 198')+joint(62,182)+joint(138,182);
}
function antenna(stage){
  if(stage<2)return path('M47 82L40 60L50 48L42 34')+`<circle cx="42" cy="32" r="5" fill="${STEEL}" ${line(2.5)}/>`;
  const flower=stage>=7?[0,72,144,216,288].map(a=>`<circle cx="${40+8*Math.cos(a*Math.PI/180)}" cy="${26+8*Math.sin(a*Math.PI/180)}" r="6.5" fill="#ffc9de" ${line(1.8)}/>`).join('')
    +`<circle cx="40" cy="26" r="5" fill="#ffd43b" ${line(1.8)}/>`:'';
  return path('M47 82L40 34')+leaf(40,38,-52,.72,'#51cf66')+leaf(40,38,46,.72,'#8ce99a')+flower;
}
/** The drawing. `mood` is one of LINES' keys; `stage` is companionStage().index. */
/** mini: the head and shoulders only, for the small 알디 next to the daily streak. */
export function companionSvg(mood='ok',stage=0,{mini=false}={}){
  const set=stage>=4,ear=set?MINT:STEEL,asleep=mood==='charging';
  const cape=stage>=6?path('M68 156Q30 184 28 210Q64 222 100 214Q136 222 172 210Q170 184 132 156Z','#e8505b'):'';
  const cap=stage>=5?path('M66 46v14q34 12 68 0v-14z','#39415c')+path('M100 24l56 18-56 18-56-18z','#39415c')
    +`<path d="M146 46v20" fill="none" stroke="#f59f00" stroke-width="3"/><circle cx="146" cy="69" r="4.5" fill="#ffc53d" ${line(2)}/>`:'';
  const hurt=stage<3?`<g transform="rotate(-18 128 88)"><rect x="112" y="76" width="30" height="11" rx="4" fill="#ffe8a3" ${line(2.2)}/></g>`
    +path('M72 176l6 6-4 6 6 6','none',2.2):'';
  const loose=stage<1||mood==='poke'?`<g transform="translate(168 60) rotate(24)">${path('M-7 0h14v6h-14zM-3 6h6v14l-3 4-3-4z',STEEL,2.2)}</g>${path('M156 50q3-7 9-9M181 58q3 5 1 11','none',2)}`:'';
  const cable=asleep?path('M134 196Q170 200 168 176T186 152','none',4)+`<rect x="178" y="138" width="17" height="15" rx="4" fill="${STEEL}" ${line(2.4)}/>`
    +`<g fill="#7b8794" font-family="sans-serif" font-weight="800"><text x="160" y="56" font-size="20">z</text><text x="174" y="40" font-size="15">z</text></g>`:'';
  const shine=mood==='happy'||mood==='moved'?'<path d="M22 112l3 8 8 3-8 3-3 8-3-8-8-3 8-3zM176 92l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#ffc53d"/>':'';
  const bars=Math.min(4,1+Math.floor(stage/2));
  const battery=[0,1,2,3].map(i=>`<rect x="${87+i*7}" y="189" width="5" height="9" rx="1.5" fill="${i<bars&&!asleep?'#40c057':i===0?'#ff8787':'#dfe4ea'}"/>`).join('');
  return `<svg viewBox="${mini?'26 6 148 156':'0 0 200 222'}" aria-hidden="true" focusable="false"><g class="companion-figure">${cape}`
    +path('M46 100Q32 140 48 160Q60 164 70 152H130Q140 164 152 160Q168 140 154 100Z',HAIR_DARK)
    +arms(mood)+path('M70 156Q62 184 62 208Q100 220 138 208Q138 184 130 156Z',SUIT)+(stage>=6?path('M72 154q28 18 56 0l2 11q-30 16-60 0z','#e8505b'):path('M84 157l16 13 16-13','#fff'))
    +`<rect x="83" y="185" width="33" height="17" rx="4" fill="#fff" ${line(2.2)}/>${battery}`
    +`<circle cx="100" cy="106" r="55" fill="${SKIN}" ${line()}/>`
    +path('M45 114C36 64 66 46 100 46s64 18 55 68c-7-4-12-13-14-22c-6 5-14 7-22 6l2-10c-10 10-27 13-43 10l4-8c-12 4-26 8-37 24z',HAIR)
    +'<path d="M70 64q12-8 27-8" fill="none" stroke="#dcd6f3" stroke-width="5" stroke-linecap="round"/>'
    +face(mood,stage)+path('M146 128q-3 12-11 20','none',1.8,'opacity=".45"')
    +`<rect x="33" y="84" width="20" height="38" rx="9" fill="${ear}" ${line()}/><rect x="147" y="84" width="20" height="38" rx="9" fill="${ear}" ${line()}/>`
    +(set?path('M43 84Q46 38 100 38T157 84','none',7)+`<path d="M43 84Q46 38 100 38T157 84" fill="none" stroke="${MINT}" stroke-width="3"/>`:bolt(43,103)+bolt(157,103))
    +cap+antenna(stage)+hurt+loose+shine+cable+'</g></svg>';
}
