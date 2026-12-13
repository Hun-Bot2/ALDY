import test from 'node:test';import assert from 'node:assert/strict';
import {activityWindow} from '../public/analytics.mjs';

test('activity map shows the 12 months ending with the selected month, so December runs into the next January',()=>{
 assert.deepEqual(activityWindow('2026-12','2026-12-10'),{first:'2026-01-01',last:'2026-12-31',rolling:true});
 assert.deepEqual(activityWindow('2027-01','2027-01-03'),{first:'2026-02-01',last:'2027-01-31',rolling:true});
 assert.deepEqual(activityWindow('','2027-03-15'),{first:'2026-04-01',last:'2027-03-31',rolling:true});
 assert.deepEqual(activityWindow('2026','2027-01-03'),{first:'2026-01-01',last:'2026-12-31',rolling:false});
 assert.equal(activityWindow('2028-02','2028-02-01').last,'2028-02-29');
});
