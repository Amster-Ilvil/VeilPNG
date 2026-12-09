// Geometric crop to a pixel frame; integer coordinates denote pixel centres.
// The four source cell edges are half-open: nearest-neighbour sampling selects
// integer pixel i for coordinates [i-.5,i+.5). Keep edge inclusivity when rotated.
const EPS=1e-8;
const area=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0);
const cross=(a,b,x,y)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);
const onLine=(a,b,p)=>Math.abs(cross(a,b,...p))<=EPS*Math.hypot(b[0]-a[0],b[1]-a[1]);
export function rectCells({a,b}){
 const x=Math.min(a[0],b[0])-.5,y=Math.min(a[1],b[1])-.5,X=Math.max(a[0],b[0])+.5,Y=Math.max(a[1],b[1])+.5;
 return {points:[[x,y],[X,y],[X,Y],[x,Y]],open:[false,true,true,false]};
}
// Emit only target centres inside the convex polygon. No full-frame scratch
// buffers, large per-pixel loops, or Canvas anti-aliasing leak into the mask.
export function polygonRuns(poly,w,h,visit){
 const {points:p,open}=poly,n=p.length;
 const top=Math.max(0,Math.ceil(Math.min(...p.map(v=>v[1]))-EPS)),bottom=Math.min(h-1,Math.floor(Math.max(...p.map(v=>v[1]))+EPS));
 for(let y=top;y<=bottom;y++){
  let lo=0,hi=w-1;
  for(let i=0;i<n&&lo<=hi;i++){
   const a=p[i],b=p[(i+1)%n],dx=b[0]-a[0],dy=b[1]-a[1];
   if(Math.abs(dy)<1e-12){const v=(y-a[1])*Math.sign(dx);if(open[i]?v<=EPS:v< -EPS)hi=-1;continue;}
   const x=a[0]+dx*(y-a[1])/dy;
   if(dy>0)hi=Math.min(hi,open[i]?Math.ceil(x-EPS)-1:Math.floor(x+EPS));
   else lo=Math.max(lo,open[i]?Math.floor(x+EPS)+1:Math.ceil(x-EPS));
  }
  if(lo<=hi){if(!visit)return true;visit(y,lo,hi);}
 }
 return false;
}
export function clippedPolygon(shape,map,w,h){
 const original=shape.points.map(map);
 if(!original.every(p=>p.every(Number.isFinite)))throw Error('选区变换无效');
 let p=original;
 const edges=original.map((a,i)=>[a,original[(i+1)%original.length],shape.open[i]]);
 for(const [axis,limit,sign] of [[0,-.5,1],[0,w-.5,-1],[1,-.5,1],[1,h-.5,-1]]){
  if(!p.length)return null;const next=[];
  for(let i=0;i<p.length;i++){
   const a=p[i],b=p[(i+1)%p.length],aIn=(a[axis]-limit)*sign>=0,bIn=(b[axis]-limit)*sign>=0;
   if(aIn)next.push(a);
   if(aIn!==bIn){const ratio=(limit-a[axis])/(b[axis]-a[axis]),v=[0,0];v[axis]=limit;v[1-axis]=a[1-axis]+ratio*(b[1-axis]-a[1-axis]);next.push(v);}
  }p=next;
 }
 p=p.filter((a,i,list)=>{const b=list[(i+1)%list.length];return Math.hypot(a[0]-b[0],a[1]-b[1])>EPS;});
 if(p.length>64)throw Error('重复裁切后的选区过于复杂，请在目标页重新标记');
 if(p.length<3||Math.abs(area(p))<1e-12)return null;
 if(area(p)<0)p.reverse();
 const open=[];
 for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];
  open[i]=(a[0]===w-.5&&b[0]===w-.5)||(a[1]===h-.5&&b[1]===h-.5)||edges.some(([u,v,isOpen])=>isOpen&&onLine(u,v,a)&&onLine(u,v,b));
 }
 const poly={kind:'polygon',points:p,open};return polygonRuns(poly,w,h)?poly:null;
}
export function cleanPolygon(o,w,h){
 const p=o.points,n=p?.length;
 if(!Array.isArray(p)||n<3||n>64||!Array.isArray(o.open)||o.open.length!==n||!o.open.every(v=>typeof v==='boolean')||
  !p.every(a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite)&&a[0]>=-.5-EPS&&a[0]<=w-.5+EPS&&a[1]>=-.5-EPS&&a[1]<=h-.5+EPS)||area(p)<=0)throw Error('无效多边形选区');
 for(let i=0;i<n;i++){
  const a=p[i],b=p[(i+1)%n],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(len<=EPS||p.some(v=>cross(a,b,...v)<-EPS*len))throw Error('无效多边形选区');
 }
 if(!polygonRuns(o,w,h))throw Error('多边形没有有效像素');
 return {kind:'polygon',points:p.map(a=>[...a]),open:[...o.open]};
}
