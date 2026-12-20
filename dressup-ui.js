import {art,button,el} from "./festival-art.js";
import {hairSlots,hex,options,palette,skinColors} from "./dressup-core.js";
import {createDressRenderer} from "./dressup-render.js";
import {createDressStage} from "./dressup-stage.js";

const sections={face:"捏臉",hair:"髮型",clothes:"服飾",accessories:"配件",presets:"家族預設",saved:"我的角色"};
const bodyNames={female:"女本體",male:"男本體"};
const rebuilding="換裝素材重製中";
const minmax=(value,min,max)=>Math.min(max,Math.max(min,value));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

export function createWardrobeUI(festival,{showStory,closeStory,map}) {
  const {store,wardrobe:model}=festival;
  const painter=createDressRenderer(model);
  let stage,panel,root,menu,drawer,status,controls,toolRow,archive,selected,detailSection,bodyButtons;
  let tab="clothes",slot="dress",collection="characters",busy=false,lastSignature;
  let query="",style="",color="",bodyFilter="current",hairTab="all",lastPlayer;
  let undo=[],redo=[];
  let expanded=true,detailsOpen={};
  const state=()=>store.current?.dressup;
  const look=()=>state()?.drafts[state().current]??model.starter("female");
  const note=line=>{if(status)status.textContent=line;};
  const find=(view,id=selected)=>view.pieces.find(part=>part.id===id);
  const bodyLabel=id=>bodyNames[id]??"";

  async function change(mutate,message="已儲存試穿草稿。",{remember=true,expected=null}={}) {
    if(busy || !state()) return false;
    busy=true;
    try {
      const result=await store.transact(save=>{
        const before=structuredClone(save.dressup);
        if(expected && !same(before.drafts[before.current],expected))throw Error("穿搭已在其他視窗更新，請重新選取。");
        mutate(save.dressup);
        if(same(before,save.dressup))return false;
        return before;
      });
      if(!result)return false;
      if(remember){undo.push(result);if(undo.length>25)undo.shift();redo=[];}
      note(message);
      return result;
    }catch(error){note(error.message);return false;}
    finally{busy=false;if(panel)showTools();}
  }
  const edit=(mutate,message,opts)=>change(value=>mutate(value.drafts[value.current]),message,opts);
  async function replay(source,destination){
    if(!source.length)return;
    const snapshot=source.at(-1);
    const previous=await change(state=>Object.assign(state,structuredClone(snapshot)),"已載入這一步的穿搭。",{remember:false});
    if(previous){source.pop();destination.push(previous);if(panel)showTools();}
  }
  function confirm(title,text,label,action){
    showStory(title,text,[["取消",closeStory], [label,()=>{closeStory();void action();},true]],false);
  }

  function choice(text,active,action){
    const control=button(text,action,active);control.setAttribute("aria-pressed",String(active));return control;
  }
  function popChoice(text,selection,change) {
    const select=el("select");
    for(const [value,label] of selection){
      const option=el("option","",label);option.value=value;select.append(option);
    }
    select.addEventListener("change",()=>change(select.value));
    return el("label","dress-field",el("span","",text),select);
  }
  function disclosure(title,key,...content){
    const value=el("details","dress-disclosure",el("summary","",title),...content);
    value.open=Boolean(detailsOpen[key]);
    value.addEventListener("toggle",()=>{detailsOpen[key]=value.open;});
    return value;
  }

  function showTools(){
    const data=state();
    const available=model.hasMaterials(look());
    const random=button("隨機搭配",()=>void change(s=>{s.drafts[s.current]=model.dressRandom(s.current);},"已試穿隨機搭配。"));
    const portrait=button("紀念照",photo,true);
    for(const control of [random,portrait]){
      control.disabled=!available;
      if(!available)control.title=rebuilding;
    }
    toolRow.replaceChildren(button("復原",()=>void replay(undo,redo)),button("重做",()=>void replay(redo,undo)),
      button("還原",()=>confirm("還原目前本體","將目前本體的草稿還原為起點，可使用復原取回。","確認還原",()=>editReset())),
      random,portrait);
    toolRow.children[0].disabled=!undo.length||busy;
    toolRow.children[1].disabled=!redo.length||busy;
    for(const b of bodyButtons.children){
      const on=data?.current===b.dataset.body;
      b.setAttribute("aria-pressed",String(on));
      b.classList.toggle("is-primary",on);
    }
  }
  const editReset=()=>change(s=>{s.drafts[s.current]=model.starter(s.current);},"已還原目前本體。");

  function select(id) {
    selected=id;
    stage.focusPart(id);
    if(panel)renderSelected();
  }
  function mutatePart(id,patch) {
    void edit(draft=>{
      const part=find(draft,id);
      if(!part)return;
      Object.assign(part,patch);
    });
  }
  function range(label,value,min,max,step,commit,preview=null){
    const field=el("input");field.type="range";field.min=min;field.max=max;field.step=step;field.value=value;
    const count=el("output","",String(value));
    const box=el("label","dress-field",el("span","",label," ",count),field);
    field.setAttribute("aria-label",label);
    field.addEventListener("input",()=>{
      count.textContent=field.value;
      preview?.(Number(field.value));
    });
    field.addEventListener("change",()=>commit(Number(field.value)));
    return box;
  }
  function tintField(label,value,apply,picks=[],preview=null){
    const color=el("input");
    color.type="color";color.value=value;color.setAttribute("aria-label",label+"色票");
    const code=el("input");
    code.type="text";code.value=value;code.maxLength=7;code.pattern="#[0-9a-fA-F]{6}";
    code.spellcheck=false;code.setAttribute("aria-label",label+" HEX");
    color.addEventListener("input",()=>{code.value=color.value;preview?.(color.value);});
    color.addEventListener("change",()=>apply(color.value));
    function save(){
      if(hex(code.value)){color.value=code.value;apply(code.value.toLowerCase());}
      else {code.value=color.value;note("請輸入 6 位 HEX 色碼，例如 #D996A8。");}
    }
    code.addEventListener("change",save);
    code.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();save();}});
    const tray=el("div","dress-swatches");
    for(const [name,value] of picks){
      const control=button(name,()=>apply(value));
      control.setAttribute("aria-label",label+" "+name);
      control.style.setProperty("--color",value);control.title=name;
      tray.append(control);
    }
    return el("fieldset","dress-tint",el("legend","",label),el("div","dress-color-row",color,code),picks.length?tray:null);
  }
  function tick(label,value,action){
    const input=el("input");input.type="checkbox";input.checked=value;input.addEventListener("change",()=>action(input.checked));
    return el("label","dress-switch",input,el("span","",label));
  }
  function renderSelected(){
    const view=look(),part=find(view),asset=part&&model.items.get(part.asset);
    detailSection.replaceChildren();
    if(!part||!asset){detailSection.hidden=true;return;}
    detailSection.hidden=false;
    const bounds=model.moveBounds(view,asset);
    const steps=[
      ["左移",()=>mutatePart(part.id,{x:minmax(part.x-12,bounds[0],bounds[1])})],
      ["右移",()=>mutatePart(part.id,{x:minmax(part.x+12,bounds[0],bounds[1])})],
      ["上移",()=>mutatePart(part.id,{y:minmax(part.y-12,bounds[2],bounds[3])})],
      ["下移",()=>mutatePart(part.id,{y:minmax(part.y+12,bounds[2],bounds[3])})],
      ["放大",()=>mutatePart(part.id,{scale:minmax(part.scale+.1,...asset.scale)})],
      ["縮小",()=>mutatePart(part.id,{scale:minmax(part.scale-.1,...asset.scale)})],
      ["左轉",()=>mutatePart(part.id,{angle:((part.angle+525)%360)-180})],
      ["右轉",()=>mutatePart(part.id,{angle:((part.angle+555)%360)-180})],
      ["左右翻轉",()=>mutatePart(part.id,{flip:!part.flip})],
      ["往前移",()=>mutatePart(part.id,{layer:Math.min(4,part.layer+1)})],
      ["往後移",()=>mutatePart(part.id,{layer:Math.max(-4,part.layer-1)})],
    ];
    detailSection.append(el("div","dress-toolbar",el("strong","",asset.name),el("small","",Math.round(part.scale*100)+"% ・ "+Math.round(part.angle)+"°"),
      button("還原建議位置",()=>{
        const [x,y]=model.pivot(view,asset);
        mutatePart(part.id,{x,y,scale:1,angle:0,flip:false,layer:0});
      }),
      button("移除",()=>void edit(draft=>{draft.pieces=draft.pieces.filter(row=>row.id!==part.id);selected=null;}))),
      disclosure("精細調整","piece-tools",el("div","dress-toolbar",...steps.map(([label,action])=>button(label,action))),
        range("透明度",part.opacity,.12,1,.01,value=>mutatePart(part.id,{opacity:value}))));
  }

  function live(mutate){
    const preview=structuredClone(look());
    mutate(preview);stage.update(preview,selected);
  }
  const picks=palette.slice(0,9).map((value,i)=>[["金砂","霧玫瑰","莓粉","酒紅","墨灰","薰衣草","暮藍","松針","嫩綠"][i],value]);

  function faceControls(){
    const view=look(),applied=model.resolved(view,slot);
    const dyes=el("div","dress-settings");
    const isOpen=["right","left"].map(side=>applied?.fits[view.body].parts.some(part=>part.dye?.eye===side));
    if(slot==="eyes" && applied){
      dyes.append(tick("同步左右瞳色",view.eyes.sync,on=>void edit(next=>{next.eyes.sync=on;if(on)next.eyes.left=next.eyes.right;})));
      const apply=(id,label)=>tintField(label,view.eyes[id],value=>void edit(next=>{next.eyes[id]=value;if(next.eyes.sync)next.eyes.left=value;}),
        picks,value=>live(next=>{next.eyes[id]=value;if(next.eyes.sync)next.eyes.left=value;}));
      if(view.eyes.sync && isOpen.some(Boolean))dyes.append(apply("right","雙眼虹膜"));
      if(!view.eyes.sync) {
        dyes.append(isOpen[0]?apply("right","角色右眼（畫面左）"):el("p","","角色右眼為閉眼，停用虹膜染色。"));
        dyes.append(isOpen[1]?apply("left","角色左眼（畫面右）"):el("p","","角色左眼為閉眼，停用虹膜染色。"));
      }else if(!isOpen.some(Boolean))dyes.append(el("p","","閉眼造型停用虹膜染色。"));
    }
    if(slot==="brows" && applied){
      dyes.append(tick("眉色隨前髮",view.brow.follow,on=>void edit(next=>{next.brow.follow=on;})));
      if(!view.brow.follow)dyes.append(tintField("獨立眉色",view.brow.color,value=>void edit(next=>{next.brow.color=value;}),picks));
    }
    const data=view.geometry[slot];
    if(data && applied) {
      const adjust=(draft,key,value)=>{draft.geometry[slot][key]=value;};
      const fix=(key,v)=>void edit(next=>adjust(next,key,v));
      dyes.append(disclosure("五官位置與大小","face-geometry",
        range("大小",data.size,.82,1.17,.01,v=>fix("size",v),v=>live(draft=>adjust(draft,"size",v))),
        range("上下位置",data.y,-15,15,1,v=>fix("y",v),v=>live(draft=>adjust(draft,"y",v))),
        slot==="eyes"?range("眼距",view.geometry.gap,-13,13,1,v=>void edit(draft=>{draft.geometry.gap=v;}),v=>live(draft=>{draft.geometry.gap=v;})):null,
        button("五官復位",()=>void edit(draft=>{draft.geometry[slot]={size:1,y:0};if(slot==="eyes")draft.geometry.gap=0;}))));
    }
    dyes.append(disclosure("膚色","skin",tintField("膚色",view.skin,value=>void edit(next=>{next.skin=value;}),
      Object.entries(skinColors),value=>live(next=>{next.skin=value;}))));
    return dyes;
  }

  function hairControls(){
    const view=look(), linked=view.hairs.sync;
    const id=linked?"all":hairSlots.includes(hairTab)?hairTab:slot;
    const current=view.hairs[id];
    const canDye=key=>model.resolved(view,key)?.fits[view.body].parts.some(part=>part.dye?.kind==="hair");
    const hasMask=id==="all"?hairSlots.some(canDye):canDye(id);
    if(!model.hasMaterials(view))return null;
    const update=(key,value,draft)=>{
      const dye=draft.hairs[id];dye[key]=value;
      if(key==="start")dye.end=Math.max(dye.end,value);
      if(key==="end")dye.start=Math.min(dye.start,value);
    };
    const commit=(key,value)=>void edit(draft=>update(key,value,draft));
    const field=(key,label)=>tintField(label,current[key],value=>commit(key,value),picks,value=>live(draft=>update(key,value,draft)));
    return disclosure("髮色與挑染","hair-dye",
      tick("同步前髮、後髮與髮束",linked,on=>void edit(next=>{
        if(!on) for(const key of hairSlots) next.hairs[key]={...next.hairs.all};
        next.hairs.sync=on;
      })),
      !linked?el("div","dress-toolbar",...hairSlots.map(key=>choice(options[key],key===id,()=>{hairTab=key;renderDrawer();}))):null,
      hasMask?el("div","dress-settings",
        tick("髮根到髮尾漸層",current.gradient,on=>commit("gradient",on)),
        field("color",current.gradient?"髮根色":"單色髮色"),
        current.gradient?el("div","dress-settings",field("tail","髮尾色"),
          range("漸層起始",current.start,0,100,1,v=>commit("start",v),v=>live(draft=>update("start",v,draft))),
          range("漸層過渡",current.end,0,100,1,v=>commit("end",v),v=>live(draft=>update("end",v,draft)))):null,
        tick("內層挑染",current.innerOn,on=>commit("innerOn",on)),current.innerOn?field("inner","內層色"):null,
        tick("指定髮束挑染",current.strandOn,on=>commit("strandOn",on)),current.strandOn?field("strand","髮束色"):null,
        button("還原目前髮色",()=>void edit(next=>{next.hairs[id]=model.starter(next.body).hairs.all;}))):
        el("p","","目前髮層沒有可染色的遮罩，請先穿戴相容的髮型。"));
  }

  function wear(asset){
    void edit(view=>{
      if(model.sections.accessories.includes(asset.slot)||asset.slot==="makeup"){
        selected=model.piece(view,asset.id).id;
      }else view.slots[asset.slot]=view.slots[asset.slot]===asset.id?null:asset.id;
    });
  }
  function tileGrid(){
    const view=look();
    const search=query.trim().toLocaleLowerCase("zh-Hant");
    const visible=[...model.items.values()].filter(asset=>asset.slot===slot &&
      (bodyFilter==="all" || asset.models.includes(bodyFilter==="current"?view.body:bodyFilter)) &&
      (!style||style===asset.style)&&(!color||color===asset.color)&&
      (!search||[asset.name,...asset.tags,asset.color].join(" ").toLocaleLowerCase("zh-Hant").includes(search)));
    const list=el("div","dress-items");
    for(const asset of visible){
      const equipped=view.slots[asset.slot]===asset.id||view.pieces.some(part=>part.asset===asset.id);
      const image=art(asset.thumb,"dress-tile-img");image.loading="lazy";
      const control=button(asset.name,()=>wear(asset));
      control.dataset.dressAsset=asset.id;
      control.disabled=!asset.models.includes(view.body);
      control.setAttribute("aria-label",asset.name+(control.disabled?"（本體不相容）":equipped?"（已穿戴）":""));
      control.classList.toggle("is-primary",equipped);
      control.prepend(image);
      list.append(control);
    }
    if(!visible.length)list.append(el("p","",model.items.size?"此條件下沒有相容的款式。":rebuilding));
    return list;
  }
  function catalog(){
    const view=look(),categories=model.sections[tab];
    const title=el("h4","",options[slot]);
    const categoriesBar=el("div","dress-toolbar dress-subtabs",...categories.map(key=>choice(options[key],key===slot,()=>{
      slot=key;query="";color="";style="";if(hairSlots.includes(key))hairTab=key;renderDrawer();
    })));
    const result=tileGrid();
    const list=el("div","",result);
    const search=el("input");search.type="search";search.value=query;search.placeholder="搜尋素材名稱";
    search.setAttribute("aria-label","搜尋素材名稱");
    const filter=(label,rows,value,set)=>{
      const field=popChoice(label,rows,next=>{set(next);list.replaceChildren(tileGrid());});
      field.querySelector("select").value=value;
      return field;
    };
    search.addEventListener("input",()=>{query=search.value;list.replaceChildren(tileGrid());});
    const related=[...model.items.values()].filter(asset=>asset.slot===slot);
    const values=key=>[["","全部"],...[...new Set(related.map(asset=>asset[key]))].map(value=>[value,value])];
    const filters=el("div","dress-toolbar",search,
      filter("風格",values("style"),style,v=>style=v),filter("顏色",values("color"),color,v=>color=v),
      filter("適用本體",[["current","目前本體"],["all","全部本體"],...Object.entries(bodyNames)],bodyFilter,v=>bodyFilter=v));
    const removable=Boolean(view.slots[slot]);
    const dormant=view.slots.dress && ["top","bottom"].includes(slot);
    const using=view.pieces.length>0&&(tab==="accessories"||tab==="face");
    const equipped=using?popChoice("已穿戴的配件與妝飾",[["","選取物件"],...view.pieces.map((row,index)=>[row.id,
      (index+1)+" · "+(model.items.get(row.asset)?.name??row.asset)])],id=>select(id||null)):null;
    if(equipped)equipped.querySelector("select").value=selected??"";
    return el("section","",categoriesBar,title,filters,
      dormant?el("p","","目前穿著洋裝，移除後會恢復原有上下身。"):null,
      removable?button("移除"+options[slot],()=>void edit(draft=>{draft.slots[slot]=null;})):null,
      equipped,list,tab==="face"?faceControls():tab==="hair"?hairControls():null);
  }

  function presetList(){
    if(!model.presets.length)return el("p","",rebuilding);
    return el("section","dress-preset-list",...model.presets.map(preset=>{
      const card=el("article","dress-card",el("h4","",preset.name),el("p","",preset.description),
        preset.notes?.length?el("p","dress-callout","待補｜"+preset.notes.join("、")):null,
        button("試穿"+preset.name,()=>void change(value=>{
          const outfit=model.applyPreset(preset);
          value.current=outfit.body;value.drafts[outfit.body]=outfit;selected=null;
        },"已試穿「"+preset.name+"」的預設。"),true));
      card.dataset.family=preset.id;
      return card;
    }));
  }
  function nameDialog(title,initial,apply) {
    const field=el("input");field.type="text";field.maxLength=24;field.value=initial;
    const form=el("form","",el("label","","名稱",field));
    function commit(){
      const name=field.value.trim();
      if(!name){field.reportValidity();return;}
      closeStory();
      void apply(name);
    }
    field.required=true;
    form.addEventListener("submit",event=>{event.preventDefault();commit();});
    showStory(title,form,[["取消",closeStory],["儲存",commit,true]],false);
    field.focus();
  }
  function storedCard(item) {
    const data=state(),category=collection,displayed=category==="characters"&&data.avatar===item.id;
    const card=el("article","dress-card",el("h4","",item.name),
      el("p","",bodyLabel(item.look.body)+(displayed?" ・ 目前遊客分身":"")),
      el("div","dress-toolbar",
        button("載入",()=>void change(saved=>{
          saved.current=item.look.body;saved.drafts[saved.current]=structuredClone(item.look);selected=null;
        },"已穿上「"+item.name+"」。"),true),
        button("改名",()=>nameDialog("更改名稱",item.name,name=>change(value=>{const row=value[category].find(r=>r.id===item.id);if(row)row.name=name;}))),
        button("複製",()=>nameDialog("複製收藏",item.name.slice(0,21)+" 副本",name=>change(value=>model.saveNamed(value[category],name,item.look)))),
        category==="characters"?button(displayed?"取消分身":"設為分身",()=>void change(saved=>{saved.avatar=displayed?null:item.id;},
          displayed?"已取消遊客分身。":"已更新遊客分身。")):null,
        button("刪除",()=>confirm("刪除「"+item.name+"」","將刪除這份收藏，可在本次試衣時使用復原取回。","確認刪除",()=>change(saved=>{
          saved[category]=saved[category].filter(row=>row.id!==item.id);
          if(saved.avatar===item.id)saved.avatar=null;
        })))));
    card.dataset.dressSaved=item.id;
    return card;
  }
  function savedList(){
    const saved=state(),list=saved?.[collection]??[];
    const prior=saved?.archive;
    const save=button(collection==="characters"?"儲存角色":"儲存穿搭",()=>{
      const category=collection;
      nameDialog(category==="characters"?"儲存目前角色":"儲存目前穿搭","",name=>change(value=>{
        model.saveNamed(value[category],name,value.drafts[value.current]);
      },"已保存「"+name+"」。"));
    },true);
    save.disabled=!model.hasMaterials(look());
    if(save.disabled)save.title=rebuilding;
    function downloadArchive(){
      const url=URL.createObjectURL(new Blob([JSON.stringify(prior,null,2)],{type:"application/json"}));
      const link=el("a");link.href=url;link.download="lemon-park-wardrobe-v1.5-archive.json";
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
    }
    return el("section","",
      el("div","dress-toolbar",
        choice("角色收藏",collection==="characters",()=>{collection="characters";renderDrawer();}),
        choice("穿搭收藏",collection==="outfits",()=>{collection="outfits";renderDrawer();}),
        save),
      el("div","dress-archive",...list.map(storedCard),!list.length?el("p","",model.items.size?"這裡還沒有收藏。":rebuilding):null),
      prior?el("section","dress-card",el("h4","","舊版換裝封存"),
        el("p","",prior.characters.length+" 份角色、"+prior.outfits.length+" 份穿搭與男女草稿已保存。封存作品暫停套用。"),
        prior[collection].length?el("ul","",...prior[collection].map(record=>el("li","",record.name))):null,
        button("匯出舊版換裝封存",downloadArchive)):null);
  }

  function photo(){
    const copy=structuredClone(look()),holder=el("div","dress-photo");
    const options=[["boutique","換裝小舖"],["park","聖誕樂園地圖"],["transparent","透明角色"]];
    const picker=popChoice("紀念照背景",options,()=>void preview());
    const backgrounds={boutique:model.background,park:map.image,transparent:null};
    const img=el("img");img.alt="目前穿搭的紀念照";
    const anchor=el("a","story-button is-primary","下載 PNG");anchor.download="lemon-park-look.png";
    const progress=el("p","", "正在繪製紀念照…");
    holder.append(picker,progress,img,anchor);
    let serial=0,url;
    async function preview(){
      const ticket=++serial;anchor.hidden=true;
      try {
        const canvas=await painter.picture(copy,backgrounds[picker.querySelector("select").value]);
        const file=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
        if(!file)throw Error("圖片無法匯出");
        if(ticket!==serial || !holder.isConnected)return;
        if(url)URL.revokeObjectURL(url);
        url=URL.createObjectURL(file);
        img.src=anchor.href=url;anchor.hidden=false;progress.hidden=true;
      }catch(error){progress.textContent="紀念照無法載入，請再試一次。";progress.hidden=false;}
    }
    showStory("角色紀念照",holder,[["關閉紀念照",closeStory,true]],false);
    document.querySelector("#story-dialog").addEventListener("close",()=>{serial++;if(url)URL.revokeObjectURL(url);},{once:true});
    void preview();
  }

  function renderDrawer(){
    for(const control of menu.children)control.setAttribute("aria-pressed",String(control.dataset.tab===tab));
    const resolved=tab==="presets"?presetList():tab==="saved"?savedList():catalog();
    archive.replaceChildren(resolved);
  }
  function refresh(){
    if(!panel)return;
    const view=look();
    if(!find(view))selected=null;
    stage.update(view,selected);
    const missing=model.loss(view);
    if(missing.length)note("部分素材目前未上架，已以安全的預設顯示。原配置仍保留。");
    showTools();renderSelected();renderDrawer();
  }

  function mount(target){
    if(stage){stage.destroy();stage=null;}
    panel=target;
    if(!target)return;
    root=el("div","dress-studio");
    status=el("p","dress-status");status.setAttribute("role","status");
    selected=null;
    stage=createDressStage(model,painter,{onSelect:select,onError:note,
      onCommit:(part,before)=>void edit(view=>{
        const current=find(view,part.id);
        if(!same(current,before))throw Error("這件配件已更新，請重新選取。");
        Object.assign(current,part);
      })});
    bodyButtons=el("div","dress-toolbar dress-bodies",...Object.entries(bodyNames).map(([id,name])=>{
      const control=button(name,()=>void change(value=>{value.current=id;selected=null;},"已切換"+name+"。"));
      control.dataset.body=id;return control;
    }));
    toolRow=el("div","dress-toolbar");
    detailSection=el("section","dress-selected");
    function adjustZoom(action){
      const level=action();
      note(level===1?"已還原舞台取景。":"已調整舞台取景。");
      zoomOut.disabled=level<=.72;
      zoomIn.disabled=level>=1.28;
    }
    const zoomIn=button("放大畫布",()=>adjustZoom(()=>stage.zoomBy(.14)));
    const zoomOut=button("縮小畫布",()=>adjustZoom(()=>stage.zoomBy(-.14)));
    const zoomReset=button("還原畫布",()=>adjustZoom(()=>stage.resetZoom()));
    const current=el("section","dress-preview",bodyButtons,stage.root,
      el("div","dress-toolbar",zoomIn,zoomOut,zoomReset),
      toolRow,status,detailSection);
    archive=el("div","dress-drawer-content");
    menu=el("div","dress-toolbar dress-tabs",...Object.entries(sections).map(([id,title])=>{
      const control=choice(title,id===tab,()=>{
        tab=id;slot=model.sections[id]?.[0];query="";style="";color="";
        if(!expanded)fold.click();
        renderDrawer();
      });
      control.dataset.tab=id;return control;
    }));
    const fold=button(expanded?"收合素材":"展開素材",()=>{
      expanded=!expanded;archive.hidden=!expanded;fold.textContent=expanded?"收合素材":"展開素材";
      fold.setAttribute("aria-expanded",String(expanded));
    });
    fold.setAttribute("aria-expanded",String(expanded));
    archive.hidden=!expanded;
    const mascot=el("span","mascot-art");mascot.setAttribute("aria-hidden","true");
    drawer=el("section","dress-drawer",
      el("div","dress-drawer-head",el("h3","","衣櫥"),fold),
      el("div","dress-mascot",mascot,el("p","","F03 單件試穿｜附件女本體")),menu,archive);
    root.append(current,drawer);
    panel.replaceChildren(root);
    refresh();
  }
  store.subscribe(save=>{
    const player=save?.playerId;
    if(lastPlayer && player!==lastPlayer){undo=[];redo=[];}
    lastPlayer=player;
    const signature=JSON.stringify(save?.dressup);
    if(signature===lastSignature)return;
    lastSignature=signature;
    if(panel)refresh();
  });
  function avatar(){
    const data=state(),selected=data?.characters.find(row=>row.id===data.avatar);
    if(!selected)return null;
    const box=el("div","dress-avatar",el("span","","遊客分身　"+selected.name));
    void painter.profile(box,selected.look).catch(()=>{box.querySelector("canvas")?.remove();});
    return box;
  }
  return {mount,avatar};
}

