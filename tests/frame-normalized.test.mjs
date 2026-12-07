import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedNormalizedFrame} from '../docs/frame-resize.mjs';
import {assertMaskBounds} from '../docs/recovery.mjs';

const w=411,h=600,sw=1051,sh=1536,tw=1399,th=2048;
const points=[];
for(let y=50;y<=470;y+=20)for(let x=44;x<=389;x+=23)points.push([x,y,x,y]);
const evidence={matrix:[1,0,0,0],matches:points.length,points};

test('verified normalized resize maps an edge-touching mask within the target',()=>{
 const frame=verifiedNormalizedFrame(evidence,w,h,sw,sh,tw,th);
 assert.ok(frame);
 const mask=new Uint8Array(sw*sh);
 mask[mask.length-1]=1;
 assert.throws(()=>assertMaskBounds(mask,sw,sh,tw,th,[th/sh,0,0,0]),/超出/);
 assert.doesNotThrow(()=>assertMaskBounds(mask,sw,sh,tw,th,frame.matrix));
});

test('normalized resize rejects translation, weak correspondence, narrow coverage and changed aspect ratio',()=>{
 assert.equal(verifiedNormalizedFrame({...evidence,matrix:[1,0,2,0],points:points.map(([x,y,u,v])=>[x,y,u+2,v])},w,h,sw,sh,tw,th),null);
 assert.equal(verifiedNormalizedFrame({...evidence,matches:points.length*2},w,h,sw,sh,tw,th),null);
 const narrow=points.filter(p=>p[1]<220);
 assert.equal(verifiedNormalizedFrame({...evidence,points:narrow,matches:narrow.length},w,h,sw,sh,tw,th),null);
 assert.equal(verifiedNormalizedFrame(evidence,w,h,sw,sh,1300,th),null);
});
