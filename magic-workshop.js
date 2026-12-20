import {createLookHistory,createLookRules,initialLook} from "./magic-look.js";
import {boardPNG,download,makeBoard,makePrompt} from "./magic-reference.js";
import {importPhoto,listLooks,loadDraft,putLook,saveDraft} from "./magic-storage.js";
import {createGenerationService} from "./magic-generation.js";

const node = (tag, classes, text) => {
  const element = document.createElement(tag);
  if (classes) element.className = classes;
  if (text) element.textContent = text;
  return element;
};
const button = (text,action) => {
  const element = node("button","magic-button",text);
  element.type="button";
  element.addEventListener("click",action);
  return element;
};
const imageNode = (src,alt="") => {
  const element=node("img");
  element.src=src;
  element.alt=alt;
  return element;
};
const date = stamp => new Intl.DateTimeFormat("zh-Hant",{dateStyle:"medium"}).format(new Date(stamp));
const allowedImages = "image/png,image/jpeg,image/webp";
const jsonBlob = value => new Blob([JSON.stringify(value,null,2)+"\n"],{type:"application/json"});

export function createMagicWorkshop(legacy, storyHooks) {
  let catalogPromise;
  let destroy;
  let ticket=0;
  const load = () => catalogPromise ??= fetch("./data/dressup/magic-catalog.json")
    .then(response => {
      if (!response.ok) throw new Error("素材目錄無法載入（"+response.status+"）。");
      return response.json();
    }).catch(error => {catalogPromise=undefined;throw error;});
  return {
    mount(panel){
      const current=++ticket;
      destroy?.();
      destroy=undefined;
      legacy.mount(null);
      if (!panel) return;
      const toolbar=node("div","magic-legacy-bar");
      const host=node("div");
      const toggle=button("開啟舊版試穿紀錄",()=>show(!archived));
      toolbar.append(toggle);
      panel.replaceChildren(toolbar,host);
      let archived=false, viewTicket=0;
      async function show(showArchive){
        const view=++viewTicket;
        destroy?.();
        destroy=undefined;
        archived=showArchive;
        if (archived) {
          toggle.textContent="返回魔法造型工坊";
          legacy.mount(host);
          return;
        }
        legacy.mount(null);
        toggle.textContent="開啟舊版試穿紀錄";
        host.replaceChildren(node("p","","正在開啟魔法造型工坊…"));
        try {
          const catalog=await load();
          if (current===ticket && view===viewTicket) destroy=renderWorkshop(host,catalog,storyHooks);
        } catch (error) {
          if (current!==ticket || view!==viewTicket) return;
          host.replaceChildren(node("p","",error.message),button("重新載入素材目錄",()=>show(false)));
        }
      }
      void show(false);
    }
  };
}

