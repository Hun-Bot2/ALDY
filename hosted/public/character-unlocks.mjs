// What the main character can wear and show. The lab coat brings the salute (경례). Rarity 0 is open from the start (the four
// faces the app itself uses for her moods among them); the others open by draws, paid with tickets earned by solving problems
// that were hard for the learner (hosted/mastery/draw-tickets.mjs). Rarer items come up less often.
export const ITEMS=Object.freeze([
  {kind:'face',id:'neutral',name:'기본',rarity:0},{kind:'face',id:'laugh',name:'웃음',rarity:0},
  {kind:'face',id:'surprised',name:'놀람',rarity:0},
  {kind:'face',id:'sleepy',name:'졸림',rarity:0},{kind:'hair',id:'silver',name:'은발',rarity:0},
  {kind:'outfit',id:'uniform',name:'기본 옷',rarity:0},{kind:'outfit',id:'hoodie',name:'후드티',rarity:1},
  {kind:'outfit',id:'pyjamas',name:'잠옷',rarity:1},{kind:'outfit',id:'labcoat',name:'연구원 가운',rarity:2},
  {kind:'face',id:'thinking',name:'생각',rarity:1},{kind:'face',id:'wink',name:'윙크',rarity:1},
  {kind:'hair',id:'brown',name:'갈색',rarity:1},{kind:'face',id:'shy',name:'부끄러움',rarity:1},
  {kind:'face',id:'smug',name:'의기양양',rarity:1},{kind:'hair',id:'navy',name:'남색',rarity:1},
  {kind:'face',id:'flustered',name:'당황',rarity:1},{kind:'hair',id:'pink',name:'분홍',rarity:1},
  {kind:'face',id:'sad',name:'슬픔',rarity:2},{kind:'hair',id:'lavender',name:'라벤더',rarity:2},
  {kind:'face',id:'angry',name:'화남',rarity:2},{kind:'hair',id:'mint',name:'민트',rarity:2},
  {kind:'face',id:'crying',name:'울음',rarity:3},{kind:'hair',id:'bluetip',name:'끝 파랑',rarity:3},
  {kind:'face',id:'cat',name:'고양이 눈',rarity:3},{kind:'hair',id:'peachtip',name:'끝 복숭아',rarity:3},
  // the robot head's screen faces (robot.mjs FACES): the five its moods use are open, the rest open by draws
  {kind:'robotFace',id:'robot-normal',name:'로봇 기본',rarity:0},{kind:'robotFace',id:'robot-happy',name:'로봇 웃음',rarity:0},
  {kind:'robotFace',id:'robot-heart',name:'로봇 하트',rarity:0},{kind:'robotFace',id:'robot-charging',name:'로봇 충전',rarity:0},
  {kind:'robotFace',id:'robot-surprised',name:'로봇 놀람',rarity:0},{kind:'robotFace',id:'robot-think',name:'로봇 생각',rarity:1},
  {kind:'robotFace',id:'robot-wink',name:'로봇 윙크',rarity:1},{kind:'robotFace',id:'robot-moved',name:'로봇 감동',rarity:2},
  {kind:'robotFace',id:'robot-sad',name:'로봇 슬픔',rarity:2},{kind:'robotFace',id:'robot-determined',name:'로봇 결의',rarity:3},
]);
/** The robot.mjs face name of a robot face item: 'robot-wink' → 'wink'. */
export const robotFaceName=id=>String(id).replace(/^robot-/,'');
/** The swatch colour shown next to each hair colour's name. */
export const HAIR_SWATCH=Object.freeze({silver:'#dcdde5',navy:'#2b3557',brown:'#9c5b33',pink:'#f4c6d1',lavender:'#d1c3f0',
  mint:'#b8e6cf',bluetip:'linear-gradient(#e6e7ee 45%,#6f95d8)',peachtip:'linear-gradient(#e6e7ee 45%,#f59a8a)'});
