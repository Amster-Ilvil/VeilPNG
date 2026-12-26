import {verifyContext} from "./return-confidence.mjs?v=1.7.5";
import {t,onLanguageChange,message,label,literal,sourceMessage} from "./i18n.mjs?v=1.7.4";
import {installMirage} from "./mirage-ui.mjs?v=1.7.2";
import {showWorkspace} from "./studio.mjs?v=1.7.2";
import {snapshotFile,snapshotInputs,readableError} from "./local-file.mjs?v=1.0";
import {exportFilename} from "./naming.mjs?v=1.0";
import {maskFor,zipStore,crc32} from "./core.mjs?v=web-audit-04";
import {sourceHash,maskRecord,loadMaskRecord,restoreRGBA} from "./return-core.mjs?v=web-audit-04";
import {pairIsCurrent,pairIsApproved,attachPair,invalidatePair,setPairApproval,reviewedPages,invalidateReferenceReview} from "./pairing.mjs?v=web-audit-01";
import {validRole,checkpoint,validateWorkspaceRecord} from "./project.mjs?v=web-audit-04";
import {registerGray,toPixels,invert,transform,transferMask,canvasPixelTransform} from "./registration.mjs?v=1.7.4";
import {projectedMask,assertMaskBounds,recoverRectangles,chooseMatch} from "./recovery.mjs?v=web-audit-01";
import {largeCoverRect,verifySparseReturnFrame} from "./sparse-return-frame.mjs?v=1.7.3";
import {verifiedReturnFrame} from "./verified-return-frame.mjs?v=1.5";
import {verifiedFrameResize,frameMatrix,preferFrameResize,verifiedNormalizedFrame} from "./frame-resize.mjs?v=1.1.2-frame1";
import {readPublicZip} from "./zip-read.mjs?v=web-audit-03";
import {bilingual,opposite,makeLink,linkFor,other,mappedOp,snapshot,applySnapshot,exportPlan,hasMask} from "./bilingual.mjs?v=web-audit-04";
import {workspaceRecord,restoreWorkspace,makePrivateBundle,unpackPrivateBundle,roleFromPublicName} from "./workspace.mjs?v=web-audit-04";
import {webpDimensions} from "./webp.mjs?v=1.0";
import {rectanglePlan} from "./local-rect.mjs?v=1.0.2";
import {hasChangedCoverLayout} from "./cover-consistency.mjs?v=1.5-seam6";
import {restoreCanvasEdgeSliver} from "./canvas-edge-sliver.mjs?v=1.5-seam6";
import {restoreInterMaskSliver} from "./inter-mask-sliver.mjs?v=1.6.2";
import {restoreScreenLattice} from "./screen-lattice.mjs?v=1.5.2";
import {matchScreenTransition} from "./screen-transition.mjs?v=1.5-seam7";
import {closeProjectedBorder,settleResidualRim} from "./residual-rim.mjs?v=1.5-seam7";
import {matchContextTone,matchEdgeTone} from "./context-tone.mjs?v=1.5-seam5";
import {matchPatchTone} from "./tone.mjs?v=1.0";
import {registeredPatchTransform} from "./registered-patch.mjs?v=1";
import {alignPatchContext} from "./patch-geometry.mjs?v=1.0";
import {restoreBoundary,preserveOutsideMask,boundaryOptions,boundedWriteMask} from "./return-boundary.mjs?v=1.5-seam4";
import {preferPairedReference} from "./paired-reference.mjs?v=1.0";

import {verifiedOriginal} from "./original-export.mjs?v=1.0";
const $=id=>document.getElementById(id);
const ui={files:$("files"),queue:$("queue"),preview:$("preview"),gesture:$("gesture"),stack:$("stack"),empty:$("empty"),status:$("status"),tool:$("tool"),radius:$("radius"),shade:$("shade"),undo:$("undo"),redo:$("redo"),clearMask:$("clearMask"),clearAll:$("clearAll"),exportOne:$("exportOne"),exportAll:$("exportAll")};
const LIMIT=12_000_000,MAX=20*1024*1024,TOTAL=80*1024*1024;
let pages=[],index=-1,bitmap=null,busy=false,drag=null,count=0;
let restoredBlob=null,restoredURL=null,returnedURL=null,compareWidth=0;
let alignment=null,links=[],partnerGeneration=0;
const current=()=>pages[index];
const yieldUI=()=>new Promise(resolve=>setTimeout(resolve,0));
const previews=new Map();
const previewBytes=r=>r.blob.size+(r.alignedBlob?.size||0);
function rememberPreview(p,result){
 const pair=p.pair;
 previews.delete(pair);
 if(previewBytes(result)>24*1024*1024)return;
 previews.set(pair,result);
 while(previews.size>3||[...previews.values()].reduce((n,r)=>n+previewBytes(r),0)>24*1024*1024)
  previews.delete(previews.keys().next().value);
}
function cachedPreview(p){
 const r=previews.get(p.pair);
 if(r)rememberPreview(p,r);
 return r;
}
const marked=p=>p&&p.ops.length>0;
const ask=text=>window.confirm(message(text));
function status(text,error=false){
  label(ui.status,text);
  label($("actionStatus"),text);
  ui.status.classList.toggle("issue",error);
}
function progress(index,total,text){
  const bar=$("batchProgress");
  bar.max=total;
  bar.value=index;
  bar.hidden=false;
  status(text);
}
function controls(){
  const p=current();for(const x of [ui.files,ui.clearAll,ui.tool,ui.radius,ui.shade])x.disabled=busy;
  ui.undo.disabled=busy||!p||!p.ops.length;ui.redo.disabled=busy||!p||!p.redo.length;ui.clearMask.disabled=busy||!p||!p.ops.length;
  ui.exportOne.disabled=busy||!p||count===0||bilingual(p);ui.exportAll.disabled=busy||!pages.some(marked);
  syncReturnControls();syncProjectControls();syncEasyControls();syncDualControls();
  for(const pair of previews.keys())if(!pages.some(q=>q.pair===pair&&pair.composed))previews.delete(pair);
  const currentLabel=p?t("第 ")+(index+1)+" / "+pages.length+t(" 页 · ")+p.file.name:t("选择页面 · 尚未导入");
  $("page-current").textContent=currentLabel;$("page-current").title=currentLabel;
  $("removeCurrentPage").disabled=busy||!p;
  // Keep queue rows alive across drawing, autosave and busy-state updates.
  while(ui.queue.children.length>pages.length)ui.queue.lastElementChild.remove();
  pages.forEach((q,i)=>{
    let b=ui.queue.children[i]?.firstElementChild;
    if(!b){
      const li=document.createElement("li");b=document.createElement("button");b.type="button";
      b.onclick=async e=>{
        // This shortcut is for a user reselecting the current row only.
        // Imports and recovery still call select() to refresh changed content.
        if(i===index||busy)return;
        const fromKeyboard=e.detail===0;await run(()=>select(i));
        if(fromKeyboard&&document.activeElement===document.body)ui.queue.querySelector('button[aria-current="true"]')?.focus({preventScroll:true});
      };
      li.append(b);ui.queue.append(li);
    }
    const label=(pairIsApproved(q)?"✓ ":pairIsCurrent(q)?"◐ ":marked(q)?"● ":"○ ")+"["+t(validRole(q.role))+"] "+q.file.name;
    if(b.title!==q.file.name)b.title=q.file.name;
    if(b.textContent!==label)b.textContent=label;
    if(b.disabled!==busy)b.disabled=busy;
    if(b.getAttribute("aria-current")!==String(i===index))b.setAttribute("aria-current",String(i===index));
  });
}
async function run(fn){if(busy)return;busy=true;drag=null;guide();controls();try{await fn();}catch(e){status("操作失败："+String(readableError(e).message||e),true);}finally{$("batchProgress").hidden=true;busy=false;controls();}}
async function decode(file){
  if(file.size>MAX)throw Error("文件超过 20 MB");
  const sig=new Uint8Array(await file.slice(0,24).arrayBuffer());
  const png=sig.length>=24&&[137,80,78,71,13,10,26,10].every((x,i)=>sig[i]===x);
  const jpg=sig.length>=3&&sig[0]===255&&sig[1]===216&&sig[2]===255;
  const webp=sig.length>=12&&String.fromCharCode(...sig.slice(0,4))==="RIFF"&&String.fromCharCode(...sig.slice(8,12))==="WEBP";
  if(!png&&!jpg&&!webp)throw Error("仅支持真实 PNG/JPEG/WebP");
  if(webp)webpDimensions(new Uint8Array(await file.arrayBuffer()));
  if(png){const d=new DataView(sig.buffer);const w=d.getUint32(16),h=d.getUint32(20);if(!w||!h||w*h>LIMIT||w>12000||h>12000)throw Error("PNG 尺寸超限");
    const raw=new Uint8Array(await file.arrayBuffer()),v=new DataView(raw.buffer);let i=8;
    let ended=false;
    while(i+12<=raw.length){
      const n=v.getUint32(i),type=String.fromCharCode(...raw.subarray(i+4,i+8));
      if(n>raw.length-i-12||crc32(raw.subarray(i+4,i+8+n))!==v.getUint32(i+8+n))throw Error("PNG 数据不完整");
      if(type==="acTL")throw Error("不支持动画 PNG");
      i+=n+12;
      if(type==="IEND"){ended=n===0;break;}
    }
    if(!ended||i!==raw.length)throw Error("PNG 数据不完整");
  }
  if(jpg){const raw=new Uint8Array(await file.arrayBuffer()),v=new DataView(raw.buffer);let i=2,found=false;while(i+4<=raw.length&&raw[i]===255){while(raw[i]===255)i++;const k=raw[i++];if(k===218||k===217)break;if(k===1||(k>=208&&k<=215))continue;if(i+2>raw.length)break;const n=v.getUint16(i);if(n<2||i+n>raw.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(k)){if(n<8)break;const h=v.getUint16(i+3),w=v.getUint16(i+5);if(!w||!h||w*h>LIMIT||w>12000||h>12000)throw Error("JPEG 尺寸超限");found=true;break;}i+=n;}if(!found)throw Error("无法读取 JPEG 尺寸");}
  const b=await createImageBitmap(file).catch(()=>{throw Error("图片解码失败，请检查文件是否损坏");});
  if(!b.width||!b.height||b.width*b.height>LIMIT||b.width>12000||b.height>12000){b.close();throw Error("图片尺寸超限");}return b;
}
function draw(b,p,c){
  if(c.width!==b.width)c.width=b.width;if(c.height!==b.height)c.height=b.height;
  const x=c.getContext("2d");
  x.clearRect(0,0,c.width,c.height);x.drawImage(b,0,0);
  if(!p.ops.length)return 0; // no mask buffer or full image readback for untouched pages
  // Draw integer-aligned opaque mask runs without reading back the bitmap.
  const w=c.width,h=c.height,mask=maskFor(w,h,p.ops);
  x.fillStyle=`rgb(${p.shade},${p.shade},${p.shade})`;
  let n=0;
  for(let y=0;y<h;y++){
    const end=(y+1)*w,base=y*w;
    for(let i=base;i<end;){
      if(!mask[i]){i++;continue;}
      const left=i++;while(i<end&&mask[i])i++;
      x.fillRect(left-base,y,i-left,1);n+=i-left;
    }
  }
  return n;
}
function fitCanvas(){if(!bitmap||$("editWorkspace").hidden)return;const stage=ui.stack.parentElement,w=Math.max(1,stage.clientWidth-22),h=Math.max(1,stage.clientHeight-22),z=$("editorZoom").value;const scale=z==="fit"?Math.min(w/bitmap.width,h/bitmap.height):Number(z)/100;ui.stack.style.width=Math.max(1,Math.floor(bitmap.width*scale))+"px";ui.stack.style.height=Math.max(1,Math.floor(bitmap.height*scale))+"px";}
window.addEventListener("resize",fitCanvas);
function render(){clearRestored();const p=current();if(!p||!bitmap)return;count=draw(bitmap,p,ui.preview);if(ui.gesture.width!==bitmap.width)ui.gesture.width=bitmap.width;if(ui.gesture.height!==bitmap.height)ui.gesture.height=bitmap.height;guide();
  ui.shade.value=String(p.shade);ui.stack.hidden=false;ui.empty.hidden=true;refreshPartner();fitCanvas();status((index+1)+"/"+pages.length+" · "+bitmap.width+" × "+bitmap.height+" · 已遮盖 "+count+" 像素");controls();}
