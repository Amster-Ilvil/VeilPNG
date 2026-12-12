import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreScreenLattice} from '../docs/screen-lattice.mjs';

function sample({period=4,sourceAmp=5,targetAmp=44,chromatic=false,dcGap=0,phase=false}={}){
 const w=316,h=286,n=w*h,s=new Uint8ClampedArray(n*4),r=s.slice(),m=new Uint8Array(n);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,p=i*4;
  const base=104+y*.24;
  const dot=Math.cos((x+y)*Math.PI*2/period+.61)+Math.cos((x-y)*Math.PI*2/period-.27);
  const masked=x>=48&&x<201&&y>=56&&y<196||x>=124&&x<246&&y>=80&&y<226;
  m[i]=+masked;
  s.fill(Math.round(base+sourceAmp*dot),p,p+3);
  r.fill(masked?0:Math.round(base+dcGap+targetAmp*dot),p,p+3);
  if(chromatic)r[p]=255;
  if(masked&&x>=104&&x<111&&y>=104&&y<160)s.fill(0,p,p+3);
  if(masked&&x>=158&&x<166&&y>=143&&y<180)s.fill(255,p,p+3);
  s[p+3]=r[p+3]=255;
 }
 const out=r.slice();for(let i=0;i<n;i++)if(m[i])out.set(s.subarray(4*i,4*i+4),4*i);
 return {w,h,s,r,m,out,apply:()=>restoreScreenLattice(s,r,out,m,w,h)};
}
for(const period of [4,5])test('weak diagonal '+period+'px screen: preserve union, DC, ink, paper and existing corrections',()=>{
 const {w,h,s,r,m,out,apply}=sample({period});
 const prior=4*(w*120+96);out[prior]=127;
 assert.ok(apply()>8000);
 assert.equal(out[prior],127);
 let sum=0,total=0,energy=0;
 for(let i=0;i<w*h;i++){
  const p=4*i;
  if(!m[i]){assert.equal(out[p],r[p]);continue;}
  if(s[p]===0||s[p]===255)assert.equal(out[p],s[p]);
  if(i%w>=120&&i%w<150&&Math.floor(i/w)>=100&&Math.floor(i/w)<160){
   sum+=out[p]-s[p];energy+=(out[p]-s[p])**2;total++;
  }
 }
 assert.ok(Math.abs(sum/total)<2);
 assert.ok(Math.sqrt(energy/total)>24);
});
for(const config of [{sourceAmp:0},{targetAmp:7},{chromatic:true},{dcGap:35},{sourceAmp:31}])
 test('no lattice without strong paired evidence '+JSON.stringify(config),()=>{
  const {out,apply}=sample(config),before=out.slice();assert.equal(apply(),0);assert.deepEqual(out,before);
 });
