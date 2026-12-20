import {createPatisseriePresentation} from "./patisserie-presentation.js";

const artworkCategories = new Set(["piping","fruits","sweets","decorations","toppers"]);
const flavors = {vanilla:"香草",strawberry:"草莓",lemon:"檸檬",chocolate:"巧克力",blueberry:"藍莓",matcha:"抹茶"};
const tags = {lemon:"檸檬",bow:"蝴蝶結",piping:"擠花",cherry:"櫻桃",chocolate:"巧克力配料",gold:"金色糖飾",
  peach:"蜜桃",pink:"粉色糖飾",lime:"萊姆",star:"星星或虹彩星",orange:"橘子",flower:"花朵",blueberry:"藍莓",
  rose:"玫瑰糖飾",pearls:"糖珠",apple:"蘋果",heart:"愛心"};
const responses = {
  lemon:["我們可以再看看訂單，一起把喜歡的裝飾放上去。","粉紅色讓人心情真好！再補上訂單裡剩下的小心願吧。","好漂亮！這個蛋糕就像把聖誕節的幸福全部放進去了！"],
  ameng:["先從巧克力抹面開始吧，我可以等。","這個搭配已經很有意思了，試試把剩下的配料也放上去。","嗯，這個搭配很合我的口味。下次還想請你替我做。"],
  lemeng:["別急，先選好你想用的奶油，再找找蜜桃。","甜甜的旋律已經聽得見了，再加上一點裝飾吧。","蜜桃和擠花像在一起唱歌呢！我想把這份甜點送給整座樂園。"],
  lime:["先找到萊姆和你喜歡的星星吧！","好清爽呀，再看看有沒有漏掉哪一項！","哇，星星和萊姆都在上面耶！像把極光做成甜點一樣。"],
  ourui:["可以先挑香草鮮奶油，再慢慢選小花。","橘子的顏色真溫柔。剩下的小裝飾可以慢慢挑。","橘子和小花都在呢。謝謝你替我做了這麼溫暖的蛋糕。"],
  blueberry:["先試試藍莓抹面吧，玫瑰可以慢慢挑。","這個顏色很漂亮呢。再看看我的玫瑰和糖珠有沒有放好。","這就是我想像的紫夢玫瑰！藍莓也放得剛剛好。"],
  apo:["我會等你的蘋果蛋糕，先把配方想好吧。","嗯，有點意思。再補上剩下的裝飾，就更合我的心意了。","比我想像中的還要精緻嘛。好吧，這次給你滿分。"],
};

const object = value => value && typeof value === "object" && !Array.isArray(value);
const number = (value,min,max) => Number.isFinite(value) && value >= min && value <= max;
const integer = (value,min,max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= min && value <= max;
const id = value => typeof value === "string" && /^[a-z\d-]{8,80}$/i.test(value);
const stamp = value => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const text = (value,max,empty=false) => typeof value === "string" && value === value.trim() && (empty || value.length > 0) && value.length <= max;
const fail = field => { throw new Error("甜點存檔或操作無效：" + field); };
const check = (condition, field) => { if (!condition) fail(field); };
const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);

export function emptyPatisserie() {
  return {version:1,tutorial:false,firstPlaced:false,active:null,free:null,last:null,journal:[],queue:[],
    lastGuest:null,completed:0,perfect:0,recentAt:null};
}

function surfacePoints(surface) {
  if (surface.polygon) return surface.polygon;
  const [x,y,rx,ry] = surface.ellipse;
  return Array.from({length:40},(_,i)=>{
    const angle = i * Math.PI / 20;
    return [x+Math.cos(angle)*rx,y+Math.sin(angle)*ry];
  });
}

