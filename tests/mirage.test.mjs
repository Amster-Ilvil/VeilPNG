import test from "node:test";
import assert from "node:assert/strict";
import {encodeMirage, inspectAlpha, placement, fitSize} from "../docs/mirage.mjs";

test("both background views recover every pair of 8-bit gray inputs with no crossover",()=>{
  const width = 256;
  const light = new Uint8ClampedArray(width*width*4);
  const dark = new Uint8ClampedArray(light.length);
  for (const balance of [20,50,80]) {
    const split = Math.round(255*balance/100);
    for (let y=0; y<width; y++) for (let x=0; x<width; x++) {
      const i = (y*width+x)*4;
      light.fill(x,i,i+3); dark.fill(y,i,i+3);
      light[i+3] = dark[i+3] = 255;
    }
    const image = encodeMirage(light,dark,balance);
    for (let y=0; y<width; y++) for (let x=0; x<width; x++) {
      const i = (y*width+x)*4;
      const a = image[i+3];
      const onBlack = Math.round(image[i]*a/255);
      const onWhite = onBlack+255-a;
      assert.equal(onBlack,Math.round(y*(255-split)/255));
      assert.equal(onWhite,255-Math.round((255-x)*split/255));
      assert.equal(image[i],image[i+1]);assert.equal(image[i],image[i+2]);
    }
    assert.deepEqual(inspectAlpha(image),{min:0,max:255});
  }
});

test("color priorities preserve luminance within a level and use the same tint on both backgrounds",()=>{
  const samples = [[255,0,0],[0,255,0],[0,0,255],[255,255,255],[0,0,0],[37,144,230]];
  const luma = ([r,g,b])=>(54*r+183*g+19*b)/256;
  for (const a of samples) for (const b of samples) for (const mode of ["light","dark"]) {
    const image = encodeMirage(Uint8Array.of(...a,255),Uint8Array.of(...b,255),50,mode);
    const black = image.slice(0,3).map(c=>Math.round(c*image[3]/255));
    const white = black.map(c=>c+255-image[3]);
    assert.ok(Math.abs(luma(black)-Math.round(luma(b)*127/255))<=1);
    assert.ok(Math.abs(luma(white)-(255-Math.round((255-luma(a))*128/255)))<=1);
  }
  assert.throws(()=>encodeMirage([1,1,1,1],[]));
  assert.throws(()=>encodeMirage([1,1,1,1],[1,1,1,1],100));
});

test("share limits preserve aspect ratio and keep small inputs at original size",()=>{
  assert.deepEqual(fitSize(320,160,1080),[320,160]);
  assert.deepEqual(fitSize(3000,1500,1600),[1600,800]);
  assert.deepEqual(fitSize(3000,3000,2048),[1732,1732]);
  assert.deepEqual(fitSize(1,12000,1080),[1,1080]);
  assert.deepEqual(placement(200,100,100,100,false),[0,25,100,50]);
  assert.deepEqual(placement(200,100,100,100,true),[-50,0,200,100]);
});

test("alpha diagnostic distinguishes opaque, flat-alpha and varying-alpha files",()=>{
  for (const [a,b] of [[255,255],[80,80],[0,0],[20,80],[0,254]]) {
    assert.deepEqual(inspectAlpha([0,0,0,b,255,255,255,a]),{min:a,max:b});
  }
});