// This one-shot belongs to a page object, not a filename or queue index.
// Explicit review commands keep their own destination, even after an export.
let exportedPage=null;
async function select(i,prepared=null,review=false){
 const target=pages[i],b=target===current()&&bitmap?bitmap:await decode(target.file);
 const move=target!==current(),editNext=move&&exportedPage===current()&&!review;
 clearAlignment();if(bitmap&&bitmap!==b)bitmap.close();bitmap=b;index=i;render();
 if(move)exportedPage=null;
 // Don't rebuild a large, hidden review canvas when the next task is editing.
 if(editNext){showWorkspace("edit");return;}
 if(prepared||review||!$("reviewWorkspace").hidden)await previewSelection(target,prepared);
}
async function previewSelection(target,prepared=null){
 if(pairIsCurrent(target)){
  try{if(prepared)presentPair(target,prepared);else await showPair(target);}
  catch(e){clearRestored();target.pair.composed=false;setPairApproval(target,false);throw e;}
 }
}
$("modeReview").addEventListener("click",()=>{
 if($("returnPreview").hidden&&pairIsCurrent(current()))run(()=>previewSelection(current()));
});
ui.files.onchange=()=>{
  const incoming=Array.from(ui.files.files);
  ui.files.value="";
  run(async()=>{
    if(!incoming.length)return;
    const bytes=pages.reduce((s,p)=>s+p.file.size,0)+incoming.reduce((s,f)=>s+f.size,0);
    if(pages.length+incoming.length>32||bytes>TOTAL)throw Error("队列超过容量限制");
    for(const f of incoming)if(f.size>MAX)throw Error("单文件超过 20 MB");
    const staged=[],files=await snapshotInputs(incoming,TOTAL,MAX);
    for(const [i,f] of files.entries()){
      progress(i+1,files.length,"正在导入 "+(i+1)+"/"+files.length+" · "+literal(f.name));
      await yieldUI();
      try{staged.push(await newPage(f,$("importRole").value));}
      catch(e){throw Error(literal(f.name)+"："+(readableError(e).message||e));}
    }
    const old=pages.length;
    pages.push(...staged);
    await select(old);
    markDirty();
  });
};
for(const [id,input] of [["editWorkspace",ui.files],["reviewWorkspace",$("batchReturnFile")]]){
  const area=$(id);
  area.addEventListener("dragover",event=>{
    if(!event.dataTransfer.types.includes("Files"))return;
    event.preventDefault();
    const ready=!busy&&(input===ui.files||!$("quickBatchReturn").disabled);
    event.dataTransfer.dropEffect=ready?"copy":"none";
    area.classList.toggle("drop-ready",ready);
  });
  area.addEventListener("dragleave",event=>{
    if(!area.contains(event.relatedTarget))area.classList.remove("drop-ready");
  });
  area.addEventListener("drop",event=>{
    event.preventDefault();
    area.classList.remove("drop-ready");
    if(busy||!event.dataTransfer.files.length)return;
    if(input===ui.files)$("importRole").value="其他";
    else if($("quickBatchReturn").disabled)return;
    input.files=event.dataTransfer.files;
    input.dispatchEvent(new Event("change"));
  });
}
function point(e){const r=ui.gesture.getBoundingClientRect();return [Math.max(0,Math.min(ui.gesture.width-1,Math.floor((e.clientX-r.left)*ui.gesture.width/r.width))),Math.max(0,Math.min(ui.gesture.height-1,Math.floor((e.clientY-r.top)*ui.gesture.height/r.height)))];}
let guideFrame=0,guideBounds=null;
function guide(){
 if(guideFrame){cancelAnimationFrame(guideFrame);guideFrame=0;}
 if(!drag&&!guideBounds)return;
 const c=ui.gesture,x=c.getContext("2d");
 if(guideBounds){x.clearRect(...guideBounds);guideBounds=null;}
 if(!drag)return;
 const d=drag;
 let left,top,right,bottom,pad;
 x.strokeStyle="#e84a5f";x.fillStyle="#e84a5f";x.globalAlpha=.65;
 if(d.kind==="rect"){
   x.lineWidth=Math.max(2,c.width/500);pad=Math.ceil(x.lineWidth)+2;
   left=Math.min(d.a[0],d.b[0]);top=Math.min(d.a[1],d.b[1]);right=Math.max(d.a[0],d.b[0]);bottom=Math.max(d.a[1],d.b[1]);
   x.strokeRect(d.a[0],d.a[1],d.b[0]-d.a[0],d.b[1]-d.a[1]);
 }else{
   [left,top]=d.points[0];right=left;bottom=top;pad=d.radius+2;
   x.lineWidth=d.radius*2;x.lineCap="round";x.lineJoin="round";x.beginPath();x.moveTo(...d.points[0]);
   for(const p of d.points){x.lineTo(...p);left=Math.min(left,p[0]);top=Math.min(top,p[1]);right=Math.max(right,p[0]);bottom=Math.max(bottom,p[1]);}
   x.stroke();x.beginPath();x.arc(...d.points[0],d.radius,0,Math.PI*2);x.fill();
 }
 guideBounds=[left-pad,top-pad,right-left+2*pad+1,bottom-top+2*pad+1];x.globalAlpha=1;
}
function queueGuide(){if(!guideFrame)guideFrame=requestAnimationFrame(()=>{guideFrame=0;guide();});}
ui.gesture.onpointerdown=e=>{if(busy||!current()||drag||e.button!==0)return;e.preventDefault();const p=point(e),kind=ui.tool.value;drag=kind==="rect"?{kind,a:p,b:p}:{kind,radius:Math.max(1,Math.min(128,Math.round(Number(ui.radius.value)||12))),points:[p]};ui.gesture.setPointerCapture(e.pointerId);guide();};
ui.gesture.onpointermove=e=>{if(!drag||busy)return;const p=point(e);if(drag.kind==="rect")drag.b=p;else if(drag.points.length<2048){const q=drag.points.at(-1);if(q[0]!==p[0]||q[1]!==p[1])drag.points.push(p);}queueGuide();};
ui.gesture.onpointerup=e=>{if(!drag||busy)return;const d=drag;drag=null;const p=point(e);if(d.kind==="rect")d.b=p;else if(d.points.length<2048)d.points.push(p);const q=current();if(q.ops.length>=128){guide();status("每页最多 128 次选区操作，请清空或撤销后再编辑。");return;}try{let empty=false;editLinked((p,q,l)=>{if(q){const op=mappedOp(l,p,d);if(op){if(q.ops.length>=128)throw Error("对应页选区已达上限");q.ops.push(op);}else empty=true;}p.ops.push(d);});if(empty)status("已保留当前页选区；缩放后对应页没有覆盖像素，请分别标记并检查。");}catch(e){guide();status(e.message);}};
ui.gesture.onpointercancel=()=>{drag=null;guide();};
ui.undo.onclick=()=>{const l=linkFor(links,current());if(l){if(l.undo.length){l.redo.push(snapshot(l));applySnapshot(l,l.undo.pop());afterLinked(l);}return;}if(current()?.ops.length){current().redo.push(current().ops.pop());invalidatePair(current());render();markDirty();}};
ui.redo.onclick=()=>{const l=linkFor(links,current());if(l){if(l.redo.length){l.undo.push(snapshot(l));applySnapshot(l,l.redo.pop());afterLinked(l);}return;}if(current()?.redo.length){current().ops.push(current().redo.pop());invalidatePair(current());render();markDirty();}};
ui.clearMask.onclick=()=>{if(current()&&ask("清空当前选区？同步开启时清空两侧。"))editLinked((p,q)=>{p.ops=[];if(q)q.ops=[];});};
ui.shade.onchange=()=>{if(current())editLinked((p,q)=>{p.shade=Number(ui.shade.value);if(q)q.shade=p.shade;});};
function emptyQueue(){
 if(bitmap)bitmap.close();
 bitmap=null;clearRestored();clearAlignment();links=[];pages=[];exportedPage=null;
 index=-1;count=0;drag=null;guide();clearImportReport();refreshPartner();
 ui.stack.hidden=true;ui.empty.hidden=false;
 for(const c of [ui.preview,ui.gesture]){c.width=1;c.height=1;}
 status("尚未导入图片");controls();markDirty();
}
ui.clearAll.onclick=()=>{if(!pages.length||ask("清空全部图片和选区？"))emptyQueue();};
$("removeCurrentPage").onclick=()=>run(async()=>{
 const page=current();if(!page)return;
 if(!ask("从队列移除当前页及其选区和配对？不会删除设备上的原图。"))return;
 if(pages.length===1){emptyQueue();showWorkspace("edit");return;}
 // Stage the successor before releasing the live image. Decode failure is a
 // no-op: never drop an editable page because another file cannot be opened.
 const next=pages[index+1]||pages[index-1],fresh=await decode(next.file);
 const link=linkFor(links,page);
 if(link){
  clearReferenceReview(link);
  links=links.filter(l=>l!==link); // also drops this link's paired undo/redo
 }
 pages.splice(index,1);index=pages.indexOf(next);
 const edit=exportedPage===page||!pairIsCurrent(next)||!$("editWorkspace").hidden;
 exportedPage=null;bitmap?.close();bitmap=fresh;
 clearAlignment();clearImportReport();$("copyTarget").value="";
 markDirty();render();
 if(edit)showWorkspace("edit");
 else await previewSelection(next);
});
const polygonNotice=items=>items.some(p=>p.ops.some(o=>o.kind==="polygon"))?" 包含旋转选区：请保留私人 ZIP，或保留原图和单页遮盖记录；不能仅靠公开遮盖图重建。":"";
function png(c){return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error("PNG 编码失败")),"image/png"));}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}}

