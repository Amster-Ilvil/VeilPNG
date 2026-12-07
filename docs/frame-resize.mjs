// Validate an origin-preserving whole-frame resize using visible correspondence points.
// Do not infer translation or cropping from the image dimensions alone.
// Independent native-pixel corner check for a near-exact similarity fit.
function nearExactFrame(sim,sw,sh,tw,th,nativeScale=[1,1]){
 if(!Array.isArray(sim)||sim.length!==4||!sim.every(Number.isFinite)||Math.min(sw,sh,tw,th)<30)return false;
 const sx=tw/sw,sy=th/sh;
 if(Math.abs(sx/sy-1)>.005)return false;
 const [a,b,tx,ty]=sim;
 return [[0,0],[sw-1,0],[0,sh-1],[sw-1,sh-1]].every(([x,y])=>Math.hypot((a*x-b*y+tx-((x+.5)*sx-.5))*nativeScale[0],(b*x+a*y+ty-((y+.5)*sy-.5))*nativeScale[1])<=1.5);
}
export function verifiedFrameResize(points,total,aw,ah,bw,bh,geometry){
 if(!Array.isArray(points)||total<40||aw<30||ah<30||bw<30||bh<30)return null;
 const sx=bw/aw,sy=bh/ah;
 if(Math.abs(sx/sy-1)>.04)return null;
 const errors=points.map(([x,y,u,v])=>({x,y,e:Math.hypot((x+.5)*sx-.5-u,(y+.5)*sy-.5-v)}));
 const good=errors.filter(p=>p.e<=2),ordered=errors.map(p=>p.e).sort((a,b)=>a-b);
 if(good.length<40||good.length/total<.65||ordered[Math.floor(ordered.length*.5)]>1.25||ordered[Math.floor(ordered.length*.9)]>3)return null;
 const xs=good.map(p=>p.x),ys=good.map(p=>p.y);
 // The feature detector samples on a 3 px grid. Permit half a grid step
 // at the coverage threshold only for a high-confidence, near-exact frame fit.
 const high=good.length/total>=.85&&ordered[Math.floor(ordered.length*.9)]<=1;
 const sampleTolerance=high?1.5:0;
 if(Math.min(...xs)>.15*aw||Math.max(...xs)-Math.min(...xs)<.60*aw||Math.min(...ys)>.15*ah)return null;
 if(Math.max(...ys)+sampleTolerance<.85*ah){
   if(!high||good.length<100||Math.max(...ys)-Math.min(...ys)<.65*ah||!geometry||!nearExactFrame(geometry.matrix,geometry.sw,geometry.sh,geometry.tw,geometry.th,geometry.nativeScale))return null;
 }
 return {inliers:good.length,matches:total,median:ordered[Math.floor(ordered.length*.5)]};
}
export function frameMatrix(sw,sh,tw,th){
 const a=tw/sw,d=th/sh;return [a,0,(a-1)/2,(d-1)/2,0,d];
}

// Keep the normal similarity path unless a verified anisotropic resize is
// materially more accurate. No file-format-specific heuristics.
export function preferFrameResize(similarity,frame,sw,sh,tw,th){
 if(!frame||!Number.isFinite(similarity?.median)||!Number.isFinite(frame.median))return false;
 const anisotropy=Math.abs((tw/sw)/(th/sh)-1);
 return anisotropy>=.005&&frame.inliers>=.8*similarity.inliers&&
  frame.median<=.7*similarity.median&&similarity.median-frame.median>=.35;
}

// Recheck a whole-frame resize in a shared thumbnail coordinate system.
// Rounding each thumbnail width independently can shift feature locations by
// several native pixels. Keep the existing coverage and match thresholds;
// the corner test still measures error in native target pixels.
export function verifiedNormalizedFrame(reg,w,h,sw,sh,tw,th){
 if(!reg||Math.abs((tw/sw)/(th/sh)-1)>.005)return null;
 const evidence=verifiedFrameResize(reg.points,reg.matches,w,h,w,h,{matrix:reg.matrix,sw:w,sh:h,tw:w,th:h,nativeScale:[tw/w,th/h]});
 if(!evidence)return null;
 // Require near-exact native corner agreement even when points span the page.
 if(!nearExactFrame(reg.matrix,w,h,w,h,[tw/w,th/h]))return null;
 return {...evidence,matrix:frameMatrix(sw,sh,tw,th),pixelMedian:evidence.median*th/h};
}
