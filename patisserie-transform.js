import {el} from "./festival-art.js";
import {alphaBounds} from "./patisserie-alpha-bounds.js";

const corners=[
  ["nw","左上",-1,-1],["ne","右上",1,-1],
  ["sw","左下",-1,1],["se","右下",1,1],
];
const radians=Math.PI/180;
const add=(a,b)=>[a[0]+b[0],a[1]+b[1]];
const subtract=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const multiply=(v,k)=>[v[0]*k,v[1]*k];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
function rotate([x,y],angle) {
  const c=Math.cos(angle),s=Math.sin(angle);
  return [x*c-y*s,x*s+y*c];
}
function place(node,[x,y]) {
  node.style.left=x+"px";
  node.style.top=y+"px";
}

export function measureDecoration(sprite,scale,offset) {
  const {asset,item,w,h,anchor:[ax,ay]}=sprite;
  const [left,top,right,bottom]=alphaBounds[asset.id]??[0,0,1,1];
  const width=w*scale[0],height=h*scale[1];
  const angle=item.angle*radians;
  const contact=add(offset,[(sprite.x+w*ax)*scale[0],(sprite.y+h*ay)*scale[1]]);
  const center=add(contact,rotate([
    ((left+right)/2-ax)*width*(item.flip?-1:1),
    ((top+bottom)/2-ay)*height,
  ],angle));
  return {contact,center,angle,half:[(right-left)*width/2,(bottom-top)*height/2]};
}

