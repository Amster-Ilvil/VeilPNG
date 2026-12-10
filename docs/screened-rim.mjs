// Cover-side extrapolation on screentones. Use a tangent/normal neighborhood only
// to *detect* the band and estimate tone; write the original detail, never a blur.
const directions=[[1,0],[-1,0],[0,1],[0,-1]];
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const median=a=>a.sort((x,y)=>x-y)[a.length>>1];
const luma=(a,i)=>.2126*a[4*i]+.7152*a[4*i+1]+.0722*a[4*i+2];
export function restoreScreenedRim(s,r,out,m,w,h,shade,budget){
 if(!budget||![0,255].includes(shade))return {changed:0,radius:0};
 const deltaSign=shade===0?1:-1,ok=(x,y)=>x>=0&&x<w&&y>=0&&y<h;
 let changed=0,radius=0;
 for(const [dx,dy] of directions){
  const dn=dy*w+dx,tx=dy?1:0,ty=dx?1:0,dt=ty*w+tx;
  const start=(x,y)=>ok(x,y)&&ok(x-2*dx,y-2*dy)&&!m[y*w+x]&&m[y*w+x-dn]&&m[y*w+x-2*dn];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   if(m[y*w+x]||!start(x,y)||start(x-tx,y-ty))continue;
   let len=1;while(start(x+len*tx,y+len*ty))len++;
   if(len<42)continue;
   const local=new Array(len);
   for(let j=0;j<len;j++){
    const u=x+j*tx,v=y+j*ty;if(!ok(u+7*dx,v+7*dy))continue;
    const i=v*w+u;
    if([1,2,3,4,5,6,7].some(k=>m[i+k*dn])||s[4*i+3]!==255||r[4*i+3]!==255)continue;
    // Normal offsets 3..7 exclude the suspected fringe. Averaging then taking
    // a tangent median keeps opposing printed-dot phases out of the detector.
    let a=0,b=0,sq=0;const cols=[0,0,0];
    for(let k=3;k<=7;k++){const j=i+k*dn,sv=luma(s,j);a+=sv;b+=luma(r,j);sq+=sv*sv;
      for(let c=0;c<3;c++)cols[c]+=r[4*j+c]-s[4*j+c];}
    a/=5;b/=5;const sd=Math.sqrt(Math.max(0,sq/5-a*a));
    const p0=luma(r,i),p1=luma(r,i+dn),c1=luma(r,i-dn),c2=luma(r,i-2*dn);
    const v0=luma(s,i),v1=luma(s,i+dn),z0=(v0-p0)*deltaSign,z1=(v1-p1)*deltaSign;
    local[j]={i,a,b,cols:cols.map(k=>k/5),sd,p0,p1,c1,c2,v0,v1,z0,z1};
   }
   const heavy=new Array(len).fill(false);let first=len,last=-1,num=0;
   for(let j=5;j<len-5;j++){
    const q=local[j];if(!q)continue;
    const window=local.slice(j-5,j+6).filter(Boolean);if(window.length<10)continue;
    const med=k=>median(window.map(v=>v[k]));
    const a=med('a'),b=med('b'),sd=med('sd'),p0=med('p0'),p1=med('p1'),c1=med('c1'),c2=med('c2');
    const contrast=Math.abs(b-shade),pull=(b-p0)*deltaSign;
    // This pass is for a *strong* first rim. Faint or unbacked lines stay with
    // the narrower existing estimator instead of widening the mask.
    if(contrast<105||Math.abs(a-b)>34||pull<Math.max(38,contrast*.32,sd*2.4)||
       Math.abs(c2-shade)>26||Math.abs(c1-shade)>Math.min(79,Math.abs(p0-shade)+10)||
       (p1-p0)*deltaSign<Math.max(17,contrast*.10))continue;
    if(q.z0<Math.max(24,contrast*.18)||(q.v0-shade)*deltaSign<82||
       Math.abs(q.v0-q.a)>Math.max(54,3.0*sd+6)||
       (q.b-q.p0)*deltaSign<24)continue;
    heavy[j]=true;first=Math.min(first,j);last=j;num++;
   }
   if(num<17||last-first<Math.min(40,.54*len))continue;
   for(let j=0;j<len;j++){
    if(!heavy[j])continue;const q=local[j];
    let n=0;for(let k=Math.max(j-11,0);k<Math.min(j+12,len);k++)n+=heavy[k]?1:0;if(n<10)continue;
    const context=local.slice(Math.max(0,j-6),j+7).filter(Boolean);
    const off=[0,1,2].map(c=>clamp(median(context.map(x=>x.cols[c])),-26,26));
    const fix=(i,k)=>{
     if(out[4*i+3]!==255||r[4*i+3]!==255||s[4*i+3]!==255||m[i])return;
     const values=off.map((b,c)=>Math.round(clamp(s[4*i+c]+b,0,255)));
     const target=.2126*values[0]+.7152*values[1]+.0722*values[2];
     if((target-luma(out,i))*deltaSign<9)return;
     for(let c=0;c<3;c++)out[4*i+c]=values[c];
     changed++;radius=Math.max(radius,k);
    };
    fix(q.i,1);
    // Second ring only if it too carries a coherent transition, not an
    // independent tone dot or lettering. Test in relative shade direction.
    if(budget<2)continue;
    const b=median(context.map(v=>v.b)),p1=median(context.map(v=>v.p1)),p0=median(context.map(v=>v.p0));
    if((b-p1)*deltaSign>=Math.max(12,(b-p0)*deltaSign*.09)&&q.z1>=13&&
       Math.abs(q.v1-q.a)<=Math.max(47,2.8*q.sd+5))fix(q.i+dn,2);
   }
  }
 }
 return {changed,radius};
}
