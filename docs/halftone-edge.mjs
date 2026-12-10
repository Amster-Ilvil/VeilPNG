// Optional display match for an edited halftone. Uses the ORIGINAL dot phase:
// never clones returned art or feathers opaque cover pixels into the original.
// Call only in an explicit, non-exact appearance mode.
export function matchHalftoneEdge(src,ret,out,mask,w,h){
 const n=w*h;if(src.length!==4*n||ret.length!==4*n||out.length!==4*n||mask.length!==n)throw Error('Invalid halftone input');
 const reach=16,half=12;let gains=null,changed=0,blocks=0;
 const lum=(a,i)=>(a[i*4]*54+a[i*4+1]*183+a[i*4+2]*19)/256;
 const mean=(a,i)=>{let z=0;for(let d=-2;d<=2;d++)for(let k=-2;k<=2;k++)z+=lum(a,i+k+d*w);return z/25;};
 const safe=(x,y,p=2)=>x>=p&&y>=p&&x<w-p&&y<h-p;
 function stats(buf,base,normal,tan,side,generated=false){
  // Compare band-pass RMS, DC and periodicity separately. Real caption,
  // panel and hair outlines are especially prone to false sharpening.
  const A=24,B=12,vals=new Float32Array(A*B);let dc=0,dc2=0,energy=0,j=0,mi=255,ma=0;
  for(let d=0;d<B;d++)for(let t=-half;t<half;t++){
   const i=base+(side>0?(5+d):(-1-d))*normal+t*tan;
   if(Boolean(mask[i])!==(side<0))return null;
   if(buf[4*i+3]!==255||Math.max(buf[4*i],buf[4*i+1],buf[4*i+2])-Math.min(buf[4*i],buf[4*i+1],buf[4*i+2])>(generated?18:9))return null;
   const l=lum(buf,i),m=mean(buf,i),v=l-m;vals[j++]=v;dc+=m;dc2+=m*m;energy+=v*v;mi=Math.min(mi,m);ma=Math.max(ma,m);
  }
  dc/=j;const low=Math.sqrt(Math.max(0,dc2/j-dc*dc)),rms=Math.sqrt(energy/j);
  if(rms<6||rms>90||low>19||ma-mi>78)return null;
  function repeat(vertical){
   let best=-1,min=1;for(let k=1;k<=6;k++){let ab=0,aa=0,bb=0,count=0,sa=0,sb=0;
    for(let y=0;y<B-(vertical?k:0);y++)for(let x=0;x<A-(vertical?0:k);x++){
     const a=vals[y*A+x],b=vals[y*A+x+k*(vertical?A:1)];ab+=a*b;aa+=a*a;bb+=b*b;sa+=a;sb+=b;count++;
    }
    const cc=(ab-sa*sb/count)/(Math.sqrt(Math.max(1,(aa-sa*sa/count)*(bb-sb*sb/count))));
    if(k>=3)best=Math.max(best,cc);if(k<=3)min=Math.min(min,cc);
   }return [best,min];
  }
  const u=repeat(false),v=repeat(true);
  if(generated){
   // Generator raster resampling can destroy axis-aligned coherence in one
   // direction. The original must still pass the stronger two-axis test on
   // BOTH sides, while its independently edited neighbour shows recurrence
   // on at least one axis and a quiet low-frequency field.
   if(Math.max(u[0],v[0])<.26||Math.min(u[1],v[1])>-.04||low>13)return null;
  }else if(Math.min(u[0],v[0])<.20||Math.max(u[1],v[1])>.24||Math.min(u[0]-u[1],v[0]-v[1])<.30)return null;
  return {rms,dc,low};
 }
 for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
  const normal=dx+dy*w,tan=dx?w:1,tx=dx?0:1,ty=dx?1:0,backed=(x,y)=>safe(x,y,1)&&!mask[y*w+x]&&mask[y*w+x-normal];
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
   if(!backed(x,y)||backed(x-tx,y-ty))continue;
   let len=1;while(backed(x+len*tx,y+len*ty))len++;
   if(len<36)continue;
   for(let j=half;j+half<=len;j+=8){
    const xx=x+j*tx,yy=y+j*ty;if(!safe(xx+16*dx-half*tx,yy+16*dy-half*ty)||!safe(xx+16*dx+half*tx,yy+16*dy+half*ty)||!safe(xx-reach*dx-half*tx,yy-reach*dy-half*ty)||!safe(xx-reach*dx+half*tx,yy-reach*dy+half*ty))continue;
    const base=yy*w+xx;
    const a=stats(src,base,normal,tan,1);if(!a)continue;
    const b=stats(ret,base,normal,tan,1,true);if(!b||Math.abs(b.dc-a.dc)>15)continue;
    const f=b.rms/a.rms;if(f<1.35||f>5.5)continue;
    const q=stats(src,base,normal,tan,-1);if(!q||Math.abs(q.dc-a.dc)>28||q.rms/a.rms<.6||q.rms/a.rms>1.7)continue;
    if(!gains)gains=new Uint8Array(n);blocks++;
    for(let k=1;k<=reach;k++)for(let t=-half;t<=half;t++){
     const i=base-k*normal+t*tan;if(!mask[i])continue;
     const z=(k-1)/reach,fade=1-z*z*(3-2*z),lateral=Math.min(1,(half-Math.abs(t))/5);
     const g=Math.round(64*(Math.min(f,3)-1)*fade*lateral);
     if(g>gains[i])gains[i]=g;
    }
   }
  }
 }
 if(gains)for(let i=0;i<n;i++)if(gains[i]){
  // Preserve saturated ink, genuine contours and chromatic pixels even
  // when the surrounding band contains valid screen. Preserve RGB alpha.
  const p=i*4,l=lum(src,i);if(l<32||l>246||src[p+3]!==255||Math.max(src[p],src[p+1],src[p+2])-Math.min(src[p],src[p+1],src[p+2])>9)continue;
  let ink=false;for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)if(lum(src,i+x+y*w)<28)ink=true;
  if(ink)continue;
  const m=mean(src,i),hi=l-m;if(Math.abs(hi)>65)continue;
  if(Math.max(Math.abs(mean(src,i-2)-mean(src,i+2)),Math.abs(mean(src,i-2*w)-mean(src,i+2*w)))>29)continue;
  const d=Math.round(Math.max(-68,Math.min(68,hi*gains[i]/64)));if(!d)continue;
  for(let c=0;c<3;c++)out[p+c]=Math.max(0,Math.min(255,src[p+c]+d));changed++;
 }
 return {changed,blocks,reach:changed?reach:0};
}
