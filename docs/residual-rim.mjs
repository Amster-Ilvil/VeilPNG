// The inverse nearest-cell map can miss a border cell when a fitted transform
// rotates by a fraction of a degree. Only extend an ACTUAL source-edge mask
// through a continuous solid returned cover, never an arbitrary dark margin.
import {invert,transform} from './registration.mjs?v=1.5-seam3';
export function closeProjectedBorder(source,returned,out,mask,w,h,shade,budget,srcMask,sw,sh,matrix){
 const inv=invert(matrix),cap=Math.min(2,budget);
 if(!cap||![0,255].includes(shade))return 0;
 let changed=0;
 for(const [len,span,at,vertical,far] of [
  [w,h,(t,k)=>k*w+t,false,false],[w,h,(t,k)=>(h-1-k)*w+t,false,true],
  [h,w,(t,k)=>t*w+k,true,false],[h,w,(t,k)=>t*w+w-1-k,true,true]
 ]){
  if(span<8)continue;
  const hits=new Uint8Array(len);
  for(let t=0;t<len;t++){
   let n=0;while(n<=cap&&!mask[at(t,n)])n++;
   if(!n||n>cap||!mask[at(t,n+1)]||!mask[at(t,n+2)])continue;
   const i=at(t,0),[sx,sy]=transform(inv,i%w,Math.floor(i/w));
   const x=Math.round(sx),y=Math.round(sy);
   const u=vertical?x:y,v=vertical?y:x,l=vertical?sw:sh;
   if((far?u!==l:u!==-1)||v<0||v>=(vertical?sh:sw))continue;
   const edge=far?l-1:0;
   if(!srcMask[vertical?v*sw+edge:edge*sw+v])continue;
   let solid=true;
   for(let k=0;k<n+3;k++){
    const p=4*at(t,k);
    if(returned[p+3]!==255||Math.max(Math.abs(returned[p]-shade),Math.abs(returned[p+1]-shade),Math.abs(returned[p+2]-shade))>12){solid=false;break;}
   }
   if(solid)hits[t]=n;
  }
  for(let start=0;start<len;){
   if(!hits[start]){start++;continue;}
   let end=start+1;while(end<len&&hits[end])end++;
   if(end-start>=20)for(let t=start;t<end;t++){
    // The canvas outside the source is composited over white; sample the
    // nearest valid transformed pixel instead of creating a white hairline.
    const q=4*at(t,hits[t]);if(source[q+3]!==255)continue;
    for(let k=0;k<hits[t];k++){
     const p=4*at(t,k);let any=false;
     for(let c=0;c<3;c++){any||=out[p+c]!==source[q+c];out[p+c]=source[q+c];}
     if(any)changed++;
    }
   }
   start=end;
  }
 }
 return changed;
}

