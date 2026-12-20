import {composePatisserie,spriteBounds} from "./patisserie-composition.js";
import { button, el } from "./festival-art.js";

const formatDay=new Intl.DateTimeFormat("zh-TW",{dateStyle:"medium",timeZone:"Asia/Taipei"});

function loadAsset(asset) {
  return new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(new Error("這張照片的素材暫時無法載入：" + asset.name));
    image.src="./"+asset.path;
  });
}

function lines(ctx,value,limit) {
  const rows=[];
  let row="";
  for(const glyph of value) {
    if(glyph==="\n" || ctx.measureText(row+glyph).width>limit) { rows.push(row);row=""; }
    if(glyph!=="\n") row+=glyph;
  }
  if(row) rows.push(row);
  return rows;
}

export async function makePatisseriePhoto(model,design,metadata,options) {
  const variant=options.theme==="showcase" ? "showcase" : "card";
  const layout=composePatisserie(model,design,variant);
  const canvas=document.createElement("canvas");
  canvas.width=1000;
  canvas.height=options.ratio==="square" ? 1000:1250;
  const {width,height}=canvas;
  const ctx=canvas.getContext("2d");
  if(!ctx) throw new Error("此瀏覽器暫時無法合成照片。");
  const assets=new Set([...layout.sprites.map(sprite=>sprite.asset),...(layout.background ? [layout.background]:[])]);
  const images=new Map(await Promise.all([...assets].map(async asset=>[asset.id,await loadAsset(asset)])));
  const color=ctx.createLinearGradient(0,0,width,height);
  color.addColorStop(0,"#fff1d9");
  color.addColorStop(.53,"#faeadd");
  color.addColorStop(1,"#f7dfeb");
  ctx.fillStyle=color;
  ctx.fillRect(0,0,width,height);
  ctx.strokeStyle="#b78250";
  ctx.lineWidth=2.5;
  ctx.strokeRect(22,22,width-44,height-44);
  ctx.strokeStyle="#d9ae83";
  ctx.lineWidth=1.2;
  ctx.strokeRect(31,31,width-62,height-62);
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  ctx.fillStyle="#734b4d";
  ctx.font="600 47px serif";
  const title=options.title ? lines(ctx,design.title,830) : [];
  const caption=(options.nickname ? [metadata.nickname] : []).concat(options.date ? [formatDay.format(new Date(metadata.date))]:[]).join(" · ");
  ctx.font="600 25px sans-serif";
  const note=options.description ? lines(ctx,design.description,820) : [];
  const footer=height-53-31*(note.length+Number(Boolean(caption))+Number(options.park));
  const availableTop=51+title.length*55;
  const availableBottom=footer-14;

  // Use the same clipped and rotated bounds as the display preview.
  const ratio=model.layout.frame[1]/model.layout.frame[0];
  const {left,right,top,bottom}=spriteBounds(layout.sprites,1/ratio);
  const minX=Math.min(0,left),maxX=Math.max(1,right),minY=Math.min(0,top*ratio),maxY=Math.max(ratio,bottom*ratio);
  const scale=Math.min(930/(maxX-minX),(availableBottom-availableTop)/(maxY-minY));
  const artX=(width-(maxX-minX)*scale)/2-minX*scale;
  const artY=availableTop+(availableBottom-availableTop-(maxY-minY)*scale)/2-minY*scale;
  if (layout.background) ctx.drawImage(images.get(layout.background.id),artX,artY,scale,scale*ratio);
  for(const sprite of layout.sprites) {
    const [ax,ay]=sprite.anchor, w=sprite.w*scale, h=sprite.h*scale*ratio;
    ctx.save();
    ctx.translate(artX+sprite.x*scale+ax*w,artY+sprite.y*scale*ratio+ay*h);
    if(sprite.item) {
      ctx.rotate(sprite.item.angle*Math.PI/180);
      if(sprite.item.flip) ctx.scale(-1,1);
    }
    if(sprite.clip) {
      ctx.beginPath();
      sprite.clip.forEach(([x,y],i)=>{
        const point=[(x-ax)*w,(y-ay)*h];
        if(i)ctx.lineTo(...point);else ctx.moveTo(...point);
      });
      ctx.closePath();ctx.clip();
    }
    ctx.drawImage(images.get(sprite.asset.id),-ax*w,-ay*h,w,h);
    ctx.restore();
  }
  ctx.font="600 47px serif";
  ctx.fillStyle="#773f52";
  title.forEach((row,i)=>ctx.fillText(row,width/2,67+i*54));
  let foot=footer+17;
  ctx.font="25px sans-serif";
  ctx.fillStyle="#60483e";
  for(const row of [caption,...note,options.park ? "檸檬家族・聖誕奇遇樂園":""
  ].filter(Boolean)) {
    ctx.fillText(row,width/2,foot);
    foot+=31;
  }
  return new Promise((resolve,reject)=>canvas.toBlob(
    image=>image ? resolve(image) : reject(new Error("照片暫時無法匯出。")),"image/png"));
}

