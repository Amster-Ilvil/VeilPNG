// Both frames come from same-size canvases encoded by this browser. Keep native
// zlib streams; add only the animation chunks defined in the PNG specification.
const signature = Uint8Array.of(137,80,78,71,13,10,26,10);
const crcTable = Uint32Array.from({length:256},(_,i)=>{
  for (let bit=0;bit<8;bit++) i = (i>>>1) ^ ((i&1) ? 0xedb88320 : 0);
  return i>>>0;
});
const typeBytes = name => Uint8Array.from(name,c=>c.charCodeAt(0));
function chunk(name, ...parts) {
  const size = parts.reduce((n,p)=>n+p.byteLength,0);
  const head = new Uint8Array(8), tail = new Uint8Array(4);
  new DataView(head.buffer).setUint32(0,size);
  const type = typeBytes(name);
  head.set(type,4);
  let crc = 0xffffffff;
  for (const part of [type,...parts]) for (const b of part) crc = crcTable[(crc^b)&255] ^ (crc>>>8);
  new DataView(tail.buffer).setUint32(0,crc^0xffffffff);
  return [head,...parts,tail];
}
function readFrame(bytes) {
  if (!signature.every((v,i)=>v===bytes[i])) throw new Error("PNG");
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let header, end, hasEnd = false;
  const prefix=[], data=[];
  for (let i=8;i+12<=bytes.length;) {
    const len = view.getUint32(i), name = String.fromCharCode(...bytes.subarray(i+4,i+8));
    end = i+12+len;
    if (end>bytes.length) throw new Error("PNG");
    const body=bytes.subarray(i+8,end-4);
    if (name==="IHDR" && i===8 && len===13) header=body;
    else if (name==="IDAT") data.push(body);
    else if (name==="IEND" && !len) { hasEnd=true; break; }
    else if (!data.length) prefix.push({name,body});
    i=end;
  }
  if (!header || !data.length || !hasEnd || end!==bytes.length || header[8]!==8 ||
      ![2,6].includes(header[9]) || header[10] || header[11] || header[12]) throw new Error("PNG");
  return {header,prefix,data};
}
function equal(a,b) { return a.length===b.length && a.every((v,i)=>v===b[i]); }
function numbers(...values) {
  const out = new Uint8Array(4*values.length), view=new DataView(out.buffer);
  values.forEach((v,i)=>view.setUint32(4*i,v));
  return out;
}
function control(sequence,header,ms) {
  const bytes=new Uint8Array(26);
  bytes.set(numbers(sequence)); bytes.set(header.subarray(0,8),4);
  const view=new DataView(bytes.buffer);
  view.setUint16(20,ms);
  view.setUint16(22,1000);
  // Full-frame replacement, no disposal. x/y offsets are zero.
  return bytes;
}
export function encodeAPNG(first,second) {
  const a=readFrame(first), b=readFrame(second);
  if (!equal(a.header,b.header) || a.prefix.length!==b.prefix.length ||
      !a.prefix.every((x,i)=>x.name===b.prefix[i].name && equal(x.body,b.prefix[i].body))) throw new Error("PNG frame mismatch");
  return new Blob([
    signature,...chunk("IHDR",a.header),
    ...a.prefix.flatMap(({name,body})=>chunk(name,body)),
    ...chunk("acTL",numbers(2,0)),
    ...chunk("fcTL",control(0,a.header,1500)),
    ...a.data.flatMap(data=>chunk("IDAT",data)),
    ...chunk("fcTL",control(1,b.header,2500)),
    ...b.data.flatMap((data,i)=>chunk("fdAT",numbers(i+2),data)),
    ...chunk("IEND"),
  ],{type:"image/png"});
}
