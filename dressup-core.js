import {fixed,flexible,hairSlots,slots,validateManifest} from "./dressup-manifest.js";
export {hairSlots,slots as options};

const bodiesList=["female","male"];
const face=["eyes","brows","nose","mouth"];
const sections={face:[...face,"blush","makeup"],hair:hairSlots,clothes:["top","bottom","dress","outer","socks","shoes"],
  accessories:flexible.filter(slot=>slot!=="makeup")};
const oldFixed=["eyes","brows","nose","mouth","front","rear","extra","top","bottom","dress","outer","socks","shoes"];
const oldHair=["front","rear","extra"];

export const skinColors={白皙:"#ffe8e4",自然:"#f0c8b5",暖膚:"#d99f7f",小麥:"#bb805d",深膚:"#815238"};
export const palette=["#f2d29e","#d996a8","#ab5670","#743640","#434452","#9192b6","#7676a7","#627a58","#a3c67b","#8e624c","#c79c50","#566f62"];
const baseHair=()=>({color:"#b29580",tail:"#d996a8",gradient:false,start:22,end:78,inner:"#d49aab",innerOn:false,strand:"#e7cea7",strandOn:false});
const freshGeometry=()=>Object.fromEntries([...face.map(slot=>[slot,{size:1,y:0}]),["gap",0]]);
const cleanName=name=>typeof name==="string"&&name.length>=1&&name.length<=24&&name===name.trim();
const validId=id=>typeof id==="string"&&/^[a-z0-9_-]{1,80}$/i.test(id);
const inRange=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
export const hex=value=>typeof value==="string"&&/^#[\da-f]{6}$/i.test(value);
const object=value=>value&&typeof value==="object"&&!Array.isArray(value);
const check=(value,field)=>{if(!value)throw Error("換裝存檔欄位無效："+field);};
const pair=(key,f)=>Object.fromEntries(key.map(id=>[id,f(id)]));

function starter(body){
  return {body,skin:skinColors.自然,slots:pair(fixed,()=>null),
    hairs:{sync:true,...pair(["all",...hairSlots],baseHair)},
    eyes:{sync:true,right:"#94685c",left:"#94685c"},brow:{follow:true,color:"#806657"},geometry:freshGeometry(),pieces:[]};
}
export function newWardrobe(){
  return {version:2,current:"female",drafts:pair(bodiesList,starter),characters:[],outfits:[],avatar:null,archive:null};
}

function upgrade(state){
  if(state.version!==1)return state;
  return {...newWardrobe(),current:state.current,archive:structuredClone(state)};
}

function validateLook(look,body,frame,legacy=false){
  check(object(look)&&look.body===body&&object(look.slots)&&(legacy?oldFixed:fixed).every(slot=>look.slots[slot]===null||validId(look.slots[slot]))&&hex(look.skin),"本體、穿搭或膚色");
  check(object(look.hairs)&&typeof look.hairs.sync==="boolean"&&["all",...(legacy?oldHair:hairSlots)].every(slot=>{
    const dye=look.hairs[slot];
    return object(dye)&&["color","tail","inner","strand"].every(key=>hex(dye[key]))&&
      ["gradient","innerOn","strandOn"].every(key=>typeof dye[key]==="boolean")&&inRange(dye.start,0,100)&&inRange(dye.end,dye.start,100);
  }),"髮色");
  check(object(look.eyes)&&typeof look.eyes.sync==="boolean"&&hex(look.eyes.right)&&hex(look.eyes.left)&&
    object(look.brow)&&typeof look.brow.follow==="boolean"&&hex(look.brow.color),"眼睛或眉色");
  check(object(look.geometry)&&face.every(key=>object(look.geometry[key])&&
    inRange(look.geometry[key].size,.82,1.17)&&inRange(look.geometry[key].y,-15,15))&&inRange(look.geometry.gap,-13,13),"五官位置");
  const [w,h]=frame;
  check(Array.isArray(look.pieces)&&look.pieces.length<=18&&look.pieces.every(part=>object(part)&&validId(part.id)&&validId(part.asset)&&
    (legacy?inRange(part.x,22,618)&&inRange(part.y,24,840):inRange(part.x,0,w)&&inRange(part.y,0,h))&&
    inRange(part.scale,.45,1.8)&&inRange(part.angle,-180,180)&&inRange(part.opacity,.12,1)&&
    Number.isInteger(part.layer)&&inRange(part.layer,-4,4)&&typeof part.flip==="boolean"&&typeof part.hidden==="boolean")&&
    new Set(look.pieces.map(part=>part.id)).size===look.pieces.length,"配件變形");
}

