import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreCanvasEdgeSliver} from '../docs/canvas-edge-sliver.mjs';
const w=100,h=160;
function setup(shade=0,off=3){
 const mask=new Uint8Array(w*h),s=new Uint8ClampedArray(w*h*4),r=new Uint8ClampedArray(s.length);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x, art=shade===0?[107,128,147,255]:[100,110,120,255];s.set(art,i*4);
  mask[i]=+(x>=off&&x<60&&y>=15&&y<145);
  r.set(mask[i]?[shade,shade,shade,255]:art,i*4);
  if(x<off&&y>=25&&y<125)r.set(shade===0?[56,82,133,255]:[142,146,157,255],i*4);
 }
 const out=r.slice();
 return {mask,s,r,out,apply:()=>restoreCanvasEdgeSliver(s,r,out,mask,w,h,shade,3)};
}
for(const shade of [0,255])test('repairs bounded page-border sliver while preserving all farther/non-cover pixels '+shade,()=>{
 const x=setup(shade);assert.ok(x.apply()>250);
 for(let i=0;i<w*h;i++)if(i%w>=3||i<w*25||i>=w*125)assert.deepEqual(x.out.slice(i*4,i*4+4),x.r.slice(i*4,i*4+4));
});
test('does not touch a wider or unbacked margin',()=>{
 const x=setup(0,4);assert.equal(x.apply(),0);
 const y=setup(); y.mask.fill(0);assert.equal(y.apply(),0);
});
test('does not erase a new solid cross-border stroke',()=>{
 const x=setup();for(let j=0;j<3;j++){const i=(72*w+j)*4;x.r.set([0,0,0,255],i);x.out.set([0,0,0,255],i);}
 x.apply();assert.deepEqual(Array.from(x.out.slice(72*w*4,72*w*4+12)),[0,0,0,255,0,0,0,255,0,0,0,255]);
});