async function exportPage(p){const b=await decode(p.file),c=document.createElement("canvas");try{if(!draw(b,p,c))return null;return await png(c);}finally{b.close();c.width=1;c.height=1;}}
ui.exportOne.onclick=()=>run(async()=>{if(bilingual(current()))throw Error("中日图片请一起导出 ZIP");if($("autosave").checked)await flushCheckpoint();else if(!ask("确认已保存项目记录并保留原图？"))return;const b=await exportPage(current());if(!b)throw Error("选区为空");download(b,exportFilename(pages,index,"redacted"));exportedPage=current();status("当前 PNG 已生成。"+polygonNotice([current()]));});
ui.exportAll.onclick=()=>run(async()=>{
 const plan=exportPlan(pages,links);
 if($("autosave").checked)await flushCheckpoint();else if(savedRevision!==revision){if(!ask("同时下载私人完整工程 ZIP 和公开中日 ZIP？私人包包含原图，仅供本地恢复，请勿外传。"))return;await saveProjectRecord();}
 const entries=[];let size=0;
 for(const {page,name:filename} of plan){progress(entries.length+1,plan.length,"正在编码 "+literal(filename));const b=await exportPage(page);if(!b)throw Error("选区失效，整批取消");size+=b.size;if(size>128*1024*1024)throw Error("导出超过 128 MB，请分批处理");entries.push({name:filename,data:new Uint8Array(await b.arrayBuffer())});}
 download(new Blob(zipStore(entries),{type:"application/zip"}),"veilpng_CN_JP_redacted.zip");status("已生成一个公开 ZIP，包含 "+entries.length+" 张遮盖 PNG；私人完整工程单独保存。"+polygonNotice(plan.map(v=>v.page)));
});

