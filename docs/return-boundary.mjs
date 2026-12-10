import {preserveCrossingInk} from './return-stroke.mjs?v=1.5-seam4';
import {matchHalftoneEdge} from "./halftone-edge.mjs?v=1.5-seam3";
import {restoreScreenedRim} from "./screened-rim.mjs?v=1.5-seam3";
import {restoreTransferEdges} from "./edge-transfer.mjs?v=1.5-seam2";
const directions=[[1,0],[-1,0],[0,1],[0,-1]];
// The largest permitted exterior search radius is 36 pixels. A marked
// 64×64 tile and its eight neighbours therefore contain *every* pixel
// whose chessboard distance can contribute to the existing dense algorithm.
// Iterate horizontal runs in the original order; statistics remain global
// (in particular, do not estimate a separate noise threshold per tile).
const TILE_SHIFT=6, TILE=1<<TILE_SHIFT;
function boundaryRows(occupied,nx,ny,l,t,r,b){
 const active=new Uint8Array(nx*ny);
 for(let ty=t>>TILE_SHIFT;ty<=(b>>TILE_SHIFT);ty++)for(let tx=l>>TILE_SHIFT;tx<=(r>>TILE_SHIFT);tx++){
  if(!occupied[ty*nx+tx])continue;
  for(let y=Math.max(0,ty-1);y<=Math.min(ny-1,ty+1);y++)
   active.fill(1,y*nx+Math.max(0,tx-1),y*nx+Math.min(nx,tx+2));
 }
 const rows=[];
 for(let ty=t>>TILE_SHIFT;ty<=(b>>TILE_SHIFT);ty++){
  const spans=[];rows[ty]=spans;
  for(let tx=l>>TILE_SHIFT;tx<=(r>>TILE_SHIFT);){
   if(!active[ty*nx+tx]){tx++;continue;}
   const start=tx++;while(tx<=(r>>TILE_SHIFT)&&active[ty*nx+tx])tx++;
   spans.push([Math.max(l,start*TILE),Math.min(r,tx*TILE-1)]);
  }
 }
 return rows;
}
// Bounded adaptive guard + smoothstep; configurable web restoration.
export function restoreBoundary(source,returned,mask,w,h,{maxHalo=16,feather=8,exact=false,matchTexture=false}={}){
 if(source.length!==w*h*4||returned.length!==source.length||mask.length!==w*h||!Number.isInteger(maxHalo)||!Number.isInteger(feather)||maxHalo<1||maxHalo>24||feather<0||feather>12)throw Error('Invalid boundary input');
 const n=w*h,out=new Uint8ClampedArray(returned),dist=new Uint8Array(n),radius=maxHalo+Math.max(1,feather);dist.fill(radius+1);
 const nx=Math.ceil(w/TILE),ny=Math.ceil(h/TILE),occupied=exact?null:new Uint8Array(nx*ny);
 let core=0,darkCore=0,lightCore=0,l=w,t=h,r=-1,b=-1;
 for(let y=0;y<h;y++){
  let left=w,right=-1;const base=y*w,tileRow=(y>>TILE_SHIFT)*nx;
  for(let x=0;x<w;x++){
   const i=base+x;if(!mask[i])continue;
   const p=i*4;dist[i]=0;for(let c=0;c<4;c++)out[p+c]=source[p+c];core++;
   left=Math.min(left,x);right=x;
   if(occupied){occupied[tileRow+(x>>TILE_SHIFT)]=1;if(Math.max(returned[p],returned[p+1],returned[p+2])<=32)darkCore++;else if(Math.min(returned[p],returned[p+1],returned[p+2])>=223)lightCore++;}
  }
  if(right>=0){l=Math.min(l,left);r=Math.max(r,right);t=Math.min(t,y);b=y;}
 }
 if(!core||core===n)throw Error('Mask must leave visible context');
 if(exact)return {data:out,core,halo:0,feather:0,changed:0};
 l=Math.max(0,l-radius);t=Math.max(0,t-radius);r=Math.min(w-1,r+radius);b=Math.min(h-1,b+radius);
 const rows=boundaryRows(occupied,nx,ny,l,t,r,b);
 // Two-pass chessboard distance transform (linear time, no repeated dilation).
 for(let y=t;y<=b;y++)for(const [lo,hi] of rows[y>>TILE_SHIFT])for(let x=lo;x<=hi;x++){let i=y*w+x,v=dist[i];if(x>l)v=Math.min(v,dist[i-1]+1);if(y>t){v=Math.min(v,dist[i-w]+1);if(x>l)v=Math.min(v,dist[i-w-1]+1);if(x<r)v=Math.min(v,dist[i-w+1]+1);}dist[i]=v;}
 for(let y=b;y>=t;y--)for(const [lo,hi] of rows[y>>TILE_SHIFT])for(let x=hi;x>=lo;x--){let i=y*w+x,v=dist[i];if(x<r)v=Math.min(v,dist[i+1]+1);if(y<b){v=Math.min(v,dist[i+w]+1);if(x>l)v=Math.min(v,dist[i+w-1]+1);if(x<r)v=Math.min(v,dist[i+w+1]+1);}dist[i]=v;}
 const diff=i=>Math.max(Math.abs(source[i*4]-returned[i*4]),Math.abs(source[i*4+1]-returned[i*4+1]),Math.abs(source[i*4+2]-returned[i*4+2]));
 const hist=new Uint32Array(256);let count=0;
 for(let y=t;y<=b;y++)for(const [lo,hi] of rows[y>>TILE_SHIFT])for(let x=lo;x<=hi;x++){let i=y*w+x,d=dist[i];if(d>maxHalo&&d<=radius){hist[diff(i)]++;count++;}}
 let noise=0,s=0;for(let k=0;k<256;k++){s+=hist[k];if(s>count/2){noise=k;break;}}
 const threshold=Math.max(8,noise+6),tot=new Uint32Array(maxHalo+1),hits=new Uint32Array(maxHalo+1);
 for(let y=t;y<=b;y++)for(const [lo,hi] of rows[y>>TILE_SHIFT])for(let x=lo;x<=hi;x++){let i=y*w+x,d=dist[i];if(d&&d<=maxHalo){tot[d]++;if(diff(i)>=threshold)hits[d]++;}}
 const rates=Array.from(tot,(v,i)=>v?hits[i]/v:0);let guard=0;
 if(noise>=8||rates.slice(1,5).some(v=>v>=.03)){guard=Math.min(4,maxHalo);for(let d=1;d<=maxHalo;d++)if(rates[d]>=.03)guard=Math.max(guard,d);}
 // A ring-wide signal selects only the distance budget. It does not prove
 // that every difference in that ring is a seam: returned lettering and
 // bubble outlines can sit a single clean pixel away from the cover.
 const shade=darkCore/core>=.88?0:lightCore/core>=.88?255:null;
 const texture=()=>matchTexture?matchHalftoneEdge(source,returned,out,mask,w,h).changed:0;
 if(!guard||!count||shade===null)return {data:out,core,halo:0,feather:0,changed:0,noise,texture:texture(),warning:!!guard};
 const limit=guard+feather;
 // Estimate opacity against the observed black/white cover. Full-strength ink,
 // new colours, unrelated exposure changes and alpha edits are not fringe.
 function strength(i){
   const p=i*4;if(source[p+3]!==returned[p+3])return 0;
   let strongest=0;for(let c=1;c<3;c++)if(Math.abs(source[p+c]-shade)>Math.abs(source[p+strongest]-shade))strongest=c;
   const span=shade-source[p+strongest],delta=returned[p+strongest]-source[p+strongest],a=delta/span;
   if(Math.abs(span)<24||Math.abs(delta)<Math.max(4,noise+3)||!(a>0&&a<=.8))return 0;
   for(let c=0;c<3;c++)if(Math.abs(returned[p+c]-source[p+c]-(shade-source[p+c])*a)>Math.max(8,Math.abs(delta)*.12))return 0;
   return Math.max(1,Math.round(a*255));
 }
 function solid(i){const p=i*4;return Math.max(Math.abs(returned[p]-shade),Math.abs(returned[p+1]-shade),Math.abs(returned[p+2]-shade))<=32;}
 // Chase only attenuating tint from a verified cover edge. Mark dist's high
 // bit as visited; two short-lived frontiers avoid storing page-sized RGB maps.
 let frontier=[],changed=0,halo=0;
 function write(i,d,next){
   dist[i]|=128;next.push(i);
   const z=feather?Math.max(0,Math.min(1,(d-guard)/feather)):0,v=1-z*z*(3-2*z);
   const p=i*4;let any=false;for(let c=0;c<3;c++){out[p+c]=Math.round(source[p+c]*v+returned[p+c]*(1-v));any||=out[p+c]!==returned[p+c];}
   if(any){changed++;halo=Math.max(halo,Math.min(d,guard));}
 }
 function neighbors(i,visit){
   const x=i%w,y=Math.floor(i/w);
   for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++)visit(yy*w+xx);
 }
 // A hard (non-antialiased) border may be real new artwork. Only accept
 // thin, straight, uniform extensions covering a substantial part of a
 // straight mask edge, backed by the known cover and bounded by clean
 // unchanged context. A short attached glyph or a disconnected line is
 // not enough. Perfectly coincident real straight rules remain ambiguous.
 const inside=(x,y)=>x>=0&&x<w&&y>=0&&y<h;
 function backed(x,y,dx,dy){
   return inside(x,y)&&!mask[y*w+x]&&inside(x-2*dx,y-2*dy)&&mask[(y-dy)*w+x-dx]&&mask[(y-2*dy)*w+x-2*dx]&&solid((y-dy)*w+x-dx);
 }
 function stripWidth(x,y,dx,dy){
   if(!backed(x,y,dx,dy))return 0;
   let n=0;const allowed=Math.min(3,guard);
   for(;n<allowed;n++){
    const u=x+n*dx,v=y+n*dy;if(!inside(u,v))return 0;
    const i=v*w+u,p=i*4;
    if(mask[i]||source[p+3]!==returned[p+3]||Math.max(Math.abs(returned[p]-shade),Math.abs(returned[p+1]-shade),Math.abs(returned[p+2]-shade))>6||diff(i)<48)break;
   }
   if(!n)return 0;
   for(let k=n;k<n+2;k++){const u=x+k*dx,v=y+k*dy;if(!inside(u,v)||mask[v*w+u]||diff(v*w+u)>Math.max(8,noise+2))return 0;}
   return n;
 }
 let hard=0;
 for(let y=t;y<=b;y++)for(const [lo,hi] of rows[y>>TILE_SHIFT])for(let x=lo;x<=hi;x++){
   if((dist[y*w+x]&127)!==1)continue;
   for(const [dx,dy] of directions){
    const n=stripWidth(x,y,dx,dy);if(!n)continue;
    const tx=dy===0?0:1,ty=dx===0?0:1;if(stripWidth(x-tx,y-ty,dx,dy)===n)continue;
    let len=1;while(stripWidth(x+len*tx,y+len*ty,dx,dy)===n)len++;
    if(len<48)continue;
    let side=len,cap=Math.floor(len/.45);
    for(let k=1;side<=cap&&backed(x-k*tx,y-k*ty,dx,dy);k++)side++;
    for(let k=len;side<=cap&&backed(x+k*tx,y+k*ty,dx,dy);k++)side++;
    if(side>cap)continue;
    for(let k=0;k<len;k++)for(let o=0;o<n;o++){
     const j=(y+k*ty+o*dy)*w+x+k*tx+o*dx,p=j*4;if(dist[j]&128)continue;
     out[p]=source[p];out[p+1]=source[p+1];out[p+2]=source[p+2];dist[j]|=128;changed++;hard++;halo=Math.max(halo,o+1);
    }
   }
 }
 for(let y=t;y<=b;y++)for(const [lo,hi] of rows[y>>TILE_SHIFT])for(let x=lo;x<=hi;x++){
   const i=y*w+x;if(dist[i]!==1)continue;const a=strength(i);if(!a)continue;
   let seed=false;neighbors(i,j=>{if(dist[j]===0&&solid(j))seed=true;});
   if(seed)write(i,1,frontier);
 }
 for(let d=2;frontier.length&&d<=limit;d++){
   const next=[];
   for(const j of frontier){const prev=strength(j);
     neighbors(j,i=>{if(dist[i]!==d)return;const a=strength(i);if(a&&a<=prev+10)write(i,d,next);});
   }frontier=next;
 }
 // A JPEG can carry a very dark, almost opaque 1-pixel rim (opacity
 // > .8 but not within 6 levels of the cover). Existing hard-strip and
 // attenuation tests both intentionally exclude that range. Infer the
 // background from the returned image, not from an unverified wide halo.
 // Support must persist along a substantial straight side of the mask;
 // a nearby rule separated by even a single unmodified pixel isn't a rim.
 let rim=0;
 const flat=(a,b,v)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]),Math.abs(a[2]-b[2]))<=v;
 const rgb=(buf,i)=>buf.subarray(i*4,i*4+3);
 for(let y=t;y<=b;y++)for(const [lo,hi] of rows[y>>TILE_SHIFT])for(let x=lo;x<=hi;x++){
   if((dist[y*w+x]&127)!==1)continue;
   for(const [dx,dy] of directions){
     if(!backed(x,y,dx,dy))continue;
     const tx=dy===0?0:1,ty=dx===0?0:1;
     if(backed(x-tx,y-ty,dx,dy))continue;
     let len=1;while(backed(x+len*tx,y+len*ty,dx,dy))len++;
     if(len<32)continue;
     const records=[];
     for(let k=0;k<len;k++){
       const u=x+k*tx,v=y+k*ty;if(!inside(u+3*dx,v+3*dy))continue;
       const i=v*w+u,step=dy*w+dx;
       if(mask[i+step]||mask[i+2*step]||mask[i+3*step])continue;
       const ref=rgb(source,i),observed=rgb(returned,i),near=rgb(returned,i+step),far=rgb(returned,i+2*step);
       // Independent source + returned-side agreement. Avoid restoring
       // shifted line art, altered glyphs or transparent samples.
       if(!flat(near,far,10)||!flat(near,rgb(returned,i+3*step),14)||!flat(ref,near,60)
          ||!flat(ref,rgb(source,i+step),28)||source[4*i+3]!==returned[4*i+3])continue;
       let c=0;for(let j=1;j<3;j++)if(Math.abs(near[j]-shade)>Math.abs(near[c]-shade))c=j;
       const span=shade-near[c],d=observed[c]-near[c],alpha=d/span;
       if(Math.abs(span)<36||Math.abs(d)<10||!(alpha>=.045&&alpha<=1.02))continue;
       if(![0,1,2].every(j=>Math.abs(observed[j]-near[j]-(shade-near[j])*alpha)<=Math.max(7,Math.abs(d)*.1)))continue;
       records.push({i,near,k,alpha});
     }
     // Row-to-row cover residuals must agree on occupancy. Estimate this
     // against returned-side background, which may deliberately differ in
     // brightness from the scanned source. The test is local so that a
     // textured half of a side does not veto a long flat segment elsewhere.
     if(records.length<12)continue;
     for(let j=0;j<records.length;j++){
       const {i,near,k,alpha}=records[j];let lo=j,hi=j;
       while(lo>0&&records[lo-1].k>=k-16)lo--;
       while(hi+1<records.length&&records[hi+1].k<=k+16)hi++;
       if(hi-lo+1<12||records[hi].k-records[lo].k<12)continue;
       // Solid or near-solid ink is indistinguishable from an attached
       // stroke locally. Demand corroboration away from the current run.
       if(alpha>.75&&(records.length<len*.35||records[records.length-1].k-records[0].k<len*.65))continue;
       const values=[];for(let a=lo;a<=hi;a++)values.push(records[a].alpha);
       values.sort((x,y)=>x-y);const med=values[Math.floor(values.length/2)];
       if(Math.abs(alpha-med)>Math.max(.09,.23*med))continue;
       if(values.filter(v=>Math.abs(v-med)<=Math.max(.09,.23*med)).length<.65*values.length)continue;
       const p=4*i;
       // Never worsen an existing correction on a translated flat field.
       if(flat(rgb(out,i),near,4))continue;
       if(!(dist[i]&128)){dist[i]|=128;changed++;}
       out[p]=near[0];out[p+1]=near[1];out[p+2]=near[2];
       rim++;halo=Math.max(halo,1);
     }
   }
 }
 const transfer=restoreTransferEdges(source,returned,out,mask,w,h,shade,Math.min(limit,2));
 changed+=transfer.changed;rim+=transfer.changed;halo=Math.max(halo,transfer.radius);
 const screened=restoreScreenedRim(source,returned,out,mask,w,h,shade,Math.min(limit,2));
 changed+=screened.changed;rim+=screened.changed;halo=Math.max(halo,screened.radius);
 const preservedInk=preserveCrossingInk(source,returned,out,mask,w,h,shade,limit,{top:t,bottom:b,rows,shift:TILE_SHIFT});
 return {data:out,core,halo,feather:halo?feather:0,changed:Math.max(0,changed-preservedInk),rim,preservedInk,noise,texture:texture(),warning:!!hard||guard===maxHalo||!changed};
}

