import {transform,invert} from './registration.mjs';
export function assertMaskBounds(mask,sw,sh,tw,th,m){
 if(mask.length!==sw*sh||!m.every(Number.isFinite))throw Error('无效遮盖映射');
 let n=0,clipped=0;for(let y=0;y<sh;y++)for(let x=0;x<sw;x++)if(mask[y*sw+x]){n++;const [u,v]=transform(m,x,y);if(u<-.5||v<-.5||u>tw-.5||v>th-.5)clipped++;}
 if(!n||clipped)throw Error('遮盖区域超出回传图边界，拒绝恢复');
}
// A nonempty output is insufficient: a downscale can sample one marked
// area and silently miss another. Ensure each separate 8-connected source
// selection contributes at least one actual target pixel. Do not dilate:
// expanding onto an unselected cell could overwrite returned lettering.
function assertEveryIslandSampled(mask,w,h,sampled){
 // Scanline runs keep only two rows of labels, even for very large or thin
 // disconnected selections. A component may merge with another on a later row.
 const root=node=>{while(node.parent){if(node.parent.parent)node.parent=node.parent.parent;node=node.parent;}return node;};
 let previous=[];
 for(let y=0;y<=h;y++){
  const current=[];let prevIndex=0;
  for(let x=0;y<h&&x<w;){
   const base=y*w;
   if(!mask[base+x]){x++;continue;}
   const lo=x;let hit=false;
   while(x<w&&mask[base+x]){if(sampled[base+x])hit=true;x++;}
   const hi=x-1;while(prevIndex<previous.length&&previous[prevIndex].hi<lo-1)prevIndex++;
   let node=null;
   for(let j=prevIndex;j<previous.length&&previous[j].lo<=hi+1;j++){
    const other=root(previous[j].node);
    if(!node)node=other;
    else if(other!==node){other.parent=node;node.hit||=other.hit;}
   }
   if(!node)node={hit};else node.hit||=hit;
   current.push({lo,hi,node});
  }
  const alive=new Set();for(const run of current){run.node=root(run.node);alive.add(run.node);}
  for(const run of previous){const n=root(run.node);if(!n.hit&&!alive.has(n))throw Error('部分独立遮盖选区在回传分辨率下没有可恢复像素；请使用更高分辨率回传图');}
  previous=current;
 }
}
export function projectedMask(mask,sw,sh,tw,th,m){
 assertMaskBounds(mask,sw,sh,tw,th,m);
 const inv=invert(m),out=new Uint8Array(tw*th);
 // Avoid auxiliary storage and interpolation for the most common exact grid.
 if(tw===sw&&th===sh&&inv[0]===1&&inv[1]===0&&inv[2]===0&&inv[3]===0&&(inv[4]??0)===0&&(inv[5]??1)===1){
  for(let i=0;i<out.length;i++)out[i]=mask[i]?1:0;
  return out;
 }
 const sampled=new Uint8Array(sw*sh);let count=0;
 for(let y=0;y<th;y++)for(let x=0;x<tw;x++){const sx=Math.round(inv[0]*x+(inv[4]??-inv[1])*y+inv[2]),sy=Math.round(inv[1]*x+(inv[5]??inv[0])*y+inv[3]);if(sx>=0&&sy>=0&&sx<sw&&sy<sh&&mask[sy*sw+sx]){out[y*tw+x]=1;sampled[sy*sw+sx]=1;count++;}}
 if(!count)throw Error('映射后遮盖为空');
 assertEveryIslandSampled(mask,sw,sh,sampled);return out;
}
export function recoverRectangles(original,redacted,w,h){
 if(original.length!==w*h*4||redacted.length!==original.length)throw Error('图像尺寸不同');
 let shade=null;
 const changed=new Uint8Array(w*h);
 for(let i=0;i<changed.length;i++){
  const p=i*4,diff=Math.max(Math.abs(original[p]-redacted[p]),Math.abs(original[p+1]-redacted[p+1]),Math.abs(original[p+2]-redacted[p+2]));
  if(diff<=4)continue;
  const v=redacted[p];if((v!==0&&v!==255)||redacted[p+1]!==v||redacted[p+2]!==v||redacted[p+3]!==255)throw Error('非纯色遮盖差异');
  if(shade!==null&&shade!==v)throw Error('混合遮盖颜色');
  shade=v;changed[i]=1;
 }
 if(shade===null)throw Error('无法识别矩形遮盖');
 const solid=i=>{const p=i*4;return redacted[p]===shade&&redacted[p+1]===shade&&redacted[p+2]===shade&&redacted[p+3]===255;};
 // More than one cover may occupy a scanline. Only bridge same-colour
 // pixels between visible changes; do not bridge a non-cover gap. Track
 // connected row spans and validate every pixel of the final rectangles.
 const root=n=>{while(n.parent){if(n.parent.parent)n.parent=n.parent.parent;n=n.parent;}return n;};
 const ops=[];let previous=[];
 for(let y=0;y<=h;y++){
  const row=[];let cursor=0;
  for(let x=0;y<h&&x<w;){
   const base=y*w;if(!changed[base+x]){x++;continue;}
   const lo=x;let hi=x++;
   while(x<w&&solid(base+x)){if(changed[base+x])hi=x;x++;}
   while(cursor<previous.length&&previous[cursor].hi<lo)cursor++;
   let node=null;
   for(let k=cursor;k<previous.length&&previous[k].lo<=hi;k++){
    const old=root(previous[k].node);
    if(!node)node=old;
    else if(node!==old){old.parent=node;node.l=Math.min(node.l,old.l);node.r=Math.max(node.r,old.r);node.t=Math.min(node.t,old.t);}
   }
   if(!node)node={l:lo,r:hi,t:y,b:y};
   else{node.l=Math.min(node.l,lo);node.r=Math.max(node.r,hi);node.b=y;}
   row.push({lo,hi,node});
  }
  const active=new Set();for(const r of row){r.node=root(r.node);active.add(r.node);}
  for(const p of previous){const n=root(p.node);if(active.has(n))continue;active.add(n);
   if(ops.length>=128)throw Error('无法识别矩形遮盖');
   for(let yy=n.t;yy<=n.b;yy++)for(let xx=n.l;xx<=n.r;xx++)if(!solid(yy*w+xx))throw Error('非矩形遮盖，请手动标记');
   if(ops.some(o=>n.l<=o.b[0]&&n.r>=o.a[0]&&n.t<=o.b[1]&&n.b>=o.a[1]))throw Error('重叠遮盖无法辨别，请手动标记');
   ops.push({kind:'rect',a:[n.l,n.t],b:[n.r,n.b]});
  }
  previous=row;
 }
 return {ops:ops.sort((a,b)=>a.a[1]-b.a[1]||a.a[0]-b.a[0]),shade};
}
export function chooseMatch(candidates){
 const ranked=candidates.filter(r=>r.inliers>=20&&r.inliers/r.matches>=.35).sort((a,b)=>b.inliers-a.inliers);
 if(!ranked.length)throw Error('没有可靠匹配，请逐页导入');
 if(ranked.length>1&&ranked[0].inliers<ranked[1].inliers*1.18)throw Error('存在多个近似匹配，请指定中日分组或逐页导入');
 return ranked[0];
}
