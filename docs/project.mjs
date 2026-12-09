import {maskRecord} from './return-core.mjs?v=web-audit-04';
export const PROJECT_FORMAT='veilpng-web-project-v1';
export const validRole=r=>['中','日','其他'].includes(r)?r:'其他';
export function pageRecord(p){
  return {name:p.file.name,role:validRole(p.role),mask:maskRecord(p.width,p.height,p.hash,p.ops,p.shade)};
}
export function projectRecord(pages){
  if(!Array.isArray(pages)||!pages.length||pages.length>32)throw Error('项目页数无效');
  return {format:PROJECT_FORMAT,pages:pages.map(pageRecord)};
}
// A private ZIP and a browser checkpoint both own their originals in page order.
export function validateWorkspaceRecord(record){
  if(record?.format!==PROJECT_FORMAT||!Array.isArray(record.links))
    throw Error('不支持此工程格式：请选择当前网页版保存的私人 ZIP 或浏览器备份');
  if(!Array.isArray(record.pages)||!record.pages.length||record.pages.length>32||record.links.length>16)
    throw Error('工程页数或配对数量无效');
  for(const [i,r] of record.pages.entries()){
    if(!r||typeof r.name!=='string'||!r.name||r.name.length>1024||r.role!==validRole(r.role)||r.mask?.format!=='veilpng-web-mask-v1')
      throw Error('工程第 '+(i+1)+' 页的文件名、分组或遮盖记录无效');
  }
}
export function matchProject(record,pages){
  validateWorkspaceRecord(record);
  if(record.pages.length!==pages.length)throw Error('工程记录与原图数量不一致');
  return record.pages.map((r,i)=>{
    const p=pages[i],m=r.mask;
    if(p.file.name!==r.name||p.hash!==m.sourceSha256||p.width!==m.width||p.height!==m.height)
      throw Error('工程第 '+(i+1)+' 页原图名称、尺寸或 SHA-256 不匹配：'+r.name);
    const clean=maskRecord(p.width,p.height,p.hash,m.ops,m.shade);
    return {...p,role:r.role,ops:clean.ops,shade:clean.shade,redo:[],pair:null};
  });
}
async function openDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('veilpng-private-local-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('workspace');
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('无法打开浏览器存储'));
    req.onblocked=()=>reject(Error('请关闭其他 VeilPNG 标签页后重试'));
  });
}
export async function checkpoint(mode,value){
  const db=await openDB();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('workspace',mode==='get'?'readonly':'readwrite'),store=tx.objectStore('workspace');
    const req=mode==='get'?store.get('latest'):mode==='delete'?store.delete('latest'):store.put(value,'latest');
    tx.oncomplete=()=>resolve(mode==='get'?req.result:undefined);
    tx.onabort=tx.onerror=()=>reject(tx.error||Error('本地项目存储失败'));
  });}finally{db.close();}
}