function renderWorkshop(host,catalog,storyHooks) {
  const rules=createLookRules(catalog);
  const generation=createGenerationService({config:catalog.generation});
  const root=node("div","magic-shop");
  root.innerHTML=`
    <div class="magic-grid">
      <section class="magic-card magic-stage" aria-labelledby="magic-preview-title">
        <h3 id="magic-preview-title">造型預覽</h3>
        <div class="magic-theatre"><div class="magic-figure" role="img" aria-label="固定本體與已驗收圖層"></div></div>
        <label class="magic-live"><input type="checkbox"> 顯示可即時試戴的圖層</label>
        <p class="magic-layer-note"></p>
        <ul class="magic-recipe" aria-label="已選素材"></ul>
      </section>
      <section class="magic-card magic-materials" aria-labelledby="magic-materials-title">
        <h3 id="magic-materials-title">挑選素材</h3>
        <div class="magic-actions magic-main-actions"></div>
        <label class="magic-theme">主題穿搭 <select><option value="">挑選一個主題</option></select></label>
        <div class="magic-categories" role="group" aria-label="素材分類"></div>
        <div class="magic-category-heading"><h4></h4><div class="magic-actions magic-category-actions"></div></div>
        <div class="magic-items"></div>
        <details class="magic-json"><summary>造型設定 JSON</summary><div class="magic-actions"></div></details>
        <p class="magic-notice" role="status" aria-live="polite"></p>
      </section>
    </div>
    <section class="magic-card magic-reference" aria-labelledby="magic-reference-title">
      <h3 id="magic-reference-title">免費參考板</h3>
      <p>下載參考板與提示詞，即可交給支援圖片參考的生圖工具。</p>
      <div class="magic-actions"></div>
      <div class="magic-board"></div>
      <details class="magic-prompt"><summary>查看生成提示詞</summary><textarea readonly rows="6" aria-label="生成提示詞"></textarea></details>
      <details class="magic-generation"><summary>AI 直連 · 尚未啟用</summary><p>服務連接完成後，這裡會顯示生成選項。</p></details>
      <p class="magic-reference-notice" role="status" aria-live="polite"></p>
    </section>
    <section class="magic-card magic-collection" aria-labelledby="magic-collection-title">
      <h3 id="magic-collection-title">造型收藏</h3>
      <form class="magic-collection-form">
        <label>造型名稱 <input type="text" required maxlength="48" placeholder="輸入造型名稱"></label>
        <div class="magic-actions"></div>
        <p class="magic-import-note" role="status"></p>
        <div class="magic-photo"></div>
      </form>
      <p class="magic-collection-notice" role="status" aria-live="polite"></p>
      <div class="magic-favorites"></div>
    </section>`;
  host.replaceChildren(root);
  const $ = selector => root.querySelector(selector);
  const files = accept => {
    const input = node("input");
    input.type="file";
    input.accept=accept;
    input.hidden=true;
    root.append(input);
    return input;
  };
  const importedJson=files(".json,application/json");
  const importedImage=files(allowedImages);
  const pngButton=button("下載參考板 PNG",async()=>referenceAction(async()=>{
    if (board) download(await boardPNG(board),"魔法造型參考板.png");
  }));
  const actions=$(".magic-main-actions");
  const undo=button("復原",()=>history.undo());
  const redo=button("重做",()=>history.redo());
  const theme=$(".magic-theme select");
  const live=$(".magic-live input");
  const catBar=$(".magic-categories");
  const itemGrid=$(".magic-items");
  const catalogButtons=new Map();
  const nameField=$(".magic-collection input");
  const photoOutput=$(".magic-photo");
  let category="front";
  let board, boardVersion=0, makingBoard=false;
  let photo, photoURL, imageRequest=0, collectionRequest=0, savedURLs=[];
  let active=true;
  const collectionForm=$(".magic-collection-form");
  const submit=node("button","magic-button magic-primary","收藏造型");
  const mainNotice=$(".magic-notice");
  const collectionNotice=$(".magic-collection-notice");
  const referenceNotice=$(".magic-reference-notice");
  const draft=loadDraft(rules);
  const randomLooks=new WeakSet();
  if(draft?.fromRandom)randomLooks.add(draft.look);
  const history=createLookHistory(draft?.look??initialLook(),look=>{
    invalidateBoard();
    render();
    const data=rules.encode(look);
    if(randomLooks.has(look))data.storyOrigin="random";
    mainNotice.textContent=saveDraft(data)?"":"瀏覽器無法保存草稿，仍可下載造型 JSON。";
  });
  const change = (operation,message,fromRandom=false) => {
    try {
      const next=operation(history.current);
      if(fromRandom&&next!==history.current)randomLooks.add(next);
      const changed=history.commit(next);
      if (message) mainNotice.textContent=typeof message==="function"?message(changed):message;
    } catch(error) {
      mainNotice.textContent=error.message;
    }
  };
  const randomButton=button("隨機搭配",()=>change(rules.randomAll,changed=>
    changed?"已更新造型。":"目前的選項已鎖定或只剩一種搭配。",true));
  randomButton.classList.add("magic-primary");
  actions.append(randomButton,button("重設造型",()=>change(initialLook,"已重設造型。可復原上一次設定。")),undo,redo);
  const roll=button("分類隨機",()=>change(look=>rules.randomOne(look,category),changed=>
    changed?"已更換此分類。":"此分類沒有其他相容選項。",true));
  const lock=button("鎖定造型",()=>change(look=>rules.toggleLock(look,category)));
  const clear=button("清除分類",()=>change(look=>rules.choose(look,category,null)));
  $(".magic-category-actions").append(roll,lock,clear);

  for (const entry of catalog.categories) {
    const tab=button(entry.name,()=>{
      category=entry.id;
      mainNotice.textContent="";
      renderOptions();
    });
    tab.dataset.category=entry.id;
    catBar.append(tab);
    catalogButtons.set(entry.id,tab);
  }
  for (const entry of catalog.themes) theme.append(new Option(entry.name,entry.id));
  theme.addEventListener("change",()=>{
    const entry=catalog.themes.find(entry=>entry.id===theme.value);
    if (entry) {
      let omitted;
      change(look=>{
        const result=rules.applyTheme(look,entry);
        omitted=result.omitted;
        return result.look;
      },()=>omitted?entry.name+"已套用，"+omitted+" 個選項因鎖定而保留原樣。":"已套用"+entry.name+"。");
    }
    theme.value="";
  });
  live.addEventListener("change",renderFigure);
  const jsonActions=$(".magic-json .magic-actions");
  jsonActions.append(button("匯入造型 JSON",()=>importedJson.click()));
  importedJson.addEventListener("change",async()=>{
    const file=importedJson.files[0];
    importedJson.value="";
    if (!file) return;
    try {
      if (file.size>128_000) throw new Error("造型 JSON 超過 128 KB。");
      const look=rules.decode(JSON.parse(await file.text()));
      if (active) change(()=>look,"已套用匯入的造型設定。");
    } catch(error){
      mainNotice.textContent=error instanceof SyntaxError?"這個檔案不是有效的 JSON。":error.message;
    }
  });

  const promptBox=$(".magic-prompt textarea");
  const compose=button("製作魔法參考板",generateBoard);
  compose.classList.add("magic-primary");
  const copy=button("複製生成提示詞",async()=>{
    const prompt=makePrompt(rules.selected(history.current));
    try {
      await navigator.clipboard.writeText(prompt);
      referenceNotice.textContent="生成提示詞已複製。";
    } catch {
      $(".magic-prompt").open=true;
      promptBox.focus();
      promptBox.select();
      referenceNotice.textContent="提示詞已選取，可使用裝置的複製功能。";
    }
  });
  $(".magic-reference .magic-actions").append(compose,pngButton,copy,button("下載提示詞 TXT",()=>
    download(new Blob([makePrompt(rules.selected(history.current))],{type:"text/plain;charset=utf-8"}),"魔法造型提示詞.txt")),
    button("匯出造型 JSON",()=>download(jsonBlob(rules.encode(history.current)),"魔法造型.json")));
  if (generation.enabled) $(".magic-generation summary").textContent="AI 直連";
  invalidateBoard();

  submit.type="submit";
  collectionForm.querySelector(".magic-actions").append(button("匯入魔法成品",()=>importedImage.click()),submit);
  importedImage.addEventListener("change",async()=>{
    const file=importedImage.files[0];
    importedImage.value="";
    if (!file) return;
    const request=++imageRequest;
    submit.disabled=true;
    try {
      const loaded=await importPhoto(file);
      if (!active||request!==imageRequest) return;
      showPhoto(loaded);
      if (!nameField.value) nameField.value=file.name.replace(/\.[^.]+$/,"").slice(0,48);
      $(".magic-import-note").textContent="成品已匯入，可和目前的造型設定一起收藏。";
    } catch(error) {
      if (active&&request===imageRequest) $(".magic-import-note").textContent=error.message;
    } finally {
      if (active&&request===imageRequest) submit.disabled=false;
    }
  });
  collectionForm.addEventListener("submit",async event=>{
    event.preventDefault();
    const name=nameField.value.trim();
    if (!name) {nameField.focus();return;}
    const snapshot=history.current;
    const staged=photo;
    submit.disabled=true;
    try {
      const playerId=storyHooks?.playerId();
      const record={id:crypto.randomUUID(),name,look:rules.encode(snapshot),
        materialIds:rules.selected(snapshot).map(({item})=>item.id),prompt:makePrompt(rules.selected(snapshot)),
        createdAt:new Date().toISOString(),favorited:true,...(playerId?{playerId}:{}),
        ...(randomLooks.has(snapshot)?{storyOrigin:"random"}:{}),...staged};
      await putLook(record);
      storyHooks?.onSaved(record);
      if (!active) return;
      if (staged===photo) {
        showPhoto(null);
        $(".magic-import-note").textContent="";
        nameField.value="";
      }
      collectionNotice.textContent="已收藏「"+name+"」。";
      void renderCollection();
    } catch {
      collectionNotice.textContent="無法保存收藏。請確認瀏覽器允許本機儲存，且有足夠空間。";
    } finally {
      if (active) submit.disabled=false;
    }
  });

  function renderOptions() {
    const look=history.current;
    if (category!=="body" && !rules.options(category,look.body).length) category="body";
    const selected=category==="body"?"body-"+look.body:look.choices[category];
    const locked=look.locks.includes(category);
    const focused=itemGrid.contains(document.activeElement)?document.activeElement.dataset.item:undefined;
    for(const [id,tab] of catalogButtons) {
      tab.setAttribute("aria-pressed",String(id===category));
      tab.setAttribute("aria-label",look.locks.includes(id)?tab.textContent+"，已鎖定":tab.textContent);
      tab.classList.toggle("magic-locked",look.locks.includes(id));
      tab.disabled=!rules.options(id,look.body).length;
      tab.title=tab.disabled?"此本體暫無可用素材":"";
    }
    $(".magic-category-heading h4").textContent=catalog.categories.find(entry=>entry.id===category).name;
    lock.textContent=locked?"解除鎖定":"鎖定造型";
    lock.setAttribute("aria-pressed",String(locked));
    lock.disabled=!selected;
    roll.disabled=locked;
    clear.disabled=!selected||locked||category==="body";
    itemGrid.replaceChildren();
    for(const item of rules.options(category,look.body)){
      const card=button("",()=>change(state=>rules.choose(state,category,item.id)));
      card.classList.add("magic-item");
      card.setAttribute("aria-pressed",String(item.id===selected));
      card.dataset.item=item.id;
      card.disabled=locked;
      const visual=node("span","magic-thumbnail");
      if(item.thumbnail) {
        const image=imageNode(item.thumbnail);
        image.loading="lazy";
        image.decoding="async";
        visual.append(image);
      } else if(item.swatch) visual.style.background=item.swatch;
      card.append(visual,node("span","magic-item-name",item.name));
      itemGrid.append(card);
      if(focused===item.id && !card.disabled) card.focus({preventScroll:true});
    }
  }

  function renderFigure() {
    const look=history.current, choice=look.choices, layout=catalog.livePreview;
    const frame=layout.frames[look.body];
    const female=look.body==="female";
    const figure=$(".magic-figure");
    figure.style.aspectRatio=frame[2]+"/"+frame[3];
    figure.replaceChildren();
    function layer(item, container=figure, body=false) {
      const part=item.transparentLayer;
      const [x,y,w,h]=body?[0,0,...layout.canvases[look.body]]:part.rect;
      const img=imageNode(part.path,body?item.name:"");
      Object.assign(img.style,{left:(x-frame[0])/frame[2]*100+"%",top:(y-frame[1])/frame[3]*100+"%",
        width:w/frame[2]*100+"%",height:h/frame[3]*100+"%"});
      if(part.rotation) {
        const [px,py]=part.pivot??[x+w/2,y+h/2];
        img.style.transform="rotate("+part.rotation+"deg)";
        img.style.transformOrigin=(px-x)/w*100+"% "+(py-y)/h*100+"%";
      }
      container.append(img);
    }
    const dress = live.checked&&female&&choice.dress && rules.byId.get(choice.dress)?.layerStatus==="approved";
    const approvedPair=layout.approvedPairs[choice.rear]?.includes(choice.front);
    const compatibleDress=!dress||layout.hairAndDressPairs.some(parts =>
      parts[0]===choice.rear&&parts[1]===choice.front&&parts[2]===choice.dress);
    const hair = live.checked&&female&&approvedPair&&compatibleDress;
    if (hair) {
      const rear=node("div","magic-rear");
      rear.style.maskImage='url("'+layout.femaleRearMask+'")';
      figure.append(rear);
      layer(rules.byId.get(choice.rear),rear);
    }
    layer(rules.byId.get("body-"+look.body),figure,true);
    if (dress) layer(rules.byId.get(choice.dress));
    if (hair) layer(rules.byId.get(choice.front));
    $(".magic-layer-note").textContent=!live.checked?"目前顯示固定本體。選搭素材列於下方。":
      hair||dress?"已顯示通過驗收的原色圖層，其餘素材與色票見造型清單。":"這套造型的素材請查看縮圖與參考板。";
  }

  function render() {
    undo.disabled=!history.canUndo;
    redo.disabled=!history.canRedo;
    renderOptions();
    renderFigure();
    const selected=rules.selected(history.current);
    $(".magic-recipe").replaceChildren(...selected.map(({category,item})=>{
      const label=category.name+" · "+item.name+(history.current.locks.includes(category.id)?"（已鎖定）":"");
      const li=node("li","",label);
      if (item.swatch) {
        const dot=node("i");
        dot.style.background=item.swatch;
        li.prepend(dot);
      }
      return li;
    }));
    promptBox.value=makePrompt(selected);
  }

  function invalidateBoard() {
    boardVersion++;
    board=undefined;
    $(".magic-board").replaceChildren();
    pngButton.disabled=true;
    referenceNotice.textContent="";
  }

  async function referenceAction(task) {
    try {await task();}
    catch(error){referenceNotice.textContent=error.message;}
  }

  async function generateBoard() {
    if(makingBoard) return;
    makingBoard=true;
    compose.disabled=true;
    const revision=boardVersion;
    const selected=rules.selected(history.current);
    referenceNotice.textContent="正在編排參考板…";
    try {
      const canvas=await makeBoard(selected);
      if (!active||revision!==boardVersion) return;
      canvas.setAttribute("role","img");
      canvas.setAttribute("aria-label","包含 "+selected.length+" 項選擇的魔法造型參考板");
      board=canvas;
      $(".magic-board").replaceChildren(canvas);
      referenceNotice.textContent="參考板已完成，共 "+selected.length+" 項。";
      pngButton.disabled=false;
    } catch(error) {
      if(active&&revision===boardVersion) referenceNotice.textContent=error.message;
    } finally {
      makingBoard=false;
      compose.disabled=false;
    }
  }

  function showPhoto(value) {
    if(photoURL) URL.revokeObjectURL(photoURL);
    photo=value;
    photoURL=value?URL.createObjectURL(value.photo):undefined;
    photoOutput.replaceChildren(...(photoURL?[imageNode(photoURL,"待收藏的成品圖片"),
      button("移除待收藏圖片",()=>{showPhoto(null);$(".magic-import-note").textContent="";})]:[]));
  }

  async function renderCollection() {
    const request=++collectionRequest;
    try {
      const records=await listLooks();
      if(!active||request!==collectionRequest) return;
      const block=$(".magic-favorites");
      for(const url of savedURLs) URL.revokeObjectURL(url);
      savedURLs=[];
      block.replaceChildren();
      if (!records.length){block.append(node("p","","收藏的造型會出現在這裡。"));return;}
      records.sort((a,b)=>Number(b.favorited)-Number(a.favorited)||b.createdAt.localeCompare(a.createdAt));
      for(const record of records) {
        const card=node("article","magic-keepsake");
        if(record.photo) {
          const url=URL.createObjectURL(record.photo);
          savedURLs.push(url);
          card.append(imageNode(url,record.name+"的成品"));
        }
        const when=node("time","",date(record.createdAt));
        when.dateTime=record.createdAt;
        card.append(node("h4","",record.name),when,node("p","",record.materialIds.join(" · ")));
        const details=node("details");
        const prompt=node("textarea");
        prompt.readOnly=true;
        prompt.rows=4;
        prompt.setAttribute("aria-label",record.name+"的生成提示詞");
        prompt.value=record.prompt;
        details.append(node("summary","","生成提示詞"),prompt);
        const controls=node("div","magic-actions");
        controls.append(button("套用造型",()=>change(()=>rules.decode(record.look),"已套用「"+record.name+"」。")));
        if(record.photo) controls.append(button("下載成品",()=>download(record.photo,
          record.name.replace(/[\\/:*?"<>|]/g,"-")+"."+record.ext)));
        const favorite=button(record.favorited?"取消標星":"標為收藏",async()=>{
          favorite.disabled=true;
          try{await putLook({...record,favorited:!record.favorited});void renderCollection();}
          catch{collectionNotice.textContent="無法更新這筆收藏。";favorite.disabled=false;}
        });
        favorite.setAttribute("aria-pressed",String(record.favorited));
        controls.append(favorite);
        card.append(details,controls);
        block.append(card);
      }
    } catch{
      if(active) collectionNotice.textContent="瀏覽器目前無法開啟本機造型收藏。";
    }
  }
  render();
  void renderCollection();
  return ()=>{
    active=false;
    if(photoURL) URL.revokeObjectURL(photoURL);
    for(const url of savedURLs) URL.revokeObjectURL(url);
  };
}
