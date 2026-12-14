import {canvasPixelTransform,transform} from './registration.mjs';
// The black/white cover footprint is a write mask, not a geometry estimate
// for the underlying art. Reuse the page transform when it is strong and
// all four independently measured cover edges agree within a small budget.
export function registeredPatchTransform(src,dst,m,median,pad){
 if(!Number.isFinite(median)||median<0||median>.55||!Number.isFinite(pad)||pad<0)return null;
 const pts=[[src[0],src[1]],[src[2],src[1]],[src[0],src[3]],[src[2],src[3]]].map(([x,y])=>transform(m,x,y));
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
 const box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
 if(!box.every((v,i)=>Number.isFinite(v)&&Math.abs(v-dst[i])<=4))return null;
 const cm=canvasPixelTransform(m);cm[4]-=dst[0]-pad;cm[5]-=dst[1]-pad;
 return cm;
}
