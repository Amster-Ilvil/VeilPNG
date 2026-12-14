import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registeredPatchTransform} from '../docs/registered-patch.mjs';
import {canvasPixelTransform,transform} from '../docs/registration.mjs';
const src=[11,28,209,304],pad=16;
const points=[[11,28],[209,28],[11,304],[209,304]];
for(const [name,map] of [
 ['downsized',[.66,0,4,-1,0,.66]],
 ['enlarged',[2.1,0,-2,3,0,2.1]],
 ['near-nonuniform',[1.482,0,1,-2,0,1.479]],
 ['slightly rotated',[1.23,.002,3,-1,-.002,1.23]],
])test('trusted page transform preserves art scale and raster pitch when '+name,()=>{
 const pts=points.map(q=>transform(map,...q)),xs=pts.map(q=>q[0]),ys=pts.map(q=>q[1]);
 const dst=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)].map((v,i)=>Math.round(v)+(i===2?1:-1));
 const expected=canvasPixelTransform(map);expected[4]+=pad-dst[0];expected[5]+=pad-dst[1];
 assert.deepEqual(registeredPatchTransform(src,dst,map,.28,pad),expected);
 assert.equal(registeredPatchTransform(src,dst,map,.8,pad),null);
 assert.equal(registeredPatchTransform(src,[dst[0],dst[1],dst[2]+9,dst[3]],map,.28,pad),null);
});