function selectedBoundary(pad=Infinity){const b=boundaryOptions($("fringeCleanup").checked,$("edgeHalo").value,$("edgeFeather").value,pad);return {...b,contextTone:!b.exact&&$("contextTone").checked,matchTexture:!b.exact&&$("halftoneMatch").checked,screenTransition:!b.exact&&$("screenTransition").checked&&!$("halftoneMatch").checked};}
function syncBoundaryControls(){
 const opts=selectedBoundary();
 for(const id of ["edgeHalo","edgeFeather","edgePreset","contextTone","screenTransition","halftoneMatch"])$(id).disabled=busy||opts.exact;
 label($("edgeBudget"),opts.exact?"严格保护 · 0 px":"选区外上限 "+(opts.maxHalo+opts.feather)+" px");
}
function syncReturnControls(){
  $("saveRecord").disabled=busy||!current()||count===0;
  $("loadRecord").disabled=busy||!current();
  $("loadReturn").disabled=busy||!current()||count===0;
  const reviewed=reviewedPages(pages).length;
  $("quickRestore").dataset.count=String(reviewed);
  $("exportRestored").disabled=busy||!restoredBlob||!pairIsCurrent(current())||!current()?.pair?.composed;
  $("exportBatch").disabled=busy||!reviewed;
  $("approvePair").disabled=busy||!restoredBlob||!pairIsCurrent(current());
  $("approvePair").checked=pairIsApproved(current());
  $("removePair").disabled=busy||!pairIsCurrent(current());
  $("compareZoom").disabled=busy||!pairIsCurrent(current());
  $("pairedReference").disabled=busy;$("fringeCleanup").disabled=busy;syncBoundaryControls();
  $("restoreCurrent").disabled=busy||!pairIsCurrent(current());
  $("restoreAll").disabled=busy||!pages.some(needsRestore);
  label($("pairSummary"),"已导入 "+pages.filter(pairIsCurrent).length+" 页 · 已恢复 "+pages.filter(p=>pairIsCurrent(p)&&p.pair.composed).length+" 页 · 已确认 "+reviewed+" 页（仅导出已确认页面）");
}
function clearRestored(){
  restoredBlob=null;
  if(restoredURL)URL.revokeObjectURL(restoredURL);
  restoredURL=null;if(returnedURL)URL.revokeObjectURL(returnedURL);returnedURL=null;compareWidth=0;
  $("restoredImage").removeAttribute("src");$("restoredImage").hidden=true;$("restoreWaiting").hidden=false;$("returnedImage").removeAttribute("src");$("returnPreview").hidden=true;
}
$("saveRecord").onclick=()=>run(async()=>{
  const p=current();if(!p||!bitmap||!count)throw Error("没有有效遮盖选区");
  const r=maskRecord(bitmap.width,bitmap.height,await sourceHash(p.file),p.ops,p.shade);
  download(new Blob([JSON.stringify(r)],{type:"application/json"}),exportFilename(pages,index,"local_mask"));
  status("遮盖记录已生成：仅本地保存，不要与公开预览一同上传。");
});
$("loadRecord").onclick=()=>$("recordFile").click();
$("recordFile").onchange=()=>{const picked=$("recordFile").files[0];$("recordFile").value="";if(!picked)return;run(async()=>{
  const f=await snapshotFile(picked,6000000);
  if(f.size>6000000)throw Error("遮盖记录超限");
  const p=current();if(!p||!bitmap)throw Error("请先导入原图");
  const r=loadMaskRecord(await f.text(),bitmap.width,bitmap.height,await sourceHash(p.file));
  if(p.ops.length&&!ask("替换当前页遮盖记录？"))return;
  p.ops=r.ops;p.shade=r.shade;p.redo=[];invalidatePair(p);invalidateLinkReview(p);render();markDirty();status("遮盖记录已恢复，原图 SHA-256 匹配。");
});};
function rgbaOf(b,opaque=true){
 const c=document.createElement("canvas");c.width=b.width;c.height=b.height;
 const x=c.getContext("2d",{alpha:!opaque,willReadFrequently:true});
 try{
   if(opaque){x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);}
   x.drawImage(b,0,0);return x.getImageData(0,0,c.width,c.height);}finally{c.width=c.height=1;}
}
function matchPublic(p,source,b,pixels=rgbaOf(b,false)){
 const c=document.createElement("canvas");try{
   if(!draw(source,p,c))throw Error("没有有效遮盖");
   const mask=maskFor(c.width,c.height,p.ops);
   const visible=rgbaOf(c),returned=hasTransparency(pixels)?rgbaOf(b):pixels;
   const grid=estimateReturnGrid(c,b,mask,visible,returned);
   if(grid){
     try{return verifyReturn(grid,c,b,mask,visible,returned);}
     catch(error){if(grid.exactGrid)throw error;}
   }
   return verifyReturn(estimateReturn(p,c,b,mask,visible,returned),c,b,mask,visible,returned);
 }finally{c.width=c.height=1;}
}
function verifyReturn(result,c,b,mask,visible,returned){
   // An approximate same-size grid can still be a pixel off, so refine it
   // before accepting. Exact pixels stay fixed. If that check fails, full
   // registration gets another try. A registration or frame match that already
   // succeeded stays importable, including returns whose cover pixels changed.
   const candidate=result.gridVerified&&!result.exactGrid?{...result,gridVerified:false}:result;
   let matrix=result.matrix,refined=false;
   try{matrix=verifyContext(candidate,visible,returned,mask);refined=true;}
   catch(error){
     if(result.gridVerified&&!result.exactGrid)throw error;
     matrix=result.matrix;
   }
   try{projectedMask(mask,c.width,c.height,b.width,b.height,matrix);}
   catch(error){
     if(!refined||matrix===result.matrix)throw error;
     matrix=result.matrix;
     projectedMask(mask,c.width,c.height,b.width,b.height,matrix);
   }
   return {...result,matrix};
}
function estimateReturnGrid(c,b,mask,visible,returned){
   if(c.width===b.width&&c.height===b.height){
     const a=visible.data,t=returned.data;
     if(a.every((v,i)=>v===t[i]))return {matrix:[1,0,0,0],inliers:100000,matches:100000,pixelMedian:0,gridVerified:true,exactGrid:true};
     // Check visible context on the exact grid, without letting the mask's
     // artificial black/white edge dominate feature matching.
     const w=c.width,h=c.height;
     let total=0,good=0,texture=0,textureGood=0;
     for(let y=16;y<h-16;y+=4)for(let x=16;x<w-16;x+=4){let i=y*w+x;if(mask[i]||mask[i-16*w-16]||mask[i-16*w+16]||mask[i+16*w-16]||mask[i+16*w+16])continue;
       let k=i*4,d=Math.max(Math.abs(a[k]-t[k]),Math.abs(a[k+1]-t[k+1]),Math.abs(a[k+2]-t[k+2]));total++;if(d<=24)good++;
       if(Math.abs(a[k]-a[k+4])+Math.abs(a[k]-a[k+4*w])>22){texture++;if(d<=24)textureGood++;}
     }
     if(total>=64&&good/total>=.90&&texture>=20&&textureGood/texture>=.85)return {matrix:[1,0,0,0],inliers:good,matches:total,pixelMedian:0,gridVerified:true};
   }
}
function estimateReturn(p,c,b,mask,visible,returned){
   try{
    const r=registerImages(c,b,true);
    if(r.preferFrame){
      assertMaskBounds(mask,c.width,c.height,b.width,b.height,r.frameCandidate.matrix);
      return {...r,...r.frameCandidate,frameVerified:true};
    }
    try{assertMaskBounds(mask,c.width,c.height,b.width,b.height,r.matrix);}
    catch(e){
      if(e.message!=="遮盖区域超出回传图边界，拒绝恢复")throw e;
      let frame=r.frameCandidate;
      if(!frame&&Math.abs((b.width/c.width)/(b.height/c.height)-1)<=.005){
        // Independent feature verification on the same normalized grid; do
        // not infer a valid map merely from similar aspect ratios.
        const a=grayThumbnail(c),t=grayThumbnail(b,a.w);
        try{frame=verifiedNormalizedFrame(registerGray(a,t,true),a.w,a.h,c.width,c.height,b.width,b.height);}catch{}
      }
      if(!frame)throw e;
      assertMaskBounds(mask,c.width,c.height,b.width,b.height,frame.matrix);
      return {...r,...frame,frameVerified:true};
    }
    return r;
   }catch(previous){
    // Only try the independently verified whole-frame fallback after the
    // existing registration path has rejected this candidate.
    const rect=largeCoverRect(p.ops,c.width,c.height,b.width,b.height);
    if(rect){
      const a=grayThumbnail(c),t=grayThumbnail(b,a.w);
      const sparse=verifySparseReturnFrame(rect,visible,returned,a,t,p.shade);
      if(sparse){assertMaskBounds(mask,c.width,c.height,b.width,b.height,sparse.matrix);return sparse;}
    }
    const frame=verifiedReturnFrame(c,b,mask,p.shade);
    if(frame)return frame;
    // This size-based observation is diagnostic only. It cannot authorize a
    // pairing or a pixel write when the feature evidence has already failed.
    if(hasChangedCoverLayout(mask,c.width,c.height,returned.data,b.width,b.height,p.shade)){
      throw Error("配准未通过：回传图的部分遮盖内出现连续可见内容，可能不是同一份遮盖版本。为保留回传文字，请用本项目导出的同一遮盖图重新生成回传。");
    }
    throw previous;
   }
}
function hasTransparency(image){
  for(let i=3;i<image.data.length;i+=4)if(image.data[i]!==255)return true;
  return false;
}
async function composeUsingSource(p,source,returnedFile){
 const b=await decode(returnedFile),c=document.createElement("canvas");
 try{
   const pixels=rgbaOf(b,false);
   const r=matchPublic(p,source,b,pixels),m=r.matrix;
   // Tone/halftone estimators assume opaque paper. Resample premultiplied
   // RGBA once and keep the original coverage of both layers instead.
   if(hasTransparency(pixels)||hasTransparency(rgbaOf(source,false))){
     const mask=projectedMask(maskFor(source.width,source.height,p.ops),source.width,source.height,b.width,b.height,m);
     c.width=b.width;c.height=b.height;
     const ctx=c.getContext("2d",{willReadFrequently:true});
     ctx.imageSmoothingQuality="high";
     ctx.setTransform(...canvasPixelTransform(m));
     ctx.drawImage(source,0,0);
     const n=restoreRGBA(ctx.getImageData(0,0,c.width,c.height).data,pixels.data,mask);
     ctx.putImageData(pixels,0,0);
     return {blob:await png(c),n,width:b.width,median:r.pixelMedian,tones:[]};
   }
   const settings=selectedBoundary(),strict=settings.exact,returnedPixels=pixels.data;
   const rects=r.frameVerified?null:rectanglePlan(p.ops,p.shade,source.width,source.height,returnedPixels,b.width,b.height,m);
   if(!r.gridVerified&&rects&&rects.every(q=>q.dst[0]>=6&&q.dst[1]>=6&&q.dst[2]<b.width-6&&q.dst[3]<b.height-6&&q.src[0]>=6&&q.src[1]>=6&&q.src[2]<source.width-6&&q.src[3]<source.height-6&&(q.dst[2]-q.dst[0]+49)*(q.dst[3]-q.dst[1]+49)<=2000000)&&!rects.some((q,i)=>rects.some((v,j)=>i!==j&&q.dst[0]-24<=v.dst[2]&&q.dst[2]+24>=v.dst[0]&&q.dst[1]-24<=v.dst[3]&&q.dst[3]+24>=v.dst[1]))){
     c.width=b.width;c.height=b.height;const ctx=c.getContext("2d",{alpha:false,willReadFrequently:true});
     ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(b,0,0);
     const original=document.createElement("canvas");original.width=source.width;original.height=source.height;const ox=original.getContext("2d",{alpha:false});ox.fillStyle="#fff";ox.fillRect(0,0,original.width,original.height);ox.drawImage(source,0,0);
     let n=0,tones=[];try{for(const rect of rects){const {src,dst}=rect,sw=src[2]-src[0]+1,sh=src[3]-src[1]+1,dw=dst[2]-dst[0]+1,dh=dst[3]-dst[1]+1;
       let pad=Math.min(24,Math.floor(Math.min(dst[0],dst[1],b.width-1-dst[2],b.height-1-dst[3],src[0]*dw/sw,src[1]*dh/sh,(source.width-1-src[2])*dw/sw,(source.height-1-src[3])*dh/sh)));
       // Do not estimate from a context ring intersecting another protected rectangle.
       if(rects.some(q=>q!==rect&&q.dst[0]<=dst[2]+pad&&q.dst[2]>=dst[0]-pad&&q.dst[1]<=dst[3]+pad&&q.dst[3]>=dst[1]-pad))pad=0;
       // Bound the context allocation and search work on unusually large rectangles.
       if(pad<6||(dw+2*pad)*(dh+2*pad)>2000000){ctx.drawImage(original,src[0],src[1],sw,sh,dst[0],dst[1],dw,dh);tones.push({applied:false,warning:true});}
       else{
         const patch=document.createElement("canvas");patch.width=dw+2*pad;patch.height=dh+2*pad;
         try{const px=patch.getContext("2d",{alpha:false,willReadFrequently:true});
           // The solid cover bounds specify where to write, not how to
           // resize the source artwork. Near-exact global registration retains
           // the same line/raster pitch through the entire patch.
           const affine=strict?null:registeredPatchTransform(src,dst,m,r.pixelMedian,pad);
           if(affine){
             px.fillStyle="#fff";px.fillRect(0,0,patch.width,patch.height);
             px.imageSmoothingQuality="high";px.setTransform(...affine);
             px.drawImage(original,0,0);px.setTransform(1,0,0,1,0,0);
           }else px.drawImage(original,src[0]-pad*sw/dw,src[1]-pad*sh/dh,sw+2*pad*sw/dw,sh+2*pad*sh/dh,0,0,patch.width,patch.height);
           const sourcePixels=px.getImageData(0,0,patch.width,patch.height),ref=ctx.getImageData(dst[0]-pad,dst[1]-pad,patch.width,patch.height);
           const geo=alignPatchContext(sourcePixels.data,ref.data,patch.width,patch.height,pad);
           const tone=settings.contextTone?matchPatchTone(geo.data,ref.data,patch.width,patch.height,pad,true):{data:geo.data,applied:false,before:null,after:null};
           const localMask=maskFor(patch.width,patch.height,[{kind:"rect",a:[pad,pad],b:[pad+dw-1,pad+dh-1]}]);
           const localSettings=selectedBoundary(pad);
           const merged=restoreBoundary(tone.data,ref.data,localMask,patch.width,patch.height,localSettings);
           if(localSettings.screenTransition)merged.texture=matchScreenTransition(tone.data,ref.data,merged.data,localMask,patch.width,patch.height)+restoreScreenLattice(tone.data,ref.data,merged.data,localMask,patch.width,patch.height);
           ref.data.set(merged.data);
           const halo=merged.halo+merged.feather;
           ctx.putImageData(ref,dst[0]-pad,dst[1]-pad,pad-halo,pad-halo,dw+2*halo,dh+2*halo);
           tones.push({applied:tone.applied,geometry:geo.applied,before:tone.before,after:tone.after,contextCorrelation:geo.after,fringe:merged.changed,join:merged.rim||0,texture:merged.texture||0,warning:rect.inferredEdge!==undefined||merged.warning||(settings.contextTone&&(tone.after===null||tone.after>18))});
         }finally{patch.width=patch.height=1;}
       }n+=dw*dh;
     }}finally{original.width=original.height=1;}
     {
       let projected=projectedMask(maskFor(source.width,source.height,p.ops),source.width,source.height,b.width,b.height,m);
       const corrected=rects.filter(q=>q.calibrated);
       if(corrected.length){
         // Use only verified, corrected local cover cores; leave ordinary projections unchanged.
         const other=rects.filter(q=>!q.calibrated).map(q=>({kind:"rect",a:q.src.slice(0,2),b:q.src.slice(2)}));
         projected=maskFor(b.width,b.height,corrected.map(q=>({kind:"rect",a:q.dst.slice(0,2),b:q.dst.slice(2)})));
         if(other.length){const rest=projectedMask(maskFor(source.width,source.height,other),source.width,source.height,b.width,b.height,m);for(let i=0;i<rest.length;i++)if(rest[i])projected[i]=1;}
       }
       const allowed=boundedWriteMask(projected,b.width,b.height,strict?0:settings.maxHalo+settings.feather);
       const pixels=ctx.getImageData(0,0,c.width,c.height);
       const blocked=preserveOutsideMask(pixels.data,returnedPixels,allowed);
       if(blocked){ctx.putImageData(pixels,0,0);tones.push({applied:false,protected:blocked});}
     }
     return {blob:await png(c),n,width:b.width,median:r.pixelMedian,localRects:rects.length,rects,tones};
   }
   // Use the validated global transform when local solid bounds cannot be measured (e.g. page edge).
   const sourceMask=maskFor(source.width,source.height,p.ops);
   const mask=projectedMask(sourceMask,source.width,source.height,b.width,b.height,m);
   c.width=b.width;c.height=b.height;const x=c.getContext("2d",{alpha:false,willReadFrequently:true});
   x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.imageSmoothingQuality="high";x.setTransform(...canvasPixelTransform(m));x.drawImage(source,0,0);x.setTransform(1,0,0,1,0,0);
   const original=x.getImageData(0,0,c.width,c.height);
   x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(b,0,0);
   const returned=x.getImageData(0,0,c.width,c.height);
   const tone=settings.contextTone?matchContextTone(original.data,returned.data,mask,c.width,c.height):{data:original.data,changed:0};
   const local=settings.contextTone?matchEdgeTone(original.data,returned.data,mask,c.width,c.height,tone):{data:tone.data,changed:0};
   const merged=restoreBoundary(local.data,returned.data,mask,c.width,c.height,settings);
   const budget=settings.maxHalo+settings.feather;
   const residual=settings.contextTone?settleResidualRim(local.data,returned.data,merged.data,mask,c.width,c.height,p.shade,budget):0;
   const border=settings.contextTone?closeProjectedBorder(original.data,returned.data,merged.data,mask,c.width,c.height,p.shade,budget,sourceMask,source.width,source.height,m):0;
   const gapRim=!strict&&settings.contextTone?restoreInterMaskSliver(original.data,returned.data,merged.data,mask,c.width,c.height,p.shade,settings.maxHalo+settings.feather):0;
   const frameRim=!strict&&settings.contextTone?restoreCanvasEdgeSliver(original.data,returned.data,merged.data,mask,c.width,c.height,p.shade,settings.maxHalo+settings.feather):0;
   if(settings.screenTransition)merged.texture=matchScreenTransition(local.data,returned.data,merged.data,mask,c.width,c.height)+restoreScreenLattice(local.data,returned.data,merged.data,mask,c.width,c.height);
   preserveOutsideMask(merged.data,returned.data,boundedWriteMask(mask,c.width,c.height,strict?0:budget));
   returned.data.set(merged.data);x.putImageData(returned,0,0);return {blob:await png(c),n:merged.core,width:b.width,median:r.pixelMedian,frameVerified:!!r.frameVerified,sparseFrame:!!r.sparseFrame,tones:[{applied:!!local.changed,coreTone:local.changed,frameRim:frameRim+border,fringe:merged.changed+gapRim+residual,join:(merged.rim||0)+gapRim+residual,texture:merged.texture||0,warning:merged.warning||(!rects&&!r.gridVerified)}]};
 }finally{b.close();c.width=c.height=1;}
}
async function composePair(p,source,returnedFile){
 const primary=await composeUsingSource(p,source,returnedFile);
 primary.sourceLabel="对应原图";
 if(!$("pairedReference").checked||p.role!=="中"||!primary.rects)return primary;
 const l=linkFor(links,p),q=l&&other(l,p);
 if(!q||q.role!=="日"||q.shade!==p.shade||!q.ops.length){primary.referenceNote="没有可用的同页日文母版";return primary;}
 let b=null;
 try{
  b=await decode(q.file);
  const alternate=await composeUsingSource(q,b,returnedFile);
  if(preferPairedReference(primary,alternate)){alternate.sourceLabel="配对日文母版（须核对内容）";return alternate;}
  primary.referenceNote="母版未达到改善阈值，使用对应原图";
 }catch(e){primary.referenceNote="母版未通过校验，使用对应原图";}
 finally{if(b)b.close();}
 return primary;
}
async function boundaryChanged(id){
 if(id==="fringeCleanup"&&$(id).checked&&!ask("开启选区外边缘修复可能覆盖邻近翻译文字及气泡。关闭时逐像素保护选区外内容。仍要开启？")){$(id).checked=false;return;}
 if(id==="pairedReference"&&$(id).checked&&!ask("仅适合中日画面一致且遮盖区无版本专属文字的页面。允许在已配对的日文母版显著改善边界时使用其像素？")){$(id).checked=false;return;}
 previews.clear();
 for(const p of pages)if(pairIsCurrent(p)){p.pair.composed=false;setPairApproval(p,false);}
 clearRestored();if(pairIsCurrent(current()))await showPair(current());
 status("恢复选项已修改，请重新恢复并检查。");
}
for(const id of ["pairedReference","fringeCleanup","edgeHalo","edgeFeather","contextTone","screenTransition","halftoneMatch"])$(id).onchange=()=>run(async()=>{
 if(id==="edgeHalo"||id==="edgeFeather"){
  const opts=selectedBoundary();$("edgeHalo").value=String(opts.maxHalo);$("edgeFeather").value=String(opts.feather);
  $("edgePreset").value="custom";
 }
 await boundaryChanged(id);
});
$("edgePreset").onchange=()=>run(async()=>{
 const presets={gentle:[2,1],balanced:[4,2],legacy:[16,8]};
 const values=presets[$("edgePreset").value];if(!values)return;
 $("edgeHalo").value=String(values[0]);$("edgeFeather").value=String(values[1]);
 await boundaryChanged("edgePreset");
});
function applyCompareZoom(){
  const z=$("compareZoom").value;
  for(const id of ["returnedImage","restoredImage"]){
    const im=$(id);im.style.width=z==="fit"?"auto":Math.round(compareWidth*Number(z)/100)+"px";im.style.maxWidth=z==="fit"?"100%":"none";im.style.maxHeight=z==="fit"?"100%":"none";
  }
  for(const id of ["returnViewport","restoredViewport"]){$(id).scrollTop=0;$(id).scrollLeft=0;}
}
function presentPair(p,result){
  rememberPreview(p,result);
  clearRestored();restoredBlob=result.blob;compareWidth=result.width;
  restoredURL=URL.createObjectURL(restoredBlob);returnedURL=URL.createObjectURL(result.alignedBlob||p.pair.file);
  $("restoredImage").src=restoredURL;$("restoredImage").hidden=false;$("restoreWaiting").hidden=true;$("returnedImage").src=returnedURL;
  $("returnPreview").hidden=false;applyCompareZoom();
  status("恢复 "+result.n+" 像素 · "+(result.sourceLabel||"对应原图")+(result.referenceNote?" · "+result.referenceNote:"")+(result.tones?" · 窄边清理 "+result.tones.reduce((n,t)=>n+(t.fringe||0),0)+" 像素 · 接缝细线修正 "+result.tones.reduce((n,t)=>n+(t.join||0),0)+" 像素"+(result.tones.some(t=>t.texture)?" · 选区内网点过渡 "+result.tones.reduce((n,t)=>n+(t.texture||0),0)+" 像素":""):"")+" · "+(result.localRects?"局部矩形 "+result.localRects+" 处":result.sparseFrame?"大遮盖校验（请仔细核对）":result.frameVerified?"整页横纵缩放校验（请仔细核对）":"全局映射（请仔细核对）")+(result.rects?.some(q=>q.inferredEdge!==undefined)?" · 存在几何估算边界，请核对接缝":"")+(result.tones?" · 色调校正 "+result.tones.filter(t=>t.applied).length+" 处 · 选区内色调校正 "+result.tones.reduce((n,t)=>n+(t.coreTone||0),0)+" 像素 · 页沿窄条修正 "+result.tones.reduce((n,t)=>n+(t.frameRim||0),0)+" 像素 · 位移校正 "+result.tones.filter(t=>t.geometry).length+" 处"+(result.tones.some(t=>t.warning)?" · 注意：部分接缝仍不可靠，须人工检查":""):"")+" · 全局误差 "+result.median.toFixed(2)+" px；"+(pairIsApproved(p)?"已确认对应关系。":"请检查两图对应位置后确认。"));
}
async function showPair(p){if(!pairIsCurrent(p))return;if(p.pair.composed){presentPair(p,cachedPreview(p)??await composePair(p,bitmap,p.pair.file));}else{clearRestored();compareWidth=p.pair.width;if(!compareWidth){const b=await decode(p.pair.file);try{compareWidth=p.pair.width=b.width;}finally{b.close();}}returnedURL=URL.createObjectURL(p.pair.file);$("returnedImage").src=returnedURL;$("returnPreview").hidden=false;applyCompareZoom();status("返回图已导入："+literal(p.pair.file.name)+"。点击恢复遮盖区域。");}}
$("restoreCurrent").onclick=()=>run(async()=>{const p=current();if(!pairIsCurrent(p))throw Error("先导入对应返回图");status("正在恢复当前页…");await yieldUI();const result=await composePair(p,bitmap,p.pair.file);p.pair.composed=true;setPairApproval(p,false);presentPair(p,result);showWorkspace("review");});
function needsRestore(p){return pairIsCurrent(p)&&!p.pair.composed;}
$("restoreAll").onclick=()=>run(async()=>{
 const ids=pages.flatMap((p,i)=>needsRestore(p)?[i]:[]);
 if(!ids.length){status("没有待恢复的回传页。");return;}
 let done=0,preview=null;const failed=[];
 for(const [k,i] of ids.entries()){
  const p=pages[i];let b;
  try{
   progress(k+1,ids.length,"正在恢复 "+(k+1)+"/"+ids.length+"："+literal(p.file.name));
   await yieldUI();b=await decode(p.file);const result=await composePair(p,b,p.pair.file);
   p.pair.composed=true;setPairApproval(p,false);rememberPreview(p,result);done++;
   if(!preview)preview={i,result};
  }catch(e){failed.push("第 "+(i+1)+" 页 "+literal(p.file.name)+"："+(e.message||e));}
  finally{if(b)b.close();}
 }
 let detail="";
 if(preview){
  try{await select(preview.i,preview.result,true);showWorkspace("review");detail=" 当前预览："+sourceMessage(ui.status);}
  catch(e){detail=" 当前预览未打开："+(e.message||e)+"；可从列表重新选择。";}
 }
 status("本次已恢复 "+done+"/"+ids.length+" 页，未更改此前已恢复或确认的页面。"+
  (failed.length?"待重试 "+failed.length+" 页："+failed.join("；")+"。":"请逐页确认。")+detail,failed.length>0);
});
$("loadReturn").onclick=()=>$("returnFile").click();
$("returnFile").onchange=()=>{const picked=$("returnFile").files[0];$("returnFile").value="";if(!picked)return;run(async()=>{
  const f=await snapshotFile(picked,MAX);
  const p=current();if(!p||!bitmap||!count)throw Error("请先准备原图及有效遮盖记录");
  if(p.pair&&!ask("替换当前页回传图并重新确认？"))return;
  const total=pages.reduce((sum,q)=>sum+(q!==p&&pairIsCurrent(q)?q.pair.file.size:0),0);
  if(total+f.size>TOTAL)throw Error("回传队列超过 80 MB，请分批处理");
  status("正在核对回传图…");await yieldUI();
  const b=await decode(f);const width=b.width;try{matchPublic(p,bitmap,b);}finally{b.close();}attachPair(p,f);p.pair.width=width;await showPair(p);showWorkspace("review");
});};
$("approvePair").onchange=()=>{try{if(!restoredBlob||!current()?.pair?.composed)throw Error("请先恢复遮盖区域");setPairApproval(current(),$("approvePair").checked);status($("approvePair").checked?"已确认当前页，可导出。":"已取消确认。");}catch(e){status(e.message);}controls();};
$("removePair").onclick=()=>{invalidatePair(current());clearRestored();status("当前回传图已移除。");controls();};
$("compareZoom").onchange=applyCompareZoom;
let syncTarget=null;
for(const [a,b] of [["returnViewport","restoredViewport"],["restoredViewport","returnViewport"]]){
  $(a).addEventListener("scroll",()=>{
    if(syncTarget===a)return;
    syncTarget=b;$(b).scrollLeft=$(a).scrollLeft;$(b).scrollTop=$(a).scrollTop;
    requestAnimationFrame(()=>{if(syncTarget===b)syncTarget=null;});
  });
}
$("exportRestored").onclick=()=>run(async()=>{
  if(!restoredBlob||!pairIsCurrent(current())||!current()?.pair?.composed)throw Error("请先恢复当前页");
  if(!pairIsApproved(current())&&!ask("确认当前恢复图正确？导出文件包含私人内容，请保存在本地。"))return;
  download(restoredBlob,exportFilename(pages,index,"restored"));
  setPairApproval(current(),true);exportedPage=current();status("恢复 PNG 已生成");
});
$("exportBatch").onclick=()=>run(async()=>{
  const ids=reviewedPages(pages);if(!ids.length)throw Error("没有已确认的页面");
  if(!ask("导出 "+ids.length+" 张已确认恢复图？未确认页不会导出。"))return;
  const entries=[];let total=0;
  for(const i of ids){
    const p=pages[i];if(!pairIsApproved(p))throw Error("配对状态已经失效");
    progress(entries.length+1,ids.length,"正在恢复 "+(entries.length+1)+"/"+ids.length);
    let source;
    try{
      const result=cachedPreview(p)??await composePair(p,source=await decode(p.file),p.pair.file);const {blob}=result;total+=blob.size;
      if(total>128*1024*1024)throw Error("恢复 ZIP 超过 128 MB，请分批确认和导出");
      entries.push({name:exportFilename(pages,i,"restored"),data:new Uint8Array(await blob.arrayBuffer())});
    }finally{source?.close();}
  }
  download(new Blob(zipStore(entries),{type:"application/zip"}),"veilpng_restored.zip");
  status("已生成 "+entries.length+" 张已确认恢复 PNG 的 ZIP。");
});

