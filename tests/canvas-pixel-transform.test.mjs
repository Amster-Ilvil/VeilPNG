import test from 'node:test';
import assert from 'node:assert/strict';
import {transform,canvasPixelTransform} from '../docs/registration.mjs';
import {frameMatrix} from '../docs/frame-resize.mjs';
test('same source pixel center maps to same target pixel center for Canvas, mask and registration',()=>{
 for(const m of [[1,0,0,0],[1.649355726,.000362819,.33353228,.05120605],[.8,-.19,13,-.5],frameMatrix(1008,1433,1662,2364)]){
  const [a,b,c,d,e,f]=canvasPixelTransform(m);
  for(const [x,y] of [[0,0],[4,5],[55,37],[1007,1432]]){
   const [u,v]=transform(m,x,y);
   assert.ok(Math.abs(a*(x+.5)+c*(y+.5)+e-(u+.5))<1e-9);
   assert.ok(Math.abs(b*(x+.5)+d*(y+.5)+f-(v+.5))<1e-9);
  }
 }
});
