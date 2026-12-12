// Fit a bounded gray-tone transfer from paired VISIBLE art, never from the
// returned mask interior. Local luminance averages suppress screen phase/JPEG
// differences. Only reproducible levels get a correction; ink/paper anchor.
export function matchContextTone(source,returned,mask,w,h){
 const none={data:source,changed:0,levels:0};
 if(source.length!==4*w*h||returned.length!==source.length||mask.length!==w*h)throw Error('Invalid context tone buffers');
 const step=Math.max(5,Math.ceil(Math.sqrt(w*h/36000))),reach=Math.max(12,Math.min(42,step*3));
 const hist=Array.from({length:16},()=>Array.from({length:2},()=>({h:new Uint32Array(41),n:0,tiles:new Set()})));
 const gray=(s,p)=>(s[p]+2*s[p+1]+s[p+2])/4;
 for(let y=4;y<h-4;y+=step)for(let x=4;x<w-4;x+=step){
  const i=y*w+x;if(mask[i])continue;
  // Only nearby context, not paper or other panels across the sheet.
  if(![-reach,0,reach].some(dy=>[-reach,0,reach].some(dx=>x+dx>=0&&x+dx<w&&y+dy>=0&&y+dy<h&&mask[(y+dy)*w+x+dx])))continue;
  let a=0,b=0,amin=255,amax=0,bmin=255,bmax=0,ok=true;
  for(let dy=-3;dy<=3&&ok;dy++)for(let dx=-3;dx<=3;dx++){
   const j=i+dy*w+dx,p=4*j;
   if(mask[j]||source[p+3]!==255||returned[p+3]!==255||Math.max(source[p],source[p+1],source[p+2])-Math.min(source[p],source[p+1],source[p+2])>10||Math.max(returned[p],returned[p+1],returned[p+2])-Math.min(returned[p],returned[p+1],returned[p+2])>10){ok=false;break;}
   const sv=gray(source,p),rv=gray(returned,p);a+=sv;b+=rv;amin=Math.min(amin,sv);amax=Math.max(amax,sv);bmin=Math.min(bmin,rv);bmax=Math.max(bmax,rv);
  }
  if(!ok||amax-amin>52||bmax-bmin>52)continue;
  a/=49;b/=49;
  const tileX=x>>5,tileY=y>>5,q=hist[Math.min(15,a>>4)][(tileX+tileY)&1],delta=Math.round(b-a);
  q.h[20+Math.min(20,Math.max(-20,delta))]++;q.n++;q.tiles.add(tileY*Math.ceil(w/32)+tileX);
 }
 const med=q=>{let n=0;for(let i=0;i<41;i++)if((n+=q.h[i])*2>=q.n)return i-20;return 0;};
 const offset=new Float64Array(16);let levels=0;
 for(let k=1;k<15;k++){
  const [a,b]=hist[k];if(a.n<8||b.n<8||a.tiles.size<3||b.tiles.size<3)continue;
  const d=med(a),e=med(b);
  if(Math.abs(d)<1||Math.sign(d)!==Math.sign(e)||Math.abs(d-e)>2||Math.max(Math.abs(d),Math.abs(e))>15)continue;
  let before=0,after=0,agree=0;for(let j=0;j<41;j++){const v=j-20,n=b.h[j];before+=Math.min(12,Math.abs(v))*n;after+=Math.min(12,Math.abs(v-d))*n;if(Math.abs(v-d)<=3)agree+=n;}
  if(agree/b.n<.65||before-after<.35*b.n||after>.83*before)continue;
  offset[k]=(d+e)/2;levels++;
 }
 if(!levels)return none;
 const lut=new Int8Array(256);for(let v=16;v<240;v++){
  const x=(v-8)/16,j=Math.floor(x),t=x-j;lut[v]=Math.round(offset[j]*(1-t)+offset[j+1]*t);
 }
 // Never repaint the reference page. Correct only the core and preserve ink,
 // paper, transparency and chromatic art exactly.
 const out=new Uint8ClampedArray(source);let changed=0;
 for(let i=0;i<w*h;i++)if(mask[i]){
  const p=i*4;if(source[p+3]!==255||Math.max(source[p],source[p+1],source[p+2])-Math.min(source[p],source[p+1],source[p+2])>10)continue;
  const d=lut[Math.round(gray(source,p))];if(!d)continue;for(let c=0;c<3;c++)out[p+c]=source[p+c]+d;changed++;
 }
 return changed?{data:out,changed,levels}:none;
}

