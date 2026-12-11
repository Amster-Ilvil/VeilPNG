import test from 'node:test';
import assert from 'node:assert/strict';
import {matchContextTone} from '../docs/context-tone.mjs';
function sample(shift=6){
 const w=400,h=380,n=w*h,m=new Uint8Array(n),a=new Uint8ClampedArray(n*4),b=new Uint8ClampedArray(n*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=y*w+x,p=i*4;
  m[i]=+(x>=40&&x<=320&&y>=80&&y<=280||x>=260&&y>=190&&y<340);
  let val=x<130?120:x<205?136:152;if(x%76<2)val=0;else if(y%100<3)val=255;
  for(let c=0;c<3;c++)a[p+c]=val,b[p+c]=m[i]?0:Math.min(255,val+shift);
  a[p+3]=b[p+3]=255;
 } return [a,b,m,w,h];
}
test('paired outside-only evidence corrects supported core grays; endpoints and exterior are exact',()=>{
 const [a,b,m,w,h]=sample();const res=matchContextTone(a,b,m,w,h);
 assert.ok(res.changed>1000);for(let i=0;i<w*h;i++){let p=i*4;if(!m[i]||[0,255].includes(a[p]))assert.equal(res.data[p],a[p]);}
 for(let i=0;i<w*h;i++)if(m[i])b.fill(177,i*4,i*4+3);
 assert.deepEqual(matchContextTone(a,b,m,w,h).data,res.data);
});
test('no evidence means exact original; translated text does not set gray transfer',()=>{
 const [a,b,m,w,h]=sample(0);for(let y=30;y<45;y++)for(let x=0;x<120;x++)b.fill(15,(y*w+x)*4,(y*w+x)*4+3);
 assert.equal(matchContextTone(a,b,m,w,h).changed,0);
});

import {matchEdgeTone} from '../docs/context-tone.mjs';
test('localized RGB transfer crosses only equally colored material, with no change beyond its limited depth, in strokes or alpha',()=>{
 const w=128,h=156,m=new Uint8Array(w*h),a=new Uint8ClampedArray(4*w*h),b=new Uint8ClampedArray(4*w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,p=4*i;m[i]=+(x>=40&&x<120&&y>10&&y<140);
  const rgb=x===53?[12,9,2]:[120,80,65];for(let c=0;c<3;c++){a[p+c]=rgb[c];b[p+c]=m[i]?0:rgb[c]+[18,12,8][c];}a[p+3]=b[p+3]=255;}
 const {data}=matchEdgeTone(a,b,m,w,h);const at=(x,y)=>4*(y*w+x);
 assert.deepEqual([...data.slice(at(40,70),at(40,70)+4)],[138,92,73,255]);
 for(let x=53;x<75;x++)assert.deepEqual(data.slice(at(x,70),at(x,70)+4),a.slice(at(x,70),at(x,70)+4));
 for(let i=0;i<m.length;i++){assert.equal(data[4*i+3],a[4*i+3]);if(!m[i])assert.deepEqual(data.slice(i*4,i*4+4),a.slice(i*4,i*4+4));}
});
