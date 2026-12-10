import test from 'node:test';
import assert from 'node:assert/strict';
import {matchHalftoneEdge} from '../docs/halftone-edge.mjs';
function make(kind='dot',gain=2.4){
 const w=148,h=116,n=w*h,src=new Uint8ClampedArray(4*n),ret=src.slice(),mask=new Uint8Array(n);
 let seed=9073;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,p=i*4,inside=(mask[i]=x>=24&&x<124&&y>=25&&y<91);seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const a=kind==='dot'?24*(Math.cos(x*2*Math.PI/5)*Math.cos(y*2*Math.PI/5)):kind==='flat'?0:kind==='slope'?(x-74)*.3:(seed/2**32-.5)*32;
  const z=Math.round(170+a),r=inside?0:Math.round(170+a*gain);src.set([z,z,z,255],p);ret.set([r,r,r,255],p);
 }
 const out=ret.slice();for(let i=0;i<n;i++)if(mask[i])out.set(src.subarray(4*i,4*i+4),4*i);
 return {src,ret,mask,out,w,h};
}
test('only feather deliberate inward dot strength; protect alpha, linework, deep source, every outside value',()=>{
 const {src,ret,mask,out,w,h}=make();const ink=[];
 for(let y=25;y<58;y++){const i=y*w+60;ink.push(i);src.set([9,9,9,255],4*i);out.set(src.subarray(4*i,4*i+4),4*i);}
 const before=out.slice();const result=matchHalftoneEdge(src,ret,out,mask,w,h);assert.ok(result.blocks&&result.changed>100);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,depth=Math.min(x-23,124-x,y-24,91-y);if(!mask[i]||depth>16)assert.deepEqual(out.subarray(4*i,4*i+4),before.subarray(4*i,4*i+4));assert.equal(out[i*4+3],255);}
 for(const i of ink)for(let yy=-1;yy<=1;yy++)for(let xx=-1;xx<=1;xx++){let p=4*(i+yy*w+xx);assert.deepEqual(out.slice(p,p+4),before.slice(p,p+4));}
});
for (const [kind,gain] of [['flat',2.4],['slope',2],['noise',2],['dot',1]])test('abstain from '+kind+' with gain '+gain,()=>{
 const {src,ret,out,mask,w,h}=make(kind,gain),before=out.slice();assert.equal(matchHalftoneEdge(src,ret,out,mask,w,h).changed,0);assert.deepEqual(out,before);
});
