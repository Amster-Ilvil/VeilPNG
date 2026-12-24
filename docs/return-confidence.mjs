import {transform} from './registration.mjs?v=1.7.4';

// Use visible native pixels only. A crisp artificial cover can otherwise be
// the strongest feature on both pages, even when the pages are unrelated.
function samples({data,width:w,height:h},mask,downsample){
  const unique=new Map(), step=Math.max(2,Math.ceil(Math.sqrt(w*h/60000)));
  const gray=i=>(data[4*i]+2*data[4*i+1]+data[4*i+2])>>2;
  for(let y=8;y<h-8;y+=step)for(let x=8;x<w-8;x+=step){
    const i=y*w+x;
    if(mask[i]||mask[i-1]||mask[i+1]||mask[i-w]||mask[i+w])continue;
    if(Math.max(Math.abs(gray(i-1)-gray(i+1)),Math.abs(gray(i-w)-gray(i+w)))<22)continue;
    let hash=2166136261,clear=true;
    for(let j=-8;j<=8;j+=4)for(let k=-8;k<=8;k+=4){
      const p=i+j*w+k;
      if(mask[p])clear=false;
      hash=Math.imul(hash^(gray(p)>>4),16777619);
    }
    // Fine edges disappear during reduction. Compare a nearby native
    // sample in that case, not the aliased edge itself.
    const offset=downsample?4:0;
    if(clear)unique.set(hash,unique.has(hash)?null:{x:x+offset,y:y+offset,value:gray(i+offset*(w+1))});
  }
  return Array.from(unique.values()).filter(Boolean);
}

function residuals(points,m,{data,width:w,height:h}){
  const gray=i=>(data[4*i]+2*data[4*i+1]+data[4*i+2])/4;
  let loss=0,good=0,overlap=0;
  const cells=new Set();
  for(const p of points){
    const [x,y]=transform(m,p.x,p.y);
    if(x<0||y<0||x>=w-1||y>=h-1){loss+=64;continue;}
    overlap++;
    const u=Math.floor(x),v=Math.floor(y),i=v*w+u;
    const dx=x-u,dy=y-v;
    const top=gray(i)*(1-dx)+gray(i+1)*dx;
    const bottom=gray(i+w)*(1-dx)+gray(i+w+1)*dx;
    const error=Math.abs(p.value-top*(1-dy)-bottom*dy);
    loss+=Math.min(64,error);
    if(error<=32){
      good++;
      cells.add(Math.floor(x*4/w)+4*Math.floor(y*4/h));
    }
  }
  return {loss,good,overlap,cells:cells.size};
}

// Correct quantization from the three-pixel feature grid. Hold out half
// the samples for acceptance and never move a verified frame or exact grid.
export function verifyContext(result,source,target,mask){
  let matrix=result.matrix;
  const downsample=Math.hypot(matrix[0],matrix[1])<.95;
  const points=samples(source,mask,downsample);
  if(!result.gridVerified&&!result.frameVerified&&!downsample){
    const train=points.filter((_,i)=>i%2===0);
    let best=residuals(train,matrix,target).loss;
    // An integer translation is common after trimming. Require lower
    // native residuals than the continuous fit before snapping.
    const [a,b,x,y]=matrix;
    if(Math.hypot(a-1,b)*Math.max(source.width,source.height)<1){
      const integer=[1,0,Math.round(x),Math.round(y)];
      const {loss}=residuals(train,integer,target);
      if(loss<best){best=loss;matrix=integer;}
    }
    for(const step of [1,.5,.25,.125]){
      for(const axis of [2,3]){
        const base=matrix;
        for(const sign of [-1,1]){
          const candidate=base.slice();
          candidate[axis]+=sign*step;
          const {loss}=residuals(train,candidate,target);
          if(loss<best){best=loss;matrix=candidate;}
        }
      }
    }
  }
  const test=points.filter((_,i)=>i%2);
  const {good,overlap,cells}=residuals(test,matrix,target);
  if(good<12||cells<4||good<overlap*.62)
    throw Error('可见纹理不足、重复或不匹配，请核对原图与回传图');
  return matrix;
}

export function verifyCover(mask,{data,width:w,height:h},shade,resampled){
  const solid=i=>{
    const p=i*4;
    return data[p+3]===255&&Math.max(Math.abs(data[p]-shade),
      Math.abs(data[p+1]-shade),Math.abs(data[p+2]-shade))<=48;
  };
  for(let i=0;i<mask.length;i++){
    if(!mask[i]||solid(i))continue;
    // Allow resampling only at the perimeter and only next to a verified
    // covered neighbour. A detached missing island cannot borrow evidence.
    const x=i%w,y=Math.floor(i/w);
    let edge=false,supported=false;
    for(let row=Math.max(0,y-1);row<=Math.min(h-1,y+1);row++){
      for(let col=Math.max(0,x-1);col<=Math.min(w-1,x+1);col++){
        const neighbour=row*w+col;
        if(!mask[neighbour])edge=true;
        else if(solid(neighbour))supported=true;
      }
    }
    // JPEG chroma subsampling can tint a dark corner without changing
    // luminance. Never use it as independent evidence for an island.
    const p=i*4;
    const luminance=(data[p]+2*data[p+1]+data[p+2])/4;
    const chromaBleed=data[p+3]===255&&Math.abs(luminance-shade)<=28;
    if(!supported||!(chromaBleed||(resampled&&edge)))
      throw Error('回传遮盖缺失或移位，已停止恢复。请使用同一版本的遮盖图');
  }
}
