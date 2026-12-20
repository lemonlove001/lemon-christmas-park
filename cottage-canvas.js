import { art, el } from "./festival-art.js";

function svg(tag) {
  return document.createElementNS("http://www.w3.org/2000/svg", tag);
}

export function createRoomCanvas(model, callbacks) {
  const { room: data, regions } = model.layout;
  const viewport = el("div", "cottage-viewport");
  viewport.setAttribute("role","region");
  viewport.setAttribute("aria-label","聖誕小屋房間畫布");
  viewport.style.aspectRatio = `${data.width} / ${data.height}`;
  const background = art(data.image,"cottage-room-background","暖色洛可可牆面與木地板");
  background.draggable = false;
  const zones = svg("svg");
  zones.setAttribute("class","cottage-zones");
  zones.setAttribute("viewBox","0 0 1000 1000");
  zones.setAttribute("preserveAspectRatio","none");
  zones.setAttribute("aria-hidden","true");
  const surfaces = svg("svg");
  surfaces.setAttribute("class","cottage-zones cottage-surface-guides");
  surfaces.setAttribute("viewBox","0 0 1000 1000");
  surfaces.setAttribute("preserveAspectRatio","none");
  surfaces.setAttribute("aria-hidden","true");
  const sprites = el("div","cottage-sprites");
  const selection = el("div","cottage-selection");
  selection.hidden = true;
  const plane = el("div","cottage-plane",background,zones,sprites,surfaces,selection);
  viewport.append(plane);
  const controller = new AbortController();
  const signal = controller.signal;
  const pointers = new Map();
  let room, selected, editing = false, hints = true;
  let active, changed = false;
  let zoom = 1, left = 0, top = 0;
  let dimensions = [0,0];

  function updateTransform() {
    const w = viewport.clientWidth;
    const h = viewport.clientHeight;
    if (dimensions[0] && dimensions[1] && (w !== dimensions[0] || h !== dimensions[1])) {
      left *= w / dimensions[0];
      top *= h / dimensions[1];
    }
    dimensions = [w,h];
    left = Math.max(w*(1-zoom),Math.min(0,left));
    top = Math.max(h*(1-zoom),Math.min(0,top));
    plane.style.transform = `translate(${left}px, ${top}px) scale(${zoom})`;
  }

  const resize = new ResizeObserver(updateTransform);
  resize.observe(viewport);

  function local(event) {
    const rect = viewport.getBoundingClientRect();
    return [event.clientX - rect.left,event.clientY - rect.top];
  }

  function world(event) {
    const [x,y] = local(event);
    return [(x-left)/(viewport.clientWidth*zoom),(y-top)/(viewport.clientHeight*zoom)];
  }

  function changeZoom(value, from, to = from) {
    if (!editing && value !== 1) return;
    const next = Math.max(1,Math.min(3,value));
    const origin = from ?? [viewport.clientWidth/2,viewport.clientHeight/2];
    const target = to ?? origin;
    left = target[0] - (origin[0]-left)*next/zoom;
    top = target[1] - (origin[1]-top)*next/zoom;
    zoom = next;
    updateTransform();
  }

  function viewportContains(event) {
    const rect = viewport.getBoundingClientRect();
    return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
  }

  function applyBox(node, box) {
    node.style.left = `${box.x*100}%`;
    node.style.top = `${box.y*100}%`;
    node.style.width = `${box.width*100}%`;
    node.style.height = `${box.height*100}%`;
  }

  function polygon(points, className) {
    const shape = svg("polygon");
    shape.setAttribute("points",points.map(([x,y])=>`${x*1000},${y*1000}`).join(" "));
    shape.setAttribute("class",className);
    return shape;
  }

  function paint(draft = room) {
    if (!draft) return;
    zones.replaceChildren();
    surfaces.replaceChildren();
    if (editing && hints) {
      zones.append(polygon(regions.wall,"cottage-wall-zone"),polygon(regions.floor,"cottage-floor-zone"));
      for (const item of draft.items) {
        if (item.parentId) continue;
        for (const surface of model.definitions.get(item.collectionId).surfaces) {
          surfaces.append(polygon(surface.polygon.map((point)=>model.localToRoom(item,point)),"cottage-surface-zone"));
        }
      }
    }
    const previous = new Map([...sprites.children].map((node)=>[node.dataset.instance,node]));
    const orderedNodes = [];
    for (const item of model.ordered(draft)) {
      const def = model.definitions.get(item.collectionId);
      const box = model.geometry(draft,item);
      let node = previous.get(item.id);
      if (!node) {
        const image = art(def.entry.image,"cottage-object-image");
        image.draggable = false;
        node = el("button","cottage-object" + (def.frame ? " is-frame" : ""),el("span","cottage-object-skin",image));
        node.type = "button";
        node.dataset.instance = item.id;
        node.dataset.collectible = item.collectionId;
        node.setAttribute("aria-label",def.frame ? `${def.entry.name}・角色相框` : def.entry.name);
        if (def.crop) {
          const [x,y,w,h] = def.crop;
          Object.assign(image.style,{width:`${100/w}%`,height:`${100/h}%`});
          image.style.left = `${-x/w*100}%`;
          image.style.top = `${-y/h*100}%`;
        }
      }
      node.classList.toggle("is-flipped",box.flipped);
      node.tabIndex = editing ? 0 : -1;
      node.setAttribute("aria-pressed",String(editing && item.id === selected));
      applyBox(node,box);
      previous.delete(item.id);
      orderedNodes.push(node);
      if (editing && item.id === selected) {
        applyBox(selection,box);
        selection.hidden = false;
      }
    }
    for (const node of previous.values()) node.remove();
    // Reorder only if depth changed; preserve keyboard focus and pointer targets.
    orderedNodes.forEach((node,index) => {
      if (sprites.children[index] !== node) sprites.insertBefore(node,sprites.children[index] ?? null);
    });
    if (!editing || !draft.items.some((item)=>item.id === selected)) selection.hidden = true;
  }

  function refresh(next, state) {
    room = next;
    selected = state.selected;
    editing = state.editing;
    hints = state.hints;
    viewport.classList.toggle("is-editing",editing);
    viewport.tabIndex = editing ? 0 : -1;
    if (!editing) changeZoom(1);
    paint();
  }

  function pinchValues() {
    const [a,b] = [...pointers.values()].map((value)=>value.pos);
    return { center:[(a[0]+b[0])/2,(a[1]+b[1])/2], distance:Math.max(8,Math.hypot(a[0]-b[0],a[1]-b[1])) };
  }

  viewport.addEventListener("pointerdown",(event)=>{
    if (!editing || event.button !== 0 || pointers.size >= 2) return;
    const pos = local(event);
    pointers.set(event.pointerId,{pos,start:pos});
    if (pointers.size === 2) {
      active = {kind:"pinch"};
      changed = true;
      paint();
      for (const id of pointers.keys()) viewport.setPointerCapture(id);
      return;
    }
    changed = false;
    const id = event.target.closest(".cottage-object")?.dataset.instance;
    const item = room.items.find((value)=>value.id === id);
    const reference = world(event);
    const anchor = item && model.geometry(room,item).anchor;
    active = {kind:item ? "item" : "pan",id,offset:anchor?.map((value,axis)=>value-reference[axis])};
  },{signal});

  viewport.addEventListener("pointermove",(event)=>{
    const pointer = pointers.get(event.pointerId);
    if (!pointer || !active) return;
    const previous = pointer.pos;
    const before = pointers.size === 2 ? pinchValues() : null;
    pointer.pos = local(event);
    if (before) {
      const after = pinchValues();
      changeZoom(zoom*after.distance/before.distance,before.center,after.center);
      return;
    }
    if (!changed && distancePx(pointer.pos,pointer.start) < 6) return;
    if (!changed) {
      changed = true;
      viewport.setPointerCapture(event.pointerId);
      if (active.kind === "item") callbacks.onSelect(active.id);
    }
    if (active.kind === "item") {
      const target = world(event).map((value,i)=>value+active.offset[i]);
      const draft = structuredClone(room);
      const item = draft.items.find((value)=>value.id === active.id);
      try {
        model.move(draft,item,target);
        active.target = target;
        paint(draft);
        viewport.classList.remove("is-invalid");
      } catch {
        active.target = null;
        viewport.classList.add("is-invalid");
      }
    } else {
      left += pointer.pos[0] - previous[0];
      top += pointer.pos[1] - previous[1];
      updateTransform();
    }
  },{signal});

  function distancePx(a,b) { return Math.hypot(a[0]-b[0],a[1]-b[1]); }

  function stop(event) {
    if (!pointers.delete(event.pointerId)) return;
    viewport.classList.remove("is-invalid");
    if (pointers.size) { active = {kind:"pan"}; return; }
    const gesture = active;
    active = null;
    if (!changed) return;
    paint();
    if (gesture.kind === "item" && event.type === "pointerup") {
      if (gesture.target) callbacks.onMove(gesture.id,gesture.target);
      else callbacks.onInvalid();
    }
  }
  window.addEventListener("pointerup",stop,{signal});
  window.addEventListener("pointercancel",stop,{signal});
  viewport.addEventListener("click",(event)=>{
    if (!editing || (changed && event.detail > 0)) return;
    callbacks.onSelect(event.target.closest(".cottage-object")?.dataset.instance ?? null);
  },{signal});
  viewport.addEventListener("keydown",(event)=>{
    const offsets = {ArrowLeft:[-.014,0],ArrowRight:[.014,0],ArrowUp:[0,-.014],ArrowDown:[0,.014]};
    const id = event.target.closest(".cottage-object")?.dataset.instance;
    if (editing && id && offsets[event.key]) {
      event.preventDefault();
      callbacks.onNudge(id,offsets[event.key]);
    }
  },{signal});
  viewport.addEventListener("wheel",(event)=>{
    if (!editing || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    changeZoom(zoom * Math.exp(-event.deltaY*.002),local(event));
  },{signal,passive:false});

  return {
    viewport, refresh, world, viewportContains,
    zoomBy: (factor)=>changeZoom(zoom*factor),
    reset: ()=>changeZoom(1),
    destroy: ()=>{controller.abort();resize.disconnect();},
  };
}
