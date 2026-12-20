import { art, el } from "./festival-art.js";
import {createDecorationTransform,measureDecoration} from "./patisserie-transform.js";

const svg=tag=>document.createElementNS("http://www.w3.org/2000/svg",tag);
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

import {composePatisserie} from "./patisserie-composition.js";
export {composePatisserie} from "./patisserie-composition.js";

export function createPatisserieBoard(model,{select,change,nudge,status,commit,busy},variant="workbench") {
  const viewport=el("div","pastry-viewport");
  viewport.setAttribute("role","region");
  viewport.setAttribute("aria-label","甜點組裝畫布");
  const plane=el("div","pastry-plane");
  const picture=art(model.assets.get("workbench").path,"pastry-backdrop","洛可可甜點工作檯");
  picture.draggable=false;
  const pieces=el("div","pastry-pieces");
  const guides=svg("svg");
  guides.setAttribute("class","pastry-zone-guide");
  guides.setAttribute("viewBox","0 0 1000 1000");
  guides.setAttribute("preserveAspectRatio","none");
  guides.setAttribute("aria-hidden","true");
  plane.append(picture,pieces);
  viewport.append(plane);
  const pointers=new Map();
  let design, composed, rendered, selected, editing=false, hint=null;
  let zoom=1,offset=[0,0],size=[0,0],gesture,dragged=false;
  const controller=new AbortController();
  const {signal}=controller;
  const handles=commit && createDecorationTransform(viewport,model,{
    coords,current:()=>design,busy:()=>pointers.size>0 || busy(),commit,status,
    preview:item=>paint(item ? {...design,decorations:design.decorations.map(entry=>entry.id===item.id?item:entry)} : design),
  });

  function drawSelection() {
    if(!handles || !rendered) return;
    const sprite=editing && selected && rendered.sprites.find(layer=>layer.item?.id===selected);
    handles.draw(sprite,rendered,size.map(value=>value*zoom),offset);
  }

  function transform() {
    const next=[viewport.clientWidth,viewport.clientHeight];
    offset=offset.map((coordinate,i)=>{
      const adjusted=size[i] && size[i]!==next[i] ? coordinate*next[i]/size[i] : coordinate;
      return Math.min(0,Math.max(next[i]*(1-zoom),adjusted));
    });
    size=next;
    plane.style.transform=`translate(${offset[0]}px,${offset[1]}px) scale(${zoom})`;
    drawSelection();
  }
  const resize=new ResizeObserver(transform);
  resize.observe(viewport);

  function coords(event) {
    const box=viewport.getBoundingClientRect();
    return [event.clientX-box.left,event.clientY-box.top];
  }
  function itemAt(event) {
    const direct=event.target.closest("[data-decor]")?.dataset.decor;
    if(direct || !rendered || event.detail===0 && event.type==="click") return direct;
    // Extend the hit area of tiny art over empty canvas only.
    const point=coords(event),scale=size.map(value=>value*zoom);
    let target,distance=12;
    for(const sprite of rendered.sprites) {
      if(!sprite.item) continue;
      const {center,half}=measureDecoration(sprite,scale,offset);
      const delta=gap(center,point);
      if(Math.max(...half)<12 && delta<distance) {
        target=sprite.item.id;
        distance=delta;
      }
    }
    return target;
  }
  function bodyPoint(event) {
    const [x,y]=coords(event);
    const {body}=composed;
    return [((x-offset[0])/(viewport.clientWidth*zoom)-body.x)/body.w,
      ((y-offset[1])/(viewport.clientHeight*zoom)-body.y)/body.h];
  }
  function inViewport(event) {
    const [x,y]=coords(event);
    return x>=0 && x<=viewport.clientWidth && y>=0 && y<=viewport.clientHeight;
  }
  function magnify(next,from,to=from) {
    next=Math.max(1,Math.min(3,next));
    const origin=from ?? [viewport.clientWidth/2,viewport.clientHeight*.53];
    const target=to ?? origin;
    offset=offset.map((value,i)=>target[i]-(origin[i]-value)*next/zoom);
    zoom=next;
    transform();
  }

  function fitNode(node,sprite) {
    const {x,y,w,h,anchor,item,clip}=sprite;
    Object.assign(node.style,{left:x*100+"%",top:y*100+"%",width:w*100+"%",height:h*100+"%",
      clipPath:clip ? "polygon("+clip.map(([px,py])=>px*100+"% "+py*100+"%").join(",")+")" : "",
      transformOrigin:anchor.map(value=>value*100+"%").join(" "),
      transform:item ? `rotate(${item.angle}deg) scaleX(${item.flip ? -1 : 1})` : ""});
  }

  function paint(preview=design) {
    if (!preview) return;
    const frame=composePatisserie(model,preview,variant);
    const previous=new Map([...pieces.children].filter(node=>node!==guides).map(node=>[node.dataset.key,node]));
    const next=[];
    for (const sprite of frame.sprites) {
      const key=sprite.item?.id ?? sprite.asset.id;
      let node=previous.get(key);
      if (!node) {
        const image=art(sprite.asset.path,"pastry-sprite-image");
        image.draggable=false;
        node=el(sprite.item ? "button":"span","pastry-sprite",image);
        node.dataset.key=key;
        node.dataset.asset=sprite.asset.id;
        if (sprite.part) node.dataset.part=sprite.part;
        if (sprite.body) node.classList.add("pastry-body");
        if (sprite.item) {
          node.type="button"; node.dataset.decor=key;
          node.setAttribute("aria-label",sprite.asset.name);
        }
      }
      if (sprite.item) {
        node.tabIndex=editing ? 0 : -1;
        node.setAttribute("aria-pressed",String(editing && sprite.item.id===selected));
      }
      fitNode(node,sprite);
      previous.delete(key);
      next.push(node);
      if (sprite.body && hint) next.push(guides);
    }
    for (const unused of previous.values()) unused.remove();
    if (hint) {
      guides.replaceChildren(...Object.entries(model.areas(preview)).map(([name,points])=>{
        const poly=svg("polygon");
        poly.setAttribute("data-zone",name);
        poly.setAttribute("points",points.map(point=>frame.bodyToFrame(point).map(value=>value*1000).join(",")).join(" "));
        poly.classList.toggle("is-target",hint==="all" || hint===name);
        return poly;
      }));
    } else guides.remove();
    next.forEach((node,index)=>{if(pieces.children[index]!==node) pieces.insertBefore(node,pieces.children[index]??null);});
    rendered=frame;
    drawSelection();
  }

  function refresh(value,options={}) {
    design=value;
    editing=Boolean(options.editing);
    selected=options.selected;
    hint=options.hint;
    composed=composePatisserie(model,design,variant);
    viewport.classList.toggle("is-editing",editing);
    viewport.dataset.presentationIssue=composed.problem;
    paint();
  }

  function pair() {
    const [a,b]=[...pointers.values()];
    return {distance:Math.max(8,gap(a,b)),center:[(a[0]+b[0])/2,(a[1]+b[1])/2]};
  }
  function startPinch() {
    gesture={type:"pinch"};
    dragged=true;
    paint();
    for (const pointer of pointers.keys()) viewport.setPointerCapture(pointer);
  }

  viewport.addEventListener("pointerdown",event=>{
    if(!editing || event.pointerType!=="touch" || pointers.size>=2) return;
    const first=handles?.takeTouch();
    if(first) pointers.set(...first);
    if(pointers.size!==1) return;
    pointers.set(event.pointerId,coords(event));
    startPinch();
    event.stopPropagation();
  },{capture:true,signal});
  viewport.addEventListener("pointerdown",event=>{
    if (!editing || handles?.active() || event.button!==0 || pointers.size>=2) return;
    const from=coords(event);
    pointers.set(event.pointerId,from);
    if (pointers.size===2) {
      startPinch();
      return;
    }
    dragged=false;
    const target=itemAt(event);
    const item=design.decorations.find(entry=>entry.id===target);
    const point=bodyPoint(event);
    gesture={type:item ? "item":"pan",from,item,offset:item && [item.x-point[0],item.y-point[1]],revision:design};
  },{signal});
  viewport.addEventListener("pointermove",event=>{
    const previous=pointers.get(event.pointerId);
    if (!previous || !gesture) return;
    const before=pointers.size===2 ? pair() : null;
    const now=coords(event);
    pointers.set(event.pointerId,now);
    if (before) {
      const after=pair();
      magnify(zoom*after.distance/before.distance,before.center,after.center);
      return;
    }
    if (!dragged && gap(gesture.from,now)<6) return;
    if (!dragged) {
      viewport.setPointerCapture(event.pointerId);
      dragged=true;
      if(gesture.item) select(gesture.item.id);
    }
    if (gesture.type==="item") {
      const point=bodyPoint(event).map((value,i)=>value+gesture.offset[i]);
      const target=model.position(design,model.assets.get(gesture.item.asset),point);
      gesture.target=target ? point : null;
      viewport.classList.toggle("is-invalid",!target);
      if (target) paint({...design,decorations:design.decorations.map(item=>item.id===gesture.item.id ? {...item,...target}:item)});
    } else {
      offset=offset.map((value,i)=>value+now[i]-previous[i]);
      transform();
    }
  },{signal});
  function end(event) {
    if (!pointers.delete(event.pointerId)) return;
    viewport.classList.remove("is-invalid");
    if (pointers.size) { gesture={type:"pan"};return; }
    const completed=gesture;
    gesture=null;
    if(!dragged) return;
    paint();
    if (completed?.type!=="item" || event.type!=="pointerup") return;
    if(completed.target) change(completed.item.id,completed.target,completed.revision);
    else status("請把裝飾的接觸點放回甜點上。");
  }
  window.addEventListener("pointerup",end,{signal});
  window.addEventListener("pointercancel",end,{signal});
  viewport.addEventListener("click",event=>{
    if (editing && (!dragged || event.detail===0)) select(itemAt(event)??null);
  },{signal});
  viewport.addEventListener("keydown",event=>{
    const item=event.target.closest("[data-decor]")?.dataset.decor;
    const mapping={ArrowLeft:[-.025,0],ArrowRight:[.025,0],ArrowUp:[0,-.025],ArrowDown:[0,.025]};
    if(!editing || !item || !mapping[event.key]) return;
    event.preventDefault(); nudge(item,mapping[event.key]);
  },{signal});
  viewport.addEventListener("wheel",event=>{
    if (!editing || !event.altKey || handles?.active()) return;
    event.preventDefault();
    magnify(zoom*Math.exp(-event.deltaY*.002),coords(event));
  },{signal,passive:false});

  return {viewport,refresh,bodyPoint,inViewport,zoomBy:factor=>{if(!handles?.active()) magnify(zoom*factor);},
    reset:()=>{if(!handles?.active()) magnify(1);},
    destroy:()=>{resize.disconnect();controller.abort();}};
}
