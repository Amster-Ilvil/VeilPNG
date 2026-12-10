// Infer cover contamination independently on long straight mask sides. Only
// the first/second exterior sample can change. The clean reference is the
// aligned source plus its local colour offset on three clean exterior pixels.
// An isolated caption, alpha edit or ambiguous fit is not evidence.
export function restoreTransferEdges(source,returned,out,mask,w,h,shade,budget=2) {
 if(!budget||![0,255].includes(shade))return {changed:0,radius:0};
 let changed=0,radius=0;const lim=Math.min(budget,2);
 const near=(x,y)=>x>=0&&x<w&&y>=0&&y<h;
 const clamp=v=>Math.max(0,Math.min(255,v)),median=(a,b,c)=>Math.max(Math.min(a,b),Math.min(Math.max(a,b),c));
 const dirs=[[1,0],[-1,0],[0,1],[0,-1]];
 for(const [dx,dy] of dirs){
  const normal=dy*w+dx,tx=dx?0:1,ty=dx?1:0;
  const backed=(x,y)=>near(x,y)&&near(x-2*dx,y-2*dy)&&!mask[y*w+x]&&mask[y*w+x-normal]&&mask[y*w+x-2*normal];
  const ev=(i,k,skip=0)=>{
   const clean=[0,0,0],p=4*i,prev=p-4*k*normal;
   if(Math.max(...[0,1,2].map(c=>Math.abs(returned[prev+c]-shade)))>94||Math.max(...[0,1,2].map(c=>Math.abs(returned[prev-4*normal+c]-shade)))>38||source[p+3]!==255||returned[p+3]!==255)return null;
   for(let c=0;c<3;c++){
    const a=p+4*(1+skip)*normal+c,b=a+4*normal,d=b+4*normal;
    if(returned[a+3-c]!==255||source[a+3-c]!==255||returned[b+3-c]!==255||source[b+3-c]!==255||returned[d+3-c]!==255||source[d+3-c]!==255)return null;
    let u=returned[a]-source[a],v=returned[b]-source[b],t=returned[d]-source[d];
    if(Math.max(u,v,t)-Math.min(u,v,t)>15||Math.max(Math.abs(u),Math.abs(v),Math.abs(t))>55)return null;
    clean[c]=clamp(source[p+c]+median(u,v,t));
   }
   // On strong source edges an imperceptible registration error can mimic
   // partial coverage. Require clean gradient agreement, and abstain at
   // isolated source strokes that end exactly on this pixel.
   let num=0,den=0,large=0;
   for(let c=0;c<3;c++){const a=shade-clean[c],d=returned[p+c]-clean[c];
    num+=a*d;den+=a*a;large=Math.max(large,Math.abs(d));}
   if(den<2700||large<8)return null;
   const alpha=num/den;if(alpha<.035||alpha>1.025)return null;
   for(let c=0;c<3;c++)if(Math.abs(returned[p+c]-clean[c]-(shade-clean[c])*alpha)>Math.max(6,.1*large))return null;
   return {i,clean,alpha};
  };
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   if(mask[y*w+x]||!backed(x,y)||backed(x-tx,y-ty))continue;
   let len=1;while(backed(x+len*tx,y+len*ty))len++;if(len<28)continue;
   for(let k=1;k<=lim;k++){
    const jobs=new Array(len).fill(null),histo=new Uint16Array(33),first=new Int32Array(33),last=new Int32Array(33);first.fill(len);
    for(let j=0;j<len;j++){
     const u=x+j*tx+(k-1)*dx,v=y+j*ty+(k-1)*dy;if(!near(u+3*dx,v+3*dy))continue;
     const i=v*w+u;if(mask[i]||mask[i+normal]||mask[i+2*normal]||mask[i+3*normal])continue;
     const q=ev(i,k);if(!q)continue;
     if(k>1){ // A detached outside line cannot be a continuation.
      let ok=true;for(let c=0;c<3;c++){const prior=4*(i-normal)+c;if(Math.abs(shade-returned[prior])>Math.abs(shade-returned[4*i+c])+7||Math.abs(returned[prior]-source[prior])<6)ok=false;}if(!ok)continue;
     }
     jobs[j]=q;const z=Math.min(32,Math.round(q.alpha*32));histo[z]++;first[z]=Math.min(first[z],j);last[z]=j;
    }
    for(let j=0;j<len;j++){
     const q=jobs[j];if(!q)continue;
     const tol=.05+.10*q.alpha;let matches=0,lo=0,hi=0;
     for(let a=Math.max(0,j-18);a<=Math.min(len-1,j+18);a++){
      if(jobs[a]&&Math.abs(jobs[a].alpha-q.alpha)<=tol){matches++;if(a<j)lo++;if(a>j)hi++;}
     }
     if(matches<11||(!lo&&j>2)||(!hi&&j<len-3))continue;
     let all=0,f=len,l=-1;for(let z=0;z<histo.length;z++)if(histo[z]&&Math.abs(z/32-q.alpha)<=tol+.016){all+=histo[z];f=Math.min(f,first[z]);l=Math.max(l,last[z]);}
     if(l-f<Math.min(48,len*.55))continue;
     if(all<Math.max(14,len*(q.alpha>.73?.35:.12)))continue;
     const p=4*q.i;let delta=0;for(let c=0;c<3;c++)delta=Math.max(delta,Math.abs(out[p+c]-q.clean[c]));
     if(delta>=4){for(let c=0;c<3;c++)out[p+c]=q.clean[c];changed++;radius=Math.max(radius,k);}
     if(k===2){
      const inner=ev(q.i-normal,1,1);if(!inner||inner.alpha+.05<q.alpha)continue;
      const ii=4*inner.i;let dc=0;for(let c=0;c<3;c++)dc=Math.max(dc,Math.abs(out[ii+c]-inner.clean[c]));
      if(dc>=4){for(let c=0;c<3;c++)out[ii+c]=inner.clean[c];changed++;radius=Math.max(radius,1);}
     }
    }
   }
  }
 }
 return {changed,radius};
}
