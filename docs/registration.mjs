import {clippedPolygon,rectCells} from './polygon.mjs?v=web-audit-04';
// Browser-only, dependency-free coarse similarity registration. No image data leaves the browser.
function features(g,w,h,clear=()=>true){
  const candidates=[], step=3, margin=14;
  for(let y=margin;y<h-margin;y+=step)for(let x=margin;x<w-margin;x+=step){
    if(!clear(x,y))continue;
    let xx=0,yy=0,xy=0;
    for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++){const k=(y+j)*w+x+i,dx=g[k+1]-g[k-1],dy=g[k+w]-g[k-w];xx+=dx*dx;yy+=dy*dy;xy+=dx*dy;}
    const score=(xx+yy-Math.hypot(xx-yy,2*xy))/2;
    if(score>15000)candidates.push({x,y,score});
  }
  candidates.sort((a,b)=>b.score-a.score);
  const out=[], occupied=new Set();
  for(const p of candidates){const k=Math.floor(p.x/9)+','+Math.floor(p.y/9);if(occupied.has(k))continue;occupied.add(k);
    const d=[];let sum=0,ss=0;
    for(let j=-10;j<=10;j+=3)for(let i=-10;i<=10;i+=3){let v=0;for(let vj=-1;vj<=1;vj++)for(let vi=-1;vi<=1;vi++)v+=g[(p.y+j+vj)*w+p.x+i+vi];v/=9;d.push(v);sum+=v;ss+=v*v;}
    const mean=sum/d.length,norm=Math.sqrt(ss-sum*mean);if(norm<80)continue;p.d=d.map(v=>(v-mean)/norm);out.push(p);if(out.length>=650)break;
  }return out;
}
function matches(a,b){const out=[];for(const p of a){let d1=Infinity,d2=Infinity,best=null;for(const q of b){let d=0;for(let k=0;k<p.d.length;k++){const t=p.d[k]-q.d[k];d+=t*t;}if(d<d1){d2=d1;d1=d;best=q;}else if(d<d2)d2=d;}if(best&&d1<0.55&&d1<.75*d2)out.push([p,best]);}return out;}
function fit(ps){let x=0,y=0,u=0,v=0;for(const [p,q] of ps){x+=p.x;y+=p.y;u+=q.x;v+=q.y;}x/=ps.length;y/=ps.length;u/=ps.length;v/=ps.length;let den=0,a=0,b=0;for(const [p,q] of ps){const dx=p.x-x,dy=p.y-y,du=q.x-u,dv=q.y-v;den+=dx*dx+dy*dy;a+=dx*du+dy*dv;b+=dx*dv-dy*du;}if(den<1)throw Error('对应点分布不足');a/=den;b/=den;return [a,b,u-a*x+b*y,v-b*x-a*y];}
export function transform(m,x,y){return [m[0]*x+(m[4]??-m[1])*y+m[2],m[1]*x+(m[5]??m[0])*y+m[3]];}
// Feature and mask transforms use integer pixel indices as samples. Canvas
// instead transforms pixel corners: convert the translation, not the fit.
export function canvasPixelTransform(m){
  const [a,b,tx,ty]=m,c=m[4]??-b,d=m[5]??a;
  return [a,b,c,d,tx+(1-a-c)/2,ty+(1-b-d)/2];
}
export function registerGray(a,b,includePoints=false){
  if(a.w<30||b.w<30||a.h!==b.h||a.h>800||a.w>1600||b.w>1600||a.data.length!==a.w*a.h||b.data.length!==b.w*b.h)throw Error('配准缩略图无效');
  const pairs=matches(features(a.data,a.w,a.h),features(b.data,b.w,b.h));let best=[];const limit=Math.min(pairs.length,160);
  function inliers(m){return pairs.filter(([p,q])=>{
    const dx=m[0]*p.x-m[1]*p.y+m[2]-q.x;
    const dy=m[1]*p.x+m[0]*p.y+m[3]-q.y;
    return dx*dx+dy*dy<=3.5*3.5;
  });}
  for(let i=0;i<limit;i++)for(let j=i+1;j<limit;j++){const p=pairs[i][0],q=pairs[j][0];if(Math.hypot(p.x-q.x,p.y-q.y)<45)continue;const m=fit([pairs[i],pairs[j]]),s=Math.hypot(m[0],m[1]);if(s<.7||s>1.4||Math.abs(Math.atan2(m[1],m[0]))>.3)continue;const inl=inliers(m);if(inl.length>best.length)best=inl;}
  if(best.length<12||best.length/pairs.length<.25)throw Error('自动配准置信度不足，请分别标记');
  const m=fit(best),refined=inliers(m),final=fit(refined),xs=refined.map(p=>p[0].x),ys=refined.map(p=>p[0].y);
  if(Math.max(...xs)-Math.min(...xs)<a.w*.3||Math.max(...ys)-Math.min(...ys)<a.h*.3)throw Error('对应点覆盖不足，请分别标记');
  const errs=refined.map(([p,q])=>{const [x,y]=transform(final,p.x,p.y);return Math.hypot(x-q.x,y-q.y);}).sort((x,y)=>x-y);
  return {matrix:final,inliers:refined.length,matches:pairs.length,median:errs[Math.floor(errs.length/2)],...(includePoints?{points:refined.map(([p,q])=>[p.x,p.y,q.x,q.y])}:{})};
}
// A sparse fallback for an origin-preserving resize only. All descriptors
// are outside the artificial cover, on identical thumbnail grids.
export function sparseFrameAnchors(a,b,rect){
  if(a.w!==b.w||a.h!==b.h||a.w<90||a.h<90||
     a.data.length!==a.w*a.h||b.data.length!==b.w*b.h)return null;
  const [x,y,u,v]=rect, pad=15;
  const clear=(xx,yy)=>xx+pad<x||xx-pad>=u||yy+pad<y||yy-pad>=v;
  const as=features(a.data,a.w,a.h,clear),bs=features(b.data,b.w,b.h,clear);
  const pairs=matches(as,bs).filter(([p,q])=>Math.hypot(p.x-q.x,p.y-q.y)<=1.6);
  const reverse=new Map(matches(bs,as).map(([q,p])=>[q,p]));
  const good=pairs.filter(([p,q])=>reverse.get(q)===p);
  if(good.length<40||good.length<.36*Math.min(as.length,bs.length))return null;
  const xs=good.map(([p])=>p.x),ys=good.map(([p])=>p.y);
  const columns=new Set(xs.map(xx=>Math.floor(xx*6/a.w)));
  const cells=new Set(good.map(([p])=>Math.floor(p.x/24)+','+Math.floor(p.y/18)));
  if(Math.max(...xs)-Math.min(...xs)<.57*a.w||Math.max(...ys)-Math.min(...ys)<.062*a.h||
    columns.size<4||cells.size<13)return null;
  const m=fit(good);
  const drift=[[0,0],[0,a.h-1],[a.w-1,0],[a.w-1,a.h-1]]
    .map(([xx,yy])=>{const [p,q]=transform(m,xx,yy);return Math.hypot(p-xx,q-yy);});
  if(Math.max(...drift)>1.8)return null;
  const err=good.map(([p,q])=>Math.hypot(p.x-q.x,p.y-q.y)).sort((m,n)=>m-n);
  return {inliers:good.length,matches:Math.max(pairs.length,good.length),median:err[Math.floor(err.length/2)]};
}

