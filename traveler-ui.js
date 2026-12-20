import {el} from "./festival-art.js";

const coin="assets/currency/lemon_coin.webp";
const raster=new Set(["image/png","image/jpeg","image/webp"]);
const maxSource=10*1024*1024;
const maxThumbnail=128*1024;
const maxPixels=25_000_000;
const size=256;

function safeThumbnail(url) {
  if(typeof url!=="string"||url.length>maxThumbnail)return false;
  const match=/^data:image\/(webp|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
  if(!match)return false;
  try {
    const bytes=Uint8Array.from(atob(match[2]),character=>character.charCodeAt(0));
    const data=new DataView(bytes.buffer);
    const tag=(at,count)=>String.fromCharCode(...bytes.subarray(at,at+count));
    let width,height;
    if(match[1]==="png"&&tag(0,8)==="\x89PNG\r\n\x1a\n"&&tag(12,4)==="IHDR"){
      width=data.getUint32(16);
      height=data.getUint32(20);
      // APNG can carry additional frames despite the image/png MIME type.
      for(let offset=8;offset+12<=bytes.length;){
        const length=data.getUint32(offset);
        if(tag(offset+4,4)==="acTL"||length>bytes.length-offset-12)return false;
        offset+=length+12;
      }
    }else if(match[1]==="webp"&&tag(0,4)==="RIFF"&&tag(8,4)==="WEBP"){
      const format=tag(12,4);
      if(format==="VP8X"&&!(bytes[20]&2)){
        width=1+data.getUint16(24,true)+(bytes[26]<<16);
        height=1+data.getUint16(27,true)+(bytes[29]<<16);
      }else if(format==="VP8L"&&bytes[20]===0x2f){
        const dimensions=data.getUint32(21,true);
        width=1+(dimensions&0x3fff);
        height=1+((dimensions>>>14)&0x3fff);
      }else if(format==="VP8 "&&tag(23,3)==="\x9d\x01\x2a"){
        width=data.getUint16(26,true)&0x3fff;
        height=data.getUint16(28,true)&0x3fff;
      }
    }
    return width>0&&height>0&&width<=size&&height<=size;
  }catch{
    return false;
  }
}

async function thumbnail(file) {
  if(!raster.has(file.type))throw Error("請選擇 PNG、JPEG 或 WebP 圖片。");
  if(file.size>maxSource)throw Error("圖片不能超過 10 MiB。");
  const prefix=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const signature=String.fromCharCode(...prefix);
  const rasterHeader=signature.startsWith("\x89PNG\r\n\x1a\n")?"image/png":
    signature.startsWith("\xff\xd8\xff")?"image/jpeg":
    signature.startsWith("RIFF")&&signature.slice(8)==="WEBP"?"image/webp":null;
  if(rasterHeader!==file.type)throw Error("圖片格式與檔案內容不符。");
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();
    image.src=url;
    try{await image.decode();}catch{throw Error("無法讀取這張圖片。");}
    const {naturalWidth:width,naturalHeight:height}=image;
    if(!width||!height||width*height>maxPixels)throw Error("圖片不能超過 2,500 萬像素。");
    const canvas=document.createElement("canvas");
    const side=Math.min(width,height);
    canvas.width=canvas.height=Math.min(side,size);
    canvas.getContext("2d").drawImage(image,(width-side)/2,(height-side)/2,side,side,0,0,canvas.width,canvas.height);
    const result=canvas.toDataURL("image/webp",.82);
    if(!safeThumbnail(result))throw Error("縮圖無法儲存，請選擇較小的圖片。");
    return result;
  }finally{
    URL.revokeObjectURL(url);
  }
}

async function assetMap(path,key) {
  try{
    const response=await fetch("data/"+path);
    if(!response.ok)throw Error(response.status);
    return (await response.json())[key];
  }catch(error){
    console.warn("旅人外觀素材索引暫時無法載入。",error);
    return [];
  }
}

export function createTravelerNameplate({hud=false}={}) {
  const avatar=el("span","traveler-avatar");
  avatar.setAttribute("role","img");
  avatar.setAttribute("aria-label","旅人頭像");
  const name=el("strong","traveler-name","遊客");
  const equipped=el("span","traveler-equipped");
  equipped.hidden=true;
  const wallet=el("span","wallet");
  wallet.setAttribute("aria-label","檸檬幣與星願碎片");
  if(hud){
    name.id="player-name";
    equipped.id="player-title";
    wallet.id="hud-balances";
  }
  return el("div","traveler",avatar,el("div","traveler-copy",name,equipped,wallet));
}

