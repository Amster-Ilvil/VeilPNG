import {frameMatrix} from "./frame-resize.mjs?v=1.1.2-frame1";
import {sparseFrameAnchors} from "./registration.mjs?v=1.7.3";

// This is a narrow alternate proof for one large opaque rectangle,
// not a general relaxation of feature registration or mask bounds.
export function largeCoverRect(ops,sw,sh,w,h){
  if(ops.length!==1||ops[0]?.kind!=="rect"||Math.min(sw,sh,w,h)<120||
     Math.abs((w/sw)/(h/sh)-1)>.005||Math.min(w/sw,h/sh)<.5||Math.max(w/sw,h/sh)>3)return null;
  const {a,b}=ops[0];
  if(![a,b].every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isInteger)))return null;
  const r=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];
  if(r[0]<0||r[1]<0||r[2]>=sw||r[3]>=sh)return null;
  const area=(r[2]-r[0]+1)*(r[3]-r[1]+1)/(sw*sh);
  return area>=.57&&area<=.89?r:null;
}
const colorDiff=(data,k,shade)=>Math.max(Math.abs(data[k]-shade),Math.abs(data[k+1]-shade),Math.abs(data[k+2]-shade));

export function verifySparseReturnFrame(rect,source,target,a,b,shade){
  const {width:sw,height:sh,data:s}=source,{width:w,height:h,data:t}=target;
  if(!rect || ![0,255].includes(shade) || s.length!==4*sw*sh || t.length!==4*w*h)return null;
  const [x,y,u,v]=rect;
  const rb=[x,y,u+1,v+1],fac=[a.w/sw,a.h/sh,a.w/sw,a.h/sh];
  const witnesses=sparseFrameAnchors(a,b,rb.map((n,i)=>n*fac[i]));
  if(!witnesses)return null;
  const [l,top,r,bot]=rb.map((n,i)=>Math.round(n*(i%2?h/sh:w/sw)));
  // Every deep pixel is inspected, even though page registration was
  // accepted using dispersed artwork, not using the flat cover.
  let count=0,weak=0;
  for(let yy=top+2;yy<bot-2;yy++)for(let xx=l+2;xx<r-2;xx++){
    const difference=colorDiff(t,4*(yy*w+xx),shade);
    if(difference>64)return null;
    if(difference>26)weak++;
    count++;
  }
  if(count<12000||weak/count>.003)return null;
  // Check OUTSIDE the predicted box where original art/paper is not cover-
  // coloured. A return with a stale or overly large cover must not leave
  // a solid band because the same bottom artwork happened to match.
  let proved=0;
  for(const [horizontal,fixed,begin,end,side] of [
    [true,top,l,r,-1],[true,bot,l,r,1],[false,l,top,bot,-1],[false,r,top,bot,1]]) {
    let seen=0,agree=0;
    const step=Math.max(4,Math.round((end-begin)/96));
    for(let q=begin+12;q<end-12;q+=step)for(const distance of [5,9]){
      const fixedSample=fixed+distance*side-(side<0?1:0);
      const xx=horizontal?q:fixedSample,yy=horizontal?fixedSample:q;
      if(xx<1||yy<1||xx>=w-1||yy>=h-1)continue;
      const srcX=Math.floor((xx+.5)*sw/w),srcY=Math.floor((yy+.5)*sh/h);
      if(colorDiff(s,4*(srcY*sw+srcX),shade)<91)continue;
      seen++;
      if(colorDiff(t,4*(yy*w+xx),shade)>37)agree++;
    }
    if(seen>=24){
      if(agree/seen<.87)return null;
      proved++;
    }
  }
  if(proved<2)return null;
  return {...witnesses,matrix:frameMatrix(sw,sh,w,h),
          pixelMedian:witnesses.median*h/a.h,frameVerified:true,sparseFrame:true};
}