export function openPatisseriePhoto(model,design,metadata) {
  const dialog=el("dialog","detail-dialog pastry-photo");
  dialog.setAttribute("aria-label","甜點紀念照");
  const header=el("header","collection-dialog-header",el("h2","","甜點紀念照"));
  const close=button("×",()=>dialog.close());
  close.className="collection-dialog-close";
  close.setAttribute("aria-label","關閉紀念照");
  header.append(close);
  const options=el("form","pastry-photo-options");
  options.addEventListener("submit",event=>event.preventDefault());
  const pick=(title,items)=>{
    const select=el("select","",...items.map(([key,label])=>{const option=el("option","",label);option.value=key;return option;}));
    select.setAttribute("aria-label",title);
    return el("label","",title,select);
  };
  const theme=pick("樣式",[["showcase","洛可可工作檯"],["card","洛可可紀念卡"]]);
  const ratio=pick("比例",[["portrait","直式 4:5"],["square","方形 1:1"]]);
  const captions=Object.fromEntries([["title","甜點名稱"],["nickname","玩家暱稱"],["date","日期"],["description","作品介紹"],["park","樂園文字"]]
    .map(([key,label])=>{const input=el("input");input.type="checkbox";input.checked=key!=="description";return [key,el("label","pastry-check",input,label)];}));
  const status=el("p","pastry-status");status.setAttribute("role","status");
  const preview=el("img","pastry-photo-preview");preview.alt="依目前甜點配置製作的紀念照，可長按保存";preview.hidden=true;
  const download=el("a","story-button is-primary","下載 PNG");download.hidden=true;
  let url,sequence=0;
  async function render() {
    const request=++sequence;
    status.textContent="正在合成照片…";
    download.hidden=true;
    const settings={
      theme:theme.querySelector("select").value,ratio:ratio.querySelector("select").value,
      ...Object.fromEntries(Object.entries(captions).map(([key,label])=>[key,label.querySelector("input").checked])),
    };
    try {
      const image=await makePatisseriePhoto(model,design,metadata,settings);
      if(request!==sequence || !dialog.open) return;
      if(url) URL.revokeObjectURL(url);
      url=URL.createObjectURL(image);
      preview.src=url;preview.hidden=false;
      download.href=url;download.download=(design.title.replace(/[\\/:*?"<>|]/g,"").trim()||"聖誕甜點")+".png";
      download.hidden=false;
      const issue=composePatisserie(model,design,"showcase").problem;
      status.textContent=issue || "手機也可以長按預覽圖片保存。";
    } catch(error) {
      if(request===sequence) status.textContent=error.message;
    }
  }
  options.addEventListener("change",render);
  options.append(theme,ratio,el("div","pastry-photo-captions",...Object.values(captions)));
  dialog.append(header,el("div","pastry-photo-body",options,status,preview,download));
  dialog.addEventListener("close",()=>{sequence++;if(url) URL.revokeObjectURL(url);dialog.remove();},{once:true});
  document.body.append(dialog);
  dialog.showModal();
  void render();
}
