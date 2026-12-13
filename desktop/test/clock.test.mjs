import test from 'node:test';
import assert from 'node:assert/strict';
import {formatClock,installClock} from '../ui/clock.mjs';

test('clock shows local HH:MM:SS with zero padding, 24-hour',()=>{
  assert.equal(formatClock(new Date(2026,11,14,7,5,9)),'07:05:09');
  assert.equal(formatClock(new Date(2026,11,14,23,59,59)),'23:59:59');
});
test('clock writes text and datetime, and stops',()=>{
  const attrs={},el={textContent:'',setAttribute:(k,v)=>{attrs[k]=v;}};
  const stop=installClock(el,()=>new Date(2026,11,14,13,4,0,250));
  assert.equal(el.textContent,'13:04:00');assert.equal(attrs.datetime,'2026-12-14T13:04:00');stop();
});