export function createDecorationTransform(viewport,model,{coords,current,busy,preview,commit,status}) {
  const overlay=el("div","pastry-transform");
  const outline=el("span","pastry-transform-frame");
  const stem=el("span","pastry-transform-stem");
  const angleText=el("output","pastry-transform-angle");
  outline.setAttribute("aria-hidden","true");
  stem.setAttribute("aria-hidden","true");
  const cornerButtons=corners.map(([id,label,sx,sy])=>({sx,sy,node:handle(id,label+"縮放")}));
  const rotation=handle("rotate","拖曳旋轉");
  overlay.hidden=true;
  angleText.hidden=true;
  overlay.append(outline,stem,...cornerButtons.map(corner=>corner.node),rotation,angleText);
  viewport.append(overlay);

  let context,drag;
  function handle(id,label) {
    const node=el("button","pastry-transform-handle");
    node.type="button";
    node.dataset.handle=id;
    node.setAttribute("aria-label",label);
    node.title=label;
    // The fine adjustment section provides the equivalent keyboard controls.
    node.tabIndex=-1;
    return node;
  }

  function draw(sprite,frame,scale,offset) {
    const visible=sprite && scale.every(n=>n>0);
    overlay.hidden=!visible;
    if(!visible) {context=null;return;}
    const box=measureDecoration(sprite,scale,offset);
    const {center,angle,half}=box;
    // Keep touch targets separated without inflating the measured art outline.
    const reach=half.map(value=>Math.max(23,value+3));
    const cardinal=(x,y)=>add(center,rotate([x,y],angle));
    context={sprite,frame,scale,offset,box,reach};
    place(outline,center);
    Object.assign(outline.style,{width:half[0]*2+"px",height:half[1]*2+"px",
      transform:`translate(-50%,-50%) rotate(${angle}rad)`});
    for(const {node,sx,sy} of cornerButtons) {
      place(node,cardinal(sx*reach[0],sy*reach[1]));
      const cursor=(Math.round(angle/(Math.PI/4))+(sx===sy?0:2)+8)%4;
      node.style.cursor=["nwse-resize","ns-resize","nesw-resize","ew-resize"][cursor];
    }
    rotation.hidden=stem.hidden=!sprite.asset.rotate;
    if(sprite.asset.rotate) {
      const arm=reach[1]+38;
      const pin=cardinal(0,-arm);
      place(rotation,pin);
      place(stem,cardinal(0,-(half[1]+arm)/2));
      Object.assign(stem.style,{height:arm-half[1]+"px",transform:`translate(-50%,-50%) rotate(${angle}rad)`});
      place(angleText,add(pin,[25,-22]));
    }
    angleText.hidden=drag?.node!==rotation;
    if(!angleText.hidden) angleText.textContent=Math.round(sprite.item.angle)+"°";
  }

  function activate(event,node,corner) {
    event.stopPropagation();
    if(event.button!==0 || drag || busy() || !context) return;
    event.preventDefault();
    const {sprite,box,reach}=context;
    const start=coords(event);
    drag={...context,node,pointer:event.pointerId,pointerType:event.pointerType,revision:current(),start,point:start,item:sprite.item,
      parameter:corner?1:0,rotation:0,heading:Math.atan2(start[1]-box.center[1],start[0]-box.center[0])};
    if(corner) {
      const {sx,sy}=corner;
      drag.pivot=add(box.center,rotate([-sx*box.half[0],-sy*box.half[1]],box.angle));
      drag.diagonal=rotate([sx*(reach[0]+box.half[0]),sy*(reach[1]+box.half[1])],box.angle);
    } else drag.pivot=box.center;
    node.setPointerCapture(event.pointerId);
  }

  function sample(event) {
    if(!drag || event.pointerId!==drag.pointer) return;
    event.stopPropagation();
    const {item,frame,scale,offset,box,pivot,diagonal,revision}=drag;
    if(revision!==current()) {finish(event,false);return;}
    const now=coords(event);
    drag.point=now;
    let requested;
    if(diagonal) {
      const [min,max]=drag.sprite.asset.scale_range;
      const ratio=1+dot(subtract(now,drag.start),diagonal)/dot(diagonal,diagonal);
      requested=Math.min(max/item.scale,Math.max(min/item.scale,ratio));
    } else {
      const delta=subtract(now,pivot);
      // Avoid sudden angle changes when the pointer passes over the axis.
      if(Math.hypot(...delta)<8) return;
      const heading=Math.atan2(delta[1],delta[0]);
      const turn=heading-drag.heading;
      drag.rotation+=Math.atan2(Math.sin(turn),Math.cos(turn));
      drag.heading=heading;
      requested=drag.rotation;
    }
    const relative=subtract(box.contact,pivot);
    const evaluate=parameter=>{
      const point=add(pivot,diagonal?multiply(relative,parameter):rotate(relative,parameter));
      const [x,y]=subtract(point,offset).map((n,i)=>n/scale[i]);
      const candidate={...item,x:(x-frame.body.x)/frame.body.w,y:(y-frame.body.y)/frame.body.h};
      model.adjust(candidate,diagonal?{scale:item.scale*parameter}:{angle:item.angle+parameter/radians});
      return candidate;
    };
    const allowed=item=>model.legal(revision,item);
    let candidate=evaluate(requested);
    const blocked=!allowed(candidate);
    if(blocked) {
      // Stop at the legal contact boundary without moving the fixed pivot.
      let valid=drag.parameter,invalid=requested;
      for(let i=0;i<14;i++) {
        const midpoint=(valid+invalid)/2;
        if(allowed(evaluate(midpoint))) valid=midpoint;
        else invalid=midpoint;
      }
      requested=valid;
      candidate=evaluate(valid);
    }
    drag.parameter=requested;
    drag.blocked=blocked;
    drag.result=(Math.abs(requested-(diagonal?1:0))>1e-7) ? candidate:null;
    viewport.classList.toggle("is-invalid",blocked);
    preview(drag.result);
  }

  function closeDrag(apply) {
    const {node,pointer,revision,result,blocked}=drag;
    drag=null;
    angleText.hidden=true;
    if(node.hasPointerCapture(pointer)) node.releasePointerCapture(pointer);
    viewport.classList.remove("is-invalid");
    if(apply && result) {
      void commit(result,revision,blocked).then(applied=>{if(!applied) preview(null);});
    } else {
      preview(null);
      if(apply && blocked) status("裝飾的接觸點須留在甜點的可擺放範圍內。");
    }
  }
  function finish(event,apply) {
    if(!drag || event.pointerId!==drag.pointer) return;
    event.stopPropagation();
    closeDrag(apply);
  }
  for(const {node,...corner} of [...cornerButtons,{node:rotation}]) {
    node.addEventListener("pointerdown",event=>activate(event,node,node===rotation?null:corner));
    node.addEventListener("pointermove",sample);
    node.addEventListener("pointerup",event=>{
      sample(event);
      finish(event,true);
    });
    node.addEventListener("pointercancel",event=>finish(event,false));
    node.addEventListener("lostpointercapture",event=>finish(event,false));
    node.addEventListener("click",event=>event.stopPropagation());
  }
  return {
    draw,active:()=>Boolean(drag),
    takeTouch() {
      if(drag?.pointerType!=="touch") return null;
      const first=[drag.pointer,drag.point];
      closeDrag(false);
      return first;
    },
  };
}

