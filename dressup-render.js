import {hairSlots,skinColors} from "./dressup-core.js";
import {layers as order,orderOf} from "./dressup-manifest.js";

const rad=Math.PI/180;
const clamp=(value,min=0,max=1)=>Math.min(max,Math.max(min,value));
const mix=(a,b,k)=>a.map((value,i)=>value+(b[i]-value)*k);
const rgb=hex=>[1,3,5].map(start=>Number.parseInt(hex.slice(start,start+2),16));
const center=([x,y,w,h])=>[x+w/2,y+h/2,w,h];
const rotate=(x,y,a)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];
const rug={x:.5,y:.932};
const groundLayers=new Set(["shoes_back","shoes_front","bottom","dress"]);

export function appearance(model,look){
  const body=model.bodies[look.body],selected=model.active(look);
  const skin=look.skin===skinColors.自然?null:{kind:"skin",color:look.skin};
  const [x,y,w,h]=center(body.part.rect);
  const erasers=[];
  const base={part:body.part,x,y,w,h,z:order.body_base,tint:skin,canvas:body.canvas,erasers};
  const result=[base];
  function tintFor(slot,dye){
    if(!dye)return null;
    if(dye.kind==="hair"){
      const color=look.hairs[look.hairs.sync?"all":hairSlots.includes(slot)?slot:"front"];
      const [,top,,height]=body.ranges.hair;
      return {kind:"hair",...color,axis:[body.anchors.headTop[1],top+height]};
    }
    if(dye.kind==="ink")return {kind:"ink",color:look.brow.follow?look.hairs[look.hairs.sync?"all":"front"].color:look.brow.color};
    return {kind:"iris",color:dye.eye==="right"||look.eyes.sync?look.eyes.right:look.eyes.left};
  }
  function add(asset,item=null){
    const fit=asset.fits[look.body],slot=asset.slot;
    const pivot=model.pivot(look,asset),gap=look.geometry.gap;
    const adjust=look.geometry[slot];
    const scale=item?.scale??adjust?.size??1;
    const turn=item?.angle??0;
    const px=item?.x??pivot[0],py=item?.y??pivot[1];
    const sign=item?.flip?-1:1;
    for(const raw of fit.parts){
      const part={...raw,mask:raw.dye?.mask};
      const [cx,cy,width,height]=center(raw.rect);
      const separation=slot==="eyes"?(Math.sign(cx-body.anchors.nose[0])*gap*2):0;
      const [dx,dy]=rotate((cx-pivot[0])*scale*sign,(cy-pivot[1])*scale,turn*rad);
      result.push({part,x:px+dx+separation,y:py+dy+(adjust?.y??0)*2,w:width*scale,h:height*scale,
        z:orderOf(raw)+(item?.layer??0),tint:tintFor(slot,raw.dye),angle:turn,item,interactive:false});
    }
    if(fit.bodyMask){
      erasers.push({...fit.bodyMask,regions:fit.bodyMask.within.map(key=>body.ranges[key])});
    }
    if(item){
      const [left,top,width,height]=fit.bounds;
      const halfW=Math.max(Math.abs(left-pivot[0]),Math.abs(left+width-pivot[0]))*scale;
      const halfH=Math.max(Math.abs(top-pivot[1]),Math.abs(top+height-pivot[1]))*scale;
      result.push({item,hitOnly:true,x:px,y:py,w:halfW*2,h:halfH*2,z:Math.max(...fit.parts.map(orderOf))+item.layer});
    }
  }
  for(const asset of selected.values())add(asset);
  for(const item of look.pieces){
    const asset=model.items.get(item.asset);
    if(asset?.fits[look.body]&&!item.hidden)add(asset,item);
  }
  return result.sort((a,b)=>a.z-b.z);
}