async function newPage(file,role="其他"){
  file=await snapshotFile(file,MAX);
  const b=await decode(file);try{return {file,width:b.width,height:b.height,hash:await sourceHash(file),role:validRole(role),ops:[],redo:[],shade:0};}finally{b.close();}
}
let saveChain=Promise.resolve(),pending=false,revision=0,savedRevision=-1;
function cpStatus(t){label($("checkpointStatus"),t);}
function syncProjectControls(){
  const p=current(),target=$("copyTarget"),old=target.value;
  const options=[[ "",t("选择目标页")],...pages.flatMap((q,i)=>i===index?[]:[[String(i),"["+t(validRole(q.role))+"] "+q.file.name]])];
  if(target.options.length!==options.length||options.some(([v,l],i)=>target.options[i].value!==v||target.options[i].text!==l)){
   target.replaceChildren(...options.map(([v,l])=>new Option(l,v)));
   if(options.some(([v])=>v===old))target.value=old;
  }
  $("pageRole").value=validRole(p?.role);
  for(const id of ["quickImport","importRole","autosave","resumeProject","deleteCheckpoint"])$(id).disabled=busy;
  if($("emptyImport"))$("emptyImport").disabled=busy;
  $("pageRole").disabled=busy||!p;$("copyTarget").disabled=busy||!p||pages.length<2;
  $("registerPair").disabled=busy||!p||!target.value;
  $("copyMask").disabled=busy||!p||!validAlignment()||!opposite(p,alignment?.target);
  $("downloadOriginal").disabled=busy||!p;
  $("saveProject").disabled=busy||!pages.length;$("openProject").disabled=busy;
  $("quickExport").disabled=ui.exportAll.disabled;$("quickReturn").disabled=$("loadReturn").disabled;
  $("emptyReturn").disabled=$("quickBatchReturn").disabled=busy||!pages.some(marked);$("returnRole").disabled=busy;$("recoverMasks").disabled=busy||!pages.length;$("quickRestore").disabled=$("exportBatch").disabled;
}
function markDirty(){
  revision++;if(!$("autosave").checked)return;
  pending=true;cpStatus("本地备份待保存…");
  flushCheckpoint().catch(e=>cpStatus("本地备份失败："+e.message+"；请保存项目记录。"));
}
function flushCheckpoint(){
  if(!$("autosave").checked)return Promise.resolve();
  const rev=revision,record=pages.length?workspaceRecord(pages,links):null,files=pages.map(p=>p.file);
  pending=true;cpStatus("正在保存本地备份…");
  const job=saveChain.catch(()=>{}).then(()=>record?checkpoint("put",{record,files}):checkpoint("delete"));
  saveChain=job;
  return job.then(()=>{if(rev===revision){pending=false;cpStatus(record?"本地备份已保存（含原图，刷新可恢复）":"本地备份已清空");}}).catch(e=>{if(rev===revision){pending=true;cpStatus("本地备份失败："+e.message);}throw e;});
}
$("autosave").onchange=()=>{
  if($("autosave").checked){
    if(!ask("仅在私人设备开启：原图和选区会保存在当前网站的浏览器存储，未加密。不要在共享电脑开启。继续？")){$("autosave").checked=false;return;}
    if(pages.length)markDirty();else cpStatus("已开启自动保存；导入图片后开始。");
  }else{revision++;pending=false;cpStatus("已停止自动保存；已有备份仍保留，可点击删除浏览器备份。");}
};
window.addEventListener("beforeunload",e=>{if(pages.some(marked)&&(!$("autosave").checked||pending)){e.preventDefault();e.returnValue="";}});
// The first preview must be decodable before we give up the live workspace.
async function activateWorkspace(next){
 const fresh=await decode(next.pages[0].file),old={pages,links,index,bitmap};
 pages=next.pages;links=next.links;index=0;bitmap=fresh;
 try{render();}catch(e){
  fresh.close();({pages,links,index,bitmap}=old);
  if(bitmap){render();if(pairIsCurrent(current()))await showPair(current());}
  else{clearRestored();count=0;ui.stack.hidden=true;ui.empty.hidden=false;}
  throw e;
 }
 exportedPage=null;clearImportReport();clearAlignment();if(old.bitmap)old.bitmap.close();
}
$("resumeProject").onclick=()=>run(async()=>{
  await saveChain.catch(()=>{});const saved=await checkpoint("get");
  if(!saved?.record||!Array.isArray(saved.files)||saved.files.length>32||saved.files.reduce((n,f)=>n+(f?.size||0),0)>TOTAL)throw Error("没有可恢复的本地备份");
  validateWorkspaceRecord(saved.record);
  const staged=[];for(const f of saved.files){if(!(f instanceof File))throw Error("本地备份文件无效");staged.push(await newPage(f));}
  const restored=restoreWorkspace(saved.record,staged);
  if(pages.length&&!ask("恢复备份将替换当前队列，继续？"))return;
  await activateWorkspace(restored);revision++;pending=false;savedRevision=-1;cpStatus("已恢复全部原图、分组和选区；请重新导入回传图。");
});
$("deleteCheckpoint").onclick=()=>run(async()=>{
  if(!ask("删除浏览器保存的原图和选区备份？不会删除你的本地文件。"))return;
  $("autosave").checked=false;revision++;await saveChain.catch(()=>{});await checkpoint("delete");pending=false;cpStatus("浏览器备份已删除。");
});
async function saveProjectRecord(){
 const bundle=await makePrivateBundle(pages,links);
 download(bundle,"veilpng_PRIVATE_project.zip");savedRevision=revision;
}
$("saveProject").onclick=()=>run(async()=>{await saveProjectRecord();status("私人完整工程 ZIP 下载已请求；请确认保存成功。");});
$("openProject").onclick=()=>$("projectFile").click();
$("downloadOriginal").onclick=()=>run(async()=>{
  const p=current();if(!p)throw Error("请先打开私人项目或原文件");
  if(!ask("仅下载私人原文件的原始字节，不包含任何外部编辑。请在私人设备保存，继续？"))return;
  const r=await verifiedOriginal(p);
  download(r.file,r.name);status("原文件 SHA-256 已校验，已请求无损下载。请确认浏览器保存成功。");
});
$("projectFile").onchange=()=>{const picked=$("projectFile").files[0];$("projectFile").value="";if(!picked)return;run(async()=>{
 if(!/\.zip$/i.test(picked.name))throw Error("私人完整工程仅支持 ZIP，不再导入独立项目 JSON。单页遮盖 JSON 请使用「导入遮盖记录」。");
 const f=await snapshotFile(picked,128*1024*1024),restored=await unpackPrivateBundle(f,newPage);
 if(pages.length&&!ask("替换当前工程？"))return;
 await activateWorkspace(restored);markDirty();status("工程已恢复，原图哈希通过；已保存的中日配准关系已恢复，请检查后确认。");
});};
$("pageRole").onchange=()=>{if(current()){clearReferenceReview(linkFor(links,current()));links=links.filter(l=>l.source!==current()&&l.target!==current());current().role=validRole($("pageRole").value);refreshPartner();controls();markDirty();}};
function grayThumbnail(source,sharedWidth){
  const scale=600/source.height,w=sharedWidth??Math.round(source.width*scale);
  if(w>1600||w<30)throw Error("图片比例超出自动配准范围");
  const c=document.createElement("canvas");c.width=w;c.height=600;
  const x=c.getContext("2d",{alpha:false,willReadFrequently:true});
  x.fillStyle="#fff";x.fillRect(0,0,w,600);x.imageSmoothingQuality="high";x.drawImage(source,0,0,w,600);
  const rgba=x.getImageData(0,0,w,600).data,data=new Uint8Array(w*600);
  for(let i=0;i<data.length;i++)data[i]=Math.round(.299*rgba[4*i]+.587*rgba[4*i+1]+.114*rgba[4*i+2]);
  c.width=c.height=1;return {w,h:600,scale,data};
}
function registerImages(source,target,withFrame=false){
  const a=grayThumbnail(source),b=grayThumbnail(target),{points,...r}=registerGray(a,b,withFrame);
  const evidence=withFrame?verifiedFrameResize(points,r.matches,a.w,a.h,b.w,b.h,{matrix:toPixels(r.matrix,a.scale,b.scale),sw:source.width,sh:source.height,tw:target.width,th:target.height}):null;
  const frameCandidate=evidence?{...evidence,matrix:frameMatrix(source.width,source.height,target.width,target.height),pixelMedian:evidence.median/b.scale}:null;
  return {...r,matrix:toPixels(r.matrix,a.scale,b.scale),pixelMedian:r.median/b.scale,frameCandidate,preferFrame:preferFrameResize(r,evidence,source.width,source.height,target.width,target.height)};
}
function clearAlignment(){
  alignment=null;$("registrationPanel").hidden=true;
  label($("easyMatchHint"),"中日两组导入后，可自动寻找对应页。");
  const c=$("registrationPreview");c.width=c.height=1;
  label($("registrationStatus"),"请选择目标图并自动配准");
}
function validAlignment(){return !!(alignment&&alignment.source===current()&&alignment.target===pages[Number($("copyTarget").value)]&&$("copyTarget").value!=="");}
function showAlignment(source,target,m){
  const c=$("registrationPreview"),scale=Math.min(1,900/target.height,900/target.width);
  c.width=Math.max(1,Math.round(target.width*scale));c.height=Math.max(1,Math.round(target.height*scale));
  const x=c.getContext("2d",{alpha:false,willReadFrequently:true});
  x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(target,0,0,c.width,c.height);
  const a=x.getImageData(0,0,c.width,c.height);
  x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);
  x.setTransform(...canvasPixelTransform(m).map((v,i)=>v*(i%2?c.height/target.height:c.width/target.width)));x.drawImage(source,0,0);x.setTransform(1,0,0,1,0,0);
  const b=x.getImageData(0,0,c.width,c.height);
  for(let i=0;i<a.data.length;i+=4){const u=Math.round((a.data[i]+a.data[i+1]+a.data[i+2])/3),v=Math.round((b.data[i]+b.data[i+1]+b.data[i+2])/3);a.data[i]=u;a.data[i+1]=v;a.data[i+2]=u;}
  x.putImageData(a,0,0);$("registrationPanel").hidden=false;
}
$("copyTarget").onchange=()=>{clearAlignment();controls();};
$("registerPair").onclick=()=>run(async()=>{
  const p=current(),raw=$("copyTarget").value,q=pages[Number(raw)];
  if(!p||!q||!raw||p===q)throw Error("请选择目标图");
  clearAlignment();const b=await decode(q.file);
  try{const r=registerImages(bitmap,b);alignment={source:p,target:q,matrix:r.matrix};
    showAlignment(bitmap,b,r.matrix);label($("registrationStatus"),"配准完成：内点 "+r.inliers+"/"+r.matches+"；中位误差 "+r.pixelMedian.toFixed(2)+" px。请检查叠加。");
    status("配准完成，请检查叠加预览。");
  }finally{b.close();}
});
$("copyMask").onclick=()=>run(async()=>{
 if(!validAlignment()||!opposite(current(),alignment.target))throw Error("请先完成中日配准");
 const p=current(),q=alignment.target;
 if(!ask("确认两图是同页且叠加位置正确？随后框选一次将同步修改两侧。"))return;
 if(linkFor(links,p)||linkFor(links,q))throw Error("请先解除已有配对");
 const l=makeLink(p,q,alignment.matrix);
 let missed=0;
 if(p.ops.length&&!q.ops.length){const mapped=p.ops.map(op=>mappedOp(l,p,op));missed=mapped.filter(op=>!op).length;q.ops=mapped.filter(Boolean);q.shade=p.shade;q.redo=[];invalidatePair(q);markDirty();}
 links.push(l);clearReferenceReview(l);markDirty();$("linkEdits").checked=true;clearAlignment();render();status("已绑定中日同页；框选后两侧同步遮盖，请检查两侧。"+(missed?"有 "+missed+" 个选区没有覆盖对应页像素；原页保留，请分别补标。":""));
});
$("quickImport").onclick=()=>{$("importRole").value="其他";ui.files.click();};
if($("emptyImport"))$("emptyImport").onclick=()=>$("quickImport").click();
$("importCN").onclick=()=>{$("importRole").value="中";ui.files.click();};
$("importJP").onclick=()=>{$("importRole").value="日";ui.files.click();};
$("easySave").onclick=()=>$("saveProject").click();
$("easyResume").onclick=()=>$("resumeProject").click();
$("easyOpen").onclick=()=>$("openProject").click();
$("easyRecover").onclick=()=>$("recoverMasks").click();
$("quickExport").onclick=()=>ui.exportAll.click();
$("quickReturn").onclick=()=>$("returnFile").click();
$("quickRestore").onclick=()=>$("exportBatch").click();
$("quickBatchReturn").onclick=()=>$("batchReturnFile").click();
$("recoverMasks").onclick=()=>$("recoverFiles").click();
$("recoverFiles").onchange=()=>{const input=Array.from($("recoverFiles").files);$("recoverFiles").value="";if(!input.length)return;run(async()=>{
 const files=[];for(const f of await snapshotInputs(input,128*1024*1024,128*1024*1024)){if(/\.zip$/i.test(f.name))files.push(...await readPublicZip(f));else if(/\.png$/i.test(f.name))files.push(f);else throw Error("仅支持 PNG 或 ZIP");}
 if(!files.length||files.length>32||files.reduce((n,f)=>n+f.size,0)>128*1024*1024)throw Error("遮盖文件数量或大小超限");
 const staged=new Map();
 for(const f of files){
   status("正在重建 "+literal(f.name));const b=await decode(f);
   try{
     const red=rgbaOf(b).data,hits=[];
     for(let i=0;i<pages.length;i++){const p=pages[i];if(staged.has(i)||p.width!==b.width||p.height!==b.height)continue;
       const orig=await decode(p.file);try{let r;try{r=recoverRectangles(rgbaOf(orig).data,red,b.width,b.height);}catch{continue;}hits.push({i,r});}finally{orig.close();}
     }
     if(hits.length!==1)throw Error("无法唯一识别矩形遮盖："+literal(f.name)+"；旋转或非矩形选区请打开私人 ZIP，或导入原图和单页遮盖记录。");
     staged.set(hits[0].i,hits[0].r);
   }finally{b.close();}
 }
 if(!ask("识别到 "+staged.size+" 张遮盖图，重建对应选区？必须逐页检查；原本已是纯色的区域可能无法反推。"))return;
 for(const [i,r] of staged){const p=pages[i];p.ops=r.ops;p.shade=r.shade;p.redo=[];invalidatePair(p);invalidateLinkReview(p);}
 markDirty();await select(staged.keys().next().value);status("已重建选区；请逐页检查，并保存全部项目记录。");
});};
function clearImportReport(){
 $("returnImportReport").hidden=true;$("returnImportList").replaceChildren();label($("returnImportSummary"),"");
}
function showImportReport(summary,rows,open){
 const detail=$("returnImportReport"),list=$("returnImportList");
 list.replaceChildren();for(const row of rows){const li=document.createElement("li");label(li,row);list.append(li);}
 label($("returnImportSummary"),summary);detail.hidden=false;detail.open=open;status(summary,open);
}
async function matchOneReturn(file,role){
 const returned=await decode(file),width=returned.width,hits=[],failures=[],hint=roleFromPublicName(file.name);let tick=performance.now();
 try{
  const pixels=rgbaOf(returned,false);
  for(const [i,p] of pages.entries()){
   if(!marked(p)||(role&&p.role!==role)||(hint&&p.role!==hint))continue;
   if(performance.now()-tick>=18){await yieldUI();tick=performance.now();}
   // If an eligible original cannot even be read we cannot rule it out as
   // another match. Do not infer a winner from an incomplete candidate set.
   let src;try{src=await decode(p.file);}catch(e){throw Error("无法核对候选原图 "+literal(p.file.name)+"："+(e.message||e));}
   try{
    const r=matchPublic(p,src,returned,pixels);
    hits.push({i,...r});
   }catch(e){failures.push(literal(p.file.name)+"："+(e.message||e));}
   finally{src.close();}
  }
 }finally{returned.close();}
 try{return {i:chooseMatch(hits).i,width};}catch(e){
  throw Error((e.message||e)+(failures.length?"；"+failures.slice(0,3).join("；"):""));
 }
}
function confirmImport(count,rows){
 const dialog=$("importConfirm"),list=$("importConfirmRows");
 $("importConfirmCount").textContent=t("确认导入 ")+count+t(" 张图片；导入后仍需逐页恢复和复核。");
 list.replaceChildren(...rows.map(row=>{const item=document.createElement("li");label(item,row);return item;}));
 dialog.returnValue="cancel";
 return new Promise(resolve=>{
  dialog.addEventListener("close",()=>{list.replaceChildren();resolve(dialog.returnValue==="import");},{once:true});
  dialog.showModal();
 });
}
$("batchReturnFile").onchange=()=>{const input=Array.from($("batchReturnFile").files);$("batchReturnFile").value="";if(!input.length)return;run(async()=>{
 clearImportReport();const MAX_INPUT=128*1024*1024;
 if(input.length>32||input.reduce((n,f)=>n+f.size,0)>MAX_INPUT)throw Error("一次最多选择 32 个文件、合计 128 MB；请缩小所选批次");
 const items=[],errors=[],groups=new Map(),role=$("returnRole").value;let bytes=0;
 for(const [k,picked] of input.entries()){
  const label=(k+1)+". "+literal(picked.name);let fileList;
  try{const zip=/\.zip$/i.test(picked.name),f=await snapshotFile(picked,zip?MAX_INPUT:MAX);fileList=zip?await readPublicZip(f,"return"):[f];}
  catch(e){errors.push(label+"："+(e.message||e));continue;}
  if(items.length+fileList.length>32||(bytes+=fileList.reduce((n,f)=>n+f.size,0))>TOTAL)throw Error("本次回传超过 32 张或 80 MB，未修改现有配对；请分批导入");
  for(const f of fileList)items.push({file:f,label:/\.zip$/i.test(picked.name)?label+" / "+literal(f.name):label});
 }
 for(const [i,entry] of items.entries()){
  progress(i+1,items.length,"正在识别回传图 "+entry.label);
  try{await yieldUI();const {i,width}=await matchOneReturn(entry.file,role);if(!groups.has(i))groups.set(i,[]);groups.get(i).push({...entry,width});}
  catch(e){errors.push(entry.label+"："+(e.message||e));}
 }
 $("batchProgress").hidden=true;
 const staged=new Map(),accepted=[];
 for(const [i,matches] of groups){
  const p=pages[i],name="第 "+(i+1)+" 页 ["+validRole(p.role)+"] "+literal(p.file.name);
  if(matches.length!==1){for(const x of matches)errors.push(x.label+"：多张回传同时指向 "+name+"，已全部跳过；请手动选择保留哪一张");continue;}
  const x=matches[0];staged.set(i,x);
  accepted.push(x.label+" → "+name+(pairIsCurrent(p)?"（将替换旧回传，须重新恢复并确认）":""));
 }
 const skipped=errors.map(s=>"未导入 · "+s);
 if(!staged.size){showImportReport("未导入：没有可确认的唯一配对，请查看详情。",skipped,true);return;}
 const total=pages.reduce((n,p,i)=>n+(staged.has(i)?staged.get(i).file.size:pairIsCurrent(p)?p.pair.file.size:0),0);
 if(total>TOTAL){showImportReport("未导入：合计超过回传队列的 80 MB，请分批处理。",[...accepted.map(s=>"未导入 · "+s),...skipped],true);return;}
 if(!await confirmImport(staged.size,[...accepted,...skipped])){showImportReport("已取消本批导入，未更改原有配对。",[...accepted.map(s=>"已取消 · "+s),...skipped],true);return;}
 for(const [i,{file,width}] of staged){attachPair(pages[i],file);pages[i].pair.width=width;}
 let previewError="";try{await select(staged.keys().next().value,null,true);}catch(e){previewError=" 首张预览未显示："+(e.message||e);}
 showWorkspace("review");showImportReport("已导入 "+staged.size+" 张，未导入 "+skipped.length+" 项；请恢复后逐页确认。"+previewError,[...accepted.map(s=>"已导入 · "+s),...skipped],!!skipped.length||!!previewError);
});};

