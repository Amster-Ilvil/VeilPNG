import test from 'node:test';
import assert from 'node:assert/strict';
import {hasChangedCoverLayout} from '../docs/cover-consistency.mjs';
const W=420,H=470;
function setup(shade){
 const mask=new Uint8Array(W*H),rgba=new Uint8Array(W*H*4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const i=y*W+x,v=x>18&&x<W-19&&y>20&&y<H-21;mask[i]=v?1:0;
  rgba.set(v?[shade,shade,shade,255]:[45,125,220,255],4*i);
 }
 const edit=(lx,ly,rx,ry,value)=>{for(let y=ly;y<ry;y++)for(let x=lx;x<rx;x++)rgba.set([value,value,value,255],4*(y*W+x));};
 return {rgba,mask,edit,has:()=>hasChangedCoverLayout(mask,W,H,rgba,W,H,shade)};
}
for(const shade of [0,255]){
 test('recognizes a coherent gap in a mostly retained cover for shade '+shade,()=>{
  const s=setup(shade);
  s.edit(163,163,233,233,255-shade);
  assert.equal(s.has(),true);
 });
}
test('nominal cover, isolated speckle and compression wobble do not report a gap',()=>{
 const s=setup(0);
 assert.equal(s.has(),false);
 s.edit(48,46,372,390,16);
 s.edit(163,163,165,165,240);
 assert.equal(s.has(),false);
});
test('a mismatched image is not mislabeled as an edited coherent cover',()=>{
 const s=setup(0);
 s.edit(28,30,390,430,165);
 assert.equal(s.has(),false);
});
