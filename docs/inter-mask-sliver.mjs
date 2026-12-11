// Two nearby masks can leave a 1–4 px corridor. A normal one-sided seam
// estimator has no unmasked reference strip here. Accept only long corridors
// whose *visible* signal survives, displaced/attenuated into the adjacent
// masked pixel by scaling/JPEG. Never widen the user-selected halo.
export function restoreInterMaskSliver(s,r,out,m,w,h,shade,budget){
 if(!budget||![0,255].includes(shade))return 0;
 const valid=(x,y)=>x>=0&&x<w&&y>=0&&y<h;
 let changed=0;
 for(const [dx,dy] of [[1,0],[0,1]]){
  const dn=dx+dy*w,tx=dy,ty=dx,dt=tx+ty*w;
  const width=(x,y)=>{
   if(!valid(x-dx,y-dy)||!valid(x,y))return 0;
   let i=y*w+x;if(m[i]||!m[i-dn])return 0;
   for(let n=1;n<=Math.min(4,budget);n++){if(!valid(x+n*dx,y+n*dy))break;if(m[i+n*dn])return n;}
   return 0;
  };
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const n=width(x,y);if(!n||width(x-tx,y-ty)===n)continue;
   let len=1;while(width(x+len*tx,y+len*ty)===n)len++;
   if(len<40)continue;
   const probes=new Uint8Array(len);
   for(let j=0;j<len;j++){
    const X=x+j*tx,Y=y+j*ty,i=Y*w+X;
    if(!valid(X-4*dx,Y-4*dy)||!valid(X+(n+3)*dx,Y+(n+3)*dy))continue;
    const backed=[-4,-3,n+2,n+3].every(k=>{const q=i+k*dn,p=q*4;return m[q]&&r[p+3]===255&&Math.max(Math.abs(r[p]-shade),Math.abs(r[p+1]-shade),Math.abs(r[p+2]-shade))<=24;});
    if(!backed)continue;
    const base=[s[i*4],s[i*4+1],s[i*4+2]],contrast=Math.max(...base.map(v=>Math.abs(v-shade)));
    if(contrast<60)continue;
    let best=256,maxInside=0,clean=true,tinted=false,peak=-1;
    for(let k=-2;k<n+2;k++){
     const p=(i+k*dn)*4;if(s[p+3]!==255||r[p+3]!==255||base.some((v,c)=>Math.abs(s[p+c]-v)>10)){clean=false;break;}
     const dist=Math.max(...base.map((v,c)=>Math.abs(v-r[p+c])));
     if(dist<best){best=dist;peak=k;}
     if(k<0||k>=n)continue;
     maxInside=Math.max(maxInside,dist);
     const c=base.indexOf(shade===0?Math.max(...base):Math.min(...base)),a=(r[p+c]-base[c])/(shade-base[c]);
     if(a<-.10||a>1.03||base.some((v,c)=>Math.abs((r[p+c]-v)-(shade-v)*a)>Math.max(14,.08*contrast))){clean=false;break;}
     if(a>.18)tinted=true;
    }
    if(clean&&tinted&&best<=Math.max(12,contrast*.10)&&maxInside>=32){
     probes[j]=1;
     // An independent portion of this corridor must actually demonstrate
     // subpixel spill into a masked location. A newly drawn thin rule fully
     // contained in the visible strip is not evidence.
     if(peak<0||peak>=n)probes[j]=2;
    }
   }
   let hits=0,displaced=0;for(const v of probes){if(v)hits++;if(v===2)displaced++;}
   if(hits<24||displaced<16)continue;
   // A long side can cross several panels, lettering and texture. Validate
   // support in the SAME stretch as each write, never borrow votes from an
   // unrelated distant part of an 800px corridor or reject one panel merely
   // because the rest of the page uses a different material.
   const count=new Uint32Array(len+1),spill=new Uint32Array(len+1);
   for(let j=0;j<len;j++){count[j+1]=count[j]+Number(!!probes[j]);spill[j+1]=spill[j]+Number(probes[j]===2);}
   for(let j=2;j<len-2;j++)if(probes[j]&&probes[j-1]&&probes[j+1]&&(probes[j-2]||probes[j+2])){
    const lo=Math.max(0,j-20),hi=Math.min(len,j+21),support=count[hi]-count[lo];
    const closeL=Math.max(0,j-7),closeH=Math.min(len,j+8);
    const repeated=displaced>=64&&displaced>=.8*hits&&count[closeH]-count[closeL]>=11&&spill[closeH]-spill[closeL]>=10;
    if(!repeated&&(support<18||support<.60*(hi-lo)||spill[hi]-spill[lo]<Math.max(14,support*.60)))continue;
    const i=(y+j*ty)*w+x+j*tx;
    for(let k=0;k<n;k++){const p=(i+k*dn)*4;let diff=false;for(let c=0;c<3;c++){if(out[p+c]!==s[p+c])diff=true;out[p+c]=s[p+c];}if(diff)changed++;}
   }
  }
 }
 return changed;
}