function syncEasyControls(){
 const p=current(),n=pages.filter(marked).length,k=pages.filter(pairIsCurrent).length,reviewed=reviewedPages(pages).length;
 label($("nextAction"),!pages.length?"第一步：导入原图":!n?"在图片上拖动矩形选区":k>reviewed?(pages.some(p=>pairIsCurrent(p)&&!p.pair.composed)?"返回图已导入：点击恢复遮盖区域":"检查恢复结果，再确认当前页"):reviewed?"已确认的结果可以导出":"标记完成后，保存项目并导出遮盖图片");
 label($("easyProgress"),"已导入 "+pages.length+" 张 · 有选区 "+n+" 张 · 已配对 "+k+" 张 · 已确认 "+reviewed+" 张");
 for(const id of ["importCN","importJP","easyResume"])$(id).disabled=busy;
 $("easyOpen").disabled=busy;$("easySave").disabled=$("saveProject").disabled;$("easyRecover").disabled=$("recoverMasks").disabled;
 $("easyMatch").disabled=busy||!p||!!linkFor(links,p)||!pages.some(q=>opposite(p,q)&&!linkFor(links,q));
 $("easyTransfer").disabled=$("copyMask").disabled;
 $("nextReview").disabled=busy||!restoredBlob||!pairIsCurrent(p);
}
$("easyMatch").onclick=()=>run(async()=>{
 const p=current();if(!p||!bitmap)throw Error("先导入原图");
 clearAlignment();const hits=[];
 for(let i=0;i<pages.length;i++){const q=pages[i];if(q===p||!["中","日"].includes(q.role)||q.role===p.role||linkFor(links,q))continue;
  status("正在查找对应页："+literal(q.file.name));
  const b=await decode(q.file);try{try{hits.push({i,...registerImages(bitmap,b)});}catch{}}finally{b.close();}
 }
 const r=chooseMatch(hits),q=pages[r.i];$("copyTarget").value=String(r.i);alignment={source:p,target:q,matrix:r.matrix};
 const b=await decode(q.file);try{showAlignment(bitmap,b,r.matrix);}finally{b.close();}
 label($("registrationStatus"),"已找到对应页："+literal(q.file.name)+"，配准误差 "+r.pixelMedian.toFixed(2)+" px。");
 label($("easyMatchHint"),"候选："+literal(q.file.name)+"。请查看叠加图，再确认迁移。");
 status("已识别候选同页，请检查叠加位置。");$("registrationPanel").scrollIntoView({block:"nearest",behavior:"smooth"});
});
$("easyTransfer").onclick=()=>$("copyMask").click();
$("nextReview").onclick=()=>run(async()=>{
 const p=current();if(!p||!restoredBlob||!pairIsCurrent(p))throw Error("没有可确认的预览");
 setPairApproval(p,true);status("已确认当前页，可导出。");controls();const next=pages.findIndex(q=>pairIsCurrent(q)&&q.pair.composed&&!pairIsApproved(q));
 if(next>=0){await yieldUI();await select(next,null,true);showWorkspace("review");}
 else if(pages.some(needsRestore))status("已恢复的页面均已确认；还有待恢复页，可重试或先导出已确认结果。");
 else status("所有已配对页均已确认，可以导出已确认结果。");
});

