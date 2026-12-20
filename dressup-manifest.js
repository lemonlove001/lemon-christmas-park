export const slots={
  scalp:"髮頂基底",front:"瀏海",rear:"後髮",side:"側髮",extra:"附加髮束",
  brows:"眉毛",eyes:"眼型",nose:"鼻型",mouth:"嘴型",blush:"腮紅",makeup:"臉部裝飾",
  top:"上身",bottom:"下身",dress:"洋裝",outer:"外套／披肩",socks:"襪子",shoes:"鞋子",
  head:"頭飾／髮夾",ear:"耳飾",glasses:"眼鏡",neck:"項鍊",scarf:"圍巾",held:"手持物",foreground:"前景配件",
};
export const hairSlots=["front","rear","scalp","side","extra"];
export const flexible=["makeup","head","ear","glasses","neck","scarf","held","foreground"];
export const fixed=Object.keys(slots).filter(slot=>!flexible.includes(slot));
export const layers={
  back_hair:10,outerwear_back:20,body_base:30,scalp_hair:34,
  eyebrows:40,eyes:44,nose:47,mouth:50,blush:52,face_decoration:54,
  socks:56,shoes_back:58,shoes_front:60,bottom:62,top:64,dress:66,outerwear_front:68,
  headwear_back:70,side_hair:73,front_hair:76,hair_extension:79,headwear_front:82,
  earrings:84,necklace:86,glasses:88,handheld:92,foreground_accessories:96,
};
export const bySlot={
  scalp:["scalp_hair"],front:["front_hair"],rear:["back_hair"],side:["side_hair"],extra:["hair_extension","back_hair","front_hair"],
  brows:["eyebrows"],eyes:["eyes"],nose:["nose"],mouth:["mouth"],blush:["blush"],makeup:["face_decoration"],
  socks:["socks"],shoes:["shoes_back","shoes_front"],top:["top"],bottom:["bottom"],dress:["dress","outerwear_back","outerwear_front"],
  outer:["outerwear_back","outerwear_front"],head:["headwear_back","headwear_front"],ear:["earrings"],neck:["necklace"],glasses:["glasses"],
  scarf:["outerwear_back","outerwear_front","necklace"],held:["handheld","foreground_accessories"],foreground:["foreground_accessories"],
};
const bodySlots=["top","bottom","dress","outer","socks","shoes"];
const safePath=value=>typeof value==="string" && /^assets\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:png|webp)$/i.test(value);
const record=value=>value && typeof value==="object" && !Array.isArray(value);
const equal=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((value,i)=>value===b[i]);
const rectangle=(value,canvas)=>Array.isArray(value)&&value.length===4&&value.every(Number.isInteger)&&
  value[0]>=0&&value[1]>=0&&value[2]>0&&value[3]>0&&value[0]+value[2]<=canvas[0]&&value[1]+value[3]<=canvas[1];
const point=(value,canvas)=>Array.isArray(value)&&value.length===2&&value.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=canvas[i]);
const id=value=>typeof value==="string"&&/^[a-z0-9_-]{1,80}$/i.test(value);
function need(condition,message) {if(!condition)throw new Error(message);}

export function orderOf(part){
  const low=part.after?layers[part.after]+.25:0;
  const high=part.before?layers[part.before]-.25:110;
  const normal=layers[part.layer]+(part.offset??0);
  return Math.min(high,Math.max(low,normal));
}

