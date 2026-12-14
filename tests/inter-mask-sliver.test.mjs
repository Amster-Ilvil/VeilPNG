import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreInterMaskSliver} from '../docs/inter-mask-sliver.mjs';
function gap({shift=true,width=2,shade=0}={}){
 const w=120,h=65,m=new Uint8Array(w*h),s=new Uint8ClampedArray(w*h*4),r=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,p=i*4;m[i]=+(x>=5&&x<=114&&(y>=8&&y<25||y>=25+width&&y<=51));
  for(let c=0;c<3;c++){let source=[170,152,141][c];if(shade===255)source=255-source;
   s[p+c]=source;r[p+c]=m[i]?shade:source;
   if(x>=5&&x<=114&&y>=25&&y<25+width)r[p+c]=Math.round(.8*shade+.2*source);
   if(shift&&x>=5&&x<=114&&y===25+width)r[p+c]=source;
  }s[p+3]=r[p+3]=255;
 } return {w,h,m,s,r};
}
for(const shade of [0,255])test('verified shifted thin-gap signal on a '+shade+' mask is restored only on its exposed corridor',()=>{
 const {s,r,m,w,h}=gap({shade}),out=new Uint8ClampedArray(r);for(let y=25;y<=26;y++)for(let x=37;x<=42;x++)out[4*(w*y+x)]=r[4*(w*y+x)]=shade===0?255:0;
 const n=restoreInterMaskSliver(s,r,out,m,w,h,shade,6);assert.ok(n>120);assert.deepEqual(out.slice(4*(25*w+70),4*(25*w+70)+4),s.slice(4*(25*w+70),4*(25*w+70)+4));assert.equal(out[4*(25*w+40)],r[4*(25*w+40)]);
 for(let i=0;i<m.length;i++)if(m[i]||Math.floor(i/w)<25||Math.floor(i/w)>26)assert.deepEqual(out.slice(i*4,i*4+4),r.slice(i*4,i*4+4));
});
test('unshifted new rule and a broad corridor are not recoverable evidence',()=>{
 for(const setup of [{shift:false},{width:9}]){const {s,r,m,w,h}=gap(setup),out=new Uint8ClampedArray(r);assert.equal(restoreInterMaskSliver(s,r,out,m,w,h,0,6),0);assert.deepEqual(out,r);}
});

function threePx({shade=0,flip=false,spill=true}={}){
 const v=gap({shade,width:3,shift:false}),{w,m,s,r}=v;
 for(let x=7;x<=112;x++)for(let k=-1;k<=3;k++){
  const y=25+(flip?2-k:k),p=4*(w*y+x);
  for(let c=0;c<3;c++){
   // The original screentone is not uniform across the gap.
   const src=s[p+c]=s[p+c]+((x+y)%8-4)*4;
   const u=[0,.10,.91,1,.5][k+1];
   r[p+c]=Math.round(shade+(src-shade)*(spill?u:k>=0&&k<=2?u:0));
  }
 }
 return v;
}
for(const [shade,flip] of [[0,false],[255,true]])test('three-pixel split cover cleans the verified displaced shoulder without touching its banks '+shade,()=>{
 const {s,r,m,w,h}=threePx({shade,flip}),out=r.slice();
 assert(restoreInterMaskSliver(s,r,out,m,w,h,shade,6)>110);
 for(let i=0;i<m.length;i++)if(Math.floor(i/w)<25||Math.floor(i/w)>27||m[i])assert.equal(out[i*4],r[i*4]);
 assert.deepEqual(out.slice(4*(25*w+60),4*(25*w+60)+4),s.slice(4*(25*w+60),4*(25*w+60)+4));
});
test('three-pixel profile without displaced evidence does not overwrite a new return line',()=>{
 const {s,r,m,w,h}=threePx({spill:false}),out=r.slice();
 assert.equal(restoreInterMaskSliver(s,r,out,m,w,h,0,6),0);
 assert.deepEqual(out,r);
});
