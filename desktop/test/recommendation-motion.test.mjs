import test from 'node:test';
import assert from 'node:assert/strict';
import {tracePrefix,rebaseTrace,RETURN_DURATION} from '../ui/recommendation/motion.ts';

test('reverse interpolation retraces a bent path instead of cutting to the home endpoint',()=>{
 const trace=[{x:0,y:0},{x:100,y:0},{x:100,y:100}];
 assert.deepEqual(tracePrefix(trace,.75),[{x:0,y:0},{x:100,y:0},{x:100,y:50}]);
 assert.deepEqual(tracePrefix(trace,.5).at(-1),{x:100,y:0});
 assert.deepEqual(tracePrefix(trace,.25).at(-1),{x:50,y:0});
 assert.deepEqual(tracePrefix(trace,0),[{x:0,y:0}]);
 assert.deepEqual(tracePrefix(trace,1),trace);assert.equal(RETURN_DURATION,2000);
 assert.deepEqual(trace,[{x:0,y:0},{x:100,y:0},{x:100,y:100}]);
});
test('repeated points, empty paths, and multiple drag segments remain finite and interruption-safe',()=>{
 assert.deepEqual(tracePrefix([],1),[]);
 assert.deepEqual(tracePrefix([{x:1,y:2},{x:1,y:2}],.5),[{x:1,y:2}]);
 const trace=[{x:0,y:0},{x:100,y:0},{x:100,y:100},{x:40,y:100}];
 const interrupted=tracePrefix(trace,.6);
 assert.equal(interrupted.at(-1).x,100);assert.ok(Math.abs(interrupted.at(-1).y-56)<1e-10);
 const continued=[...interrupted,{x:200,y:56}];
 assert.deepEqual(tracePrefix(continued,0),[{x:0,y:0}]);
 assert.deepEqual(tracePrefix(trace,-1),[{x:0,y:0}]);
 assert.deepEqual(tracePrefix(trace,2),trace);
});
test('responsive rebasing preserves path shape and displacement around the new default home',()=>{
 const path=[{x:.4,y:.3},{x:.6,y:.3},{x:.6,y:.7}];
 const next=rebaseTrace(path,{x:.4,y:.3},{x:.5,y:.4});
 for(let i=0;i<path.length;i++){
  assert.ok(Math.abs(next[i].x-path[i].x-.1)<1e-12);
  assert.ok(Math.abs(next[i].y-path[i].y-.1)<1e-12);
 }
 assert.deepEqual(path,[{x:.4,y:.3},{x:.6,y:.3},{x:.6,y:.7}]);
});
