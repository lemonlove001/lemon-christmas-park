import {download} from "./magic-reference.js";

export const cardTitle="我們一起度過的冬天";
export const cardYear="2026";
export const framePath="assets/story/finale/our_winter_frame.png";
const layout={photoTop:14.9,photoLeft:21.7,photoWidth:56.6,photoHeight:56.6,titleCenter:87.4,yearCenter:91.2};
const width=1448,height=1086;
const layoutWidth=width/100,layoutHeight=height/100;
const titleFont='"Microsoft JhengHei","Noto Serif TC",serif';

export function makeCardPreview(){
  const card=document.createElement("figure");
  card.className="finale-card";
  for(const [name,value] of Object.entries(layout)){
    const property=name.replace(/[A-Z]/g,letter=>"-"+letter.toLowerCase());
    card.style.setProperty("--card-"+property,value+"%");
  }
  card.style.setProperty("--card-font",titleFont);
  const plate=document.createElement("div");
  plate.className="finale-card-photo";
  const image=document.createElement("img");
  image.alt="全員聖誕紀念合照";
  plate.append(image);
  const frame=document.createElement("img");
  frame.className="finale-card-frame";
  frame.alt="";
  const caption=document.createElement("figcaption");
  const title=document.createElement("strong");
  title.textContent=cardTitle;
  const year=document.createElement("span");
  year.textContent=cardYear;
  caption.append(title,year);
  card.append(plate,frame,caption);
  return {card,image,frame};
}

async function loadArt(path){
  const image=new Image();
  image.src=path;
  await image.decode();
  return image;
}

export async function saveCardPng(photoPath){
  const [photo,frame]=await Promise.all([loadArt(photoPath),loadArt(framePath).catch(()=>null)]);
  const surface=document.createElement("canvas");
  surface.width=width;
  surface.height=height;
  const ctx=surface.getContext("2d");
  const bg=ctx.createLinearGradient(0,0,width,height);
  bg.addColorStop(0,"#fff3da");
  bg.addColorStop(1,"#f2d7ce");
  ctx.fillStyle=bg;
  ctx.fillRect(0,0,width,height);
  const scale=Math.min(layout.photoWidth*layoutWidth/photo.naturalWidth,layout.photoHeight*layoutHeight/photo.naturalHeight);
  const w=photo.naturalWidth*scale,h=photo.naturalHeight*scale;
  ctx.fillStyle="#eacdb9";
  ctx.fillRect(layout.photoLeft*layoutWidth,layout.photoTop*layoutHeight,layout.photoWidth*layoutWidth,layout.photoHeight*layoutHeight);
  ctx.drawImage(photo,(width-w)/2,layout.photoTop*layoutHeight+(layout.photoHeight*layoutHeight-h)/2,w,h);
  if(frame)ctx.drawImage(frame,0,0,width,height);
  else{
    ctx.strokeStyle="#b88d51";
    ctx.lineWidth=5;
    ctx.strokeRect(21,21,width-42,height-42);
    ctx.strokeRect(32,32,width-64,height-64);
  }
  ctx.fillStyle="#603341";
  ctx.textAlign="center";
  ctx.textBaseline="middle";
  ctx.font="700 52px "+titleFont;
  ctx.fillText(cardTitle,width/2,layout.titleCenter*layoutHeight,width*.62);
  ctx.font="700 34px "+titleFont;
  ctx.fillText(cardYear,width/2,layout.yearCenter*layoutHeight);
  const png=await new Promise((resolve,reject)=>surface.toBlob(blob=>blob?resolve(blob):reject(Error("紀念卡匯出失敗")),"image/png"));
  download(png,cardTitle+"-2026.png");
}
