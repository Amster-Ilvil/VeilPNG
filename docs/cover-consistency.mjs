// Diagnostic only: NEVER authorize registration from frame size or a cover.
// When feature registration has already failed, check for a large coherent gap
// in an otherwise recognizable cover layout. That is a reason to keep refusing.
export function hasChangedCoverLayout(mask,sw,sh,returned,w,h,shade){
 if(mask.length!==sw*sh||returned.length!==4*w*h||![0,255].includes(shade)
   ||Math.min(sw,sh,w,h)<100||Math.abs((w/sw)/(h/sh)-1)>.02)return false;
 const step=Math.max(4,Math.ceil(Math.sqrt(w*h/135000))),radius=12;
 const covered=(x,y)=>x>=0&&x<w&&y>=0&&y<h&&mask[Math.floor((y+.5)*sh/h)*sw+Math.floor((x+.5)*sw/w)];
 const tile=32,nx=Math.ceil(w/tile),ny=Math.ceil(h/tile);
 const deep=new Uint16Array(nx*ny),outliers=new Uint16Array(nx*ny);
 let count=0,nearShade=0,changed=0;
 for(let y=radius;y<h-radius;y+=step)for(let x=radius;x<w-radius;x+=step){
  if(!covered(x,y)||!covered(x-radius,y)||!covered(x+radius,y)||!covered(x,y-radius)||!covered(x,y+radius)
     ||!covered(x-radius,y-radius)||!covered(x+radius,y-radius)||!covered(x-radius,y+radius)||!covered(x+radius,y+radius))continue;
  const p=4*(y*w+x);
  if(returned[p+3]!==255)continue;
  count++;const i=Math.floor(y/tile)*nx+Math.floor(x/tile);deep[i]++;
  const diff=Math.max(Math.abs(returned[p]-shade),Math.abs(returned[p+1]-shade),Math.abs(returned[p+2]-shade));
  if(diff<=32)nearShade++;
  else if(diff>=82){changed++;outliers[i]++;}
 }
 if(count<256||nearShade<count*.89||changed<Math.max(36,count*.012))return false;
 const strong=i=>deep[i]>=8&&outliers[i]>=deep[i]*.68;
 // Require a 2x2 coherent region rather than isolated letters/JPEG speckles.
 for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
  const i=y*nx+x;if(strong(i)&&strong(i+1)&&strong(i+nx)&&strong(i+nx+1))return true;
 }
 return false;
}
