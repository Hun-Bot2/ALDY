// Native difficulty levels per platform, shared by the problem list filter (server) and the explorer (UI).
// Each platform keeps its own scale and its own colours; nothing is converted between platforms.
// Codeforces: rating ranks (codeforces.com/blog/entry/68288, Master and International Master merged, Grandmaster and above merged).
// AtCoder: 400-point colour bands (info.atcoder.jp, colours of atcoder.jp .user-* classes).
// 백준: solved.ac tier families (level 1–30, five steps each). LeetCode: official Easy / Medium / Hard.
export const PLATFORM_ORDER=['codeforces','atcoder','baekjoon','leetcode'];
export const PLATFORM_LABEL={codeforces:'Codeforces',atcoder:'AtCoder',baekjoon:'백준',leetcode:'LeetCode'};
const range=(lo,hi)=>hi===null?`${lo}+`:lo===null?`~${hi}`:`${lo}–${hi}`;
const band=(id,label,lo,hi,color)=>({id,label,lo,hi,color,range:range(lo,hi)});
export const PLATFORM_LEVELS={
 codeforces:[band('newbie','Newbie',null,1199,'#808080'),band('pupil','Pupil',1200,1399,'#008000'),band('specialist','Specialist',1400,1599,'#03A89E'),
  band('expert','Expert',1600,1899,'#0000FF'),band('candidate-master','Candidate Master',1900,2099,'#AA00AA'),band('master','Master',2100,2399,'#FF8C00'),
  band('grandmaster','Grandmaster',2400,null,'#FF0000')],
 atcoder:[band('gray','Gray',null,399,'#808080'),band('brown','Brown',400,799,'#804000'),band('green','Green',800,1199,'#008000'),band('cyan','Cyan',1200,1599,'#00C0C0'),
  band('blue','Blue',1600,1999,'#0000FF'),band('yellow','Yellow',2000,2399,'#C0C000'),band('orange','Orange',2400,2799,'#FF8000'),band('red','Red',2800,null,'#FF0000')],
 baekjoon:[band('bronze','Bronze',1,5,'#AD5600'),band('silver','Silver',6,10,'#435F7A'),band('gold','Gold',11,15,'#EC9A00'),band('platinum','Platinum',16,20,'#27E2A4'),
  band('diamond','Diamond',21,25,'#00B4FC'),band('ruby','Ruby',26,30,'#FF0062')],
 leetcode:[band('easy','Easy',1,1,'#00B8A3'),band('medium','Medium',2,2,'#FFC01E'),band('hard','Hard',3,3,'#FF375F')],
};
/** The native level of a problem, or null when its difficulty is not recorded. */
export function levelOf(platform,value){
 const levels=PLATFORM_LEVELS[platform];if(!levels||value===null||value===undefined||value==='')return null;
 const n=Number(value);if(!Number.isFinite(n))return null;
 if(platform==='atcoder'&&n===-10000)return null;
 if(platform==='baekjoon'&&!(Number.isInteger(n)&&n>=1&&n<=30))return null;
 if(platform==='leetcode'&&![1,2,3].includes(n))return null;
 return levels.find(l=>(l.lo===null||n>=l.lo)&&(l.hi===null||n<=l.hi))??null;
}
/** Text for a level with its range on the platform's own scale, e.g. "Pupil 1200–1399", "Gold" (solved.ac tiers carry their own steps). */
export function levelText(platform,level){
 if(!level)return '';
 return platform==='baekjoon'||platform==='leetcode'?level.label:`${level.label} ${level.range}`;
}
