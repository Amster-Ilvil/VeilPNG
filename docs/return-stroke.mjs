// A redaction fringe normally runs ALONG an edge. An independently visible
// returned stroke can instead run OUT of that edge: the general attenuation
// pass used to erase only its antialiased shoulders, leaving the dark core as
// a hairline. Restore the returned bytes only where the same narrow mark can
// be followed to independent exterior context; never synthesize a stroke.
export function preserveCrossingInk(src,ret,out,mask,w,h,shade,radius,region=null) {
 if(!radius)return 0;
 const inside=(x,y)=>x>=0&&x<w&&y>=0&&y<h,dirs=[[1,0],[-1,0],[0,1],[0,-1]];
 const lum=(a,i)=>(54*a[4*i]+183*a[4*i+1]+19*a[4*i+2])/256;
 const sign=shade===0?1:-1,pull=i=>(lum(src,i)-lum(ret,i))*sign;
 const opaque=i=>src[4*i+3]===255&&ret[4*i+3]===255;
 let kept=0;
 for(const [dx,dy] of dirs){
  const normal=dx+w*dy,tx=dy?1:0,ty=dx?1:0,tan=tx+w*ty;
  for(let y=region?.top??0;y<=(region?.bottom??h-1);y++)for(const [left,right] of (region?region.rows[y>>region.shift]:[[0,w-1]]))for(let x=left;x<=right;x++){
   const i=y*w+x;
   if(mask[i]||!inside(x-dx,y-dy)||!mask[i-normal])continue;
   // Most of a side has no narrow crossing. Ignore completely unchanged
   // columns before doing any ray tests.
   let last=0;
   for(let a=0;a<radius&&inside(x+a*dx,y+a*dy)&&!mask[i+a*normal];a++){
    const p=4*(i+a*normal);if(out[p]!==ret[p]||out[p+1]!==ret[p+1]||out[p+2]!==ret[p+2])last=a+1;
   }
   if(!last)continue;
   for(let d=0;d<last;d++){
    const u=x+d*dx,v=y+d*dy,j=i+d*normal,p=4*j;
    if(!opaque(j)||pull(j)<22||out[p]===ret[p]&&out[p+1]===ret[p+1]&&out[p+2]===ret[p+2])continue;
    // Check two flanks around the stroke several pixels outside the
    // antialiasing crossover, including when the stroke is diagonal.
    for(const slope of [0,-.5,.5,-1,1]){
     let valid=true;const tone=lum(ret,j),base=lum(src,j),end=Math.max(8-d,4);
     for(let k=1;k<=end;k++){
      const off=Math.round(slope*k),xx=u+k*dx+off*tx,yy=v+k*dy+off*ty;
      if(!inside(xx,yy)){valid=false;break;}
      const at=yy*w+xx;
      if(mask[at]||!opaque(at)||pull(at)<20||Math.abs(lum(ret,at)-tone)>25||Math.abs(lum(src,at)-base)>32){valid=false;break;}
      if(k<end-2)continue;
      if(!inside(xx-4*tx,yy-4*ty)||!inside(xx+4*tx,yy+4*ty)){valid=false;break;}
      // A cover remnant extending as a band would affect both flanks too.
      // Require clean local background on both; alpha alone is not evidence.
      for(const q of [at-4*tan,at+4*tan]){
       if(mask[q]||!opaque(q)||Math.abs(pull(q))>14||(lum(ret,q)-lum(ret,at))*sign<28){valid=false;break;}
      }
      if(!valid)break;
     }
     if(valid){out.set(ret.subarray(p,p+4),p);kept++;break;}
    }
   }
  }
 }
 return kept;
}
