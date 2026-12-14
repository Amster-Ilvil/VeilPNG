import {encodeAPNG} from "./mirage-apng.mjs?v=1.7.1";
import {encodeMirage, fitSize, placement, inspectAlpha} from "./mirage.mjs?v=1.7.1";
import {t, message, onLanguageChange} from "./i18n.mjs?v=1.7.1";

const $ = id => document.getElementById(id);
const targets = {
  original:[2048,"以表图比例为准，长边不超过所选尺寸，总计不超过 300 万像素。不放大小图。"],
  qq:[1600,"QQ：建议以文件发送 PNG，接收后分别在白底和黑底打开。聊天缩略图不保证生效。"],
  wechat:[1600,"微信：优先发两张静态图，打开后滑动。可试动图，但若聊天只保留首帧，请改用两张图。"],
  red:[1080,"小红书：按表图、里图顺序发布两张静态图。透明 PNG 或动图被转码后可能只剩表图。"]
};

function surface(w,h) {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  return canvas;
}
function release(canvas) { canvas.width = canvas.height = 1; }

function render(light,dark,w,h) {
  const out = surface(w,h), ctx = out.getContext("2d",{willReadFrequently:true});
  ctx.fillStyle = "white";
  ctx.fillRect(0,0,w,h);
  ctx.drawImage(light,0,0,w,h);
  const image = ctx.getImageData(0,0,w,h);
  ctx.fillStyle = "black";
  ctx.fillRect(0,0,w,h);
  ctx.drawImage(dark,...placement(dark.width,dark.height,w,h,$("mirageFit").value==="cover"));
  encodeMirage(image.data,ctx.getImageData(0,0,w,h).data,
               Number($("mirageBalance").value),$("mirageTint").value);
  ctx.putImageData(image,0,0);
  return out;
}

function flatten(ctx, image, color, x=0) {
  ctx.fillStyle = color;
  ctx.fillRect(x,0,image.width,image.height);
  ctx.drawImage(image,x,0);
}

function preview(source, prefix) {
  for (const suffix of ["Light","Dark"]) {
    const canvas = $(prefix+suffix);
    canvas.width = source.width; canvas.height = source.height;
    flatten(canvas.getContext("2d"),source,suffix==="Light"?"white":"black");
    canvas.hidden = false;
  }
}

// Scan all pixels, not a thumbnail: downsampling can hide sparse transparency.
// Keep JS read-back to a strip at a time.
function inspect(bitmap) {
  const canvas = surface(bitmap.width,128);
  const ctx = canvas.getContext("2d",{willReadFrequently:true});
  let min = 255, max = 0;
  try {
    for (let y=0;y<bitmap.height;y+=canvas.height) {
      const height = Math.min(canvas.height,bitmap.height-y);
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,-y);
      const range = inspectAlpha(ctx.getImageData(0,0,canvas.width,height).data);
      min = Math.min(min,range.min); max = Math.max(max,range.max);
      if (min===0 && max===255) break;
    }
  } finally { release(canvas); }
  const thumb = surface(...fitSize(bitmap.width,bitmap.height,720));
  thumb.getContext("2d").drawImage(bitmap,0,0,thumb.width,thumb.height);
  preview(thumb,"check");
  release(thumb);
  return {min,max};
}