export function visibleBounds(layers){
  const bounds={left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity};
  for(const layer of layers){
    if(layer.hitOnly)continue;
    const [left,top,width,height]=layer.part.rect;
    const pixels=layer.part.visibleBounds??layer.part.rect;
    const angle=(layer.item?.angle??layer.angle??0)*rad;
    const [sx,sy]=[layer.w/width,layer.h/height];
    const [cx,cy]=center(pixels);
    const [dx,dy]=rotate((cx-left-width/2)*sx*(layer.item?.flip?-1:1),(cy-top-height/2)*sy,angle);
    const halfW=pixels[2]*sx/2,halfH=pixels[3]*sy/2;
    const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
    const bx=halfW*c+halfH*s,by=halfW*s+halfH*c;
    bounds.left=Math.min(bounds.left,Math.floor(layer.x+dx-bx));
    bounds.top=Math.min(bounds.top,Math.floor(layer.y+dy-by));
    bounds.right=Math.max(bounds.right,Math.ceil(layer.x+dx+bx));
    bounds.bottom=Math.max(bounds.bottom,Math.ceil(layer.y+dy+by));
  }
  return bounds;
}

export function createDressRenderer(model,{resolveImage=path=>"./"+path}={}){
  const sources=new Map(),tints=new Map();
  const canvas=(w,h)=>Object.assign(document.createElement("canvas"),{width:w,height:h});
  function remember(cache,key,value,max){
    cache.set(key,value);
    while(cache.size>max)cache.delete(cache.keys().next().value);
    return value;
  }
  function load(path){
    const url=resolveImage(path);
    if(sources.has(url))return sources.get(url);
    const img=new Image();
    img.src=url;
    return remember(sources,url,img.decode().then(()=>img).catch(error=>{sources.delete(url);throw error;}),96);
  }
  function checkSize(image,part){
    if(image.naturalWidth!==part.rect[2]||image.naturalHeight!==part.rect[3])
      throw Error("素材尺寸與 manifest 不符。");
  }
  async function painted({part,tint}){
    const img=await load(part.path);
    checkSize(img,part);
    if(!part.mask||!tint)return img;
    const key=[resolveImage(part.path),resolveImage(part.mask),part.rect.join(","),JSON.stringify(tint)].join("|");
    if(tints.has(key))return tints.get(key);
    const create=async()=>{
      const mask=await load(part.mask);
      checkSize(mask,part);
      const w=img.naturalWidth,h=img.naturalHeight;
      const work=canvas(w,h),ctx=work.getContext("2d",{willReadFrequently:true});
      ctx.drawImage(mask,0,0);
      const tones=ctx.getImageData(0,0,w,h).data;
      ctx.clearRect(0,0,w,h);ctx.drawImage(img,0,0);
      const original=ctx.getImageData(0,0,w,h),data=original.data;
      const root=rgb(tint.color),tail=tint.tail?rgb(tint.tail):root;
      const inner=tint.inner?rgb(tint.inner):root,strand=tint.strand?rgb(tint.strand):root;
      for(let y=0;y<h;y++){
        const position=tint.axis?100*(y+part.rect[1]-tint.axis[0])/Math.max(1,tint.axis[1]-tint.axis[0]):y/h*100;
        const f=tint.gradient?clamp((position-tint.start)/Math.max(1,tint.end-tint.start)):0;
        const row=f?mix(root,tail,f*f*(3-2*f)):root;
        for(let x=0;x<w;x++){
          const i=(y*w+x)*4;
          if(!data[i+3]||!tones[i+3])continue;
          const lum=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
          const a=tones[i]/255,b=tones[i+1]/255;
          let strength=a,color=row;
          if(tint.kind==="hair"){
            strength=.88;
            if(tint.innerOn)color=mix(color,inner,a*.93);
            if(tint.strandOn)color=mix(color,strand,b*.95);
          }
          const shade=tint.kind==="skin"?(lum-218)*.87:tint.kind==="iris"?(lum-132)*.93:
            tint.kind==="ink"?(lum-115)*.76:(lum-164)*1.13;
          for(let j=0;j<3;j++){
            const target=clamp(color[j]+shade,0,255);
            data[i+j]=Math.round(data[i+j]+(target-data[i+j])*strength*tones[i+3]/255);
          }
        }
      }
      ctx.putImageData(original,0,0);
      return work;
    };
    return remember(tints,key,create().catch(error=>{tints.delete(key);throw error;}),img.naturalWidth>1000?8:22);
  }
  async function eraseBody(layer,image){
    if(!layer.erasers?.length)return image;
    const work=canvas(layer.w,layer.h),ctx=work.getContext("2d");
    ctx.drawImage(image,0,0);
    for(const mask of layer.erasers){
      const bitmap=await load(mask.path);checkSize(bitmap,mask);
      ctx.save();ctx.beginPath();
      for(const region of mask.regions)ctx.rect(...region);
      ctx.clip();ctx.globalCompositeOperation="destination-out";
      ctx.drawImage(bitmap,mask.rect[0],mask.rect[1]);
      ctx.restore();
    }
    return work;
  }
  async function layersFor(look){
    return Promise.all(appearance(model,look).filter(layer=>!layer.hitOnly).map(async layer=>({
      ...layer,image:await eraseBody(layer,await painted(layer)),
    })));
  }
  function at(context,layers,map){
    context.save();context.translate(map.x,map.y);context.scale(map.scale,map.scale);
    for(const {image,item,x,y,w,h,angle} of layers){
      context.save();context.translate(x,y);context.rotate((angle??0)*rad);
      if(item){context.scale(item.flip?-1:1,1);context.globalAlpha=item.opacity;}
      context.drawImage(image,-w/2,-h/2,w,h);context.restore();
    }
    context.restore();
  }
  function cover(context,img,w,h,alignRug=false){
    const ratio=Math.max(w/img.naturalWidth,h/img.naturalHeight);
    const width=img.naturalWidth*ratio,height=img.naturalHeight*ratio;
    const origin=alignRug?rug:{x:.5,y:.5};
    context.drawImage(img,(w-width)*origin.x,(h-height)*origin.y,width,height);
  }
  function layout(w,h,zoom=1,layers){
    const box=visibleBounds(layers);
    const bodyLayer=layers.find(layer=>layer.canvas);
    const body=visibleBounds([bodyLayer]);
    const ground=visibleBounds(layers.filter(layer=>layer===bodyLayer||groundLayers.has(layer.part?.layer))).bottom;
    const axis=(body.left+body.right)/2;
    const floor=h*rug.y;
    const side=Math.max(axis-box.left,box.right-axis);
    // Fit the whole outfit around one ground point; zoom may use the reserved headroom.
    const scale=Math.min((floor-h*.18)/(ground-body.top)*zoom,
      (floor-h*.045)/(ground-box.top),w*.38/side,
      box.bottom>ground?(h*.95-floor)/(box.bottom-ground):Infinity);
    return {scale,x:w*rug.x-axis*scale,y:floor-ground*scale};
  }
  async function picture(look,background){
    const layers=await layersFor(look);
    if(!background){
      const box=visibleBounds(layers),bw=box.right-box.left,bh=box.bottom-box.top;
      const [nativeWidth,nativeHeight]=model.bodies[look.body].canvas;
      const side=Math.max(24,Math.ceil(bw*.14));
      const left=Math.min(0,box.left-side),right=Math.max(nativeWidth,box.right+side);
      const top=Math.min(0,box.top-Math.max(24,Math.ceil(bh*.20)));
      const bottom=Math.max(nativeHeight,box.bottom+Math.max(24,Math.ceil(bh*.085)));
      const surface=canvas(right-left,bottom-top);
      at(surface.getContext("2d"),layers,{scale:1,x:-left,y:-top});
      return surface;
    }
    const image=await load(background),surface=canvas(1280,960);
    const {width:w,height:h}=surface,ctx=surface.getContext("2d");
    cover(ctx,image,w,h,background===model.background);at(ctx,layers,layout(w,h,1,layers));
    return surface;
  }
  async function profile(container,look){
    const face=canvas(108,108),head=model.bodies[look.body].ranges.head;
    const scale=87/Math.max(head[2],head[3]),[x,y]=center(head);
    face.setAttribute("aria-label","已選遊客分身的臉部預覽");face.setAttribute("role","img");
    container.prepend(face);
    at(face.getContext("2d"),await layersFor(look),{scale,x:54-x*scale,y:54-y*scale});
  }

  return {layout,layersFor,at,load,cover,picture,profile};
}

