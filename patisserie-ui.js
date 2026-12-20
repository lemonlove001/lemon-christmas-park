import { art, button, el, link } from "./festival-art.js";
import { taipeiDay } from "./festival-core.js";
import {openPatisserieDisplay} from "./patisserie-display-dialog.js";
import {presentationModes} from "./patisserie-presentation.js";
import { createPatisserieBoard } from "./patisserie-board.js";
import { createWorkshop } from "./patisserie-workshop.js";
import { openPatisseriePhoto } from "./patisserie-photo.js";

const title="檸檬的聖誕甜點店";
const base="assets/minigames/patisserie/backgrounds/";
export const pastryScenes=[
  {scene:"patisserie",name:title,background:base+"reception.webp"},
  {scene:"patisserie-orders",name:"甜蜜訂單",background:base+"reception.webp"},
  {scene:"patisserie-order",name:"甜蜜訂單・工作檯",background:base+"workbench.webp"},
  {scene:"patisserie-free",name:"自由甜點工坊",background:base+"workbench.webp"},
  {scene:"patisserie-result",name:"甜蜜訂單成果",background:base+"showcase.webp"},
  {scene:"patisserie-journal",name:"我的甜點手帳",background:base+"showcase.webp"},
  {scene:"patisserie-entry",name:"手帳作品",background:base+"showcase.webp"},
];
const sceneNames=new Set(pastryScenes.map(scene=>scene.scene));
const dateText=new Intl.DateTimeFormat("zh-TW",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Taipei"});
const mascot={
  welcome:"歡迎來到甜點店！今天想替哪位朋友製作甜甜的聖誕禮物呢？",
  lesson:"先挑甜點的基底，再選相容的奶油、內餡和裝飾。點一下裝飾可以加入，想挑位置也可以拖到頂面或側面。做好的甜點能收到手帳裡。",
  placed:"第一件裝飾放好了！想換個位置，可以把它拖到甜點的另一邊。",
  encourage:"這份甜點越來越有聖誕節的樣子了。再添一件你喜歡的裝飾吧！",
  filled:"五顆星星！今天你就是甜點店的首席甜點師！",
  finished:"客人收到你的甜點了。把這份回憶收進手帳，就能再回來看看。",
  capped:"今天的檸檬幣獎勵都領完啦，不過我們還可以繼續製作漂亮的甜點！",
  saved:"又有一份甜甜的回憶被收藏起來了！",
};
const go=scene=>{window.location.hash=scene;};

export function createPatisserieUI(festival,{showStory,closeStory,playChime}) {
  const {patisserie:model,store,artwork}=festival;
  let scene, panel, editor, editorKey, entryId, firstPlace=false;
  let preparing=false,busy=false,refreshId=null;
  let journalMode="all",sort="new";
  let boardViews=[];
  const state=()=>store.current?.patisserie;
  const quick=(label,route)=>link(label,route);
  const shop=()=>quick("返回甜點店","patisserie");
  const message=(heading,body,withMascot=false)=>showStory(heading,body,[["知道了",closeStory,true]],withMascot);

  function confirm(heading,body,actions) {
    showStory(heading,body,actions.map(([name,action,primary])=>[name,()=>{
      closeStory();if(action) action();
    },primary]),false);
  }
  async function operation(action) {
    if(busy) return;
    busy=true;
    try { return await action(); }
    catch(error) { message("小序的提醒",error.message,true); }
    finally {busy=false;}
  }

  function updateReward() {
    const save=store.current;
    if(!panel || !save) return;
    const tally=model.creditStatus(save,taipeiDay());
    for(const node of panel.querySelectorAll("[data-pastry-today]")) {
      node.replaceChildren(el("span","","小遊戲今日已領"),artwork.currency("coins",tally.coins,false),
        el("span","","／ "+model.rewards.daily_shared_cap));
    }
    for(const node of panel.querySelectorAll("[data-pastry-left]")) node.textContent="今日剩餘額度 "+tally.left+" 枚";
  }
  function daily() {
    const bar=el("div","pastry-daily");bar.dataset.pastryToday="";
    return bar;
  }
  function receptionHero(path,alt,copy,hosted=false) {
    return el("div","pastry-split pastry-reception",
      el("div","pastry-reception-stage",art(path,"pastry-scene-picture",alt),
        hosted ? art("assets/story/transparent/aurie.webp","pastry-reception-resident","") : null),
      copy);
  }
  function mascotLine(value) {
    const icon=el("span","mascot-art");icon.setAttribute("aria-hidden","true");
    return el("div","pastry-mascot",icon,el("p","",value));
  }

  function tutorial() {
    message("小序的甜點教學",mascot.lesson,true);
    void store.transact(save=>{
      if(save.patisserie.tutorial) return false;
      save.patisserie.tutorial=true;
    }).catch(()=>{});
  }
  function doorway(label,destination,image,primary=false) {
    const control=link(label,destination,primary);
    control.prepend(art(image,"pastry-doorway-icon"));
    return control;
  }
  function renderReception() {
    const current=state();
    const greeting=!current.tutorial ? mascot.welcome : current.active?.accepted ? "客人的甜點還在工作檯，隨時都能接著做。":mascot.welcome;
    const copy=el("section","pastry-salon pastry-reception-copy",mascotLine(greeting),
      el("nav","pastry-doorways",
        doorway(current.active?.accepted?"繼續甜蜜訂單":"甜蜜訂單","patisserie-orders",
          "assets/minigames/patisserie/bases/cupcake_vanilla.webp",true),
        doorway(current.free?"繼續自由甜點工坊":"自由甜點工坊","patisserie-free",
          model.assets.get("festive_bells").path),
        doorway("我的甜點手帳","patisserie-journal","assets/ui/gilded/dock-book.webp")),
      el("div","pastry-row",quick("返回小遊戲樂園","minigames"),button("小序的教學",tutorial),
        current.last ? quick("上次訂單成果","patisserie-result"):null));
    panel.replaceChildren(receptionHero(model.assets.get("reception").path,"玫瑰粉色的聖誕甜點店前廳",copy,true));
  }

  function startOrder() {
    return store.transact(save=>{
      if(save.patisserie.active) return false;
      model.startOrder(save.patisserie);
    });
  }
  function prepare(action) {
    if(preparing) return;
    preparing=true;
    const original=scene;
    panel.replaceChildren(el("p","pastry-status","正在準備工作檯…"));
    void action().then(()=>{
      preparing=false;
      if(scene===original) render();
    },error=>{
      preparing=false;
      if(scene===original && panel) panel.replaceChildren(shop(),el("p","pastry-status",error.message));
    });
  }
  function contextDetails(order,flags=null) {
    return el("ul","pastry-conditions",...order.conditions.map((condition,index)=>{
      const badge=flags ? el("span","",flags[index]?"✓":"○") : null;
      const assets=condition.asset_ids_any?.slice(0,2).map(id=>model.assets.get(id)).filter(Boolean)??[];
      const examples=assets.length?el("span","pastry-condition-art",...assets.map(asset=>art(asset.path))):null;
      const row=el("li",flags?.[index]?"is-done":"",badge,examples,el("span","",model.conditionText(condition)));
      if(flags) row.setAttribute("aria-label",(flags[index]?"已完成":"待完成")+" "+model.conditionText(condition));
      return row;
    }));
  }
  function renderOrders() {
    const active=state().active;
    if(!active) {prepare(startOrder);return;}
    const order=model.orders.get(active.guest);
    const accept=()=>void operation(async()=>{
      await store.transact(save=>{
        const offer=save.patisserie.active;
        if(offer?.id!==active.id) throw new Error("這張訂單已更換。");
        if(offer.accepted) return false;
        offer.accepted=true;
      });
      go("patisserie-order");
    });
    const portrait=order.portrait ? art(order.portrait,"pastry-order-portrait",order.character.name):null;
    const card=el("section","pastry-salon pastry-guest-card",
      el("div","pastry-guest-spread",portrait,el("div","",el("p","pastry-guest-name",order.character.emoji+" "+order.character.name),
        el("h3","",order.title),el("blockquote","",order.dialogue))),
      contextDetails(order),
      el("div","pastry-prize",el("span","","滿分可得"),artwork.currency("coins",model.rewards.max_per_order)),
      daily(),el("div","pastry-row",button(active.accepted?"繼續製作":"接受訂單",accept,true),shop()));
    panel.replaceChildren(receptionHero(model.assets.get("reception").path,"甜點店櫃台",card));
  }

  function promptSubmit(active,order) {
    if(busy) return;
    const match=model.score(active.design,order);
    confirm("確認送出甜點",`已符合 ${match.stars}／5 項條件。送出後客人就會收到這份作品。`,[
      ["繼續製作",null],["確認送出",()=>void operation(async()=>{
        await store.transact(save=>model.settle(save,active.id,taipeiDay),store.current.revision);
        playChime();go("patisserie-result");
      }),true],
    ]);
  }

  function allowSave(mode,design,result) {
    const current=state();
    if(mode==="order" && current.journal.some(entry=>entry.orderId===result.id)) {message("已收進手帳",mascot.saved,true);return;}
    if(current.journal.length>=model.limits.journal) {
      confirm("甜點手帳已滿","已有 "+model.limits.journal+" 件作品，可以先拍照或到手帳整理。",[
        ["暫不儲存",null],["拍紀念照",()=>photo(design,result?.at)],["查看手帳",()=>go("patisserie-journal"),true],
      ]);
      return;
    }
    nameForm("保存作品",design,value=>void operation(async()=>{
      await store.transact(save=>{
        const room=save.patisserie;
        const available=mode==="order" ? room.last?.id===result.id : Boolean(room.free);
        if(!available) throw new Error("工作檯已更新，請重新選擇作品。");
        model.addJournal(room,mode,value,result);
      });
      message("已保存甜點",mascot.saved,true);
    }));
  }

  function nameForm(heading,design,commit) {
    const name=el("input");
    name.maxLength=model.limits.title;name.value=design.title;name.required=true;
    const desc=el("textarea");desc.maxLength=model.limits.description;desc.value=design.description;desc.rows=3;
    const form=el("form","pastry-name-form",el("label","","甜點名稱",name),el("label","","作品介紹",desc));
    function done() {
      if(!name.value.trim()) {name.setCustomValidity("請輸入作品名稱。");name.reportValidity();return;}
      closeStory();
      commit({...design,title:name.value.trim(),description:desc.value.trim()});
    }
    name.addEventListener("input",()=>name.setCustomValidity(""));
    form.addEventListener("submit",event=>{event.preventDefault();done();});
    showStory(heading,form,[["取消",closeStory],["儲存",done,true]],false);
  }

  function photo(design,date=new Date().toISOString()) {
    openPatisseriePhoto(model,design,{nickname:store.current.nickname,date});
  }

  function renderWorkshop(mode) {
    const current=state();
    const order=current.active;
    if(mode==="order" && !order?.accepted) {
      panel.replaceChildren(el("div","pastry-salon",el("p","","請先到櫃台接受客人的訂單。"),link("查看甜蜜訂單","patisserie-orders",true),shop()));
      return;
    }
    if(mode==="free" && !current.free) {
      prepare(()=>store.transact(save=>{
        if(save.patisserie.free) return false;
        save.patisserie.free=model.design();
      }));
      return;
    }
    const key=mode==="order" ? order.id:"free";
    const lookup=value=>mode==="order" ? (value.active?.id===key ? value.active.design:null) : value.free;
    if(editor && editorKey===key) {editor.refresh(lookup(current));return;}
    editor?.destroy();
    editorKey=key;
    const template=mode==="order" ? model.orders.get(order.guest):null;
    let encouraged=false;
    editor=createWorkshop(model,{
      mode,order:template,getDesign:()=>lookup(state()),
      update:(value,expected)=>store.transact(save=>{
        const room=save.patisserie,saved=lookup(room);
        if(!saved || JSON.stringify(saved)!==JSON.stringify(expected)) throw new Error("草稿已在其他視窗更新，已載入最新版本。");
        const now=new Date().toISOString();
        firstPlace=!room.firstPlaced && value.decorations.length>0;
        if(firstPlace) room.firstPlaced=true;
        room.recentAt=now;
        if(mode==="order") room.active.design=value;
        else room.free=value;
      }),
      confirm,leave:()=>go("patisserie"),
      submit:()=>{const active=state().active;if(active) promptSubmit(active,template);},
      save:()=>allowSave("free",lookup(state())),
      photo:()=>photo(lookup(state())),
      playChime,
      notice:()=>{
        if(firstPlace) {firstPlace=false;return "小序："+mascot.placed;}
        if(!encouraged && lookup(state()).decorations.length>=3) {
          encouraged=true;
          return "小序："+mascot.encourage;
        }
        return null;
      },
    });
    panel.replaceChildren(editor.root);
  }

  function preview(design,small=false) {
    const board=createPatisserieBoard(model,{},"showcase");
    board.refresh(design);
    boardViews.push(board);
    const issue=board.viewport.dataset.presentationIssue;
    return issue && !small?el("div","pastry-preview-with-note",board.viewport,el("p","pastry-display-status",issue)):board.viewport;
  }

  function resultView(record) {
    const order=model.orders.get(record.guest);
    const saved=state().journal.some(entry=>entry.orderId===record.id);
    const tally=model.creditStatus(store.current,taipeiDay());
    const freeCaption=tally.left===0 ? mascot.capped : record.stars===5 ? mascot.filled : mascot.finished;
    const remaining=el("p","pastry-daily");remaining.dataset.pastryLeft="";
    const add=button(saved?"已保存至手帳":"保存至手帳",()=>allowSave("order",record.design,record),true);add.disabled=saved;
    const display=()=>openPatisserieDisplay(model,record.design,pick=>store.transact(save=>{
      const last=save.patisserie.last;
      if(last?.id!==record.id || JSON.stringify(last.design)!==JSON.stringify(record.design)) throw new Error("已更新最近的訂單，請重新開啟擺盤與包裝。");
      last.design.presentation=pick;
    }));
    const stars=el("div","pastry-stars",...[0,1,2,3,4].map(index=>{
      const mark=el("span",index<record.stars?"is-starred":"",index<record.stars?"★":"☆");
      mark.style.setProperty("--star-delay",index*90+"ms");return mark;
    }));
    stars.setAttribute("aria-label",record.stars+" 星");
    panel.replaceChildren(el("div","pastry-split pastry-result",preview(record.design),el("section","pastry-salon",
      el("h3","",record.design.title),el("p","",order.character.emoji+" "+order.character.name),
      el("div","pastry-result-score",stars,el("p","pastry-score",record.stars*20+"% 完成")),
      contextDetails(order,record.flags),
      el("div","pastry-result-rewards",
        el("p","pastry-prize",el("span","","實領"),artwork.currency("coins",record.coins)),remaining),
      el("div","pastry-result-comment",order.portrait?art(order.portrait,"pastry-portrait"):null,
        el("blockquote","",model.comment(record.guest,record.stars))),
      mascotLine(freeCaption),
      el("div","pastry-row pastry-result-actions",add,button("擺盤與包裝",display),button("拍紀念照",()=>photo(record.design,record.at)),
        quick(state().active?"查看進行中訂單":"下一張訂單","patisserie-orders"),shop()))));
  }

  function journalChoices(group,label,values,current,change) {
    const choices=el("fieldset","pastry-journal-choices",el("legend","",label));
    for(const [value,caption] of values) {
      const control=button(caption,()=>{
        if(value===current) return;
        change(value);
        render();
        panel.querySelector(`[data-journal-choice="${group}-${value}"]`)?.focus({preventScroll:true});
      });
      control.dataset.journalChoice=group+"-"+value;
      control.setAttribute("aria-pressed",String(value===current));
      choices.append(control);
    }
    return choices;
  }
  const journalRecord=entry=>entry.orderId ? store.current.history.find(record=>record.kind==="minigame" && record.id===entry.orderId):null;
  function renderJournal() {
    const current=state();
    const seen=current.journal.filter(entry=>journalMode==="all" || (journalMode==="favorite" ? entry.favorite : entry.mode===journalMode));
    seen.sort((a,b)=>sort==="new" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date));
    const bar=el("div","pastry-journal-toolbar",shop(),el("p","",`${current.journal.length}／${model.limits.journal} 件作品`),
      journalChoices("type","作品類型",[["all","全部"],["free","自由工坊"],["order","甜蜜訂單"],["favorite","已收藏"]],
        journalMode,value=>{journalMode=value;}),
      journalChoices("sort","日期排序",[["new","新到舊"],["old","舊到新"]],sort,value=>{sort=value;}));
    const sheet=el("div","pastry-journal-list");
    for(const entry of seen) {
      const sketch=preview(entry.design,true);
      // Only visible hand-book thumbnails request their art.
      sketch.querySelectorAll("img").forEach(img=>{img.loading="lazy";});
      const order=journalRecord(entry);
      const open=button("查看作品",()=>{entryId=entry.id;go("patisserie-entry");});
      open.setAttribute("aria-label","查看作品 "+entry.design.title);
      sheet.append(el("article","pastry-page",sketch,el("div","pastry-page-copy",
        el("h3","",entry.design.title),el("p","",entry.mode==="free" ? "自由工坊":`${model.orders.get(order.guest).character.name} · ${order.stars} 星`),
        el("time","",dateText.format(new Date(entry.date))),
        entry.favorite ? el("p","","♥ 已收藏"):null,
        open)));
    }
    if(!seen.length) sheet.append(el("p","pastry-salon",current.journal.length ? "這個分類還沒有作品。":"完成一份甜點，就能把它收進這裡。"));
    panel.replaceChildren(bar,sheet);
  }

  function editEntry(id,apply) {
    return store.transact(save=>{
      const room=save.patisserie;
      const entry=room.journal.find(item=>item.id===id);
      if(!entry) throw new Error("這份作品已從手帳移除。");
      apply(room,entry);
    });
  }
  function renderEntry() {
    const entry=state().journal.find(item=>item.id===entryId);
    if(!entry) {panel.replaceChildren(link("返回手帳","patisserie-journal",true));return;}
    const {design}=entry,order=journalRecord(entry);
    const selection=model.presentation.current(design);
    const displayName=model.assets.get(selection.asset)?.name;
    const liner=model.assets.get(model.presentation.liner(design));
    const specs=el("dl","pastry-recipe");
    for(const [label,value] of [["模式",entry.mode==="free"?"自由工坊":"甜蜜訂單"],
      ["基底",model.assets.get(design.base).name],["抹面",model.assets.get(design.frosting)?.name??"裸胚"],
      ["配方內餡",model.assets.get(design.filling)?.name??"無"],
      ["擺盤與包裝",displayName?presentationModes[selection.mode]+" · "+displayName:presentationModes.bare],
      ["紙托",liner?.name],["裝飾",design.decorations.length+" 件"],
      ["客人",order && model.orders.get(order.guest).character.name],["評分",order && (order.stars+" 星")]]) {
      if(value) specs.append(el("dt","",label),el("dd","",value));
    }
    const edit=()=>nameForm("編輯甜點名稱與介紹",design,value=>void operation(()=>
      editEntry(entry.id,(_room,item)=>{item.design.title=value.title;item.design.description=value.description;})));
    const display=()=>openPatisserieDisplay(model,design,pick=>editEntry(entry.id,(_room,item)=>{
      if(JSON.stringify(item.design)!==JSON.stringify(design)) throw new Error("手帳作品已更新，請重新開啟擺盤與包裝。");
      item.design.presentation=pick;
    }));
    const favorite=()=>void operation(()=>editEntry(entry.id,(_room,item)=>{item.favorite=!item.favorite;}));
    const duplicate=()=>confirm("複製到自由甜點工坊",state().free ? "會以這份作品取代自由工坊草稿。手帳仍保留原作品。":"會把作品複製成新的自由工坊草稿。",[
      ["取消",null],["複製並編輯",()=>void operation(async()=>{
        await editEntry(entry.id,(room,item)=>{room.free=structuredClone(item.design);});
        go("patisserie-free");
      }),true],
    ]);
    const remove=()=>confirm("刪除手帳作品","這份作品會從手帳移除。已領取的檸檬幣會保留。",[
      ["取消",null],["刪除作品",()=>void operation(async()=>{
        await editEntry(entry.id,room=>{room.journal=room.journal.filter(item=>item.id!==entry.id);});
        go("patisserie-journal");
      }),true],
    ]);
    const returnToJournal=quick("返回手帳","patisserie-journal");
    panel.replaceChildren(el("div","pastry-entry-heading",returnToJournal,el("h3","",design.title)),
      el("div","pastry-split pastry-result",preview(design),el("section","pastry-salon",
      el("p","",dateText.format(new Date(entry.date))),
      design.description ? el("p","pastry-description",design.description):null,
      specs,el("div","pastry-row pastry-result-actions",button(entry.favorite?"取消收藏":"收藏作品",favorite),button("改名與介紹",edit),
        button("擺盤與包裝",display),button("拍紀念照",()=>photo(design,entry.date),true),button("複製至自由工坊",duplicate),
        button("刪除作品",remove)))));
  }

  function render() {
    if(!panel) return;
    if(!state()) {
      panel.replaceChildren(el("p","pastry-status",store.problem || "正在準備遊園存檔…"));
      return;
    }
    for(const view of boardViews) view.destroy();
    boardViews=[];
    const current=state();
    if (scene==="patisserie") renderReception();
    if (scene==="patisserie-orders") renderOrders();
    if (scene==="patisserie-order") renderWorkshop("order");
    if (scene==="patisserie-free") renderWorkshop("free");
    if (scene==="patisserie-result") {
      if(current.last) resultView(current.last);
      else panel.replaceChildren(shop());
    }
    if (scene==="patisserie-journal") renderJournal();
    if (scene==="patisserie-entry") renderEntry();
    updateReward();
  }

  function mount(next,target) {
    if(scene===next && panel===target) return sceneNames.has(scene);
    window.clearInterval(refreshId);
    editor?.destroy();editor=null;editorKey=null;
    for(const view of boardViews) view.destroy();
    boardViews=[];
    scene=next;panel=sceneNames.has(next) ? target : null;
    if(!panel) return false;
    render();
    refreshId=window.setInterval(updateReward,30000);
    return true;
  }
  store.subscribe(render);
  return {mount,hasScene:next=>sceneNames.has(next)};
}