function contains(points,[x,y]) {
  let inside = false;
  for (let i=0,j=points.length-1;i<points.length;j=i++) {
    const [ax,ay]=points[j], [bx,by]=points[i];
    const dx=bx-ax,dy=by-ay;
    if (Math.abs(dx*(y-ay)-dy*(x-ax))<1e-9 &&
        x>=Math.min(ax,bx)-1e-9 && x<=Math.max(ax,bx)+1e-9 &&
        y>=Math.min(ay,by)-1e-9 && y<=Math.max(ay,by)+1e-9) return true;
    if ((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
  }
  return inside;
}

function nearest(points,point) {
  if (contains(points,point)) return point;
  let closest, best=Infinity;
  for (let i=0,j=points.length-1;i<points.length;j=i++) {
    const [ax,ay]=points[j], [bx,by]=points[i];
    const dx=bx-ax,dy=by-ay;
    const t=clamp(((point[0]-ax)*dx+(point[1]-ay)*dy)/(dx*dx+dy*dy),0,1);
    const candidate=[ax+t*dx,ay+t*dy], delta=distance(candidate,point);
    if (delta<best) { best=delta; closest=candidate; }
  }
  return closest;
}

export function createPatisserie(assetsConfig, compatibility, ordersConfig, layout, characters, cards) {
  const assets = new Map(assetsConfig.assets.map(asset=>[asset.id,asset]));
  const byCategory = {};
  for (const asset of assets.values()) (byCategory[asset.category] ??= []).push(asset);
  const orders = new Map(ordersConfig.orders.map(order=>{
    const character=characters.find(entry=>entry.name===order.character_name);
    check(character,"訂單角色");
    const portrait=cards.find(card=>card.characterId===character.id && card.rarity==="R")?.image;
    return [order.order_key,{...order,character,portrait}];
  }));
  const {limits}=layout;
  const rewards=ordersConfig.rewards;
  const surfaces=Object.fromEntries(Object.entries(layout.surfaces).map(([key,zones])=>
    [key,Object.fromEntries(Object.entries(zones).map(([zone,surface])=>[zone,surfacePoints(surface)]))]));
  const shapeOf=design=>assets.get(design.base)?.shape;
  const presentation=createPatisseriePresentation(layout,shapeOf);
  const rulesFor=design=>compatibility.shapes[shapeOf(design)];
  const frostings=design=>rulesFor(design).frosting_pairs?.[design.base] ?? rulesFor(design).frosting;
  const acceptsFilling=design=>rulesFor(design).fillings_mode!=="none";
  const areas=design=>surfaces[shapeOf(design)+(design.frosting ? "_frosted":"")] ?? surfaces[shapeOf(design)];
  const displayAsset=design=>assets.get(design.frosting ?? design.base);
  const placeable=(asset,shape)=>asset && artworkCategories.has(asset.category) && !asset.display_only && asset.compatible_shapes.includes(shape);

  function design(title="我的聖誕甜點") {
    return {title,description:"",base:"round_vanilla",frosting:null,filling:null,plate:null,packaging:null,decorations:[]};
  }

  function legal(design,item) {
    const asset=assets.get(item.asset);
    return Boolean(placeable(asset,shapeOf(design)) && asset.zones.includes(item.zone) &&
      areas(design)[item.zone] && contains(areas(design)[item.zone],[item.x,item.y]));
  }

  function position(design,asset,point,zone,snap=.047) {
    if (!placeable(asset,shapeOf(design))) return null;
    const candidates=asset.zones.filter(key=>(!zone || key===zone) && areas(design)[key]).map(key=>{
      const nearestPoint=nearest(areas(design)[key],point);
      return {x:nearestPoint[0],y:nearestPoint[1],zone:key,gap:distance(point,nearestPoint)};
    }).sort((a,b)=>a.gap-b.gap);
    if (!candidates.length || candidates[0].gap>snap) return null;
    const {x,y,zone:targetZone}=candidates[0];
    return {x,y,zone:targetZone};
  }

  function autoPosition(design,asset,zone) {
    const options=areas(design);
    const desired=asset.zones.includes(zone) && options[zone] ? zone : asset.zones.find(key=>options[key]);
    if (!desired) return null;
    let best, bestScore=-Infinity;
    const middle=desired==="side" ? .72 : shapeOf(design)==="tart" ? .43 : .32;
    for (let x=.14;x<.89;x+=.09) {
      for (let y=.12;y<.89;y+=.069) {
        if (!contains(options[desired],[x,y])) continue;
        const overlapping=design.decorations.filter(item=>item.zone===desired).reduce((total,item)=>
          total+Math.max(0,.16-distance([x,y],[item.x,item.y])),0);
        const score=-overlapping*5-distance([x,y],[.5,middle]);
        if (score>bestScore) { bestScore=score; best={x,y,zone:desired}; }
      }
    }
    return best;
  }

  function add(design,assetId,point,zone,instance=crypto.randomUUID()) {
    check(design.decorations.length<limits.decorations,"這份甜點的裝飾已滿");
    const asset=assets.get(assetId);
    check(placeable(asset,shapeOf(design)),"這個裝飾不適用目前甜點");
    const target=point ? position(design,asset,point,zone) : autoPosition(design,asset,zone);
    check(target,"請放在甜點的頂面或適用的側面");
    const item={id:instance,asset:assetId,...target,scale:1,angle:0,flip:false,layer:0};
    design.decorations.push(item);
    return item;
  }

  function move(design,item,point,zone) {
    const target=position(design,assets.get(item.asset),point,zone);
    check(target,"請把接觸點留在合法區域");
    Object.assign(item,target);
  }

  function adjust(item,change) {
    const asset=assets.get(item.asset);
    if (change.scale !== undefined) item.scale=clamp(change.scale,...asset.scale_range);
    if (asset.rotate && change.angle !== undefined) item.angle=((change.angle+540)%360)-180;
    if (asset.flip && change.flip !== undefined) item.flip=change.flip;
  }

  const group=item=>item.zone==="side" ? 0 : assets.get(item.asset).category==="toppers" ? 2 : 1;
  const depth=item=>item.y + item.layer;
  const byDepth=(a,b)=>depth(a)-depth(b) || assets.get(a.asset).layer-assets.get(b.asset).layer;
  const ordered=design=>[...design.decorations].sort((a,b)=>group(a)-group(b) || byDepth(a,b));
  function reorder(design,item,direction) {
    const peers=ordered(design).filter(other=>group(other)===group(item));
    const index=peers.indexOf(item), target=index+direction;
    if (target<0 || target>=peers.length) return false;
    [peers[index],peers[target]]=[peers[target],peers[index]];
    peers.forEach((peer,i)=>{peer.layer=.2+.6*i/peers.length-peer.y;});
    return true;
  }

  function recipeChange(previous,field,value,reflow=false) {
    const next=structuredClone(previous);
    next[field]=value;
    if (next.frosting && !frostings(next).includes(next.frosting)) next.frosting=null;
    if (!acceptsFilling(next)) next.filling=null;
    if (next.plate && !assets.get(next.plate).compatible_shapes.includes(shapeOf(next))) next.plate=null;
    if (next.packaging && !assets.get(next.packaging).compatible_shapes.includes(shapeOf(next))) next.packaging=null;
    if (next.liner && !presentation.liner(next)) next.liner=null;
    if (next.presentation && !presentation.valid(next,next.presentation)) next.presentation={mode:"bare",asset:null};
    const displaced=next.decorations.filter(item=>!legal(next,item));
    next.decorations=next.decorations.filter(item=>legal(next,item));
    if (reflow) {
      for (const item of displaced) {
        const asset=assets.get(item.asset);
        if (!placeable(asset,shapeOf(next))) continue;
        const target=position(next,asset,[item.x,item.y],undefined,Infinity);
        if (target) next.decorations.push({...item,...target});
      }
    }
    return {design:next,displaced:displaced.length,lostRecipe:["frosting","filling","plate"]
      .filter(key=>key!==field && previous[key] && !next[key]).map(key=>assets.get(previous[key]).name)};
  }

  function validateDesign(value) {
    check(object(value) && text(value.title,limits.title) && text(value.description,limits.description,true),"作品名稱或介紹");
    check(assets.get(value.base)?.category==="bases" && rulesFor(value)?.bases.includes(value.base),"蛋糕基底");
    check(value.frosting===null || frostings(value).includes(value.frosting),"抹面相容性");
    check(value.filling===null || (acceptsFilling(value) && assets.get(value.filling)?.category==="fillings" &&
      assets.get(value.filling).compatible_shapes.includes(shapeOf(value))),"內餡相容性");
    for (const [field,category] of [["plate","plates"],["packaging","packaging"]]) {
      const item=assets.get(value[field]);
      check(value[field]===null || (item?.category===category && item.compatible_shapes.includes(shapeOf(value))),"裝盤或外帶");
    }
    check(value.presentation===undefined || (object(value.presentation) && presentation.valid(value,value.presentation)),"成品展示");
    check(value.liner===undefined || value.liner===null || (typeof value.liner==="string" && presentation.liner(value)===value.liner),"杯子蛋糕紙托");
    check(Array.isArray(value.decorations) && value.decorations.length<=limits.decorations,"裝飾數量");
    const instances=new Set();
    for (const item of value.decorations) {
      check(object(item) && id(item.id) && !instances.has(item.id) && legal(value,item) &&
        number(item.x,0,1) && number(item.y,0,1),"裝飾 ID、座標或區域");
      const asset=assets.get(item.asset);
      check(number(item.scale,...asset.scale_range) && number(item.angle,-180,180) && (asset.rotate || item.angle===0) &&
        typeof item.flip==="boolean" && (asset.flip || !item.flip) && number(item.layer,-1,1),"裝飾大小、角度或圖層");
      instances.add(item.id);
    }
    return value;
  }

  function score(design,order) {
    const decorations=design.decorations.filter(item=>legal(design,item));
    const flags=order.conditions.map(condition=>condition.kind==="shape" ? condition.any.includes(shapeOf(design)) :
      condition.kind==="frosting_flavor" ? condition.any.includes(assets.get(design.frosting)?.flavor) : false);
    // Match distinct instances across requirements. Reassign a multi-tag item when another item can cover its earlier match.
    const matches=new Map();
    function findMatch(conditionIndex,visited) {
      const condition=order.conditions[conditionIndex];
      for (const item of decorations) {
        if (visited.has(item.id) || !condition.asset_ids_any.includes(item.asset)) continue;
        visited.add(item.id);
        if (!matches.has(item.id) || findMatch(matches.get(item.id),visited)) {
          matches.set(item.id,conditionIndex);
          return true;
        }
      }
      return false;
    }
    order.conditions.forEach((condition,i)=>{if (condition.kind==="placed_decoration") flags[i]=findMatch(i,new Set());});
    return {flags,stars:flags.filter(Boolean).length};
  }

  function conditionText(condition) {
    if (condition.kind==="shape") return "圓形蛋糕";
    if (condition.kind==="frosting_flavor") return condition.any.map(key=>flavors[key]).join("或")+"抹面";
    return condition.tags_any.map(key=>tags[key]).join("或");
  }

  function startOrder(state,at=new Date(),random=Math.random) {
    if (state.active) return state.active;
    if (!state.queue.length) {
      state.queue=[...orders.keys()];
      for(let index=state.queue.length-1;index>0;index--) {
        const target=Math.floor(random()*(index+1));
        [state.queue[index],state.queue[target]]=[state.queue[target],state.queue[index]];
      }
      if (state.queue[0]===state.lastGuest) state.queue.push(state.queue.shift());
    }
    const guest=state.queue.shift();
    state.lastGuest=guest;
    state.active={id:crypto.randomUUID(),guest,at:at.toISOString(),accepted:false,design:design(orders.get(guest).title)};
    return state.active;
  }

  function validateResultData(record) {
    check(object(record) && id(record.id) && orders.has(record.guest) && stamp(record.at) &&
      Array.isArray(record.flags) && record.flags.length===5 && record.flags.every(flag=>typeof flag==="boolean") &&
      record.stars===record.flags.filter(Boolean).length && integer(record.coins,0,rewards.max_per_order),"訂單結算");
  }

  function validateCredit(record, ledger, dayOf) {
    check(record.game==="patisserie","獎勵來源");
    validateResultData(record);
    check(!ledger.records.has(record.id) && record.day===dayOf(new Date(record.at)),"獎勵日期或重複領取");
    const earned=ledger.days.get(record.day) ?? 0;
    check(record.coins===Math.min(record.stars*rewards.per_condition,Math.max(0,rewards.daily_shared_cap-earned)),"獎勵或每日額度");
    ledger.days.set(record.day,earned+record.coins);
    ledger.records.set(record.id,record);
    ledger.completed++;
    ledger.perfect+=Number(record.stars===5);
  }

  function creditStatus(save,day) {
    const coins=save.history.filter(record=>record.kind==="minigame" && record.day===day)
      .reduce((sum,record)=>sum+record.coins,0);
    return {coins,left:Math.max(0,rewards.daily_shared_cap-coins)};
  }

  function settle(save,instance,dayOf,at=new Date()) {
    const state=save.patisserie, order=state.active;
    check(save.arrivalGift && order?.accepted && order.id===instance &&
      !save.history.some(record=>record.kind==="minigame" && record.id===instance),"訂單已結算或已更換");
    validateDesign(order.design);
    const {flags,stars}=score(order.design,orders.get(order.guest));
    const day=dayOf(at);
    const coins=Math.min(stars*rewards.per_condition,creditStatus(save,day).left);
    const record={kind:"minigame",game:"patisserie",id:instance,guest:order.guest,at:at.toISOString(),day,flags,stars,coins};
    save.history.push(record);
    save.coins+=coins;
    state.completed++;
    state.perfect+=Number(stars===5);
    state.last={...record,design:order.design};
    state.recentAt=record.at;
    state.active=null;
    return record;
  }

  function addJournal(state,mode,value,orderRecord=null,at=new Date()) {
    check(state.journal.length<limits.journal,"手帳已滿，請先匯出或刪除一份作品");
    const original=mode==="order" ? orderRecord.id : null;
    check(!original || !state.journal.some(entry=>entry.orderId===original),"這份訂單已收進手帳");
    validateDesign(value);
    const entry={id:crypto.randomUUID(),mode,orderId:original,date:at.toISOString(),favorite:false,design:structuredClone(value)};
    state.journal.push(entry);
    state.recentAt=entry.date;
    return entry;
  }

  function validateState(state,ledger) {
    check(object(state) && state.version===layout.version && typeof state.tutorial==="boolean" &&
      typeof state.firstPlaced==="boolean" && (state.recentAt===null || stamp(state.recentAt)) &&
      Array.isArray(state.queue) && state.queue.length<orders.size && state.queue.every(key=>orders.has(key)) &&
      new Set(state.queue).size===state.queue.length && (state.lastGuest===null || orders.has(state.lastGuest)) &&
      !state.queue.includes(state.lastGuest),"甜點店設定");
    check(state.completed===ledger.completed && state.perfect===ledger.perfect,"完單次數");
    if (state.active!==null) {
      check(object(state.active) && id(state.active.id) && stamp(state.active.at) &&
        typeof state.active.accepted==="boolean" && orders.has(state.active.guest) &&
        state.active.guest===state.lastGuest && !ledger.records.has(state.active.id),"進行中訂單");
      validateDesign(state.active.design);
    }
    if (state.free!==null) validateDesign(state.free);
    if (state.last!==null) {
      validateResultData(state.last);
      check(state.last.id===[...ledger.records.keys()].at(-1),"最近訂單");
      validateDesign(state.last.design);
      check(score(state.last.design,orders.get(state.last.guest)).flags.every((flag,i)=>flag===state.last.flags[i]),"最近作品評分");
      const record=ledger.records.get(state.last.id);
      check(["guest","coins","stars","at","day","kind","game"].every(key=>state.last[key]===record[key]) &&
        state.last.flags.every((flag,i)=>flag===record.flags[i]),"最近訂單與獎勵");
    } else check(!ledger.records.size,"最近訂單缺失");
    check(Array.isArray(state.journal) && state.journal.length<=limits.journal,"手帳容量");
    const entryIds=new Set(), savedOrders=new Set();
    for (const entry of state.journal) {
      check(object(entry) && id(entry.id) && !entryIds.has(entry.id) && stamp(entry.date) &&
        typeof entry.favorite==="boolean" && ["free","order"].includes(entry.mode),"手帳作品");
      validateDesign(entry.design);
      if (entry.mode==="order") {
        const record=ledger.records.get(entry.orderId);
        check(record && !savedOrders.has(entry.orderId) && score(entry.design,orders.get(record.guest))
          .flags.every((flag,i)=>flag===record.flags[i]),"手帳訂單連結");
        savedOrders.add(entry.orderId);
      } else check(entry.orderId===null,"自由作品的訂單連結");
      entryIds.add(entry.id);
    }
  }

  return {assets,byCategory,orders,layout,limits,rewards,presentation,shapeOf,frostings,acceptsFilling,areas,displayAsset,
    placeable,design,legal,position,add,move,adjust,ordered,reorder,recipeChange,validateDesign,score,conditionText,
    comment:(order,stars)=>responses[order][stars===5 ? 2 : stars>=3 ? 1 : 0],
    startOrder,creditStatus,settle,validateCredit,addJournal,validateState};
}