export function createWardrobe(data,characters=[]){
  const {background,bodies}=validateManifest(data);
  const items=new Map(data.items.filter(asset=>asset.status==="approved").map(asset=>[asset.id,{
    ...asset,models:Object.keys(asset.fits),tags:asset.tags??[],thumb:asset.thumb??Object.values(asset.fits)[0].parts.at(-1).path,
    scale:flexible.includes(asset.slot)?[.45,1.8]:null,
  }]));
  const presets=data.presets.map(preset=>({...preset,name:preset.name??characters.find(person=>person.id===preset.id)?.name??preset.id}));
  const known=(id,slot,body)=>{
    const asset=items.get(id);
    return asset?.slot===slot&&asset.fits[body]?asset:null;
  };
  function active(look){
    const chosen=new Map(fixed.map(slot=>[slot,known(look.slots[slot],slot,look.body)]).filter(([,asset])=>asset));
    if(chosen.has("dress")){chosen.delete("top");chosen.delete("bottom");}
    // Evaluate the set before applying exclusions so resolution does not depend on assignment order.
    const context=new Set([...chosen].flatMap(([slot,asset])=>[slot,asset.id,...asset.tags]));
    for(const [slot,asset] of chosen){
      const rules=asset.fits[look.body].compatibility;
      if((rules?.requiresAny?.length&&!rules.requiresAny.some(value=>context.has(value)))||
        rules?.excludes?.some(value=>context.has(value)))chosen.delete(slot);
    }
    return chosen;
  }
  const resolved=(look,slot)=>active(look).get(slot)??null;
  const loss=look=>[...fixed.filter(slot=>look.slots[slot]&&!known(look.slots[slot],slot,look.body)).map(slot=>look.slots[slot]),
    ...look.pieces.filter(piece=>!items.get(piece.asset)?.fits[look.body]).map(piece=>piece.asset)];
  const hasMaterials=look=>[...items.values()].some(asset=>asset.fits[look.body]);
  function moveBounds(look,asset){
    const base=bodies[look.body];
    if(asset.slot==="makeup"){
      const [left,top,width,height]=base.ranges.face;
      return [left,left+width,top,top+height];
    }
    return [0,base.canvas[0],0,base.canvas[1]];
  }
  const pivot=(look,asset)=>asset.fits[look.body].pivot??bodies[look.body].anchors[asset.fits[look.body].anchor];
  function piece(look,id,instance=crypto.randomUUID()){
    const asset=items.get(id);
    if(!asset?.fits[look.body]||!asset.scale)throw Error("這個配件不適用目前本體。");
    if(look.pieces.length>=18)throw Error("此角色最多可放 18 件配件與臉部裝飾。");
    const [x,y]=pivot(look,asset);
    const next={id:instance,asset:id,x,y,scale:1,angle:0,flip:false,opacity:1,layer:0,hidden:false};
    look.pieces.push(next);
    return next;
  }
  function applyPreset(preset){
    const look=starter(preset.body);
    for(const slot of fixed)if(known(preset.slots?.[slot],slot,look.body))look.slots[slot]=preset.slots[slot];
    Object.assign(look.hairs.all,preset.dye);
    Object.assign(look.eyes,preset.eyes);
    if(preset.skin)look.skin=preset.skin;
    for(const spec of preset.pieces??[])if(items.get(spec.asset)?.fits[look.body])Object.assign(piece(look,spec.asset),spec);
    return look;
  }
  function dressRandom(body,random=Math.random){
    const look=starter(body);
    for(const slot of fixed){
      const choices=[...items.values()].filter(asset=>asset.slot===slot&&asset.fits[body]);
      if(choices.length)look.slots[slot]=choices[Math.floor(random()*choices.length)].id;
    }
    const selected=active(look);
    for(const slot of fixed)if(!selected.has(slot))look.slots[slot]=null;
    if(hasMaterials(look)){
      look.hairs.all.color=palette[Math.floor(random()*palette.length)];
      look.eyes.right=look.eyes.left=palette[Math.floor(random()*palette.length)];
    }
    return look;
  }
  function saveNamed(list,name,look,id=crypto.randomUUID()){
    const title=name.trim();
    if(!cleanName(title))throw Error("請使用 1 至 24 個字命名。");
    if(list.length>=24)throw Error("收藏已滿，最多可保存 24 份。");
    const record={id,name:title,look:structuredClone(look)};
    list.push(record);
    return record;
  }
  function validateState(state,legacy){
    check(object(state)&&state.version===(legacy?1:2)&&bodiesList.includes(state.current)&&object(state.drafts),"換裝版本");
    const validLook=(look,body)=>validateLook(look,body,bodies[body].canvas,legacy);
    for(const id of bodiesList)validLook(state.drafts[id],id);
    for(const list of [state.characters,state.outfits]){
      check(Array.isArray(list)&&list.length<=24&&list.every(record=>object(record)&&validId(record.id)&&
        cleanName(record.name)&&bodiesList.includes(record.look?.body))&&new Set(list.map(record=>record.id)).size===list.length,"角色或穿搭收藏");
      for(const record of list)validLook(record.look,record.look.body);
    }
    check(state.avatar===null||state.characters.some(item=>item.id===state.avatar),"玩家分身");
  }
  function validate(state){
    if(state?.version===1)return validateState(state,true);
    validateState(state,false);
    if(state.archive!==null)validateState(state.archive,true);
  }
  return {background,bodies,items,presets,sections,starter,upgrade,active,resolved,loss,hasMaterials,moveBounds,pivot,piece,applyPreset,dressRandom,saveNamed,validate};
}

