// A near-edge cover can leave no far-side samples: resampling carries the tint to
// the physical image edge. Treat such an isolated thin sliver separately from
// ordinary seams. Accept only long backing cover runs and smoothly continuing
// original paper/art; leave shorter/contradictory strokes alone.
export function restoreCanvasEdgeSliver(source,returned,out,mask,w,h,shade,budget=3){
 if(![0,255].includes(shade)||budget<1||w<32||h<32)return 0;
 const cap=Math.min(3,budget), already=new Set();let changed=0;
 const edges=[
  [h,(t,o)=>t*w+o],[h,(t,o)=>t*w+w-1-o],
  [w,(t,o)=>o*w+t],[w,(t,o)=>(h-1-o)*w+t]
 ];
 const direction=shade===0?1:-1;
 const diffRGB=(buf,a,b,limit)=>[0,1,2].every(c=>Math.abs(buf[a*4+c]-buf[b*4+c])<=limit);
 for(const [len,pos] of edges){
  const width=new Uint8Array(len), flags=new Uint8Array(len);
  for(let t=2;t<len-2;t++){
   let n=0;while(n<=cap&&!mask[pos(t,n)])n++;
   if(n<1||n>cap||!mask[pos(t,n+1)]||!mask[pos(t,n+2)]||!mask[pos(t,n+3)])continue;
   const backed=[2,3].some(q=>[0,1,2].every(c=>Math.abs(returned[4*pos(t,n+q)+c]-shade)<=52));
   if(!backed)continue;
   const anchor=pos(t,n+2);
   let count=0;
   for(let o=0;o<n;o++){
    const i=pos(t,o),p=4*i;
    if(source[p+3]!==255||returned[p+3]!==255||!diffRGB(source,i,anchor,16)
      ||!diffRGB(source,i,pos(t-2,o),20)||!diffRGB(source,i,pos(t+2,o),20))continue;
    const a=[0,1,2].map(c=>direction*(source[p+c]-returned[p+c]));
    if(a.some(v=>v<8||v>107)||a.reduce((s,v)=>s+v,0)<63)continue;
    // A very dark returned edge or bright paper-width stripe can be artwork.
    // Unlike a verified hard rim, do not replace it without outside evidence.
    if([0,1,2].every(c=>Math.abs(returned[p+c]-shade)<24))continue;
    flags[t]|=1<<o;count++;
   }
   if(count)width[t]=n;
  }
  for(let start=0;start<len;){
   if(!width[start]){start++;continue;}
   let end=start+1;while(end<len&&width[end]===width[start])end++;
   if(end-start>=28)for(let t=start+2;t<end-2;t++){
    if(!diffRGB(returned,pos(t,0),pos(t-2,0),20)||!diffRGB(returned,pos(t,0),pos(t+2,0),20))continue;
    for(let o=0;o<width[t];o++)if((flags[t]&(1<<o))&&(flags[t-1]&(1<<o))&&(flags[t+1]&(1<<o))){
     const i=pos(t,o),p=4*i;if(already.has(i)||mask[i])continue;already.add(i);
     if(out[p]===source[p]&&out[p+1]===source[p+1]&&out[p+2]===source[p+2])continue;
     for(let c=0;c<3;c++)out[p+c]=source[p+c];changed++;
    }
   }
   start=end;
  }
 }
 return changed;
}