export function fitsManifest(asset,bodies){
  need(id(asset?.id)&&typeof asset.name==="string"&&asset.name.trim()&&Object.hasOwn(bySlot,asset.slot),"素材 ID、名稱或分類無效。");
  need(["draft","review","approved","retired"].includes(asset.status),"缺少素材驗收狀態。");
  need(record(asset.fits)&&Object.keys(asset.fits).length>0,"缺少對應本體。");
  if(asset.thumb!==undefined)need(safePath(asset.thumb),"素材縮圖路徑無效。");
  for(const [body,fit] of Object.entries(asset.fits)){
    const base=bodies[body];
    need(base && record(fit) && equal(fit.canvas,base.canvas) && Object.hasOwn(base.anchors,fit.anchor),"本體畫布或錨點不符。");
    need(rectangle(fit.bounds,base.canvas),"預設尺寸或位置超出本體母版。");
    const pivot=fit.pivot??base.anchors[fit.anchor];
    need(point(pivot,base.canvas),"素材轉軸超出本體母版。");
    need(Array.isArray(fit.parts)&&fit.parts.length>0&&new Set(fit.parts.map(p=>p.id)).size===fit.parts.length,"同一件素材須有獨立的圖層 ID。");
    for(const part of fit.parts){
      need(id(part.id)&&safePath(part.path)&&rectangle(part.rect,base.canvas)&&bySlot[asset.slot].includes(part.layer),"圖層位置、路徑或類型無效。");
      if(part.visibleBounds)need(rectangle(part.visibleBounds,base.canvas)&&rectangle([
        part.visibleBounds[0]-part.rect[0],part.visibleBounds[1]-part.rect[1],...part.visibleBounds.slice(2),
      ],part.rect.slice(2)),"可見邊界須位於圖片矩形內。");
      for(const key of ["before","after"]){
        if(part[key])need(Object.hasOwn(layers,part[key])&&part[key]!=="body_base","前後層參照無效。");
      }
      if(part.before&&part.after)need(layers[part.before]-layers[part.after]>.5,"前後層順序互相衝突。");
      const z=orderOf(part);
      need(z>layers.body_base||["outerwear_back","back_hair"].includes(part.layer),"圖層不可遮入本體底下。");
      if(part.offset!==undefined)need(Number.isFinite(part.offset)&&Math.abs(part.offset)<=1,"圖層微調值超出範圍。");
      if(part.dye){
        need(safePath(part.dye.mask)&&["hair","iris","ink"].includes(part.dye.kind),"染色區域或遮罩無效。");
        if(part.dye.kind==="iris")need(["right","left"].includes(part.dye.eye),"眼睛染色需標記角色的左右側。");
      }
    }
    const rules=fit.compatibility??{};
    need(record(rules),"服裝相容性無效。");
    for(const key of ["requiresAny","excludes"]){
      if(rules[key])need(Array.isArray(rules[key])&&rules[key].every(value=>id(value)||fixed.includes(value)),"相容性條件無效。");
    }
    if(fit.bodyMask){
      const mask=fit.bodyMask;
      need(bodySlots.includes(asset.slot)&&safePath(mask.path)&&rectangle(mask.rect,base.canvas)&&
        Array.isArray(mask.within)&&mask.within.length>0&&mask.within.every(name=>name!=="head"&&name!=="face"&&name!=="hair"&&base.ranges[name]),
        "身體遮罩須限定於本體的衣服或鞋襪區域。");
    }
  }
  return asset;
}

export function validateManifest(data){
  need(record(data)&&data.schemaVersion===2&&data.coordinateSpace==="body-master-px"&&safePath(data.background),"衣櫥 manifest 版本或背景無效。");
  need(record(data.bodies)&&Array.isArray(data.items)&&Array.isArray(data.presets),"衣櫥清單不完整。");
  for(const body of ["female","male"]){
    const base=data.bodies[body];
    need(base&&Array.isArray(base.canvas)&&base.canvas.length===2&&base.canvas.every(v=>Number.isInteger(v)&&v>0&&v<=4096)&&
      safePath(base.part?.path)&&equal(base.part.rect,[0,0,...base.canvas])&&rectangle(base.part.visibleBounds,base.canvas)&&safePath(base.part.mask)&&
      record(base.anchors)&&Object.values(base.anchors).every(anchor=>point(anchor,base.canvas))&&
      record(base.ranges)&&Object.values(base.ranges).every(range=>rectangle(range,base.canvas)),"空白本體資料無效。");
  }
  const keys=new Set();
  for(const asset of data.items){
    fitsManifest(asset,data.bodies);
    need(!keys.has(asset.id),"素材 ID 重複。");
    keys.add(asset.id);
  }
  return data;
}

