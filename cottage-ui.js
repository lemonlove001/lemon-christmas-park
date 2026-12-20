import { art, button, collectionTile, el, link, rarityBadge } from "./festival-art.js";
import { createRoomCanvas } from "./cottage-canvas.js";

const tabs = {
  furniture:"地板家具", wall:"牆面裝飾", item:"聖誕小物", treasure:"專屬珍藏", card:"角色相框",
};
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (value) => structuredClone(value);

export function createCottageUI(festival,{showStory,closeStory}) {
  const { store, cottage:model } = festival;
  const story = document.querySelector("#story-dialog");
  let route, panel, canvas, controls, viewTools, viewButtons, selectTools, tray, trayTabs, trayHint,
    inventory, status, count, roomTitle, welcome, exteriorName;
  let editing = false, trayOpen = false, hints = true, moveKeys = false, selected = null, category = "furniture";
  let busy = false, teaching = false;
  let undo = [], redo = [], lastRoom, shelfSignature, shelfBuilt = false;
  let trayDrag, suppressBagClick = false;
  const current = () => store.current;
  const nameOf = (save) => save.cottage.name ?? `${save.nickname}的暖冬小屋`;
  const say = (text,title="小序") => showStory(title,text,[["知道了",closeStory,true]]);
  const announce = (text) => { if (status) status.textContent = text; };

  function setSelected(id) {
    selected = id;
    moveKeys = false;
    refreshRoom();
  }

  function find(room,id=selected) {
    const item = room.items.find((value)=>value.id === id);
    if (!item) throw new Error("找不到這件已擺放物品。");
    return item;
  }

  async function edit(operation, message, mode="normal", expected=current()?.revision) {
    if (busy || !editing) return false;
    busy = true;
    try {
      const result = await store.transact((save)=>{
        const room = save.cottage;
        const before = clone(room.items);
        const result = operation(save,room);
        if (result === false || same(before,room.items)) return false;
        model.recount(room);
        return { before, result };
      },expected);
      if (!result) return false;
      if (mode === "normal") { undo.push(result.before); redo = []; }
      if (mode === "undo") { undo.pop(); redo.push(result.before); }
      if (mode === "redo") { redo.pop(); undo.push(result.before); }
      announce(message ?? "佈置已儲存。");
      return result.result ?? true;
    } catch (error) {
      announce(error.message);
      return false;
    } finally {
      busy = false;
      refreshRoom();
    }
  }

  async function add(id,target,revision) {
    const first = !current()?.cottage.started;
    const result = await edit((save)=>model.add(save,id,target), "已擺放，佈置已儲存。","normal",revision);
    if (!result || route !== "cottage-room") return;
    setSelected(result.id);
    if (first || id === "christmas_tree") {
      const lines = [first ? "哇！小屋開始有聖誕節的味道了！" : "", id === "christmas_tree" ? "小序好期待和你一起在樹下拆禮物！" : ""];
      say(lines.filter(Boolean).join(" "));
    }
  }

  function nudge(id,offset) {
    void edit((_save,room)=>{
      const item = find(room,id);
      const target = model.geometry(room,item).anchor.map((value,i)=>value+offset[i]);
      model.move(room,item,target);
    });
  }

  function adjustment(amount, flip) {
    void edit((_save,room)=>{
      const item = find(room);
      model.adjust(room,item,{scale:Math.round((item.scale+amount)*100)/100,flipped:flip ? !item.flipped : item.flipped});
    });
  }

  function toggleEditing(next, showTray = next) {
    if (busy) return;
    editing = next;
    trayOpen = showTray;
    selected = null;
    moveKeys = false;
    if (next) {
      announce("點選或拖曳背包物品。空白處可移動畫布，雙指可縮放。");
    } else {
      canvas.reset();
      announce("已儲存小屋。");
      say("每一件收藏，都變成了屬於你的回憶呢！");
    }
    refreshRoom();
  }

  function clearRoom() {
    const revision = current()?.revision;
    showStory("清空房間","要把房間裡的物件與相框一併收回背包嗎？",
      [["取消",closeStory],["收回全部",()=>{
        closeStory();
        void edit((_save,room)=>{ room.items = []; }, "已將房間物件收回背包。","normal",revision);
      },true]],false);
  }

  function rename() {
    const snapshot = current();
    if (!snapshot) return;
    const field = el("input");
    field.maxLength = 30;
    field.value = snapshot.cottage.name ?? "";
    field.placeholder = `${snapshot.nickname}的暖冬小屋`;
    async function apply() {
      try {
        const name = field.value.trim().slice(0,30) || null;
        await store.transact((save)=>{save.cottage.name=name;model.recount(save.cottage);},snapshot.revision);
        closeStory();
        announce("小屋名稱已儲存。");
      } catch (error) { say(error.message,"小屋名稱"); }
    }
    const form = el("form","",el("label","","小屋名稱",field));
    form.addEventListener("submit",(event)=>{event.preventDefault();void apply();});
    showStory("為小屋取個名字",form,[["取消",closeStory],["儲存名稱",apply,true]],false);
    field.focus();
  }

  function tutorial() {
    if (teaching || route !== "cottage-room" || !current()?.arrivalGift || current().cottage.tutorial || story.open) return;
    teaching = true;
    requestAnimationFrame(()=>{
      if (route !== "cottage-room" || story.open) { teaching=false; return; }
      store.transact((save)=>{
        if (save.cottage.tutorial) return false;
        save.cottage.tutorial = true;
        model.recount(save.cottage);
        return true;
      }).then((shown)=>{
        if (!shown || route !== "cottage-room" || story.open) return;
        showStory("小序｜暖冬小屋",
          "這裡就是你的專屬小屋啦！進入佈置模式後，點選背包物件就能擺放，也可以直接拖曳。桌面小物要先放好桌子或展示櫃。",
          [["開始看看",closeStory,true]]);
      }).catch(()=>{}).finally(()=>{teaching=false;});
    });
  }

  function beginInventoryDrag(event,id) {
    if (busy || !editing || event.button !== 0) return;
    const pointerId = event.pointerId;
    const start = [event.clientX,event.clientY];
    const target = event.currentTarget;
    const revision = current()?.revision;
    const events = new AbortController();
    let dragging = false;
    const badge = el("span","cottage-drag-label",model.definitions.get(id).entry.name);
    trayDrag?.abort();
    trayDrag = events;
    events.signal.addEventListener("abort",()=>badge.remove(),{once:true});
    function move(event) {
      if (event.pointerId !== pointerId) return;
      if (!dragging && Math.hypot(event.clientX-start[0],event.clientY-start[1]) < 7) return;
      if (!dragging) {
        dragging = true;
        suppressBagClick = true;
        target.setPointerCapture(pointerId);
        document.body.append(badge);
      }
      badge.style.transform = `translate(${event.clientX+10}px,${event.clientY+10}px)`;
      badge.classList.toggle("over-room",canvas.viewportContains(event));
    }
    function finish(event) {
      if (event.pointerId !== pointerId) return;
      events.abort();
      if (!dragging) return;
      if (event.type === "pointerup" && canvas.viewportContains(event)) void add(id,canvas.world(event),revision);
      else announce("拖到房間的牆面、地板或家具表面再放開。");
      setTimeout(()=>{suppressBagClick=false;},0);
    }
    window.addEventListener("pointermove",move,{signal:events.signal});
    window.addEventListener("pointerup",finish,{signal:events.signal});
    window.addEventListener("pointercancel",finish,{signal:events.signal});
  }

  function group(def) {
    if (def.frame) return "card";
    if (def.entry.type === "treasure") return "treasure";
    if (def.zones[0] === "wall") return "wall";
    return def.entry.type;
  }

  function renderTray(save) {
    for (const tab of trayTabs.children) tab.setAttribute("aria-pressed",String(tab.dataset.category === category));
    const signature = JSON.stringify([category,save.acquired,save.inventory,save.cottage.placed,save.cottage.items.map((item)=>[item.cardId,item.parentId,item.collectionId])]);
    if (signature === shelfSignature && shelfBuilt) return;
    shelfSignature = signature;
    shelfBuilt = true;
    const roller = inventory.scrollLeft;
    const defs = [...model.definitions.values()].filter((def)=>group(def)===category && save.acquired.includes(def.entry.id));
    trayHint.hidden = defs.length <= 3;
    const hasAny = save.acquired.some((id)=>model.definitions.has(id));
    inventory.replaceChildren();
    for (const def of defs) {
      const entry = def.entry;
      const qty = model.totals(save,entry.id);
      const needsSurface = def.zones.length === 1 && def.zones[0] === "surface" && !model.validSurfaces(save.cottage,def).length;
      const control = button(qty.remaining ? "擺放" : "已用完",()=>{
        if (!suppressBagClick) void add(entry.id);
      });
      control.disabled = !qty.remaining || needsSurface;
      control.classList.add("cottage-add");
      control.setAttribute("aria-label",`擺放${entry.name}`);
      control.addEventListener("pointerdown",(event)=>beginInventoryDrag(event,entry.id));
      const tile = collectionTile({
        visual:art(entry.image),
        title:entry.name,
        metadata:[rarityBadge(entry.rarity),el("span","",`持有 ${qty.total} · 已擺 ${qty.used} · 可用 ${qty.remaining}`)],
        subtitle:needsSurface ? "需先放桌子或展示櫃" : null,
        actions:[control],
      });
      tile.dataset.cottageInventory = entry.id;
      inventory.append(tile);
    }
    if (!defs.length) inventory.append(el("div","cottage-empty",el("p","",hasAny ? "這個分類還沒有收藏。" : "小序：到星願抽卡廣場逛逛，就能獲得家具和小物唷！"),hasAny ? null : link("星願抽卡廣場","gacha")));
    inventory.scrollLeft = roller;
  }

  function editToolbar(save) {
    const room = save.cottage;
    const item = room.items.find((value)=>value.id===selected);
    const trayControl = button(trayOpen ? "收起背包" : "家具背包",()=>{
      trayOpen=!trayOpen;
      refreshRoom();
    });
    trayControl.setAttribute("aria-expanded",String(trayOpen));
    trayControl.setAttribute("aria-controls",tray.id);
    const editButtons = el("div","cottage-button-row cottage-primary-tools",
      button("復原",()=>{if(undo.length) void edit((_save,room)=>{room.items=clone(undo.at(-1));},"已復原。","undo");}),
      button("重做",()=>{if(redo.length) void edit((_save,room)=>{room.items=clone(redo.at(-1));},"已重做。","redo");}),
      trayControl,
      button("完成佈置",()=>toggleEditing(false),true),
    );
    editButtons.children[0].disabled = !undo.length;
    editButtons.children[1].disabled = !redo.length;
    const areas = button(hints ? "隱藏區域" : "顯示區域",()=>{hints=!hints;refreshRoom();});
    const zoomRow = el("div","cottage-button-row cottage-view-zoom",
      button("放大房間",()=>canvas.zoomBy(1.35)),button("縮小房間",()=>canvas.zoomBy(1/1.35)),button("全景",()=>canvas.reset()),areas,
      room.items.length ? button("清空房間",clearRoom) : null);
    controls.replaceChildren(editButtons);
    viewButtons.replaceChildren(zoomRow);
    selectTools.replaceChildren();
    if (!item) return;
    const def = model.definitions.get(item.collectionId);
    const actions = el("div","cottage-button-row",
      button("移動",()=>{moveKeys=!moveKeys;refreshRoom();}),
      button("放大",()=>adjustment(.1,false)),
      button("縮小",()=>adjustment(-.1,false)),
      def.flip ? button("左右翻轉",()=>adjustment(0,true)) : null,
      button("移至上一層",()=>void edit((_save,room)=>model.layer(room,find(room),1) || (announce("已在此圖層的最前方。"),false))),
      button("移至下一層",()=>void edit((_save,room)=>model.layer(room,find(room),-1) || (announce("已在此圖層的最後方。"),false))),
      button("收回背包",()=>void edit((_save,room)=>model.remove(room,item.id),"已將物件及附屬收藏收回背包。")),
      button("取消選取",()=>setSelected(null)),
    );
    actions.children[1].disabled = item.scale >= def.scale[1];
    actions.children[2].disabled = item.scale <= def.scale[0];
    selectTools.append(el("h3","",def.entry.name,` · ${Math.round(item.scale*100)}%`),actions);
    if (moveKeys) selectTools.append(el("div","cottage-button-row",
      ...[["向左",[-.018,0]],["向上",[0,-.018]],["向下",[0,.018]],["向右",[.018,0]]].map(([label,offset])=>button(label,()=>nudge(item.id,offset)))));
  }

  function refreshRoom() {
    if (!canvas || route !== "cottage-room") return;
    const save = current();
    if (!save) { announce(store.problem ?? "正在載入小屋…"); return; }
    const room = save.cottage;
    if (!room.items.some((item)=>item.id===selected)) selected = null;
    roomTitle.textContent = nameOf(save);
    count.textContent = `已擺放 ${room.items.length} 件`;
    welcome.textContent = room.items.length ? "歡迎回家，今晚就在這裡慢慢取暖。" : "這裡就是你的專屬小屋啦！";
    canvas.refresh(room,{ selected, editing, hints });
    tray.hidden = !editing || !trayOpen;
    viewTools.hidden = !editing;
    selectTools.hidden = !editing || !selected;
    if (editing) {
      editToolbar(save);
      if (trayOpen) renderTray(save);
    } else {
      controls.replaceChildren(el("div","cottage-button-row",
        button("佈置小屋",()=>toggleEditing(true,true),true),
        button("家具背包",()=>toggleEditing(true,true)),
        button("更改屋名",rename),
        button("和小序說話",()=>{
          if (!room.items.length && !save.acquired.some((id)=>model.definitions.has(id))) {
            showStory("小序","這裡就是你的專屬小屋啦！可以到星願抽卡廣場取得家具與小物。",
              [["留在小屋",closeStory],["前往抽卡廣場",()=>{closeStory();location.hash="gacha";},true]]);
          } else say(room.items.length ? "每一件收藏，都變成了屬於你的回憶呢！" : "這裡就是你的專屬小屋啦！想從哪件家具開始佈置呢？");
        })));
    }
    tutorial();
  }

  function renderExterior() {
    exteriorName = el("h3","","暖冬小屋");
    panel.replaceChildren(el("div","cottage-doorway",
      el("div","cottage-exterior-stage",
        art(model.layout.room.exterior,"cottage-doorway-image","亮著聖誕燈的暖冬小屋入口"),
        art("assets/story/transparent/amber.webp","cottage-exterior-resident",""),
        el("div","cottage-exterior-heading",
          exteriorName,
          el("p","","雪落下來了，小屋的燈正亮著。"))),
      el("div","cottage-doorway-copy",
        el("div","cottage-button-row",link("進入小屋","cottage-room",true),button("更改屋名",rename)))));
    refreshExterior();
  }

  function refreshExterior() {
    const save = current();
    exteriorName.textContent = save ? nameOf(save) : "暖冬小屋";
  }

  function renderInterior() {
    panel.replaceChildren();
    editing = false;
    trayOpen = false;
    selected = null;
    moveKeys = false;
    shelfBuilt = false;
    canvas = createRoomCanvas(model,{
      onSelect:setSelected,
      onMove:(id,position)=>void edit((_save,room)=>model.move(room,find(room,id),position)),
      onNudge:nudge,
      onInvalid:()=>announce("這裡不適合擺放，物件已留在原位。"),
    });
    roomTitle = el("h3","","暖冬小屋");
    welcome = el("p");
    count = el("span","cottage-count");
    controls = el("div","cottage-controls");
    viewButtons = el("div","cottage-view-buttons");
    viewTools = el("details","cottage-view-tools",el("summary","","房間視角與清空"),viewButtons);
    selectTools = el("section","cottage-selection-tools");
    selectTools.setAttribute("aria-label","選取物件工具");
    status = el("p","cottage-status");
    status.setAttribute("role","status");
    trayTabs = el("div","cottage-tabs");
    for (const [key,label] of Object.entries(tabs)) {
      const tab = button(label,()=>{category=key;renderTray(current());});
      tab.dataset.category = key;
      trayTabs.append(tab);
    }
    inventory = el("div","cottage-inventory");
    inventory.tabIndex = 0;
    inventory.setAttribute("role","region");
    inventory.setAttribute("aria-label","可擺放的家具與收藏");
    trayHint = el("p","cottage-tray-hint","左右滑動可查看其餘家具");
    tray = el("aside","cottage-tray",el("h3","","家具背包"),trayTabs,trayHint,inventory);
    tray.id = "cottage-furniture-tray";
    const area = el("div","cottage-room-area",
      el("header","cottage-room-heading",el("div","",roomTitle,welcome),count),
      canvas.viewport,controls,tray,viewTools,selectTools,status);
    panel.append(el("div","cottage-room-layout",area));
    refreshRoom();
  }

  function mount(next,target) {
    if (canvas) { canvas.destroy();canvas=null; }
    trayDrag?.abort();
    route = next;
    panel = target;
    if (next === "cottage") { renderExterior(); return true; }
    if (next === "cottage-room") { renderInterior(); return true; }
    return false;
  }

  store.subscribe((save)=>{
    const nextRoom = save?.cottage.items;
    if (lastRoom && !same(lastRoom,nextRoom) && !busy) {undo=[];redo=[];}
    lastRoom = nextRoom;
    if (route === "cottage") refreshExterior();
    else if (route === "cottage-room") refreshRoom();
  });
  story.addEventListener("close",tutorial);
  return { mount };
}
