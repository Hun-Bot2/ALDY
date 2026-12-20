import test from 'node:test';
import assert from 'node:assert/strict';
import {drawTickets,aboveLevel} from '../mastery/draw-tickets.mjs';

test('a solve counts when the problem was above the learner, on the platform\'s own scale',()=>{
  assert.equal(aboveLevel({difficulty:7,learner:6}).above,true);assert.equal(aboveLevel({difficulty:6,learner:6}).above,false,'own level is not above');
  assert.equal(aboveLevel({difficulty:1400,learner:1308}).above,true);assert.equal(aboveLevel({difficulty:1400,learner:null}).above,false,'no estimate, no ticket');
});
test('Baekjoon: one ticket per solve above the level estimated from the solves before it',()=>{
  const obs=(id,day)=>({problem_key:`baekjoon:${id}`,platform:'baekjoon',completed_on:day,title:String(id)});
  const cache={1:{level:10},2:{level:10},3:{level:11},4:{level:3},5:{level:13}};
  const r=drawTickets({observations:[obs(1,'2026-12-01'),obs(2,'2026-12-02'),obs(3,'2026-12-03'),obs(4,'2026-12-04'),obs(5,'2026-12-18')],cache,today:'2026-12-18'});
  // default level 6 (Silver V) until three solves: 10, 10, 11 are above it; then about Silver I: the Bronze is not, 13 is
  assert.equal(r.policy,'draw-ticket-v3');assert.deepEqual(r.recent.map(s=>s.problem_key),['baekjoon:5','baekjoon:3','baekjoon:2','baekjoon:1']);
  assert.equal(r.tickets,4);assert.equal(r.today_tickets,1);
});
test('Codeforces: above the engine\'s practice ability at the time; LeetCode gives none; AI help is not looked at',()=>{
  const p=(id,rating)=>[`codeforces:${id}`,{platform:'codeforces',difficulty_value:rating,difficulty_kind:'cf_rating'}];
  const catalog={problems:new Map([p('1A',1200),p('2A',1200),p('3A',1500)]),aliases:new Map()};
  const obs=(id,day,rating,extra={})=>({problem_key:`codeforces:${id}`,platform:'codeforces',completed_on:day,rating,title:id,...extra});
  const r=drawTickets({catalog,today:'2026-12-03',observations:[obs('1A','2026-12-01',1200,{ai_help:true}),obs('2A','2026-12-02',1200),obs('3A','2026-12-03',1500),
    {problem_key:'leetcode:two-sum',platform:'leetcode',completed_on:'2026-12-03',title:'Two Sum'}]});
  // default prior 1000: 1200 is above (with AI help, still a ticket); the ability then rises past 1200, so the second
  // 1200 is not; 1500 is above again
  assert.deepEqual(r.recent.map(s=>s.problem_key),['codeforces:3A','codeforces:1A']);assert.equal(r.tickets,2);
  assert.ok(r.levels.codeforces.rating>1500,'after all three the ability is past 1500: '+JSON.stringify(r.levels));
});
