// Two nearby masks can leave a narrow corridor. A normal one-sided seam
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
   for(let n=1;n<=Math.min(6,budget);n++){if(!valid(x+n*dx,y+n*dy))break;if(m[i+n*dn])return n;}
   return 0;
  };
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const n=width(x,y);if(!n||width(x-tx,y-ty)===n)continue;
   let len=1;while(width(x+len*tx,y+len*ty)===n)len++;
   if(len<40)continue;
   // After resampling, a narrow corridor can have one darkened bank,
   // visible middle samples, and a bright shoulder *inside* the other mask. A one-sided estimator has no far field, while a flat-colour
   // check rejects halftone. Require independent displaced-stripe evidence
   // in many adjacent rays; do not infer it merely from a narrow gap.
   if(n>=3&&len>=48){
    const sign=shade===0?1:-1;
    const level=(a,i)=>sign*((a[4*i]+2*a[4*i+1]+a[4*i+2])/4-shade);
    const evidence=new Int8Array(len);
    for(let j=0;j<len;j++){
     const u=x+j*tx,v=y+j*ty,i=v*w+u;
     if(!valid(u-3*dx,v-3*dy)||!valid(u+(n+2)*dx,v+(n+2)*dy))continue;
     if(![-3,-2,n+1,n+2].every(k=>m[i+k*dn]&&level(r,i+k*dn)<26))continue;
     const a=Array.from({length:n},(_,k)=>level(s,i+k*dn)),p=Array.from({length:n},(_,k)=>level(r,i+k*dn));
     if(Math.min(...a)<85||Math.max(...a)-Math.min(...a)>64)continue;
     let stable=true;
     for(let k=-1;k<=n;k++){
      const q=4*(i+k*dn);
      if(s[q+3]!==255||r[q+3]!==255){stable=false;break;}
      if(k>0&&k<n-1&&(p[k]<a[k]*.68||p[k]>a[k]*1.2||
         [0,1,2].some(c=>Math.abs(r[q+c]-s[q+c])>Math.max(23,a[k]*.32)))){stable=false;break;}
     }
     if(!stable)continue;
     const ref=a[n>>1];
     for(const d of [1,-1]){
      const low=d===1?0:n-1,high=n-1-low,into=d===1?n:-1,outfrom=d===1?-1:n;
      const support=level(r,i+into*dn);
      if(level(r,i+outfrom*dn)>ref*.19||p[low]>ref*.33||p[high]<ref*.73||p[high]>ref*1.23||
         support<ref*.31||support>ref*.75)continue;
      // Color of the exposed stripe must agree with the aligned original;
      // refuse added text, unusual chroma, or an unrelated solid barrier.
      const q=4*(i+high*dn);
      if([0,1,2].some(c=>Math.abs(r[q+c]-s[q+c])>Math.max(16,ref*.20)))continue;
      evidence[j]=d;
     }
    }
    const first=[new Uint16Array(len+1),new Uint16Array(len+1)];
    for(let j=0;j<len;j++)for(let k=0;k<2;k++)first[k][j+1]=first[k][j]+Number(evidence[j]===(k?1:-1));
    for(let j=2;j<len-2;j++){
     const d=evidence[j];if(!d)continue;
     const a=first[d===1?1:0],lo=Math.max(0,j-13),hi=Math.min(len,j+14);
     if(a[hi]-a[lo]<Math.max(13,(hi-lo)*.62)||evidence[j-1]!==d||evidence[j+1]!==d)continue;
     // Paint only the evidenced corridor, never either protected bank.
     const i=(y+j*ty)*w+x+j*tx;
     for(let k=0;k<n;k++){
      const p=4*(i+k*dn);let diff=false;
      for(let c=0;c<3;c++){diff||=out[p+c]!==s[p+c];out[p+c]=s[p+c];}
      if(diff)changed++;
     }
    }
   }
   if(n>4)continue; // Wider corridors require the independent resampling proof above.
   const probes=new Uint8Array(len),shifted=new Int8Array(len),profile=new Int8Array(len);
   for(let j=0;j<len;j++){
    const X=x+j*tx,Y=y+j*ty,i=Y*w+X;
    if(!valid(X-4*dx,Y-4*dy)||!valid(X+(n+3)*dx,Y+(n+3)*dy))continue;
    const backed=[-4,-3,n+2,n+3].every(k=>{const q=i+k*dn,p=q*4;return m[q]&&r[p+3]===255&&Math.max(Math.abs(r[p]-shade),Math.abs(r[p+1]-shade),Math.abs(r[p+2]-shade))<=24;});
    if(!backed)continue;
    // A one-source-pixel slot can expand to two output pixels, then
    // shift by ~1 px. JPEG chroma subsampling mixes *both* banks, so
    // testing each RGB channel for a single opacity rejects even a
    // uniform displaced stripe. Check the ordered luminance profile,
    // require a matching colour peak INSIDE the adjacent mask, then
    // require a long local consensus on the displacement direction.
    if(n===2){
     const lum=(buf,k)=>{const p=4*(i+k*dn);return Math.abs((buf[p]+2*buf[p+1]+buf[p+2])/4-shade);};
     for(const dir of [1,-1]){
      const peak=dir===1?2:-1,near=peak-dir,far=near-dir;
      const a=lum(r,peak),b=lum(r,near),c=lum(r,far);
      if(a<55||b<a*.38||b>a*.98||c>b*.47||lum(r,peak+dir)>a*.49||lum(r,far-dir)>a*.28)continue;
      if([0,1].some(k=>s[4*(i+k*dn)+3]!==255||r[4*(i+k*dn)+3]!==255))continue;
      profile[j]=dir;
      if(![0,1].some(k=>[0,1,2].every(ch=>Math.abs(s[4*(i+k*dn)+ch]-r[4*(i+peak*dn)+ch])<=Math.max(25,a*.2))))continue;
      shifted[j]=dir;
     }
    }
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
   // Across a long corridor a real outline can briefly invalidate the
   // flat-colour check. Continue only on rays that *independently* show
   // the same displaced peak and attenuation, never through dark gaps.
   const locked=new Uint8Array(len);
   if(n===2&&len>=96)for(const dir of [-1,1]){
    let votes=0;for(const d of shifted)if(d===dir)votes++;
    if(votes<len*.48)continue;
    for(let j=0;j<len;j++)if(profile[j]===dir){
     const lo=Math.max(0,j-32),hi=Math.min(len,j+33);
     let same=0,confirmed=0;
     for(let k=lo;k<hi;k++){if(profile[k]===dir)same++;if(shifted[k]===dir)confirmed++;}
     if(same>=(hi-lo)*.55&&confirmed>=8)locked[j]=1;
    }
   }
   for(let j=0;j<len;j++){
    const dir=shifted[j];if(!dir)continue;
    const lo=Math.max(0,j-19),hi=Math.min(len,j+20);
    let votes=0;for(let k=lo;k<hi;k++)if(shifted[k]===dir)votes++;
    if(votes>=Math.max(14,(hi-lo)*.65))probes[j]=2;
   }
   let hits=0,displaced=0;for(const v of probes){if(v)hits++;if(v===2)displaced++;}
   if(hits<24||displaced<16)continue;
   // A long side can cross several panels, lettering and texture. Validate
   // support in the SAME stretch as each write, never borrow votes from an
   // unrelated distant part of an 800px corridor or reject one panel merely
   // because the rest of the page uses a different material.
   const count=new Uint32Array(len+1),spill=new Uint32Array(len+1);
   for(let j=0;j<len;j++){count[j+1]=count[j]+Number(!!probes[j]);spill[j+1]=spill[j]+Number(probes[j]===2);}
   for(let j=2;j<len-2;j++)if(locked[j]||probes[j]&&probes[j-1]&&probes[j+1]&&(probes[j-2]||probes[j+2])){
    const lo=Math.max(0,j-20),hi=Math.min(len,j+21),support=count[hi]-count[lo];
    const closeL=Math.max(0,j-7),closeH=Math.min(len,j+8);
    const repeated=displaced>=64&&displaced>=.8*hits&&count[closeH]-count[closeL]>=11&&spill[closeH]-spill[closeL]>=10;
    if(!locked[j]&&!repeated&&(support<18||support<.60*(hi-lo)||spill[hi]-spill[lo]<Math.max(14,support*.60)))continue;
    const i=(y+j*ty)*w+x+j*tx;
    for(let k=0;k<n;k++){const p=(i+k*dn)*4;let diff=false;for(let c=0;c<3;c++){if(out[p+c]!==s[p+c])diff=true;out[p+c]=s[p+c];}if(diff)changed++;}
   }
  }
 }
 return changed;
}