export function toPixels([a,b,x,y],sourceScale,targetScale){
  // Apply the two half-pixel offsets around the thumbnail transform.
  const ratio=sourceScale/targetScale,offset=(sourceScale-1)/2;
  return [a*ratio,b*ratio,
    (x+(a-b)*offset+.5)/targetScale-.5,
    (y+(a+b)*offset+.5)/targetScale-.5];
}
export function invert(m){if(m.length===6){const [a,b,x,y,c,d]=m,det=a*d-b*c;if(Math.abs(det)<1e-10)throw Error('无效变换');return [d/det,-b/det,(c*y-d*x)/det,(b*x-a*y)/det,-c/det,a/det];}const [a,b,x,y]=m,d=a*a+b*b;if(d<1e-10)throw Error('无效变换');return [a/d,-b/d,(-a*x-b*y)/d,(b*x-a*y)/d];}
// Test the same rounded dabs used by maskFor. Intersect the segment's
// parameter range with the padded frame first, so long off-page segments
// do not require an unbounded search.
function brushTouchesFrame(points,r,w,h){
 for(let i=0;i<points.length;i++){
  const b=points[i],a=points[Math.max(0,i-1)],dx=b[0]-a[0],dy=b[1]-a[1];
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(1,r/2)));
  if(!Number.isSafeInteger(steps))throw Error('笔触变换超出范围');
  let lo=0,hi=1;
  for(const [p,d,max] of [[a[0],dx,w-1],[a[1],dy,h-1]]){
   if(!d){if(p< -r||p>max+r){hi=-1;break;}continue;}
   const f=(-r-p)/d,g=(max+r-p)/d;lo=Math.max(lo,Math.min(f,g));hi=Math.min(hi,Math.max(f,g));
  }
  for(let j=Math.max(0,Math.ceil(lo*steps)-1),end=Math.min(steps,Math.floor(hi*steps)+1);j<=end;j++){
   const x=a[0]+dx*j/steps,y=a[1]+dy*j/steps,
    u=Math.max(0,Math.min(w-1,Math.round(x))),v=Math.max(0,Math.min(h-1,Math.round(y)));
   if((x-u)**2+(y-v)**2<=r*r)return true;
  }
 }
 return false;
}
export function transferMask(ops,m,w,h){
  const raw=p=>transform(m,...p),round=p=>raw(p).map(Math.round);
  return ops.flatMap(o=>{
   if(o.kind==='rect'||o.kind==='polygon'){
    // Keep the established rounding for unrotated axis-aligned rectangles.
    if(o.kind==='rect'&&m[1]===0&&(m[4]??0)===0){
     const a=round(o.a),b=round(o.b),lo=[Math.min(a[0],b[0]),Math.min(a[1],b[1])],hi=[Math.max(a[0],b[0]),Math.max(a[1],b[1])];
     if(hi[0]<0||hi[1]<0||lo[0]>=w||lo[1]>=h)return [];
     return [{kind:'rect',a:[Math.max(0,lo[0]),Math.max(0,lo[1])],b:[Math.min(w-1,hi[0]),Math.min(h-1,hi[1])]}];
    }
    const result=clippedPolygon(o.kind==='rect'?rectCells(o):o,raw,w,h);return result?[result]:[];
   }
   // Keep brush/eraser sizing and rounding. Live linked strokes still use
   // the original bounds guard; do not clamp an entirely absent stroke onto a border.
   const pts=o.points.map(round),radius=Math.max(1,Math.min(128,Math.round(o.radius*Math.hypot(m[0],m[1]))));
   if(pts.some(([x,y])=>x<0||x>=w||y<0||y>=h)){
    if(!brushTouchesFrame(pts,radius,w,h))return [];
    throw Error('对应笔触越界，请关闭同步并分别标记');
   }
   return [{kind:o.kind,radius,points:pts}];
  });
}