/** Which character the dashboard shows (settings → 캐릭터), and the robot's colours (homepage robot preview). */
export const CHARACTERS=Object.freeze(['live2d','robot','off']);
export const ROBOT_FRAMES=Object.freeze({white:'#ffffff',charcoal:'#4a515b',yellow:'#f5c542',mint:'#8fe3c6',pink:'#ffadc0',sky:'#9fd6ff'});
export const ROBOT_LEDS=Object.freeze({ice:'#7fe9ff',amber:'#ffb340',green:'#5df07a',pink:'#ffadc0',violet:'#b48cff'});
/** The robot's screen face for each mood. */
export const MOOD_ROBOT=Object.freeze({ok:'normal',happy:'happy',moved:'heart',charging:'charging',poke:'surprised'});
/** The face the app shows for each of 알디's moods (companion.mjs). */
export const MOOD_FACE=Object.freeze({ok:'neutral',happy:'laugh',moved:'laugh',charging:'sleepy',poke:'surprised'});

export const RARITY=Object.freeze({1:{name:'보통',weight:6},2:{name:'희귀',weight:3},3:{name:'특별',weight:1}});

// Draws, kept on this computer only: tickets spent and the items they opened.
export const DRAWS_KEY='aldy.character-draws.v1';
export function loadDraws(storage=globalThis.localStorage){
  try{const v=JSON.parse(storage?.getItem(DRAWS_KEY)??'null');
    return {used:Number.isInteger(v?.used)&&v.used>=0?v.used:0,owned:Array.isArray(v?.owned)?v.owned.filter(id=>ITEMS.some(i=>i.id===id&&i.rarity>0)):[]};}
  catch{return {used:0,owned:[]};}
}
export function saveDraws(draws,storage=globalThis.localStorage){try{storage?.setItem(DRAWS_KEY,JSON.stringify(draws));}catch{}}
/** owned: a Set (or array) of drawn item ids. */
export const isOpen=(item,owned=[])=>item.rarity===0||new Set(owned).has(item.id);
/**
 * One draw: a locked item picked with weight 6 / 3 / 1 by rarity (보통 / 희귀 / 특별). random: () => [0,1).
 * Returns the item, or null when nothing is locked.
 */
export function drawItem(owned,random=Math.random){
  const locked=ITEMS.filter(i=>!isOpen(i,owned));if(!locked.length)return null;
  const total=locked.reduce((n,i)=>n+RARITY[i.rarity].weight,0);let x=random()*total;
  for(const i of locked){x-=RARITY[i.rarity].weight;if(x<0)return i;}
  return locked.at(-1);
}
/** Chance that the next draw opens this item, as a percentage (shown next to locked items). */
export function drawChance(item,owned){
  const locked=ITEMS.filter(i=>!isOpen(i,owned));if(isOpen(item,owned))return 0;
  return RARITY[item.rarity].weight/locked.reduce((n,i)=>n+RARITY[i.rarity].weight,0)*100;
}

// The learner's choice, kept on this computer only. A choice that is not open (yet) falls back to the default.
export const PREFS_KEY='aldy.character.v1';
export function normalizePrefs(raw,owned=[]){
  const value=raw&&typeof raw==='object'?raw:{};
  const open=(kind,id)=>ITEMS.some(item=>item.kind===kind&&item.id===id&&isOpen(item,owned));
  const character=CHARACTERS.includes(value.character)?value.character:value.on===false?'off':'live2d';
  return {character,face:open('face',value.face)?value.face:'neutral',hair:open('hair',value.hair)?value.hair:'silver',
    outfit:open('outfit',value.outfit)?value.outfit:'uniform',frame:Object.hasOwn(ROBOT_FRAMES,value.frame)?value.frame:'white',
    led:Object.hasOwn(ROBOT_LEDS,value.led)?value.led:'ice',robotFace:open('robotFace',value.robotFace)?value.robotFace:'robot-normal'};
}
export function loadPrefs(owned=loadDraws().owned,storage=globalThis.localStorage){
  try{return normalizePrefs(JSON.parse(storage?.getItem(PREFS_KEY)??'null'),owned);}catch{return normalizePrefs(null,owned);}
}
export function savePrefs(prefs,storage=globalThis.localStorage){try{storage?.setItem(PREFS_KEY,JSON.stringify(prefs));}catch{}}
