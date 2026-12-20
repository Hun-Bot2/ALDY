import test from 'node:test';
import assert from 'node:assert/strict';
import {LINES,companionMood} from '../public/companion.mjs';
import {ITEMS,MOOD_FACE,RARITY,normalizePrefs,loadPrefs,savePrefs,isOpen,drawItem,drawChance,loadDraws,saveDraws,robotFaceName} from '../public/character-unlocks.mjs';
import {dailyStreak} from '../public/learning-data.mjs';

const solve=date=>({layer:'actual',date,problem_key:'p'+date});
test('her mood follows the records and a fresh draw; a missed day resets the streak only',()=>{
  const days=Array.from({length:20},(_,i)=>solve(new Date(Date.UTC(2026,10,1+i)).toISOString().slice(0,10)));
  const s=dailyStreak(days,'2026-11-25');assert.deepEqual([s.days,s.total,s.idle_days],[0,20,5]);
  assert.equal(companionMood(s),'charging');
  const back=dailyStreak([...days,solve('2026-11-25'),solve('2026-11-25')],'2026-11-25');
  assert.deepEqual([back.total,companionMood(back)],[21,'happy'],'two records on one day are one day');
  assert.equal(companionMood({...back,opened:true}),'moved');
  const none=dailyStreak([],'2026-12-17');assert.deepEqual([none.total,none.idle_days,companionMood(none)],[0,null,'ok']);
});
test('draws open locked items only, rarer ones less often, until nothing is locked',()=>{
  const locked=ITEMS.filter(i=>i.rarity>0);assert.ok(locked.every(i=>RARITY[i.rarity]));
  const owned=[];let n=0;const seq=[0.01,0.5,0.99];
  for(let item;(item=drawItem(owned,()=>seq[n++%3]));)owned.push(item.id);
  assert.deepEqual(new Set(owned),new Set(locked.map(i=>i.id)),'every locked item comes up exactly once');assert.equal(owned.length,locked.length);
  assert.equal(drawItem(owned),null);
  const total=locked.reduce((s,i)=>s+RARITY[i.rarity].weight,0),common=locked.find(i=>i.rarity===1),special=locked.find(i=>i.rarity===3);
  assert.equal(drawChance(common,[]),6/total*100);assert.equal(drawChance(special,[]),1/total*100);assert.equal(drawChance(ITEMS[0],[]),0);
  // empirical check over many draws: a common item comes up about six times as often as a special one
  const hits={common:0,special:0};for(let i=0;i<60000;i++){const it=drawItem([]);if(it.id===common.id)hits.common++;if(it.id===special.id)hits.special++;}
  assert.ok(Math.abs(hits.common/hits.special-6)<1,`ratio ${hits.common/hits.special}`);
});
test('every mood has a line and an open face, and ids are unique',()=>{
  for(const mood of Object.keys(LINES)){const face=ITEMS.find(i=>i.kind==='face'&&i.id===MOOD_FACE[mood]);assert.ok(face&&isOpen(face,[]),mood);}
  assert.equal(new Set(ITEMS.map(i=>i.kind+':'+i.id)).size,ITEMS.length);
});
test('a saved choice that is not open falls back, and storage errors are harmless',()=>{
  assert.deepEqual(normalizePrefs({face:'cat',hair:'pink',on:false},['pink']),{character:'off',face:'neutral',hair:'pink',outfit:'uniform',frame:'white',led:'ice',robotFace:'robot-normal'});
  assert.deepEqual(normalizePrefs('junk',[]),{character:'live2d',face:'neutral',hair:'silver',outfit:'uniform',frame:'white',led:'ice',robotFace:'robot-normal'});
  assert.equal(normalizePrefs({outfit:'labcoat'},[]).outfit,'uniform');assert.equal(normalizePrefs({outfit:'labcoat'},['labcoat']).outfit,'labcoat');
  const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  savePrefs({character:'live2d',face:'wink',hair:'brown'},storage);
  assert.deepEqual(loadPrefs(['wink','brown'],storage),{character:'live2d',face:'wink',hair:'brown',outfit:'uniform',frame:'white',led:'ice',robotFace:'robot-normal'});
  assert.deepEqual(loadPrefs([],storage),{character:'live2d',face:'neutral',hair:'silver',outfit:'uniform',frame:'white',led:'ice',robotFace:'robot-normal'});
  assert.deepEqual(loadPrefs([],{getItem(){throw new Error('blocked');}}),{character:'live2d',face:'neutral',hair:'silver',outfit:'uniform',frame:'white',led:'ice',robotFace:'robot-normal'});
  saveDraws({used:2,owned:['wink','nope','neutral']},storage);assert.deepEqual(loadDraws(storage),{used:2,owned:['wink']},'unknown or starting ids are dropped');
  assert.deepEqual(loadDraws({getItem(){throw new Error('blocked');}}),{used:0,owned:[]});
});
test('robot faces open like her looks; a closed one falls back to the plain face',()=>{
  assert.equal(normalizePrefs({robotFace:'robot-wink'},[]).robotFace,'robot-normal');assert.equal(normalizePrefs({robotFace:'robot-wink'},['robot-wink']).robotFace,'robot-wink');
  assert.equal(normalizePrefs({robotFace:'robot-heart'},[]).robotFace,'robot-heart','the mood faces are open from the start');
});
test('the dashboard character is Live2D, the robot or none; old saves keep their off switch',()=>{
  assert.equal(normalizePrefs({on:false},[]).character,'off');assert.equal(normalizePrefs({character:'robot',frame:'mint',led:'violet'},[]).character,'robot');
  assert.deepEqual([normalizePrefs({frame:'gold',led:'x'},[]).frame,normalizePrefs({frame:'gold',led:'x'},[]).led],['white','ice']);
});
test('the app copy of the rig names every face and hair colour, and its export every outfit and the salute',async()=>{
  const {readFile}=await import('node:fs/promises');
  const src=await readFile(new URL('../public/character.mjs',import.meta.url),'utf8');
  for(const item of ITEMS.filter(i=>i.kind!=='outfit'&&i.kind!=='robotFace'))assert.match(src,new RegExp(`\\b${item.id}\\b`),item.id);
  // every robot face item names a face the robot head draws
  const {FACES}=await import('../public/robot.mjs');
  for(const item of ITEMS.filter(i=>i.kind==='robotFace'))assert.ok(FACES.includes(robotFaceName(item.id)),item.id);
  const rig=JSON.parse(await readFile(new URL('../public/character/rig.json',import.meta.url),'utf8'));
  for(const item of ITEMS.filter(i=>i.kind==='outfit'&&i.id!=='uniform'))assert.ok(rig.outfits[item.id],item.id);
  assert.equal(rig.salute.length,2);
});
