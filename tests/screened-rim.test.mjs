import {test} from 'node:test';
import assert from 'node:assert/strict';
import {restoreScreenedRim} from '../docs/screened-rim.mjs';
function fixture(shade,fringe=true,axis=0){
 const w=168,h=168,m=new Uint8Array(w*h),s=new Uint8ClampedArray(w*h*4),r=s.slice(),out=s.slice();
 const period=5,level=(x,y,phase)=>Math.round(196+36*Math.cos(2*Math.PI*(x+2*y+phase)/period));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,normal=axis===0?y:axis===1?x:axis===2?w-1-x:h-1-y,tangent=axis%3===0?x:y;
  const val=(v)=>shade?255-v:v, v=val(level(x,y,0)),rv=val(level(x,y,2));
  s.set([v,v,v,255],4*i);
  const alpha=tangent>=20&&tangent<145?(normal>=62&&normal<=124?1:fringe&&normal===61?.84:fringe&&normal===60?.17:0):0;
  if(normal>=62&&normal<=124&&tangent>=20&&tangent<145)m[i]=1;
  const b=Math.round(rv+(shade-rv)*alpha);r.set([b,b,b,255],4*i);
  out.set(m[i]?s.subarray(4*i,4*i+4):r.subarray(4*i,4*i+4),4*i);
 }
 return {m,s,r,out,w,h};
}
for(const [axis,shade] of [[0,0],[1,255],[2,0],[3,255]])test('repairs a phase-shifted screentone for orientation '+axis+' shade '+shade,()=>{
 const {m,s,r,out,w,h}=fixture(shade,true,axis),prev=out.slice();
 const q=restoreScreenedRim(s,r,out,m,w,h,shade,2);assert.ok(q.changed>=95);assert.equal(q.radius,2);
 for(let i=0;i<m.length;i++){
  if(out[4*i]===prev[4*i])continue;
  assert.equal(m[i],0);const x=i%w,y=Math.floor(i/w),normal=axis===0?y:axis===1?x:axis===2?w-1-x:h-1-y;
  assert.ok(normal===60||normal===61);assert.ok(Math.abs(out[4*i]-s[4*i])<=6);
 }
});
test('clean phase difference or a short overlapping line is not evidence of a mask fringe',()=>{
 const {m,s,r,out,w,h}=fixture(0,false);
 for(let x=48;x<72;x++){const i=(61*w+x)*4;r.fill(30,i,i+3);out.fill(30,i,i+3);}
 const prev=out.slice();assert.equal(restoreScreenedRim(s,r,out,m,w,h,0,2).changed,0);assert.deepEqual(out,prev);
});
test('exact opt-out does not touch RGB',()=>{
 const {m,s,r,out,w,h}=fixture(0),prev=out.slice();assert.equal(restoreScreenedRim(s,r,out,m,w,h,0,0).changed,0);assert.deepEqual(out,prev);
});
