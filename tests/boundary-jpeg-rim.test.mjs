import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreBoundary} from '../docs/return-boundary.mjs';
function fixture(shade=0){
 const w=120,h=112,s=new Uint8ClampedArray(w*h*4),m=new Uint8Array(w*h),r=new Uint8ClampedArray(s.length);
 for(let i=0;i<w*h;i++){s.set([210,216,222,255],4*i);r.set(s.subarray(4*i,4*i+4),4*i);}
 const paint=(i,alpha)=>{for(let c=0;c<3;c++)r[4*i+c]=Math.round(s[4*i+c]+(shade-s[4*i+c])*alpha);};
 const ring=[];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=y*w+x;
  if(x>=18&&x<=93&&y>=16&&y<=91){m[i]=1;paint(i,1);}
  else if((((x===17||x===94)&&y>=16&&y<=91)||((y===15||y===92)&&x>=18&&x<=93))){ring.push(i);paint(i,.92);}
 }
 return {w,h,s,m,r,ring,paint};
}
for(const shade of [0,255])test('JPEG near-opaque border '+shade,()=>{
 const a=fixture(shade);if(shade===255){ // dark paper for the white-cover test
 for(let i=0;i<a.w*a.h;i++){a.s.set([55,56,57,255],4*i);a.r.set(a.s.subarray(4*i,4*i+4),4*i);if(a.m[i])a.paint(i,1);}
 for(const i of a.ring)a.paint(i,.92);
 }
 const {w,h,s,m,r,ring}=a, q=restoreBoundary(s,r,m,w,h);
 assert.ok(q.rim>=ring.length*.95);for(const i of ring)assert.deepEqual(q.data.slice(4*i,4*i+4),s.slice(4*i,4*i+4));
 const exact=restoreBoundary(s,r,m,w,h,{exact:true});
 for(let i=0;i<m.length;i++)if(!m[i]){assert.deepEqual(exact.data.subarray(4*i,4*i+4),r.subarray(4*i,4*i+4));}
});
test('detached and short attached ink unchanged',()=>{
 const {w,h,s,r,m,ring,paint}=fixture();for(const i of ring)r.set(s.subarray(i*4,i*4+4),i*4);
 for(let y=30;y<62;y++)paint(y*w+15,1);for(let y=43;y<52;y++)paint(y*w+17,.92);
 const q=restoreBoundary(s,r,m,w,h);for(let i=0;i<m.length;i++)if(!m[i])assert.deepEqual(q.data.subarray(i*4,i*4+4),r.subarray(i*4,i*4+4));
});
test('a 21-pixel attached dark stroke is not a JPEG rim',()=>{
 const {w,h,s,r,m,ring,paint}=fixture();for(const i of ring)r.set(s.subarray(i*4,i*4+4),i*4);
 for(let y=40;y<61;y++)paint(y*w+17,.92);
 const q=restoreBoundary(s,r,m,w,h);for(let i=0;i<m.length;i++)if(!m[i])assert.deepEqual(q.data.subarray(4*i,4*i+4),r.subarray(4*i,4*i+4));
});
test('coherent tint against changed paper uses the returned tone, with exterior text intact',()=>{
 const {w,h,s,r,m,ring}=fixture();const clean=new Uint8ClampedArray(r.length);
 for(let i=0;i<m.length;i++){
  clean.set([190,196,202,255],4*i);
  if(!m[i])r.set(clean.subarray(4*i,4*i+4),4*i);
 }
 for(const i of ring)for(let c=0;c<3;c++)r[4*i+c]=Math.round(clean[4*i+c]*.6);
 const shape=[...Array(10)].map((_,q)=>(38+q)*w+14);
 for(const i of shape)r.set([12,14,17,255],4*i);
 const q=restoreBoundary(s,r,m,w,h);for(const i of ring){const x=i%w,y=Math.floor(i/w);if(x===17&&y>=38&&y<48)continue;assert.deepEqual(q.data.slice(4*i,4*i+4),clean.slice(4*i,4*i+4));}
 for(const i of shape)assert.deepEqual(q.data.slice(4*i,4*i+4),r.slice(4*i,4*i+4));
});
