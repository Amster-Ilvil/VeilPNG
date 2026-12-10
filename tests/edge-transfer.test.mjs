import {test} from 'node:test';
import assert from 'node:assert/strict';
import {restoreTransferEdges} from '../docs/edge-transfer.mjs';
function page(shade=0,width=2,texture=false){
 const w=128,h=116,s=new Uint8ClampedArray(w*h*4),r=new Uint8ClampedArray(s.length),out=new Uint8ClampedArray(s.length),m=new Uint8Array(w*h);
 const distances=[],bounds=[24,24,102,89];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,p=i*4,[l,t,a,b]=bounds;
 const v=(shade?57:203)+(texture?(x*7+y*13)%17:0);
 s.set([v,v+6,v+12,255],p);r.set(s.subarray(p,p+4),p);
 const withinX=x>=l&&x<=a,withinY=y>=t&&y<=b;
 if(!withinX&&!withinY)continue;
 const d=withinX&&withinY?-Math.min(x-l,a-x,y-t,b-y):Math.max(x<l?l-x:x-a,y<t?t-y:y-b);
 if(d<=0)m[i]=1;
 const alpha=d<0?1:d===0?.85:d===1?(width===1?.52:.93):d===2&&width===2?.32:0;
 for(let c=0;c<3;c++)r[p+c]=Math.round(v+6*c+(shade-v-6*c)*alpha);
 if(d>0&&d<=width)distances.push(i);
 }out.set(r);for(let i=0;i<m.length;i++)if(m[i])out.set(s.subarray(4*i,4*i+4),4*i);return{w,h,s,r,m,out,distances,bounds};
}
for(const shade of [0,255])for(const width of [1,2])test('edge transfer returns exact clean pixels, cover '+shade+' width '+width,()=>{
 const a=page(shade,width,true),b=a.out.slice(),q=restoreTransferEdges(a.s,a.r,b,a.m,a.w,a.h,shade,2);
 assert.equal(q.radius,width);assert.deepEqual(b,a.s);assert.ok(q.changed>200);
});
test('no writes outside approved two rows or inside protected core; detached strokes and alpha retained',()=>{
 const a=page(),{w,r,s,m}=a;for(let y=42;y<62;y++){const p=4*(y*w+20);r.set([10,10,10,255],p);a.out.set(r.slice(p,p+4),p);}
 const q=4*(53*w+23);r[q+3]=128;a.out[q+3]=128;
 const untouched=a.out.slice();restoreTransferEdges(s,r,a.out,m,a.w,a.h,0,2);
 assert.equal(a.out[q+3],128);
 const allowed=new Set(a.distances);for(let i=0;i<m.length;i++)if(!allowed.has(i))assert.deepEqual(a.out.subarray(4*i,4*i+4),untouched.subarray(4*i,4*i+4));
});
test('strict boundary disables writes',()=>{const a=page();const b=a.out.slice();assert.deepEqual(restoreTransferEdges(a.s,a.r,a.out,a.m,a.w,a.h,0,0),{changed:0,radius:0});assert.deepEqual(a.out,b);});
test('short attached ink without a coherent band is left alone',()=>{
 const a=page();for(let i=0;i<a.m.length;i++)if(!a.m[i])a.r.set(a.s.subarray(4*i,4*i+4),4*i);
 for(let y=44;y<54;y++)a.r.set([42,43,45,255],4*(y*a.w+23));a.out.set(a.r);const b=a.out.slice();
 assert.equal(restoreTransferEdges(a.s,a.r,a.out,a.m,a.w,a.h,0,2).changed,0);assert.deepEqual(a.out,b);
});

test('a longer, isolated translucent rule is not evidence of a whole mask edge',()=>{
 const a=page();for(let i=0;i<a.m.length;i++)if(!a.m[i])a.r.set(a.s.subarray(4*i,4*i+4),4*i);
 for(let y=36;y<59;y++){const p=4*(y*a.w+23);for(let c=0;c<3;c++)a.r[p+c]=Math.round(.56*a.s[p+c]);}a.out.set(a.r);const b=a.out.slice();
 assert.equal(restoreTransferEdges(a.s,a.r,a.out,a.m,a.w,a.h,0,2).changed,0);assert.deepEqual(a.out,b);
});
