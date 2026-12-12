// A resize can turn a monochrome screen into a *different* dot pattern.
// Estimate contrast from two visible copies of the same material and apply
// a bounded gain to ORIGINAL high frequencies. Never copy returned pixels,
// generate new dots, or borrow information from inside its opaque cover.
export function matchScreenTransition(s,r,out,m,w,h){
 const gray=(a,i)=>(a[4*i]+2*a[4*i+1]+a[4*i+2])*.25;
 const mean=(a,i)=>{let z=0;for(let v=i-2*w;v<=i+2*w;v+=w)for(let u=v-2;u<=v+2;u++)z+=gray(a,u);return z/25;};
 const radius=24,half=10;
 let gains=null,changed=0;
 const valid=(x,y)=>x>=0&&x<w&&y>=0&&y<h;
 function sample(a,base,dn,dt,side){
  let sum=0,hf=0,ink=0,across=0,along=0;
  for(let k=0;k<10;k++)for(let t=-half;t<=half;t++){
   const i=base+(side>0?4+k:-1-k)*dn+t*dt,p=i*4;
   if(!!m[i] !== (side<0)||a[p+3]!==255||Math.max(a[p],a[p+1],a[p+2])-Math.min(a[p],a[p+1],a[p+2])>12)return null;
   const g=gray(a,i),mu=mean(a,i);
   sum+=g;hf+=(g-mu)**2;
   if(g<24)ink++;
   if(t>-half)along+=Math.abs(g-gray(a,i-dt));
   if(k)across+=Math.abs(g-gray(a,i-side*dn));
  }
  const n=(2*half+1)*10,dc=sum/n;
  if(dc<85||dc>229||ink>.19*n||Math.min(along,across)<n*10||Math.max(along,across)>2*Math.min(along,across))return null;
  return {dc,rms:Math.sqrt(hf/n),grad:(across+along)/n};
 }
 for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
  const tx=Math.abs(dy),ty=Math.abs(dx),dn=dx+dy*w,dt=tx+ty*w;
  const side=(x,y)=>valid(x,y)&&valid(x-dx,y-dy)&&!m[y*w+x]&&m[y*w+x-dn];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   if(m[y*w+x]||!side(x,y)||side(x-tx,y-ty))continue;
   let n=1;while(side(x+n*tx,y+n*ty))n++;
   if(n<40)continue;
   for(let j=half+2;j<n-half-2;j+=6){
    const X=x+j*tx,Y=y+j*ty,base=Y*w+X;
    if(!valid(X+15*dx,Y+15*dy)||!valid(X-12*dx,Y-12*dy))continue;
    const a=sample(s,base,dn,dt,1);if(!a||a.rms<8)continue;
    const b=sample(r,base,dn,dt,1);
    if(!b||b.rms<1.28*a.rms||b.rms>5*a.rms||b.grad<1.25*a.grad||Math.abs(a.dc-b.dc)>19)continue;
    const q=sample(s,base,dn,dt,-1);
    if(!q||Math.abs(q.dc-a.dc)>34||q.rms<a.rms*.48||q.rms>a.rms*1.85)continue;
    const gain=Math.min(1.45,b.rms/a.rms-1,b.rms/q.rms-.95);
    if(gain<.21)continue;
    if(!gains)gains=new Uint8Array(w*h);
    for(let k=1;k<=radius;k++){
     if(!valid(X-k*dx,Y-k*dy)||!m[base-k*dn])break;
     const u=(k-1)/radius,fade=1-u*u*(3-2*u);
     for(let t=-half+1;t<half;t++){
      const i=base-k*dn+t*dt;
      if(!m[i]||!m[i+dn]&&k>1)continue;
      gains[i]=Math.max(gains[i],Math.round(100*gain*fade*Math.min(1,(half-Math.abs(t))/5)));
     }
    }
   }
  }
 }
 if(gains)for(let i=0;i<gains.length;i++)if(gains[i]){
  const x=i%w,y=Math.floor(i/w);
  if(x<4||y<4||x>=w-4||y>=h-4)continue;
  const p=4*i,g=gray(s,i);
  if(s[p+3]!==255||g<=35||g>=246||Math.max(s[p],s[p+1],s[p+2])-Math.min(s[p],s[p+1],s[p+2])>8)continue;
  const mu=mean(s,i),detail=g-mu;
  if(mu<65||mu>238||Math.abs(detail)>77||Math.abs(mean(s,i-2)-mean(s,i+2))>42||Math.abs(mean(s,i-2*w)-mean(s,i+2*w))>42)continue;
  let ink=false;
  for(let j=i-w;j<=i+w;j+=w)for(let k=j-1;k<=j+1;k++)if(gray(s,k)<25)ink=true;
  if(ink)continue;
  const d=Math.round(Math.max(-60,Math.min(60,detail*gains[i]/100)));
  if(!d)continue;
  for(let c=0;c<3;c++)out[p+c]=Math.max(0,Math.min(255,out[p+c]+d));
  changed++;
 }
 return changed;
}
