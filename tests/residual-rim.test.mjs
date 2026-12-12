import test from 'node:test';
import assert from 'node:assert/strict';
import {settleResidualRim,closeProjectedBorder} from '../docs/residual-rim.mjs';
import {matchScreenTransition} from '../docs/screen-transition.mjs';
import {restoreInterMaskSliver} from '../docs/inter-mask-sliver.mjs';
const w=128,h=112;
function fixture(shade=0,edge=30){
 const s=new Uint8ClampedArray(w*h*4),r=s.slice(),m=new Uint8Array(w*h);
 const tint=v=>shade?255-v:v;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=x+y*w;m[i]=+(x>=edge&&x<100&&y>=8&&y<h-8);
  s.fill(tint(185),i*4,i*4+3);r.fill(m[i]?shade:tint(185),i*4,i*4+3);
  s[i*4+3]=r[i*4+3]=255;
 }
 const put=(x,y,v)=>r.fill(tint(v),4*(y*w+x),4*(y*w+x)+3);
 return {s,r,m,tint,put};
}
for(const shade of [0,255]){
 for(const value of [154,214])test('signed error '+value+' on cover '+shade+' does not erase a crossing',()=>{
  const {s,r,m,tint,put}=fixture(shade);
  for(let y=9;y<h-8;y++)put(29,y,value);
  for(let x=10;x<30;x++)put(x,55,12);
  const out=r.slice();
  assert.ok(settleResidualRim(s,r,out,m,w,h,shade,4)>74);
  assert.equal(out[4*(35*w+29)],tint(185));
  for(let x=10;x<30;x++)assert.equal(out[4*(55*w+x)],tint(12));
  assert.equal(settleResidualRim(s,r,out,m,w,h,shade,0),0);
 });
 test('only close a strongly backed, projected one-cell border, '+shade,()=>{
  const {s,r,m,put}=fixture(shade,1),srcMask=m.slice();
  for(let y=8;y<h-8;y++){put(0,y,0);srcMask[w*y]=1;}
  const run=(g,mat,limit=6)=>closeProjectedBorder(s,r,r.slice(),m,w,h,shade,limit,g,w,h,mat);
  const off=[1,0,.8,0];assert.equal(run(srcMask,off),h-16);
  assert.equal(run(m,off),0);assert.equal(run(srcMask,[1,0,0,0]),0);
  assert.equal(run(srcMask,off,0),0);
  for(let y=8;y<h-8;y++)put(0,y,60);
  assert.equal(run(srcMask,off),0);
 });
 test('an opaque shifted edge with a repeated shoulder is distinct from a rule',()=>{
  const {s,r,m,tint,put}=fixture(shade);
  for(let y=9;y<h-8;y++){put(29,y,0);put(28,y,88);}
  for(let x=12;x<30;x++)put(x,45,3);
  const out=r.slice();settleResidualRim(s,r,out,m,w,h,shade,2);
  assert.equal(out[4*(40*w+29)],tint(185));
  for(let x=12;x<30;x++)assert.equal(out[4*(45*w+x)],tint(3));
 });
}
test('isolated dark mark, transparent pixels and distant lettering survive',()=>{
 const {s,r,m,put}=fixture();
 for(let y=14;y<19;y++)put(29,y,0);
 const out=r.slice();assert.equal(settleResidualRim(s,r,out,m,w,h,0,6),0);
 for(let y=9;y<h-8;y++){put(29,y,207);put(21,y,0);}
 r[4*(34*w+29)+3]=0;out.set(r);
 settleResidualRim(s,r,out,m,w,h,0,6);
 assert.equal(out[4*(34*w+29)],207);
 for(let y=9;y<h-8;y++)assert.equal(out[4*(y*w+21)],0);
});
test('shifted two-pixel JPEG corridor requires a matching displaced peak',()=>{
 const {s,r,m}=fixture();
 for(let y=15;y<92;y++)for(let x=52;x<=54;x++){
  const i=y*w+x;
  if(x<54)m[i]=0;
  s.set([227,198,181,255],4*i);
  r.set([[26,9,1,255],[177,154,140,255],[216,190,175,255]][x-52],4*i);
 }
 const out=r.slice();assert.ok(restoreInterMaskSliver(s,r,out,m,w,h,0,6)>110);
 assert.deepEqual(out.slice(4*(52+w*44),4*(54+w*44)),s.slice(4*(52+w*44),4*(54+w*44)));
 for(let y=15;y<92;y++)r.fill(0,4*(y*w+54),4*(y*w+54)+3);
 assert.equal(restoreInterMaskSliver(s,r,r.slice(),m,w,h,0,6),0);
});
test('screen correction needs two-sided monochrome texture, respects the core and ink',()=>{
 const {s,r,m}=fixture();
 assert.equal(matchScreenTransition(s,r,s.slice(),m,w,h),0);
 const out=s.slice();
 for(let i=0;i<m.length;i++){
  const polarity=((i%w+Math.floor(i/w))%2)?1:-1;
  s.fill(156+polarity*22,4*i,4*i+3);
  if(!m[i])r.fill(156+polarity*52,4*i,4*i+3);
 }
 s.fill(1,4*(w*45+35),4*(w*45+35)+3);out.set(s);
 assert.ok(matchScreenTransition(s,r,out,m,w,h)>100);
 assert.equal(out[4*(w*45+35)],1);
 for(let i=0;i<m.length;i++)if(!m[i]||i%w>=54&&i%w<76&&Math.floor(i/w)>32&&Math.floor(i/w)<79)assert.equal(out[i*4],s[i*4]);
 for(let i=0;i<m.length;i++)r[4*i]=0;
 assert.equal(matchScreenTransition(s,r,s.slice(),m,w,h),0);
});
