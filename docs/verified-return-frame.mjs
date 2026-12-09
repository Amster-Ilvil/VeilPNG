// Late fallback for a genuinely full-frame, non-uniform resize. Candidate
// geometry comes from dimensions, but only independent native-pixel evidence
// can authorize it. Never call in place of a successful registration.
import {frameMatrix} from './frame-resize.mjs?v=1.1.2-frame1';
import {projectedMask} from './recovery.mjs?v=web-audit-01';
const G=6, PAD=18, ROWS=96;
const shifts=[-16,-12,-11,-10,-9,-8,-7,-6,-5,-4,-3,-2,-1,1,2,3,4,5,6,7,8,9,10,11,12,16];
const bin=()=>({points:0,agree:0,sum:0,axes:[0,1].map(()=>({n:0,zero:0,alt:new Float64Array(shifts.length)}))});
const delta=(a,i,b,j)=>Math.max(Math.abs(a[i]-b[j]),Math.abs(a[i+1]-b[j+1]),Math.abs(a[i+2]-b[j+2]));
function stripCanvas(w,h){
 const c=document.createElement('canvas');c.width=w;c.height=h;
 const ctx=c.getContext('2d',{alpha:false,willReadFrequently:true});
 return {c,ctx};
}
export function verifiedReturnFrame(publicImage,returned,sourceMask,shade){
 const sw=publicImage.width,sh=publicImage.height,w=returned.width,h=returned.height;
 if(![sw,sh,w,h].every(v=>Number.isInteger(v)&&v>=120&&v<=12000)||sw*sh>12e6||w*h>12e6||sourceMask.length!==sw*sh||![0,255].includes(shade))return null;
 const a=w/sw,d=h/sh,stretch=Math.max(a/d,d/a);
 // Scope deliberately narrow: not an alternative for normal translations,
 // rotations, extreme aspect ratios or postage-stamp images.
 if(stretch<=1.04||stretch>1.35||Math.min(a,d)<.5||Math.max(a,d)>3)return null;
 let mask;const matrix=frameMatrix(sw,sh,w,h);
 try{mask=projectedMask(sourceMask,sw,sh,w,h,matrix);}catch{return null;}
 const bins=Array.from({length:G*G},bin),sx=Math.max(2,Math.ceil(w/200)),sy=Math.max(2,Math.ceil(h/200));
 const left=stripCanvas(w,ROWS+2*PAD),right=stripCanvas(w,ROWS+2*PAD);
 const signatures=new Map();let cover=0,deep=0;
 try{
  for(let y0=0;y0<h;y0+=ROWS){
   const start=Math.max(0,y0-PAD),end=Math.min(h,y0+ROWS+PAD),rows=end-start;
   for(const [obj,im] of [[left,publicImage],[right,returned]]){
    obj.ctx.fillStyle='#fff';obj.ctx.fillRect(0,0,w,rows);
    // Balanced default Canvas kernel matches the browser's ordinary
    // read/restore pipeline. Kernel disagreement simply withholds this path.
    obj.ctx.drawImage(im,0,-start,w,h);
   }
   const ref=left.ctx.getImageData(0,0,w,rows).data,got=right.ctx.getImageData(0,0,w,rows).data;
   for(let y=y0;y<Math.min(h,y0+ROWS);y++)for(let x=0;x<w;x++){
    const k=y*w+x,i=((y-start)*w+x)*4;
    if(mask[k]){
     // Inspect every covered native sample, not just the frame corners.
     // Exposed content at even one expected solid core disqualifies this guess.
     if(delta(ref,i,got,i)>32)return null;
     cover++;
     if(Math.max(Math.abs(ref[i]-shade),Math.abs(ref[i+1]-shade),Math.abs(ref[i+2]-shade))<=12)deep++;
     continue;
    }
    if(x<PAD||x>=w-PAD||y<PAD||y>=h-PAD||x%sx||y%sy)continue;
    // Exclude the synthetic mask boundary from all search offsets. A
    // redaction cannot certify the alignment of the surrounding real page.
    let blocked=false;
    for(let z=-16;z<=16;z++)if(mask[k+z]||mask[k+z*w]){blocked=true;break;}
    if(blocked)continue;
    const gx=Math.max(delta(ref,i,ref,i-4),delta(ref,i,ref,i+4)),
     gy=Math.max(delta(ref,i,ref,i-4*w),delta(ref,i,ref,i+4*w));
    if(Math.max(gx,gy)<18)continue;
    const b=bins[Math.floor(y*G/h)*G+Math.floor(x*G/w)],e=Math.min(80,delta(ref,i,got,i));
    b.points++;b.sum+=e;if(e<=18)b.agree++;
    // Local offset checks alone cannot identify repetitive art with a long
    // period. Count distinct natural neighbourhoods across the whole sheet.
    // Coarse five-by-five luminance signatures intentionally ignore minor
    // noise; collisions only discard evidence, never create a match.
    if(gx>=18&&gy>=18){
     let sig=2166136261,clear=true;
     for(let yy=-8;yy<=8&&clear;yy+=4)for(let xx=-8;xx<=8;xx+=4){
      if(mask[k+yy*w+xx]){clear=false;break;}
      const q=i+4*(yy*w+xx),bucket=(ref[q]+2*ref[q+1]+ref[q+2])>>6;
      sig=Math.imul(sig^bucket,16777619);
     }
     if(clear){
      const id=Math.floor(y*G/h)*G+Math.floor(x*G/w);
      if(!signatures.has(sig))signatures.set(sig,id);else signatures.set(sig,-1);
     }
    }
    for(let axis=0;axis<2;axis++){
     if((axis?gy:gx)<18)continue;
     const z=b.axes[axis],step=axis?4*w:4;
     z.n++;z.zero+=e;
     for(let j=0;j<shifts.length;j++)z.alt[j]+=Math.min(80,delta(ref,i,got,i+step*shifts[j]));
    }
   }
  }
 }finally{left.c.width=left.c.height=right.c.width=right.c.height=1;}
 if(!cover||deep<.75*cover)return null;
 const unique=new Uint32Array(G*G);for(const id of signatures.values())if(id>=0)unique[id]++;
 let accepted=0,informative=0;const quadrants=[0,0,0,0],edges=[0,0,0,0],offsets=[];
 for(let by=0;by<G;by++)for(let bx=0;bx<G;bx++){
  const b=bins[by*G+bx];if(b.points<24||b.axes.some(z=>z.n<10))continue;
  informative++;if(unique[by*G+bx]<3||b.agree/b.points<.90||b.sum/b.points>10)continue;
  let good=true,dx=0,dy=0;
  for(let axis=0;axis<2;axis++){
   const z=b.axes[axis],err=z.zero/z.n,best=Math.min(...z.alt)/z.n;
   // In every informative direction zero must convincingly outperform all
   // nearby nonzero hypotheses, including short-period repeated textures.
   if(best<err+3||err>best*.70){good=false;break;}
   const l=z.alt[shifts.indexOf(-1)]/z.n,r=z.alt[shifts.indexOf(1)]/z.n;
   const sub=(l-r)/(2*(l+r-2*err));if(axis)dy=sub;else dx=sub;
  }
  if(!good)continue;
  offsets.push(Math.hypot(dx,dy));accepted++;quadrants[(by>=3?2:0)+(bx>=3?1:0)]++;
  if(!bx)edges[0]++;if(bx===G-1)edges[1]++;if(!by)edges[2]++;if(by===G-1)edges[3]++;
 }
 if(accepted<24||accepted<.9*informative||Math.min(...quadrants)<4||Math.min(...edges)<3)return null;
 offsets.sort((x,y)=>x-y);
 return {matrix,inliers:accepted,matches:informative,pixelMedian:offsets[Math.floor(offsets.length/2)],frameVerified:true,framePixelEvidence:true};
}