export function installMirage({decode,png,download}) {
  let light, dark, report, frame = 0, pending = 0, exporting = false;
  let notice = "";
  const sequence = {light:0,dark:0,check:0};
  const target = () => targets[$("mirageTarget").value];
  const dimensions = () => fitSize(light.bitmap.width,light.bitmap.height,target()[0]);
  function refresh() {
    const ready = Boolean(light && dark);
    $("lightLabel").textContent = light?.name ?? t("白底显示");
    $("darkLabel").textContent = dark?.name ?? t("黑底显示");
    $("mirageColorNote").hidden = $("mirageTint").value==="gray";
    const balance = Number($("mirageBalance").value);
    $("mirageRatio").textContent = balance+" / "+(100-balance);
    $("mirageAdvice").textContent = t(target()[1]);
    $("mirageSize").textContent = ready ? t("透明 PNG 尺寸")+" · "+dimensions().join(" × ")+" px" : "";
    $("mirageStatus").textContent = exporting ? t("正在编码图片…") : pending ? t("正在读取图片…") : message(notice);
    $("mirageClear").disabled = exporting || !(pending || light || dark || report || notice);
    for (const id of ["mirageExport","miragePair","mirageSwap","mirageMotion","mirageSaveLight","mirageSaveDark"]) $(id).disabled = !ready || pending>0 || exporting;
    for (const id of ["pickLight","pickDark","pickCheck","mirageTarget","mirageFit","mirageTint","mirageBalance"]) $(id).disabled = exporting;
    const social = ["red","wechat"].includes($("mirageTarget").value);
    $("mirageSaveLight").classList.toggle("primary",social);
    $("mirageExport").classList.toggle("primary",!social);
    $("checkViews").hidden = !report;
    $("mirageReport").textContent = report ? report.name+" · α "+report.min+"–"+report.max+" · "+
      t(report.min===255?"图片完全不透明，换底无效。":report.min===report.max?
        "透明度固定，换底只会改变整体亮度。":"透明度有变化，请对比下方两种底色。") : "";
  }

  function failure(error) {
    notice = "操作失败："+(error.name==="Error" ? error.message : "图片无法处理，请检查格式或尝试较小的图片。");
  }
  function update() {
    notice = "";
    refresh();
    cancelAnimationFrame(frame);
    if (!light || !dark) return;
    frame = requestAnimationFrame(()=>{
      try {
        const [w,h] = dimensions();
        const image = render(light.bitmap,dark.bitmap,...fitSize(w,h,800));
        try { preview(image,"mirage"); } finally { release(image); }
      } catch (error) { failure(error); refresh(); }
    });
  }
  for (const slot of ["light","dark","check"]) {
    const input = $(slot+"File");
    $("pick"+slot[0].toUpperCase()+slot.slice(1)).onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files[0]; input.value = "";
      if (!file || exporting) return;
      const token = ++sequence[slot];
      if (slot==="check") report = null;
      pending++; notice = ""; refresh();
      let bitmap;
      try {
        bitmap = await decode(file);
        if (sequence[slot]!==token) return;
        if (slot==="check") {
          report = {name:file.name,...inspect(bitmap)};
        } else {
          const item = {name:file.name,bitmap};
          if (slot==="light") { light?.bitmap.close(); light = item; }
          else { dark?.bitmap.close(); dark = item; }
          bitmap = null;
          update();
        }
      } catch (error) { if (sequence[slot]===token) failure(error); }
      finally { bitmap?.close(); pending--; refresh(); }
    };
  }
  $("mirageClear").onclick = () => {
    for (const slot of Object.keys(sequence)) sequence[slot]++;
    light?.bitmap.close(); dark?.bitmap.close();
    light = dark = report = null;
    for (const id of ["mirageLight","mirageDark","checkLight","checkDark"]) {
      release($(id)); $(id).hidden = true;
    }
    update();
  };
  $("mirageSwap").onclick = () => { [light,dark] = [dark,light]; update(); };
  for (const id of ["mirageFit","mirageTint","mirageBalance","mirageTarget"]) $(id).oninput = update;

  async function save(mode) {
    if (exporting || pending || !light || !dark) return;
    exporting = true; refresh();
    let result, opaque;
    try {
      let [w,h] = dimensions();
      if (mode==="motion") [w,h] = fitSize(w,h,960);
      result = render(light.bitmap,dark.bitmap,w,h);
      if (mode==="alpha") {
        download(await png(result),"mirage.png");
        notice = "已生成透明 PNG。";
      } else {
        opaque = surface(mode==="pair"?2*w:w,h);
        const ctx = opaque.getContext("2d",{alpha:false});
        flatten(ctx,result,mode==="dark"?"black":"white");
        if (mode==="pair") {
          flatten(ctx,result,"black",w);
          download(await png(opaque),"mirage-pair.png");
          notice = "已生成不透明对照图。";
        } else if (mode==="motion") {
          const first = await png(opaque);
          flatten(ctx,result,"black");
          const second = await png(opaque);
          download(encodeAPNG(new Uint8Array(await first.arrayBuffer()),
            new Uint8Array(await second.arrayBuffer())),"mirage-motion.png");
          notice = "已生成双帧 APNG。若平台只显示表图，请改发两张静态图。";
        } else {
          download(await png(opaque),mode==="light"?"mirage-01-light.png":"mirage-02-dark.png");
          notice = mode==="light"?"已保存表图。":"已保存里图。";
        }
      }
    } catch (error) {
      if (mode==="motion") notice = "动图导出失败，请使用两张静态图。";
      else failure(error);
    } finally {
      if (result) release(result);
      if (opaque) release(opaque);
      exporting = false; refresh();
    }
  }
  for (const [id,mode] of [["mirageExport","alpha"],["miragePair","pair"],
    ["mirageMotion","motion"],["mirageSaveLight","light"],["mirageSaveDark","dark"]]) {
    $(id).onclick = () => save(mode);
  }
  onLanguageChange(refresh);
  refresh();
}
