import {el} from "./festival-art.js";
import {appearance} from "./dressup-render.js";
const pi=Math.PI/180;
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
function rotate(x,y,a){return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];}
function position(node,x,y){node.style.left=x+"px";node.style.top=y+"px";}

export function createDressStage(model,painter,{onSelect,onCommit,onError}) {
  const root=el("div","dress-stage");
  const surface=el("canvas");
  surface.setAttribute("role","img");
  surface.setAttribute("aria-label","目前角色試穿預覽");
  const buttons=el("div","dress-hit-area");
  const overlay=el("div","dress-transform");
  const frame=el("span","dress-transform-frame");
  const stem=el("span","dress-transform-stem");
  const angles=el("span","dress-angle");
  frame.setAttribute("aria-hidden","true");
  stem.setAttribute("aria-hidden","true");
  const handles=[["nw","左上縮放",-1,-1],["ne","右上縮放",1,-1],["sw","左下縮放",-1,1],["se","右下縮放",1,1],["rotate","旋轉配件",0,0]]
    .map(([name,label,sx,sy])=>{
      const control=el("button","dress-handle");
      control.type="button";control.dataset.handle=name;control.title=label;control.setAttribute("aria-label",label);control.tabIndex=-1;
      return {control,sx,sy};
    });
  overlay.append(frame,stem,...handles.map(entry=>entry.control),angles);
  root.append(surface,buttons,overlay);
  let look,selected,preview,map,layers=[],zoom=1,serial=0,gesture,usedPointer=false;
  const observer=new ResizeObserver(draw);
  observer.observe(root);

  function screen(x,y){return [map.x+x*map.scale,map.y+y*map.scale];}
  function pointer(event){
    const {left,top}=root.getBoundingClientRect();
    return [(event.clientX-left-map.x)/map.scale,(event.clientY-top-map.y)/map.scale];
  }
  function layout(){
    const next=new Map([...buttons.children].map(node=>[node.dataset.wear,node]));
    for(const layer of layers.filter(value=>value.item && value.interactive!==false)){
      const {item,x,y,w,h}=layer;
      let node=next.get(item.id);
      if(!node){
        node=el("button","dress-art-hit");
        node.type="button";node.dataset.wear=item.id;
        node.setAttribute("aria-label","選取 "+model.items.get(item.asset).name);
        buttons.append(node);
      }
      next.delete(item.id);
      position(node,...screen(x,y));
      Object.assign(node.style,{width:Math.max(25,w*map.scale)+"px",height:Math.max(25,h*map.scale)+"px",
        transform:`translate(-50%,-50%) rotate(${item.angle}deg)`,zIndex:Math.round(layer.z)});
    }
    for(const node of next.values())node.remove();
    const layer=layers.find(value=>value.item?.id===selected && value.interactive!==false);
    overlay.hidden=!layer;
    if(!layer)return;
    const angle=layer.item.angle*pi;
    const local=(x,y)=>{const [dx,dy]=rotate(x,y,angle);return screen(layer.x+dx/map.scale,layer.y+dy/map.scale);};
    const halfW=layer.w*map.scale/2,halfH=layer.h*map.scale/2;
    const reachX=Math.max(23,halfW+3),reachY=Math.max(23,halfH+3);
    position(frame,...local(0,0));
    Object.assign(frame.style,{width:halfW*2+"px",height:halfH*2+"px",transform:`translate(-50%,-50%) rotate(${angle}rad)`});
    function visiblePoint([x,y]){
      return [clamp(x,22,root.clientWidth-22),clamp(y,22,root.clientHeight-22)];
    }
    for(const {control,sx,sy} of handles.slice(0,4))
      position(control,...visiblePoint(local(sx*reachX,sy*reachY)));
    const pins=[[0,-reachY-38,0,-halfH],[reachX+38,0,halfW,0],
      [-reachX-38,0,-halfW,0],[0,reachY+38,0,halfH]];
    const [rx,ry,bx,by]=pins.find(([x,y])=>{
      const point=local(x,y);
      return point.every((value,index)=>Math.abs(value-visiblePoint(point)[index])<.5);
    })??pins[0];
    const tip=visiblePoint(local(rx,ry)),base=local(bx,by);
    const dx=tip[0]-base[0],dy=tip[1]-base[1];
    position(handles.at(-1).control,...tip);
    position(stem,(tip[0]+base[0])/2,(tip[1]+base[1])/2);
    Object.assign(stem.style,{height:Math.hypot(dx,dy)+"px",
      transform:`translate(-50%,-50%) rotate(${Math.atan2(dy,dx)+Math.PI/2}rad)`});
    angles.hidden=gesture?.action!=="rotate";
    if(!angles.hidden){position(angles,...visiblePoint([tip[0]+16,tip[1]-28]));angles.textContent=Math.round(layer.item.angle)+"°";}
  }

  function draw(){
    if(!look || !root.clientWidth || !root.clientHeight)return;
    const ticket=++serial,dpr=Math.min(window.devicePixelRatio||1,2);
    const w=root.clientWidth,h=root.clientHeight;
    const view=preview??look;
    layers=appearance(model,view);
    map=gesture?.map??painter.layout(w,h,zoom,layers);
    layout();
    Promise.all([painter.layersFor(view),painter.load(model.background)]).then(([images,bg])=>{
      if(ticket!==serial)return;
      surface.width=Math.round(w*dpr);surface.height=Math.round(h*dpr);
      const ctx=surface.getContext("2d");
      ctx.scale(dpr,dpr);
      painter.cover(ctx,bg,w,h,true);
      painter.at(ctx,images,map);
      surface.dataset.ready="true";
    }).catch(()=>{if(ticket===serial)onError("角色素材載入失敗，請重新整理再試。");});
  }

  function update(value,id){look=value;selected=id;preview=null;draw();}
  function focusPart(id){selected=id;layout();}

  root.addEventListener("pointerdown",event=>{
    if(!look || gesture || event.button!==0)return;
    usedPointer=false;
    const handle=event.target.closest("[data-handle]");
    const hit=event.target.closest("[data-wear]");
    const id=handle?selected:hit?.dataset.wear;
    if(!id)return;
    const layer=layers.find(entry=>entry.item?.id===id && entry.interactive!==false);
    if(!layer)return;
    usedPointer=true;
    event.preventDefault();
    onSelect(id);
    selected=id;
    const asset=model.items.get(layer.item.asset),action=handle?.dataset.handle??"move";
    const [x,y]=pointer(event),item={...layer.item};
    const a=item.angle*pi;
    const corner=handles.find(entry=>entry.control===handle);
    let anchor,diagonal;
    if(corner && action!=="rotate"){
      const {sx,sy}=corner;
      const [ox,oy]=rotate(-sx*layer.w/2,-sy*layer.h/2,a);
      anchor=[item.x+ox,item.y+oy];
      diagonal=rotate(sx*(Math.max(23/map.scale,layer.w/2)+layer.w/2),
        sy*(Math.max(23/map.scale,layer.h/2)+layer.h/2),a);
    }
    gesture={id,item,asset,action,x,y,anchor,diagonal,pid:event.pointerId,map,
      heading:Math.atan2(y-item.y,x-item.x),turn:0};
    root.setPointerCapture(event.pointerId);
    draw();
  });

  function move(event){
    if(gesture?.pid!==event.pointerId)return;
    const {item,asset,action,anchor,diagonal,x,y}=gesture;
    const [px,py]=pointer(event);
    const dx=px-x,dy=py-y;
    const next={...item};
    if(action==="move"){
      next.x+=dx;next.y+=dy;
    }else if(action==="rotate"){
      if(Math.hypot(px-item.x,py-item.y)<7)return;
      const angle=Math.atan2(py-item.y,px-item.x),step=angle-gesture.heading;
      gesture.turn+=Math.atan2(Math.sin(step),Math.cos(step));gesture.heading=angle;
      next.angle=((item.angle+gesture.turn/pi)%360+540)%360-180;
    }else{
      const [a,b]=diagonal;
      const ratio=1+(dx*a+dy*b)/(a*a+b*b);
      next.scale=clamp(item.scale*ratio,...asset.scale);
      next.x=anchor[0]+(item.x-anchor[0])*next.scale/item.scale;
      next.y=anchor[1]+(item.y-anchor[1])*next.scale/item.scale;
    }
    const [left,right,top,bottom]=model.moveBounds(look,asset);
    [next.x,next.y]=[clamp(next.x,left,right),clamp(next.y,top,bottom)];
    if(JSON.stringify(next)===JSON.stringify(item)){
      if(gesture.next){gesture.next=null;preview=null;draw();}
      return;
    }
    gesture.next=next;
    preview={...look,pieces:look.pieces.map(row=>row.id===next.id?next:row)};
    draw();
  }
  root.addEventListener("pointermove",move);
  function end(event,commit){
    if(gesture?.pid!==event.pointerId)return;
    const {next,item}=gesture;
    gesture=null;
    preview=null;
    if(next&&commit)onCommit(next,item);
    draw();
  }
  root.addEventListener("pointerup",event=>end(event,true));
  root.addEventListener("pointercancel",event=>end(event,false));
  root.addEventListener("lostpointercapture",event=>end(event,false));
  root.addEventListener("click",event=>{
    if(usedPointer && event.detail){usedPointer=false;return;}
    if(!event.target.closest("[data-wear],[data-handle]"))onSelect(null);
    else if(event.detail===0 && event.target.dataset.wear) onSelect(event.target.dataset.wear);
  });
  function setZoom(value){
    zoom=clamp(Math.round(value*100)/100,.72,1.28);
    draw();
    return zoom;
  }
  return {root,update,focusPart,zoomBy(delta){return setZoom(zoom+delta);},resetZoom(){return setZoom(1);},destroy(){serial++;observer.disconnect();}};
}

