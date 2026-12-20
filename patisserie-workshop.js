import { art, button, el } from "./festival-art.js";
import { createPatisserieBoard } from "./patisserie-board.js";
import {openPatisserieDisplay} from "./patisserie-display-dialog.js";

export const categoryNames={
  bases:"基底",frosting:"奶油",fillings:"內餡",piping:"擠花",fruits:"水果",
  sweets:"甜點",decorations:"糖飾",toppers:"聖誕插牌",plates:"紙托",
};
const selections={bases:"base",frosting:"frosting",fillings:"filling",plates:"liner"};
const noChoice={frosting:"裸胚",fillings:"不加內餡",plates:"使用原紙托"};

export function createWorkshop(model, options) {
  const {mode,order,getDesign,update,confirm,leave,submit,save,photo,playChime,notice}=options;
  const root=el("div","pastry-workspace");
  const area=el("section","pastry-work-area");
  const surface=el("div","pastry-work-surface");
  const controls=el("div","pastry-edit-panel");
  area.setAttribute("aria-label","甜點工作檯");
  const tasks=el("section","pastry-work-order");
  const tray=el("section","pastry-tray");
  tray.setAttribute("aria-label","甜點素材抽屜");
  const note=el("p","pastry-status");
  note.setAttribute("role","status");
  const tabs=el("div","pastry-tabs");
  tabs.setAttribute("aria-label","素材分類");
  const content=el("div","pastry-palette");
  const help=el("p","pastry-tray-note");
  const tools=el("details","pastry-selection-tools");
  const fineControls=el("div","pastry-fine-controls");
  tools.append(el("summary","","精細調整"),fineControls);
  const swap=el("div","pastry-zone-controls");
  const artNote=el("p","pastry-recipe-note");
  const selectedField=el("select","pastry-selected");
  selectedField.setAttribute("aria-label","選取裝飾");
  const status=message=>{note.textContent=message;};
  const confirmBack=()=>confirm("返回甜點店","目前的草稿會留在工作檯，下次可以接著做。",[
    ["留在工作檯",null],["返回甜點店",leave,true],
  ]);
  const previous=[], next=[];
  let current, selected=null, category="bases", filter=false, zone="top", collapsed=false;
  let paletteKey, priorOptions, destroying=false, dragging=false, ignoreClick=false, working=false;
  const lifetime=new AbortController();
  const board=createPatisserieBoard(model,{select,change:move,nudge,status,
    commit:commitTransform,busy:()=>working});
  const undo=button("復原",()=>void replay(previous,next));
  const redo=button("重做",()=>void replay(next,previous));
  const showTray=button("收合素材",()=>{
    collapsed=!collapsed; tray.classList.toggle("is-collapsed",collapsed);
    showTray.textContent=collapsed ? "展開素材":"收合素材";
    showTray.setAttribute("aria-expanded",String(!collapsed));
  });
  showTray.setAttribute("aria-expanded","true");
  const matchesButton=order ? button("只看符合訂單",()=>{
    filter=!filter;
    matchesButton.setAttribute("aria-pressed",String(filter));
    renderPalette();
  }) : null;
  matchesButton?.setAttribute("aria-pressed","false");
  const gallery=el("div","pastry-tray-content",tabs,help,content);
  const CTA=mode==="order" ? button("提交訂單",submit,true) : button("保存至手帳",save,true);
  const display=button("擺盤與包裝",()=>{
    if(working)return;
    const before=current;
    openPatisserieDisplay(model,before,async pick=>{
      if(current!==before)throw new Error("草稿已更新，請重新開啟擺盤與包裝。");
      if(!await change(value=>{value.presentation=pick;},"已儲存擺盤與包裝。"))throw new Error("擺盤與包裝設定暫時無法儲存，請再試一次。");
    });
  });
  const nextWork=button("重新製作",()=>confirm("重新製作","要用新的空白配方開始嗎？也可使用復原取回目前配置。",[
    ["取消",null],["重新製作",()=>void change(()=>model.design(order?.title ?? current.title)),true],
  ]));
  const clear=button("清除裝飾",()=>confirm("清除所有裝飾","會保留配方、餐盤與包裝。可以使用復原取回裝飾。",[
    ["取消",null],["清除裝飾",()=>void change(value=>{value.decorations=[];}),true],
  ]));
  tray.append(el("div","pastry-tray-heading",el("h3","","素材抽屜"),el("div","pastry-row",matchesButton,showTray)),gallery);
  surface.append(el("div","pastry-row pastry-work-actions",button("返回甜點店",confirmBack),display,CTA,
      mode==="free" ? button("拍紀念照",photo):null),
    board.viewport,
    el("div","pastry-row pastry-view-controls",button("放大畫布",()=>board.zoomBy(1.35)),
      button("縮小畫布",()=>board.zoomBy(1/1.35)),button("還原全景",()=>board.reset())),
    artNote);
  controls.append(el("div","pastry-row pastry-history-controls",undo,redo,clear,nextWork),swap,
    el("label","pastry-select-label","已放裝飾",selectedField),tools,note);
  area.append(surface,controls);
  root.append(tasks,area,tray);
  selectedField.addEventListener("change",()=>select(selectedField.value||null));

  function guardPending(event) {
    if (!working) return;
    event.preventDefault();
    event.returnValue=true;
  }
  window.addEventListener("beforeunload",guardPending,{signal:lifetime.signal});

  function readTray() {
    const value=getDesign();
    if(value && value!==current) refresh(value);
  }

  async function write(before,after) {
    working=true;
    try {
      await update(after,before);
      return true;
    } catch(error) {
      status(error.message);
      readTray();
      return false;
    } finally { working=false; }
  }

  async function change(apply,message) {
    if(working || !current || destroying) return false;
    const before=current;
    const draft=structuredClone(before);
    let after;
    try {
      after=apply(draft) ?? draft;
      model.validateDesign(after);
    } catch(error) { status(error.message);return false; }
    if(JSON.stringify(before)===JSON.stringify(after)) return false;
    if(!await write(before,after)) return false;
    previous.push(before);
    if(previous.length>35) previous.shift();
    next.length=0;
    if(!destroying) {
      refresh(getDesign());
      status(message||"草稿已儲存。");
    }
    return true;
  }

  async function replay(source,dest) {
    if(working || !source.length) return;
    const before=current, after=source.at(-1);
    if(!await write(before,after)) return;
    source.pop();
    dest.push(before);
    if(!destroying) {
      refresh(getDesign());
      status("已還原這一步，草稿已儲存。");
    }
  }

  function select(id) {
    selected=id;
    renderSelection();
    renderBoard();
  }
  function renderBoard() {
    board.refresh(current,{editing:true,selected,hint:dragging || selected ? "all" : selections[category] ? null : zone});
  }
  function move(id,point,revision) {
    if(revision!==current) { status("草稿已更新，請重新選取要移動的裝飾。");return; }
    void change(value=>{model.move(value,value.decorations.find(item=>item.id===id),point);});
  }
  function nudge(id,direction) {
    select(id);
    const item=current.decorations.find(entry=>entry.id===id);
    move(id,[item.x+direction[0],item.y+direction[1]],current);
  }
  async function commitTransform(result,revision,blocked) {
    if(revision!==current) {status("草稿已更新，請重新選取要調整的裝飾。");return false;}
    return change(value=>{
      const item=value.decorations.find(entry=>entry.id===result.id);
      Object.assign(item,{x:result.x,y:result.y,scale:result.scale,angle:result.angle});
    },blocked?"已儲存。接觸點停在甜點的可擺放範圍邊緣。":"草稿已儲存。");
  }

  function modify(action) {
    void change(value=>{const item=value.decorations.find(entry=>entry.id===selected);if(item) action(value,item);});
  }

  function renderSelection() {
    const item=current.decorations.find(entry=>entry.id===selected);
    if(!item) selected=null;
    selectedField.hidden=!current.decorations.length;
    selectedField.parentElement.hidden=!current.decorations.length;
    const signature=current.decorations.map(entry=>entry.id).join("|");
    if(signature!==priorOptions) {
      const placeholder=el("option","","選取一件裝飾");placeholder.value="";
      selectedField.replaceChildren(placeholder,...current.decorations.map((entry,i)=>{
        const option=el("option","",`${i+1} · ${model.assets.get(entry.asset).name}`);option.value=entry.id;return option;
      }));
      priorOptions=signature;
    }
    selectedField.value=selected??"";
    tools.hidden=!item;
    if(!item) {tools.open=false;fineControls.replaceChildren();return;}
    const asset=model.assets.get(item.asset);
    const focused=fineControls.contains(document.activeElement) ? document.activeElement.dataset.operation : null;
    const use=(key,label,action,disabled=false)=>{
      const control=button(label,action);
      control.dataset.operation=key; control.disabled=disabled;
      return control;
    };
    const changeSize=by=>modify((_design,entry)=>model.adjust(entry,{scale:entry.scale+by}));
    const rotate=by=>modify((_design,entry)=>model.adjust(entry,{angle:entry.angle+by}));
    const duplicate=()=>void change(value=>{
      const copy=model.add(value,item.asset,undefined,item.zone);
      model.adjust(copy,item);
      selected=copy.id;
    },"已複製裝飾。");
    fineControls.replaceChildren(
      el("div","pastry-selection-title",el("h4","",asset.name),
        el("span","",Math.round(item.scale*100)+"% ・"+Math.round(item.angle)+"°")),
      el("div","pastry-row",
        use("larger","放大裝飾",()=>changeSize(.1),item.scale>=asset.scale_range[1]),
        use("smaller","縮小裝飾",()=>changeSize(-.1),item.scale<=asset.scale_range[0]),
        use("counter","左轉",()=>rotate(-15),!asset.rotate),use("rotate","右轉",()=>rotate(15),!asset.rotate),
        asset.flip ? use("flip","左右翻轉",()=>modify((_value,entry)=>model.adjust(entry,{flip:!entry.flip}))):null,
        use("front","上移一層",()=>modify((value,entry)=>model.reorder(value,entry,1))),
        use("back","下移一層",()=>modify((value,entry)=>model.reorder(value,entry,-1))),
        use("duplicate","複製裝飾",duplicate,current.decorations.length>=model.limits.decorations),
        use("delete","刪除裝飾",()=>void change(value=>{value.decorations=value.decorations.filter(entry=>entry.id!==item.id);})),
        use("cancel","取消選取",()=>select(null))));
    if(focused) tools.querySelector(`[data-operation="${focused}"]`)?.focus({preventScroll:true});
  }

  function orderMatch(asset) {
    return order?.conditions.some(condition=>condition.kind==="shape" ? (asset.category==="bases" && condition.any.includes(asset.shape)) :
      condition.kind==="frosting_flavor" ? (asset.category==="frosting" && condition.any.includes(asset.flavor)):
      condition.asset_ids_any.includes(asset.id));
  }
  function available(asset) {
    switch(asset.category) {
      case "bases":return true;
      case "frosting":return model.frostings(current).includes(asset.id);
      case "fillings":return model.acceptsFilling(current) && asset.compatible_shapes.includes(model.shapeOf(current));
      case "plates":return model.shapeOf(current)==="cupcake" && Object.hasOwn(model.layout.presentation.liners,asset.id);
      default:return model.placeable(asset,model.shapeOf(current));
    }
  }
  function chooseRecipe(field,id) {
    if((field==="liner"?model.presentation.liner(current):current[field])===id) return;
    if(field!=="base" && field!=="frosting") {void change(value=>{value[field]=id;});return;}
    const before=current;
    const kept=model.recipeChange(before,field,id);
    if(!kept.displaced && !kept.lostRecipe.length) {void change(()=>kept.design);return;}
    const notes=[kept.displaced ? `${kept.displaced} 件裝飾需要移動`:"",
      kept.lostRecipe.length ? "將卸下不相容的"+kept.lostRecipe.join("、"):""].filter(Boolean).join("。");
    const apply=reflow=>()=>{
      if(current!==before) {status("草稿已更新，請重新選擇配方。");return;}
      void change(()=>reflow ? model.recipeChange(before,field,id,true).design : kept.design);
    };
    confirm("更換甜點外形",notes+"。",[
      ["取消",null],["僅保留原位可用裝飾",apply(false)],["保留並重配裝飾",apply(true),true],
    ]);
  }
  async function add(id,point) {
    if(ignoreClick && !point) return;
    let assigned;
    if(await change(value=>{
      assigned=model.add(value,id,point,point ? undefined : zone).id;
    },"裝飾已放好。")) {
      playChime();
      if(!destroying) {
        select(assigned);
        const mascot=notice("placed");
        if(mascot) status(mascot);
      }
    }
  }

  function startTrayDrag(event,id) {
    if(event.button!==0 || working) return;
    const start=[event.clientX,event.clientY], target=event.currentTarget, pointer=event.pointerId;
    const controller=new AbortController();
    lifetime.signal.addEventListener("abort",()=>controller.abort(),{once:true});
    const {signal}=controller;
    const asset=model.assets.get(id);
    const floater=el("div","pastry-drag-preview",art(asset.path),el("span","",asset.name));
    function track(nextEvent) {
      if(nextEvent.pointerId!==pointer) return;
      if(!dragging && Math.hypot(nextEvent.clientX-start[0],nextEvent.clientY-start[1])<6) return;
      if(!dragging) {
        dragging=true;target.setPointerCapture(pointer);document.body.append(floater);renderBoard();
      }
      floater.style.transform=`translate(${nextEvent.clientX+9}px,${nextEvent.clientY+8}px)`;
      floater.classList.toggle("over-board",board.inViewport(nextEvent));
    }
    function finish(lastEvent) {
      if(lastEvent.pointerId!==pointer) return;
      controller.abort();floater.remove();
      if(!dragging) return;
      dragging=false;ignoreClick=true;renderBoard();
      if(lastEvent.type==="pointerup" && board.inViewport(lastEvent)) void add(id,board.bodyPoint(lastEvent));
      else status("將裝飾拖到畫布上的甜點再放開。");
      setTimeout(()=>{ignoreClick=false;},0);
    }
    window.addEventListener("pointermove",track,{signal});
    window.addEventListener("pointerup",finish,{signal});
    window.addEventListener("pointercancel",finish,{signal});
    signal.addEventListener("abort",()=>floater.remove(),{once:true});
  }

  function renderPalette() {
    const field=selections[category];
    const chosen=field==="liner"?model.presentation.liner(current):current[field];
    const key=JSON.stringify([category,filter,current.base,chosen]);
    if(key===paletteKey) return;
    paletteKey=key;
    for(const tab of tabs.children) {
      tab.hidden=tab.dataset.category==="plates" && model.shapeOf(current)!=="cupcake";
      tab.setAttribute("aria-pressed",String(tab.dataset.category===category));
    }
    let assets=model.byCategory[category].filter(available);
    if(filter && order) assets=assets.filter(orderMatch);
    help.textContent=category==="fillings" ? "內餡只顯示於配方預覽。" :
      category==="plates" ? (model.shapeOf(current)==="cupcake"?"更換紙托會保留原本的蛋糕、奶油與裝飾。":"紙托只適用於杯子蛋糕。") :
      field ? "" : "點選加入，或按住「拖放」放到作品上。";
    const nodes=[];
    if(noChoice[category] && (category!=="plates" || assets.length)) {
      const none=button(noChoice[category],()=>chooseRecipe(field,null));
      none.setAttribute("aria-pressed",String(chosen===null));nodes.push(none);
    }
    for(const asset of assets) {
      const image=art(asset.path);
      image.loading="lazy";
      const pick=button(field ? "使用":"加入",()=>field ? chooseRecipe(field,asset.id):void add(asset.id));
      pick.setAttribute("aria-label",(field ? "使用":"加入")+asset.name);
      if(field) pick.setAttribute("aria-pressed",String(chosen===asset.id));
      const handle=field ? null : button("拖放",()=>void add(asset.id));
      if(handle) {
        handle.classList.add("pastry-drag");
        handle.setAttribute("aria-label","拖放"+asset.name);
        handle.addEventListener("pointerdown",event=>startTrayDrag(event,asset.id));
      }
      nodes.push(el("article","pastry-material",el("div","pastry-material-image",image),
        el("div","pastry-material-name",asset.name),el("div","pastry-material-actions",pick,handle)));
    }
    if(!assets.length) {
      const empty=el("p","pastry-tray-empty",filter ? "這一類沒有符合訂單的素材。":
        category==="frosting" ? "這個基底可直接使用擠花和糖飾。":
        category==="fillings" ? "這個基底適合直接加擠花和水果。":"此造型沒有相容選項。");
      nodes.push(empty);
    }
    content.replaceChildren(...nodes);
    content.scrollTop=0;content.scrollLeft=0;
  }

  function renderOrder() {
    if(!order) { tasks.hidden=true;return; }
    const score=model.score(current,order);
    const portrait=order.portrait ? art(order.portrait,"pastry-portrait",order.character.name):null;
    tasks.replaceChildren(el("div","pastry-order-heading",portrait,el("div","",el("h3","",order.title),
        el("p","",order.character.emoji+" "+order.character.name+" · "+score.stars+"/5 項完成"))),
      el("p","pastry-guest-dialogue",order.dialogue),
      el("ul","pastry-conditions",...order.conditions.map((condition,i)=>{
        const row=el("li",score.flags[i]?"is-done":"",el("span","",score.flags[i]?"✓":"○"),model.conditionText(condition));
        row.setAttribute("aria-label",(score.flags[i]?"已完成":"待完成")+ " "+model.conditionText(condition));
        return row;
      })));
  }

  function refresh(value) {
    if(!value) return;
    if(!current || JSON.stringify(value)!==JSON.stringify(current)) current=value;
    const filling=model.assets.get(current.filling);
    artNote.replaceChildren(...(filling ? [el("span","","配方內餡 · "+filling.name),art(filling.path,"",filling.name)] : []));
    artNote.hidden=!filling;
    undo.disabled=!previous.length;redo.disabled=!next.length;clear.disabled=!current.decorations.length;
    if(category==="plates" && model.shapeOf(current)!=="cupcake")category="bases";
    renderPalette();
    renderOrder();
    renderSelection();
    renderBoard();
  }
  for(const [key,name] of Object.entries(categoryNames)) {
    const tab=button(name,()=>{category=key;renderPalette();renderBoard();});
    tab.dataset.category=key;tabs.append(tab);
  }
  const zones=["top","side"].map(key=>button(key==="top"?"放在頂面":"放在側面",()=>{
    zone=key;
    zones.forEach((control,index)=>control.setAttribute("aria-pressed",String(["top","side"][index]===zone)));
    renderBoard();
  }));
  zones.forEach((control,index)=>control.setAttribute("aria-pressed",String(index===0)));
  swap.append(...zones);
  refresh(getDesign());
  return {root,refresh,destroy:()=>{destroying=true;board.destroy();lifetime.abort();}};
}