// Final write-domain guard: keep the returned image byte-for-byte outside the mapped mask.
export function preserveOutsideMask(candidate,returned,mask){
 if(candidate.length!==returned.length||candidate.length!==mask.length*4)throw Error('Invalid protection mask');
 let blocked=0;for(let i=0;i<mask.length;i++){if(mask[i])continue;const p=i*4;if(candidate[p]!==returned[p]||candidate[p+1]!==returned[p+1]||candidate[p+2]!==returned[p+2]||candidate[p+3]!==returned[p+3]){candidate.set(returned.subarray(p,p+4),p);blocked++;}}
 return blocked;
}

 // Normalize controls, including a smaller patch-local context budget.
 export function boundaryOptions(enabled,halo,fade,pad=Infinity){
  const integer=(v,min,max,def)=>{const n=String(v).trim()===''?NaN:Number(v);return Number.isFinite(n)?Math.max(min,Math.min(max,Math.round(n))):def;};
  const maxHalo=Math.min(integer(halo,1,16,4),Math.max(1,pad));
  const feather=Math.min(integer(fade,0,8,2),Math.max(0,pad-maxHalo));
  return {maxHalo,feather,exact:!enabled};
 }
 // A local rectangle fit may disagree with the global projected selection.
 // Never let that fit write farther than the user-selected total exterior budget.
 export function boundedWriteMask(mask,w,h,radius){
  if(mask.length!==w*h||!Number.isInteger(radius)||radius<0||radius>24)throw Error('Invalid write radius');
  if(!radius)return mask;
  const dist=new Uint8Array(mask.length);dist.fill(radius+1);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x;if(mask[i]){dist[i]=0;continue;}
   let v=dist[i];if(x)v=Math.min(v,dist[i-1]+1);
   if(y){v=Math.min(v,dist[i-w]+1);if(x)v=Math.min(v,dist[i-w-1]+1);if(x+1<w)v=Math.min(v,dist[i-w+1]+1);}dist[i]=v;
  }
  for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){
   const i=y*w+x;let v=dist[i];if(x+1<w)v=Math.min(v,dist[i+1]+1);
   if(y+1<h){v=Math.min(v,dist[i+w]+1);if(x)v=Math.min(v,dist[i+w-1]+1);if(x+1<w)v=Math.min(v,dist[i+w+1]+1);}dist[i]=v;
  }
  for(let i=0;i<dist.length;i++)dist[i]=dist[i]<=radius?1:0;
  return dist;
 }
