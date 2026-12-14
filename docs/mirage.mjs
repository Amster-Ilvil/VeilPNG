// Straight-alpha PNG. On black B = a·C, on white W = a·C + 255·(1-a).
// Split the available 255 levels *before* rounding to guarantee W >= B.
export function encodeMirage(light, dark, balance = 50, tint = "gray") {
  if (!light.length || light.length !== dark.length || light.length % 4 ||
      !Number.isInteger(balance) || balance < 1 || balance > 99 ||
      !["gray","light","dark"].includes(tint)) throw RangeError("Invalid mirage inputs");
  const lightRange = Math.round(255 * balance / 100);
  const darkRange = 255 - lightRange;
  const color = tint === "light" ? light : tint === "dark" ? dark : null;
  // Both buffers are pre-flattened against their intended background.
  // Reuse the light buffer instead of allocating a third RGBA image.
  for (let i = 0; i < light.length; i += 4) {
    const ink = Math.round((255 - luminance(light,i)) * lightRange / 255);
    const black = Math.round(luminance(dark,i) * darkRange / 255);
    const alpha = ink + black;
    let r = black, g = black, b = black;
    if (color && black && ink) {
      // Both views necessarily share chroma. Transfer just one source's
      // chroma, scaled so all premultiplied channels stay inside [0,alpha].
      const y = luminance(color,i);
      const dr = color[i] - y, dg = color[i+1] - y, db = color[i+2] - y;
      const amount = Math.min(0.5, black / Math.max(-dr,-dg,-db,1),
                              ink / Math.max(dr,dg,db,1));
      r += amount * dr; g += amount * dg; b += amount * db;
    }
    const scale = alpha ? 255 / alpha : 0;
    light[i] = Math.round(r * scale);
    light[i+1] = Math.round(g * scale);
    light[i+2] = Math.round(b * scale);
    light[i+3] = alpha;
  }
  return light;
}

function luminance(p, i) {
  return (54*p[i] + 183*p[i+1] + 19*p[i+2]) / 256;
}

export function fitSize(w,h,longSide) {
  const scale = Math.min(1,longSide/Math.max(w,h),Math.sqrt(3_000_000/(w*h)));
  return [Math.max(1, Math.floor(w*scale)), Math.max(1, Math.floor(h*scale))];
}

export function placement(w,h,width,height,fill) {
  const scale = (fill ? Math.max : Math.min)(width/w,height/h);
  return [(width-w*scale)/2,(height-h*scale)/2,w*scale,h*scale];
}

// A varying alpha is necessary for two distinct pictures, but not sufficient.
// A logo with transparent margins can also have a wide alpha range.
export function inspectAlpha(rgba) {
  let min = 255, max = 0;
  for (let i=3;i<rgba.length;i+=4) {
    min = Math.min(min,rgba[i]); max = Math.max(max,rgba[i]);
  }
  return {min,max};
}
