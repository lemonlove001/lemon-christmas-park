export function makePrompt(selected) {
  const parts = selected.map(({category,item}) => "－"+category.name+"｜"+item.name+
    "（"+item.id+"）："+item.promptDescription);
  return [
    "請依附圖的《檸檬家族・聖誕奇遇樂園》魔法造型參考板，創作一張原創全身角色成品圖。",
    "構圖：單一角色、保留頭頂到鞋底的完整空間、細緻的三頭身童話人偶比例。沿用本體參考的頭型及四肢比例。",
    "畫風：柔和、精緻的聖誕洛可可插畫，奶油白和香檳金光線。依下列清單還原素材造型與色票。",
    "每格只參考標示的分類。髮型試戴參考中可見的皮膚、衣服和其他頭髮不屬於該格的素材。",
    "依清單搭配，完整保留髮尾、袖口、裙襬及飾品。未選分類採簡潔且協調的設計。",
    ...parts,
    "輸出一張乾淨完整的成品插畫，去除拼圖格線、字樣、素材編號、浮水印及多餘角色。"
  ].join("\n");
}

function loadImage(url) {
  return new Promise((resolve,reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("參考素材無法讀取："+url));
    image.src=url;
  });
}

function contain(ctx,image,x,y,w,h) {
  const scale = Math.min(w/image.naturalWidth,h/image.naturalHeight,1.25);
  const width = image.naturalWidth*scale, height = image.naturalHeight*scale;
  ctx.drawImage(image,x+(w-width)/2,y+(h-height)/2,width,height);
}

export async function makeBoard(selected) {
  const images = await Promise.all(selected.map(({item}) => item.referenceImage?loadImage(item.referenceImage):null));
  if (document.fonts) await document.fonts.ready;
  const columns = Math.min(selected.length,selected.length>12?4:selected.length>4?3:2);
  const cellW = 395, cellH = 404, padding = 38, header = 142, gap = 16;
  const width = columns*cellW+(columns-1)*gap+2*padding;
  const height = Math.ceil(selected.length/columns)*(cellH+gap)+header+padding-gap;
  const density = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width*density;
  canvas.height = height*density;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("瀏覽器無法建立參考板畫布。");
  ctx.scale(density,density);
  ctx.fillStyle="#fbf0e7";
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle="#603b44";
  ctx.font='700 42px "Microsoft JhengHei","PingFang TC",sans-serif';
  ctx.fillText("魔法造型參考板",padding,61,width-padding*2);
  ctx.font='500 25px "Microsoft JhengHei","PingFang TC",sans-serif';
  ctx.fillText("檸檬家族・聖誕奇遇樂園",padding,104,width-padding*2);
  selected.forEach(({category,item},i) => {
    const x=padding+(i%columns)*(cellW+gap), y=header+Math.floor(i/columns)*(cellH+gap);
    ctx.fillStyle="#fffbf6";
    ctx.beginPath();ctx.roundRect(x,y,cellW,cellH,18);ctx.fill();
    ctx.strokeStyle="#d7b0a0";ctx.lineWidth=2;ctx.stroke();
    ctx.fillStyle="#865262";
    ctx.font='600 20px "Microsoft JhengHei","PingFang TC",sans-serif';
    ctx.fillText(category.name+"  "+item.id,x+18,y+33,cellW-36);
    ctx.fillStyle="#663f46";
    ctx.font='700 26px "Microsoft JhengHei","PingFang TC",sans-serif';
    ctx.fillText(item.name,x+18,y+67,cellW-36);
    if (images[i]) contain(ctx,images[i],x+16,y+83,cellW-32,cellH-98);
    if (item.swatch) {
      ctx.fillStyle=item.swatch;
      ctx.beginPath();ctx.roundRect(x+46,y+126,cellW-92,176,18);ctx.fill();
      ctx.fillStyle="#663f46";
      ctx.font='600 25px "Microsoft JhengHei","PingFang TC",sans-serif';
      ctx.fillText(item.swatch,x+46,y+345);
    }
  });
  return canvas;
}

export function boardPNG(canvas) {
  return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) :
    reject(new Error("參考板無法輸出 PNG。")),"image/png"));
}

export function download(blob,filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url),30_000);
}
