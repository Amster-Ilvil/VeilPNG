import {t,onLanguageChange} from "./i18n.mjs?v=1.7.0";
// Presentation-only workspace controller.
const $=id=>document.getElementById(id);
// Phones show the current filename and open the native list on demand. Retain
// disclosure state across page selection and drawing; only reset at a breakpoint.
const narrow=matchMedia("(max-width:760px)");
const syncPageList=()=>{$("page-list").open=!narrow.matches;};
syncPageList();
narrow.addEventListener("change",syncPageList);

export function showWorkspace(mode){
 const mirage=mode==="mirage";
 for(const item of ["Edit","Review","Mirage"]){
   const active=item.toLowerCase()===mode;
   $(item.toLowerCase()+"Workspace").hidden=!active;
   $("mode"+item).setAttribute("aria-pressed",String(active));
 }
 for(const id of ["page-library","projectAdvanced","easySave","status"])$(id).hidden=mirage;
 $("mirageFooter").hidden=!mirage;
 document.querySelector(".skip").href=mirage?"#mirageWorkspace":"#page-library";
 if(mode==="edit")window.dispatchEvent(new Event("resize"));
}
$("modeMirage").onclick=()=>showWorkspace("mirage");
$("modeEdit").onclick=()=>showWorkspace("edit");
$("modeReview").onclick=()=>showWorkspace("review");
$("editorZoom").onchange=()=>window.dispatchEvent(new Event("resize"));
$("emptyReturn").onclick=()=>$("quickBatchReturn").click();
const update=()=>{$("reviewEmpty").hidden=!$("returnPreview").hidden;};
new MutationObserver(update).observe($("returnPreview"),{attributes:true,attributeFilter:["hidden"]});update();
document.addEventListener("click",e=>{for(const d of document.querySelectorAll(".menu[open]"))if(!d.contains(e.target)||e.target.closest("button"))d.open=false;});
document.addEventListener("keydown",e=>{
 if(e.key!=="Escape")return;
 const menus=[...document.querySelectorAll(".menu[open]")];
 const current=menus.find(d=>d.contains(document.activeElement));
 for(const d of menus)d.open=false;
 if(current){e.preventDefault();current.querySelector("summary")?.focus();}
});

// A read-only A/B view: both layers use the same actual viewport, so changing
// the visible layer cannot introduce a second zoom, scroll position or resample.
function installComparison(){
 const preview=$("returnPreview"), viewport=$("returnViewport"), right=$("restoredViewport");
 const incoming=$("returnedImage"), result=$("restoredImage"), grid=preview.querySelector(".compare-grid");
 const header=viewport.closest("section").querySelector("h3"), originalLabel="回传图";
 const tools=document.createElement("div"), hint=document.createElement("span");
 tools.className="comparison-options";tools.setAttribute("role","group");tools.setAttribute("aria-label","对照视图");
 hint.id="comparisonHint";hint.className="small";tools.setAttribute("aria-describedby",hint.id);
 const modes=[["split","并排"],["returned","同位：回传图"],["restored","同位：恢复图"]];
 const buttons=new Map();let active="split", pairKey="";
 function layer(mode){
   active=mode;
   if(mode==="split"){
     if(result.parentElement!==right)right.append(result);
     delete grid.dataset.layer;
     header.textContent=t(originalLabel);
   }else{
     if(result.parentElement!==viewport)viewport.append(result);
     grid.dataset.layer=mode;
     header.textContent=t(mode==="returned"?"同一位置 · 回传图":"同一位置 · 恢复结果（私人内容）");
   }
   for(const [name,btn] of buttons)btn.setAttribute("aria-pressed",String(name===active));
 }
 function ready(img){return !img.hidden&&img.complete&&img.naturalWidth>0&&img.naturalHeight>0&&img.hasAttribute("src")&&img.currentSrc===img.src;}
 function key(){return JSON.stringify([incoming.getAttribute("src"),result.getAttribute("src")]);}
 function valid(){return !preview.hidden&&ready(incoming)&&ready(result)&&incoming.naturalWidth===result.naturalWidth&&incoming.naturalHeight===result.naturalHeight;}
 function refresh(){
   const k=key(), good=valid();
   if(k!==pairKey||!good){if(active!=="split")layer("split");pairKey=k;}
   tools.hidden=preview.hidden; hint.hidden=preview.hidden;
   for(const [name,btn] of buttons)btn.disabled=name!=="split"&&!good;
   hint.textContent=t(good?"保留同一缩放和滚动位置；切换不会确认或修改页面。":
     ready(incoming)&&ready(result)?"两图像素尺寸不同，仅支持并排对照。":"两张图均已就绪且尺寸相同时，可同位切换。");
 }
 for(const [name,label] of modes){
   const btn=document.createElement("button");btn.type="button";btn.textContent=label;btn.dataset.compareView=name;
   btn.setAttribute("aria-controls","returnPreview");btn.setAttribute("aria-pressed",String(name==="split"));
   btn.addEventListener("click",()=>{if(name==="split"||valid())layer(name);else refresh();});
   buttons.set(name,btn);tools.append(btn);
 }
 const bar=preview.parentElement.querySelector(".review-bar");bar.append(tools,hint);
 const obs=new MutationObserver(refresh);
 obs.observe(preview,{attributes:true,attributeFilter:["hidden"]});
 for(const img of [incoming,result]){
   obs.observe(img,{attributes:true,attributeFilter:["src","hidden"]});
   img.addEventListener("load",refresh);img.addEventListener("error",refresh);
 }
 function localize(){
   tools.setAttribute("aria-label",t("对照视图"));
   for(const [name,label] of modes)buttons.get(name).textContent=t(label);
   layer(active);
   refresh();
 }
 onLanguageChange(localize);
 localize();
}
installComparison();