// External edits may produce contrasting screen densities in *different panels*.
// A page-wide tone curve cannot represent opposite local offsets. For each
// real edge of the UNION, estimate / validate its low-frequency residual in
// two disjoint, visible strips. Never feather with the returned cover itself.
export function matchEdgeTone(source,returned,mask,w,h,fallback={data:source,changed:0}){
 const gray=(s,p)=>(s[p]+2*s[p+1]+s[p+2])*.25;
 const valid=(x,y)=>x>=0&&y>=0&&x<w&&y<h;
 let shifts=null,score=null;
 for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
  const nx=dx+w*dy,tx=Math.abs(dy),ty=Math.abs(dx),dt=tx+w*ty;
  const edge=(x,y)=>valid(x,y)&&valid(x-dx,y-dy)&&!mask[y*w+x]&&mask[y*w+x-nx];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   if(!edge(x,y)||edge(x-tx,y-ty))continue;
   let n=1;while(edge(x+n*tx,y+n*ty))n++;
   if(n<30)continue;
   const anchors=[];
   for(let t=7;t<n-7;t+=5){
    const X=x+t*tx,Y=y+t*ty,i=X+w*Y;
    if(!valid(X+18*dx,Y+18*dy)||!valid(X-3*dx,Y-3*dy))continue;
    const S=[[],[],[]],D=Array.from({length:2},()=>[[],[],[]]);
    for(let across=-5;across<=5;across+=2)for(let block=0;block<2;block++){
     const sum=[0,0,0],delta=[0,0,0];let low=255,high=0,ok=true;
     for(let k=0;k<5;k++){
      const j=i+across*dt+(5+block*8+k)*nx,p=4*j;
      const z=gray(source,p);low=Math.min(low,z);high=Math.max(high,z);
      if(mask[j]||source[p+3]!==255||returned[p+3]!==255||gray(returned,p)<18){ok=false;break;}
      for(let c=0;c<3;c++){sum[c]+=source[p+c];delta[c]+=returned[p+c]-source[p+c];}
     }
     if(ok&&high-low<40)for(let c=0;c<3;c++){S[c].push(sum[c]/5);D[block][c].push(delta[c]/5);}
    }
    const median=a=>a.sort((x,y)=>x-y)[a.length>>1],base=[],delta=[];
    if(D.some(b=>b[0].length<5))continue;
    for(let c=0;c<3;c++){
      base[c]=median(S[c]);const lo=median(D[0][c]),hi=median(D[1][c]);delta[c]=(lo+hi)/2;
      if(Math.abs(delta[c])>46||Math.abs(lo-hi)>Math.max(4,Math.abs(delta[c])*.40)||S[c].some(z=>Math.abs(z-base[c])>17)||
         D.some(b=>b[c].filter(v=>Math.abs(v-delta[c])<=Math.max(6,Math.abs(delta[c])*.45)).length<4))break;
      if(c===2&&Math.max(...base)>=50&&Math.min(...base)<244&&Math.max(...delta.map(Math.abs))>=2)anchors[t]={base,delta};
    }
   }
   const similar=(a,b)=>a&&b&&a.base.every((v,c)=>Math.abs(v-b.base[c])<18&&Math.abs(a.delta[c]-b.delta[c])<=Math.max(5,Math.abs(a.delta[c])*.45));
   for(let t=7;t<n-12;t+=5){
    const a=anchors[t],b=anchors[t+5];if(!similar(a,b))continue;
    if(!shifts){shifts=new Int8Array(w*h*3);score=new Uint8Array(w*h);}
    for(let along=0;along<5;along++){
     const X=x+(t+along)*tx,Y=y+(t+along)*ty,f=along/5;
     const base=a.base.map((v,c)=>v+(b.base[c]-v)*f),correction=a.delta.map((v,c)=>v+(b.delta[c]-v)*f);
     const fade=Math.min(similar(anchors[t-5],a)?1:f,similar(b,anchors[t+10])?1:1-f);
     for(let d=1;d<=28;d++){
      const u=X-d*dx,v=Y-d*dy;if(!valid(u,v))break;
      const j=v*w+u;if(!mask[j])break;
      const p=4*j,z=gray(source,p),diff=Math.max(...base.map((v,c)=>Math.abs(v-source[p+c])));
      if(z<28||diff>=32||source[p+3]!==255||Math.min(source[p],source[p+1],source[p+2])>=248)break;
      const k=(d-1)/28,weight=fade*(1-k*k*(3-2*k))*Math.max(0,1-Math.max(0,diff-9)/23);
      const relevance=Math.round(250*weight);if(relevance<=score[j])continue;
      score[j]=relevance;for(let c=0;c<3;c++)shifts[3*j+c]=Math.round(weight*correction[c]);
     }
    }
   }
  }
 }
 if(!shifts)return fallback;
 const out=fallback.changed?fallback.data:new Uint8ClampedArray(source);let changed=fallback.changed;
 for(let i=0;i<score.length;i++)if(score[i]){
  const p=i*4,had=out[p]!==source[p]||out[p+1]!==source[p+1]||out[p+2]!==source[p+2];let any=false;for(let c=0;c<3;c++){out[p+c]=source[p+c]+shifts[3*i+c];any||=out[p+c]!==source[p+c];}
  changed+=Number(any)-Number(had);
 }
 return {data:out,changed};
}