export async function loadTravelerUI() {
  const [portraits,emblems]=await Promise.all([
    assetMap("ui-traveler-avatars.json","avatars"),assetMap("ui-title-badges.json","badges"),
  ]);
  const avatars=new Map(portraits.map(avatar=>[avatar.id,avatar]));
  const badges=new Map(emblems.map(emblem=>[emblem.titleId,emblem.image]));

  function badge(title) {
    const src=badges.get(title?.id);
    if(!src)return null;
    const image=el("img","traveler-title-badge");
    image.alt="";
    image.width=image.height=48;
    image.addEventListener("error",()=>image.remove(),{once:true});
    image.src=src;
    return image;
  }

  let cachedThumbnail,cachedSafe=false;
  function identity(save) {
    const value=save?.settings?.profileAvatar;
    if(value?.type==="resident"&&avatars.has(value.residentId))return avatars.get(value.residentId);
    if(value?.type==="custom"){
      if(value.thumbnail!==cachedThumbnail){
        cachedThumbnail=value.thumbnail;
        cachedSafe=safeThumbnail(cachedThumbnail);
      }
      if(cachedSafe)return {id:"custom",name:"自訂頭像",image:value.thumbnail};
    }
    return {id:"default",name:"預設檸檬幣",image:coin};
  }

  function setAvatar(holder,save) {
    const {name,image:src}=identity(save);
    holder.setAttribute("aria-label",name);
    if(holder.firstElementChild?.getAttribute("src")===src)return;
    const image=el("img");
    image.alt="";
    image.addEventListener("error",()=>{if(image.getAttribute("src")!==coin)image.src=coin;});
    image.src=src;
    holder.replaceChildren(image);
  }

  function updateNameplate(holder,save,title,artwork,nickname=save?.nickname??"遊客") {
    const name=holder.querySelector(".traveler-name");
    name.textContent=name.title=nickname;
    const dressed=holder.querySelector(".traveler-equipped");
    dressed.hidden=!title;
    dressed.title=title?.name??"";
    dressed.replaceChildren();
    if(title){
      const emblem=badge(title);
      if(emblem)dressed.append(emblem);
      dressed.append(el("span","",title.name));
    }
    setAvatar(holder.querySelector(".traveler-avatar"),save);
    holder.querySelector(".wallet").replaceChildren(
      artwork.currency("coins",save?.coins??"—",false),artwork.currency("fragments",save?.fragments??"—",false));
  }

  function settings(store) {
    const status=el("p","profile-status");
    status.setAttribute("role","status");
    const grid=el("div","profile-options");
    const picker=el("input");
    picker.type="file";
    picker.accept=[...raster].join(",");
    picker.setAttribute("aria-label","上傳本機頭像");
    let busy=false;
    function update() {
      const current=identity(store.current).id;
      for(const control of [...defaults.children,...grid.children])control.setAttribute("aria-pressed",String(control.dataset.avatar===current));
    }
    async function choose(change) {
      if(busy)return;
      const expected=store.current?.revision??null;
      busy=true;
      status.textContent="";
      try {
        const profileAvatar=await change();
        await store.transact(save=>{save.settings.profileAvatar=profileAvatar;},expected);
        status.textContent="已更新旅人頭像。";
      }catch(error){status.textContent=error.message;}
      finally{busy=false;update();}
    }
    const defaults=el("div","profile-default");
    const options=[{id:"default",name:"預設檸檬幣",image:coin},...avatars.values()];
    for(const {id,name,image} of options){
      const portrait=el("img");
      portrait.alt="";
      portrait.loading="lazy";
      portrait.src=image;
      const control=el("button","story-button",portrait,name);
      control.type="button";
      control.dataset.avatar=id;
      control.addEventListener("click",()=>void choose(()=>id==="default"?{type:"default"}:{type:"resident",residentId:id}));
      (id==="default"?defaults:grid).append(control);
    }
    picker.addEventListener("change",()=>{
      const file=picker.files[0];
      picker.value="";
      if(file)void choose(async()=>({type:"custom",thumbnail:await thumbnail(file)}));
    });
    update();
    return el("section","profile-avatar-settings",el("h3","","旅人頭像"),defaults,grid,
      el("label","profile-file",el("span","","選擇本機圖片"),picker),
      el("p","profile-note","使用自訂頭像時，匯出的遊園存檔會包含縮圖。"),status);
  }

  return {badge,updateNameplate,settings};
}