function clearReferenceReview(l){
 const changed=invalidateReferenceReview(l,$("pairedReference").checked);
 if(changed){previews.delete(changed.pair);if(changed===current())clearRestored();}
}
function invalidateLinkReview(p){const l=linkFor(links,p);if(l){clearReferenceReview(l);l.reviewed=false;l.undo=[];l.redo=[];}}
function afterLinked(l){l.reviewed=false;clearReferenceReview(l);for(const p of [l.source,l.target]){p.redo=[];if(p.pair&&!pairIsCurrent(p))invalidatePair(p);}render();markDirty();}
function editLinked(fn){
 const p=current();if(!p)return;const l=linkFor(links,p);
 if(!l){fn(p,null,null);p.redo=[];invalidatePair(p);render();markDirty();return;}
 const before=snapshot(l);
 try{fn(p,$("linkEdits").checked?other(l,p):null,l);}catch(e){const reviewed=l.reviewed;applySnapshot(l,before);l.reviewed=reviewed;throw e;}
 l.undo.push(before);if(l.undo.length>32)l.undo.shift();l.redo=[];afterLinked(l);
}
function syncDualControls(){
 const p=current(),l=linkFor(links,p);
 $("dualTools").hidden=!l;$("partnerStage").hidden=!l;
 if(!l)return;
 const q=other(l,p);label($("dualTitle"),"当前 "+t(p.role)+" · 对应 "+t(q.role)+(l.reviewed?" · 已确认":" · 待检查"));
 for(const id of ["linkEdits","switchSide","unlinkBoth"])$(id).disabled=busy;
 // Use the counts from the two previews instead of rasterizing both full
 // masks on every UI update. Confirmation and export still revalidate.
 $("confirmBoth").disabled=busy||!count||!partnerCount||$("partnerCanvas").dataset.ready!=="yes";
 ui.undo.disabled=busy||!l.undo.length;ui.redo.disabled=busy||!l.redo.length;
}
let partnerCount=0;
async function refreshPartner(){
 const gen=++partnerGeneration,p=current(),l=linkFor(links,p),c=$("partnerCanvas");
 partnerCount=0;c.dataset.ready="no";c.width=c.height=1;
 if(!l){$("partnerStage").hidden=true;label($("partnerTitle"),"");label($("dualTitle"),"");return;}
 const q=other(l,p);$("partnerStage").hidden=false;showPartnerTitle(q);
 try{const b=await decode(q.file);try{if(gen!==partnerGeneration||current()!==p||linkFor(links,p)!==l)return;partnerCount=draw(b,q,c);c.dataset.ready="yes";}finally{b.close();}}
 catch(e){if(gen===partnerGeneration)status("对应预览失败："+e.message);}
 if(gen===partnerGeneration)syncDualControls();
}
$("switchSide").onclick=()=>run(async()=>{const l=linkFor(links,current());if(l)await select(pages.indexOf(other(l,current())));});
$("confirmBoth").onclick=()=>{const l=linkFor(links,current());if(!l||$("partnerCanvas").dataset.ready!=="yes"||!hasMask(l.source)||!hasMask(l.target))return;if(ask("确认两侧遮盖范围完整且正确？")){l.reviewed=true;controls();status("中日两侧均已确认，可一起导出。");}};
$("unlinkBoth").onclick=()=>{const l=linkFor(links,current());if(l&&ask("解除配对但保留两侧现有选区？")){clearReferenceReview(l);links=links.filter(x=>x!==l);markDirty();refreshPartner();fitCanvas();controls();}};
controls();

function showPartnerTitle(q){
 $("partnerTitle").textContent=t("对应 ")+t(q.role)+" · "+q.file.name;
}
onLanguageChange(()=>{
 const p=current(),link=linkFor(links,p);
 if(link)showPartnerTitle(other(link,p));
 controls();
 fitCanvas();
});

installMirage({decode,png,download});
