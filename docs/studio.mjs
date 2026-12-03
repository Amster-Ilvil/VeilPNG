// Presentation-only workspace controller.
const $=id=>document.getElementById(id);
export function showWorkspace(mode){
 const review=mode==="review";
 $("editWorkspace").hidden=review;$("reviewWorkspace").hidden=!review;
 $("modeEdit").setAttribute("aria-pressed",String(!review));$("modeReview").setAttribute("aria-pressed",String(review));
 if(!review)window.dispatchEvent(new Event("resize"));
}
$("modeEdit").onclick=()=>showWorkspace("edit");
$("modeReview").onclick=()=>showWorkspace("review");
$("editorZoom").onchange=()=>window.dispatchEvent(new Event("resize"));
$("emptyReturn").onclick=()=>$("quickBatchReturn").click();
const update=()=>{$("reviewEmpty").hidden=!$("returnPreview").hidden;};
new MutationObserver(update).observe($("returnPreview"),{attributes:true,attributeFilter:["hidden"]});update();
document.addEventListener("click",e=>{for(const d of document.querySelectorAll(".menu[open]"))if(!d.contains(e.target)||e.target.closest("button"))d.open=false;});
document.addEventListener("keydown",e=>{if(e.key==="Escape")for(const d of document.querySelectorAll(".menu[open]"))d.open=false;});