// A resampled hard cover rings in BOTH directions. A one-sided opacity
// estimator misses the bright overshoot after a black edge (and vice versa).
// Work only where multiple adjacent rays prove that the error is locked to
// a straight mask side. The far field must still match the source. No blur:
// transfer a decreasing fraction of the aligned detail, not a flat fill.
export function settleResidualRim(src,ret,out,m,w,h,shade,budget){
 if(!budget||![0,255].includes(shade))return 0;
 const valid=(x,y)=>x>=0&&x<w&&y>=0&&y<h;
 const lum=(a,i)=>(a[4*i]+2*a[4*i+1]+a[4*i+2])/4;
 const sign=shade===0?1:-1,dist=(a,i)=>sign*(lum(a,i)-shade);
 let changed=0;
 for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
  const tx=Math.abs(dy),ty=Math.abs(dx),dn=dx+dy*w,dt=tx+ty*w;
  const startAt=(x,y)=>valid(x+7*dx,y+7*dy)&&valid(x-3*dx,y-3*dy)&&!m[y*w+x]&&m[y*w+x-dn]&&m[y*w+x-2*dn]&&m[y*w+x-3*dn];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   if(m[y*w+x]||!startAt(x,y)||startAt(x-tx,y-ty))continue;
   let n=1;while(startAt(x+n*tx,y+n*ty))n++;
   if(n<24)continue;
   // A resize can shift the actual cover outward by one full pixel.
   // Require a persistent dark/light plateau AND a partial second sample
   // on many independent rays, not just a straight line in the return.
   const spill=new Uint8Array(n);
   let bright=0,opaque=0,shoulders=0;
   const base=y*w+x,proof=new Uint8Array(n),eligible=new Uint8Array(n);
   for(let t=0;t<n;t++){
    const i=base+t*dt;
    if(dist(ret,i-3*dn)>30||dist(ret,i-2*dn)>65)continue;
    let ok=true,err=0,peak=0;
    for(let d=0;d<8;d++){
     const j=i+d*dn,p=4*j;
     if(m[j]||src[p+3]!==255||ret[p+3]!==255){ok=false;break;}
     const e=Math.abs(lum(src,j)-lum(ret,j));
     if(d<2)peak=Math.max(peak,e);
     if(d>=3)err+=Math.min(75,e);
    }
    if(ok&&dist(src,i)>50){
     bright++;
     if(dist(ret,i-dn)<25&&dist(ret,i)<24){
      opaque++;spill[t]=1;
      const near=dist(ret,i+dn),level=dist(src,i);
      if(near>.2*level&&near<.91*level&&dist(ret,i+2*dn)>.42*level){spill[t]=2;shoulders++;}
     }
    }
    if(!ok||err>155)continue;
    eligible[t]=1;
    if(peak>=8&&peak>err*.18&&Math.abs(dist(src,i-dn)-dist(ret,i-dn))>=12)proof[t]=1;
   }
   if(opaque>=Math.max(28,bright*.78)&&shoulders>=Math.max(16,n*.2)){
    for(let t=0;t<n;t++)if(spill[t]){
     let count=0;
     for(let k=Math.max(0,t-36);k<Math.min(n,t+37);k++)if(spill[k]===2)count++;
     if(count<7)continue;
     const i=base+t*dt;
     // Reject a solid crossing or isolated stroke without a visible
     // shoulder. Restore the displaced sample and its adjacent falloff.
     if(spill[t]!==2&&(dist(ret,i+dn)<24||dist(ret,i+dn)>dist(src,i)*1.18))continue;
     for(let d=0;d<Math.min(2,budget);d++){
      const j=i+d*dn,p=4*j;
      if(d&&dist(ret,j)<24)break;
      if(out[p]===src[p]&&out[p+1]===src[p+1]&&out[p+2]===src[p+2])continue;
      for(let c=0;c<3;c++)out[p+c]=src[p+c];
      changed++;
     }
    }
   }
   const prefix=new Uint32Array(n+1);
   for(let t=0;t<n;t++)prefix[t+1]=prefix[t]+proof[t];
   for(let t=0;t<n;t++){
    const lo=Math.max(0,t-15),hi=Math.min(n,t+16);
    if(!eligible[t]||prefix[hi]-prefix[lo]<Math.max(10,(hi-lo)*.53))continue;
    const i=base+t*dt;
    for(let d=0;d<Math.min(5,budget);d++){
     const j=i+d*dn,p=4*j,delta=dist(src,j)-dist(ret,j);
     // Strong new ink not repeated along the side, a detached line or
     // locally discordant chroma may be returned lettering. Preserve it.
     const ratios=[];
     for(let k=Math.max(0,t-6);k<Math.min(n,t+7);k++){
      const q=base+k*dt+d*dn;
      if(eligible[k]&&dist(src,q)>35)ratios.push((dist(src,q)-dist(ret,q))/dist(src,q));
     }
     if(ratios.length<5)break;
     ratios.sort((a,b)=>a-b);const med=ratios[ratios.length>>1];
     if(delta>30&&(Math.abs(delta-med*dist(src,j))>36||d>0&&dist(ret,j)<24&&med<.6))break;
     if(delta< -52||Math.abs(delta)>24&&d>1)break;
     const dif=[0,1,2].map(c=>ret[p+c]-src[p+c]);
     if(Math.max(...dif)-Math.min(...dif)>40+Math.abs(delta)*.35)break;
     if(d>0&&Math.abs(delta)>12&&Math.abs(med)<.025&&Math.abs(delta-med*dist(src,j))>17)break;
     if(d>0&&Math.abs(med)<.012&&Math.abs(delta)>8)break;
     const factor=[1,.84,.53,.27,.09][d];
     let any=false;
     for(let c=0;c<3;c++){
      // Follow any validated in-mask colour correction as it fades out.
      const q=4*(i-dn)+c,offset=Math.abs(src[q]-src[p+c])<20&&Math.abs(out[q]-src[q])<=24?out[q]-src[q]:0;
      const next=Math.round(out[p+c]+factor*(src[p+c]+offset-out[p+c]));
      if(next!==out[p+c]){out[p+c]=next;any=true;}
     }
     if(any)changed++;
    }
   }
  }
 }
 return changed;
}
