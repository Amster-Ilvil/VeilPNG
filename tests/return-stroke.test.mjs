import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreBoundary} from '../docs/return-boundary.mjs';
function fixture(side,shade,slope=0){
 const w=124,h=124,src=new Uint8ClampedArray(4*w*h),ret=src.slice(),mask=new Uint8Array(w*h),ink=[],fringe=[],paper=shade?32:224,points=new Set;
 const orient=(x,y)=>[[x,y],[123-x,y],[y,x],[y,123-x]][side];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x;src.set([paper,paper,paper,255],4*i);ret.set(src.subarray(4*i,4*i+4),4*i);
 }
 for(let y=24;y<=92;y++)for(let x=30;x<=96;x++){const [u,v]=orient(x,y),i=v*w+u;mask[i]=1;ret.set([shade,shade,shade,255],4*i);}
 for(let y=24;y<=92;y++){const [u,v]=orient(29,y),i=v*w+u;fringe.push(i);ret.set(shade?[104,104,104,255]:[152,152,152,255],4*i);}
 for(let x=9;x<=29;x++)for(let o=-1;o<=1;o++){const [u,v]=orient(x,55+Math.round(slope*(29-x))+o),i=v*w+u;
 const color=o===0?(shade?219:36):(shade?154:101);ret.set([color,color,color,255],4*i);ink.push(i);points.add(i);}
 return {w,h,src,ret,mask,ink,fringe:fringe.filter(i=>!points.has(i))};
}
for(let side=0;side<4;side++)for(const shade of [0,255])for(const slope of [0,1]){
 test('crossing ink side '+side+' cover '+shade+' slope '+slope,()=>{
  const a=fixture(side,shade,slope),result=restoreBoundary(a.src,a.ret,a.mask,a.w,a.h,{maxHalo:4,feather:2});
  for(const i of a.ink)assert.deepEqual(result.data.subarray(4*i,4*i+4),a.ret.subarray(4*i,4*i+4));
  for(const i of a.fringe)assert.deepEqual(result.data.subarray(4*i,4*i+4),a.src.subarray(4*i,4*i+4));
 });
}
