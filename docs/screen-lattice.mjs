// A weak printed screen may be regenerated at a different pitch by an
// upscaler. Increasing the original contrast at the perimeter cannot bridge
// that change. Learn only the two diagonal carriers and RMS from repeated
// unmasked samples, not pixels/patches or text. Require matching weak dots
// in the source, then follow that material through the UNION of selections.
const STEP=8, SIDE=16, RAD=SIDE/2;
const gray=(buf,i)=>(buf[4*i]+2*buf[4*i+1]+buf[4*i+2])*.25;
const mono=(a,p,t)=>a[p+3]===255&&Math.max(a[p],a[p+1],a[p+2])-Math.min(a[p],a[p+1],a[p+2])<=t;
const clip=x=>Math.min(1,Math.max(0,x));
const median=a=>a.sort((a,b)=>a-b)[a.length>>1];
const waves=[3,4,5,6,7].map(p=>{
 const basis=[[],[],[],[]];
 for(let y=0;y<SIDE;y++)for(let x=0;x<SIDE;x++){
  const a=2*Math.PI*(x+y)/p,b=2*Math.PI*(x-y)/p;
  basis[0].push(Math.cos(a));basis[1].push(Math.sin(a));
  basis[2].push(Math.cos(b));basis[3].push(Math.sin(b));
 }
 return {p,basis};
});
function measure(buf,i,w,sample){
 let dc=0,energy=0,k=0;
 for(let y=-RAD;y<RAD;y++)for(let x=-RAD;x<RAD;x++){
  const q=i+y*w+x,z=gray(buf,q);
  // A four-neighbour difference cancels flat gradients; keep RMS in
  // luminance units by dividing by two for a half-period difference.
  const v=(z-(gray(buf,q-2)+gray(buf,q+2)+gray(buf,q-2*w)+gray(buf,q+2*w))*.25)*.5;
  sample[k++]=v;dc+=z;energy+=v*v;
 }
 return {dc:dc/k,rms:Math.sqrt(energy/k)};
}
function carrier(data,rms){
 let best=null;
 for(const {p,basis} of waves){
  const c=basis.map(wave=>{
   let z=0;for(let i=0;i<data.length;i++)z+=data[i]*wave[i];
   return 2*z/data.length;
  });
  const a=Math.hypot(c[0],c[1]),b=Math.hypot(c[2],c[3]);
  const strength=Math.hypot(a,b)/Math.SQRT2;
  if(strength<.51*rms||Math.min(a,b)<.24*Math.max(a,b)||best&&best.strength>=strength)continue;
  best={p,c,strength};
 }
 return best;
}
// Negative autocorrelation at half a screen period in BOTH axes rejects
// smooth gradients, flat gray, JPEG noise, strokes and line hatching.
function weakDots(data,p){
 const d=Math.round(p/2);
 let xx=0,yy=0,e=0,count=0;
 for(let y=0;y<SIDE-d;y++)for(let x=0;x<SIDE-d;x++){
  const i=y*SIDE+x,v=data[i],u=data[i+d],w=data[i+d*SIDE];
  if(Math.max(Math.abs(v),Math.abs(u),Math.abs(w))>19)continue;
  xx+=v*u;yy+=v*w;e+=v*v;count++;
 }
 return count>=90&&e>count*2&&Math.max(xx,yy)<-.15*e&&xx+yy<-.54*e;
}
export function restoreScreenLattice(s,r,out,m,w,h){
 if(w<96||h<96)return 0;
 const cols=Math.floor(w/STEP),rows=Math.floor(h/STEP),n=cols*rows;
 const anchors=[],buf=new Float32Array(SIDE*SIDE),ref=new Float32Array(buf.length);
 // Sample only narrow visible surroundings of actual selections.
 for(let y=2;y<rows-2;y++)for(let x=2;x<cols-2;x++){
  const i=STEP*(y*w+x);if(m[i])continue;
  const reach=Math.min(4,x,y,cols-x-1,rows-y-1)*STEP;
  if(!m[i+reach]&&!m[i-reach]&&!m[i+w*reach]&&!m[i-w*reach])continue;
  let good=true;
  for(let v=-10;good&&v<10;v++)for(let u=-10;u<10;u++){
   const q=i+v*w+u;
   if(m[q]||!mono(s,q*4,6)||!mono(r,q*4,16)){good=false;break;}
  }
  if(!good)continue;
  const a=measure(s,i,w,buf);
  if(a.dc<53||a.dc>215||a.rms<1.8||a.rms>11)continue;
  const b=measure(r,i,w,ref);
  if(Math.abs(a.dc-b.dc)>11||b.rms<23||b.rms>73||b.rms<4*a.rms)continue;
  const dot=carrier(ref,b.rms);
  if(!dot||!weakDots(buf,dot.p))continue;
  // Measure actual dot contrast including harmonics. A half-period
  // difference alone underestimates wider, asymmetric dots.
  let energy=0,third=0;
  for(let v=-RAD;v<RAD;v++)for(let u=-RAD;u<RAD;u++){
   const q=i+v*w+u;let sum=0;
   for(let j=q-2*w;j<=q+2*w;j+=w)for(let k=j-2;k<=j+2;k++)sum+=gray(r,k);
   const detail=gray(r,q)-sum/25;
   energy+=detail*detail;third+=detail**3;
  }
  const rms=Math.sqrt(energy/(SIDE*SIDE));
  anchors.push({...dot,x,y,rms,skew:third/(SIDE*SIDE*rms**3),dc:a.dc});
 }
 if(anchors.length<8)return 0;
 const votes=new Uint32Array(8);
 for(const a of anchors)votes[a.p]++;
 const period=votes.indexOf(Math.max(...votes));
 const points=anchors.filter(a=>a.p===period);
 if(points.length<8||points.length<anchors.length*.8)return 0;
 const contrast=median(points.map(a=>a.rms));
 const trusted=points.filter(a=>Math.abs(a.rms-contrast)<contrast*.35);
 if(trusted.length<8)return 0;
 const seed=trusted[0];
 if(!trusted.some(a=>Math.hypot(a.x-seed.x,a.y-seed.y)>=10))return 0;
 // One continuous phase across adjacent/overlapping rectangles. Choose the
 // most coherent fitted wave and normalize the carrier; no pixel tile copied.
 const peak=trusted.reduce((a,b)=>a.strength/a.rms>b.strength/b.rms?a:b);
 const skew=Math.max(-.19,Math.min(.19,median(trusted.map(a=>a.skew))*.36));
 const phaseX=peak.x*STEP-RAD,phaseY=peak.y*STEP-RAD;
 const phaseA=Math.atan2(peak.c[1],peak.c[0]),phaseB=Math.atan2(peak.c[3],peak.c[2]);
 const ampA=Math.hypot(peak.c[0],peak.c[1])/peak.strength,ampB=Math.hypot(peak.c[2],peak.c[3])/peak.strength;
 // Slight, deterministic phase variation for regenerated, non-stationary
 // dots; do not vary a coherent screen. Independent carrier phase avoids
 // imposing a rigid bright/dark checkerboard at particular zoom levels.
 const spread=clip(1-median(trusted.map(a=>a.strength/a.rms)))*3;
 function screen(x,y){
  const u=x-phaseX,v=y-phaseY,a=2*Math.PI*(u+v)/period,b=2*Math.PI*(u-v)/period;
  const driftA=spread*(Math.sin(.12*u+.07*v)+.36*Math.sin(.41*v-.21*u));
  const driftB=spread*(Math.sin(.09*v-.15*u)+.34*Math.sin(.33*v+.29*u));
  const z=ampA*Math.cos(a-phaseA+driftA)+ampB*Math.cos(b-phaseB+driftB);
  return (z+skew*(z*z-1))/Math.sqrt(1+skew*skew*1.25);
 }
 const quality=new Float32Array(n),dc=new Float32Array(n),seen=new Uint8Array(n),queue=new Int32Array(n);
 let head=0,tail=0;
 for(let y=2;y<rows-2;y++)for(let x=2;x<cols-2;x++){
  const i=STEP*(y*w+x);if(!m[i]||!mono(s,i*4,6))continue;
  const a=measure(s,i,w,buf),j=y*cols+x;
  if(a.dc<44||a.dc>230||a.rms<1.5||a.rms>24||!weakDots(buf,period))continue;
  quality[j]=1;dc[j]=a.dc;
 }
 // Seed only confirmed adjacent material. Crossing a black outline or
 // detached unselected area cannot seed a different mask island.
 for(const a of trusted)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
  let entered=false;
  for(let k=1;k<=6*STEP;k++){
   const x=a.x*STEP+k*dx,y=a.y*STEP+k*dy;
   if(x<0||y<0||x>=cols*STEP||y>=rows*STEP)break;
   const i=y*w+x;
   if(!mono(s,4*i,6)||Math.abs(gray(s,i)-a.dc)>40)break;
   if(!m[i]){if(entered)break;continue;}
   entered=true;
   if(k%STEP)continue;
   const j=(y/STEP)*cols+x/STEP;
   if(!quality[j]||Math.abs(dc[j]-a.dc)>20)continue;
   if(!seen[j]){seen[j]=1;queue[tail++]=j;}break;
  }
 }
 while(head<tail){
  const j=queue[head++];
  for(const d of [-1,1,-cols,cols,-cols-1,-cols+1,cols-1,cols+1]){
   const k=j+d;
   if(quality[k]&&!seen[k]&&Math.abs(dc[j]-dc[k])<23){seen[k]=1;queue[tail++]=k;}
  }
 }
 if(tail<12)return 0;
 // Smooth confidence (not the image). Fill only small holes in the support
 // near contours. Ink and paper are excluded by an independent pixel guard.
 for(let y=2;y<rows-2;y++)for(let x=2;x<cols-2;x++){
  const j=y*cols+x;let hits=0;
  for(let v=-2;v<=2;v++)for(let u=-2;u<=2;u++)hits+=seen[j+v*cols+u];
  quality[j]=clip(hits/10);
 }
 let changed=0;
 for(let y=STEP;y<(rows-1)*STEP;y++)for(let x=STEP;x<(cols-1)*STEP;x++){
  const i=y*w+x,p=i*4;if(!m[i]||!mono(s,p,6))continue;
  // The narrower contrast transition takes precedence where it already
  // adjusted a source pixel. Do not add a second screen gain on top.
  if(out[p]!==s[p]||out[p+1]!==s[p+1]||out[p+2]!==s[p+2])continue;
  const j=Math.floor(y/STEP)*cols+Math.floor(x/STEP),tx=(x%STEP)/STEP,ty=(y%STEP)/STEP;
  const support=((1-tx)*quality[j]+tx*quality[j+1])*(1-ty)+((1-tx)*quality[j+cols]+tx*quality[j+cols+1])*ty;
  if(!support)continue;
  const g=gray(s,i);
  if(g<=42||g>=227)continue;
  let lo=255,hi=0;
  for(let v=i-w;v<=i+w;v+=w)for(let u=v-1;u<=v+1;u++){
   const z=gray(s,u);lo=Math.min(lo,z);hi=Math.max(hi,z);
  }
  if(lo<=29||hi>=241||hi-lo>=72)continue;
  const confidence=support*clip((72-hi+lo)/32)*clip((g-42)/40)*clip((227-g)/55);
  const d=Math.round(screen(x,y)*Math.min(51,contrast*1.065)*confidence);
  if(!d)continue;
  for(let c=0;c<3;c++)out[p+c]=Math.max(0,Math.min(255,out[p+c]+d));
  changed++;
 }
 return changed;
}
