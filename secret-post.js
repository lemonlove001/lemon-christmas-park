import {el,art} from "./festival-art.js";
import {createLetterReader} from "./letter-reader.js";
import {collectorTitle,createSecretPostRules,letterIds} from "./secret-post-rules.js";

const root="assets/story/letters/";
const hotspotArt={
  amon:"assets/items/gifts/gift_box.webp",
  xiaoxu:"assets/story/xiaoxu-neutral.webp"
};
const hints=[
  "廣場上，有人也想歇一會兒。","禮物之中，藏著一份私心。","試著把造型交給一點運氣。",
  "研究成果藏在一次次實驗裡。","有些甜點，是特地留下來的。","先聽聽另一位居民的心事。",
  "小屋窗邊的光很溫暖。","廣場的角落，似乎有小小的腳印。"
];
function control(label,task,className="storybook-button") {
  const button=el("button",className,label);
  button.type="button";
  button.addEventListener("click",task);
  return button;
}
function image(src,classes){
  const node=art(src,classes);
  node.decoding="async";
  node.addEventListener("error",()=>node.remove(),{once:true});
  return node;
}
function dialogFrame(id,title,closeLabel) {
  const name=el("h2","",title);
  name.id=id+"-title";
  name.tabIndex=-1;
  const dialog=el("dialog","storybook postal-dialog");
  dialog.id=id;
  dialog.setAttribute("aria-labelledby",name.id);
  dialog.append(el("header","storybook-heading",name,control(closeLabel,()=>dialog.close())));
  document.body.append(dialog);
  return {dialog,name};
}

export function createSecretPost({store,defaults,letters,events,characters,portraits,letterAssets,isFruit}) {
  const rules=createSecretPostRules(letters,events,defaults,isFruit);
  const eventsByLetter=new Map(events.map(event=>[event.unlocks[0],event]));
  const residents=new Map(characters.map(character=>[character.id,character]));
  const albumTrigger=document.querySelector("#secret-post-open");
  const album=dialogFrame("secret-post-album","冬日密信收藏冊","關閉");
  const cover=image(root+"album_cover.png","postal-cover");
  const total=el("strong","","0/"+letters.length);
  const completed=el("p","postal-completed","已讀完八封密信，取得「冬日秘密收藏家」。");
  const count=el("p","postal-count","已收藏 ",total);
  count.setAttribute("aria-live","polite");
  const cards=el("ol","postal-cards");
  const progress=el("progress","postal-progress");
  progress.max=letters.length;
  progress.setAttribute("aria-label","密信尋獲進度");
  album.dialog.append(el("div","postal-album-banner",cover,el("div","",count,progress,completed)),cards);
  const viewer=dialogFrame("secret-post-letter","冬日密信","返回收藏冊");
  const reader=createLetterReader();
  const readingArea=reader.paper.querySelector(".letter-paper");
  const scrollHint=el("p","postal-scroll-hint","向下捲動可閱讀署名與附註");
  function reflectScroll(){
    scrollHint.hidden=readingArea.scrollHeight-readingArea.clientHeight-readingArea.scrollTop<12;
  }
  readingArea.addEventListener("scroll",reflectScroll,{passive:true});
  new ResizeObserver(reflectScroll).observe(readingArea);
  const feedback=el("p","postal-feedback");
  feedback.setAttribute("role","status");
  const dialogue=el("blockquote","postal-discovery-quote");
  const openButton=control("拆開信封",()=>void unfold());
  const skip=control("略過拆信動畫",showPaper);
  const sender=el("p","postal-sender");
  const stage=el("div","postal-stage",dialogue,sender,reader.envelope,el("div","postal-opening-actions",openButton,skip));
  viewer.dialog.append(stage,reader.paper,feedback);
  const toast=el("p","postal-toast");
  toast.setAttribute("role","status");
  document.querySelector("#park-notices").append(toast);

  let reading,previousCard,track,loop,player,known="",scene,hotspots,lastLemon=0,clicks=0,toastTimer;
  const status=()=>{
    try{return rules.normalize(store.current?.storyV1);}
    catch{return null;}
  };

  async function change(owner,action){
    if(!owner)return false;
    return store.updateStoryV1((value,save)=>{
      if(save.playerId!==owner)return value;
      const state=rules.normalize(value);
      const next=rules.reconcile(state,save,action);
      return next===state?value:next;
    });
  }

  function refresh(save){
    const state=status();
    const ids=letterIds(state);
    const scope=letters.filter(letter=>ids.includes(letter.id));
    const token=JSON.stringify([scope.map(letter=>[letter.id,state.readLetterIds.includes(letter.id)]),
      state?.secretPostOffice?.titleIds?.includes(collectorTitle)===true]);
    total.textContent=scope.length+"/"+letters.length;
    progress.value=scope.length;
    albumTrigger.querySelector("span").textContent=total.textContent;
    completed.hidden=!state?.secretPostOffice?.titleIds?.includes(collectorTitle);
    if(album.dialog.open&&known!==token){
      const focused=cards.contains(document.activeElement)?document.activeElement.dataset.letterId:null;
      cards.replaceChildren(...letters.map((letter,index)=>card(letter,hints[index],ids.includes(letter.id),
        state?.readLetterIds.includes(letter.id))));
      if(focused)cards.querySelector('[data-letter-id="'+focused+'"]')?.focus({preventScroll:true});
      known=token;
    }
    if(reading&&reading.owner!==save?.playerId)viewer.dialog.close();
    if(save?.playerId&&save.playerId===player){
      const added=scope.filter(letter=>!track.has(letter.id));
      if(added.length){
        toast.textContent=added.length===1?"收到一封冬日密信。可到奇遇圖鑑拆閱。":"收到 "+added.length+" 封冬日密信。可到奇遇圖鑑拆閱。";
        clearTimeout(toastTimer);
        toastTimer=setTimeout(()=>toast.textContent="",5500);
      }
    }
    player=save?.playerId;
    track=new Set(ids);
    if(!state||!save||loop||rules.reconcile(state,save)===state)return;
    loop=true;
    void change(save.playerId).catch(()=>{}).finally(()=>{
      loop=false;
      if(store.current!==save)refresh(store.current);
    });
  }

  function card(letter,hint,unlocked,wasRead){
    const item=el("li","postal-card");
    item.dataset.state=unlocked?(wasRead?"read":"unread"):"locked";
    if(!unlocked){
      item.append(el("span","postal-card-mark","◇"),el("h3","","未尋獲的密信"),el("p","",hint));
      return item;
    }
    const artPath=letterAssets.ids?.[letter.authorId]?.seal;
    const stamp=el("span","postal-card-mark","✦");
    stamp.setAttribute("aria-hidden","true");
    if(artPath)stamp.append(image(artPath,"postal-card-wax"));
    const label=wasRead?"重讀":"拆閱";
    const action=control(label,()=>openLetter(letter));
    action.dataset.letterId=letter.id;
    action.setAttribute("aria-label",label+"〈"+letter.title+"〉");
    item.append(stamp,el("p","postal-card-author",residents.get(letter.authorId)?.name),
      el("h3","",letter.title),el("p","postal-letter-state",wasRead?"已讀":"未讀"),action);
    return item;
  }

  function openLetter(letter){
    const state=status();
    const owner=store.current?.playerId;
    if(!owner||viewer.dialog.open||!letterIds(state).includes(letter.id))return;
    const wasRead=state.readLetterIds.includes(letter.id);
    const author=residents.get(letter.authorId)?.name;
    const artPaths=letterAssets.ids?.[letter.authorId]??{};
    previousCard=letter.id;
    reading={letter,owner,wasRead,phase:"ready"};
    feedback.textContent="";
    viewer.name.textContent=letter.title;
    sender.textContent=author+"寄來的密信";
    const discovery=eventsByLetter.get(letter.id);
    dialogue.replaceChildren(el("p","",discovery.dialogue),el("cite","",author));
    const theme=letter.theme;
    reader.configure({id:letter.id,title:letter.title,paragraphs:letter.body.split(/\r?\n\r?\n/),
      signature:[letter.signature],postscript:"P.S. "+letter.ps,
      theme:{paper:theme.paper,ivory:theme.paper,gold:"#ad8147",rose:"#834759",wax:theme.seal},
      art:{...artPaths,paperStyle:letter.authorId==="char.lime"?"grid":letter.authorId==="char.xiaoxu"?"diary":"classic"},
      envelope:{label:"拆開"+author+"的信封",ribbon:false}},
    {opened:wasRead,onOpen:()=>void unfold(),actions:[{
      label:wasRead?"返回收藏冊":"標記已讀",primary:true,onActivate:event=>void finishReading(event.currentTarget)
    }]});
    reader.paper.querySelector(".letter-actions").prepend(scrollHint);
    viewer.dialog.style.setProperty("--postal-accent",theme.color);
    viewer.dialog.dataset.letterPhase="envelope";
    stage.hidden=false;
    openButton.hidden=false;
    skip.hidden=true;
    reader.showEnvelope(true);
    album.dialog.close();
    viewer.dialog.showModal();
    viewer.name.focus({preventScroll:true});
  }

  async function unfold(){
    if(reading?.phase!=="ready")return;
    const current=reading;
    current.phase="opening";
    openButton.hidden=true;
    skip.hidden=false;
    if(await reader.unfold(!current.wasRead)&&reading===current&&current.phase==="opening")showPaper();
  }
  function showPaper(){
    if(reading?.phase!=="opening"||!viewer.dialog.open)return;
    reading.phase="paper";
    viewer.dialog.dataset.letterPhase="paper";
    stage.hidden=true;
    reader.showPaper({focus:true});
    reflectScroll();
  }
  async function finishReading(button){
    if(reading?.phase!=="paper"||button.disabled)return;
    const current=reading;
    if(current.wasRead){viewer.dialog.close();return;}
    button.disabled=true;
    try{
      await change(current.owner,{readId:current.letter.id});
      if(reading===current&&status()?.readLetterIds.includes(current.letter.id))viewer.dialog.close();
    }catch{
      if(reading===current)feedback.textContent="暫時無法儲存已讀紀錄，請再試一次。";
    }finally{button.disabled=false;}
  }
  function openAlbum(){
    if(document.querySelector("dialog[open]")||albumTrigger.closest("[hidden]"))return;
    album.dialog.showModal();
    known="";
    refresh(store.current);
    const previous=cards.querySelector('[data-letter-id="'+previousCard+'"]');
    (previous??album.name).focus({preventScroll:true});
    previousCard=null;
  }
  viewer.dialog.addEventListener("close",()=>{
    if(viewer.dialog.open)return;
    reading=null;
    reader.reset();
    openAlbum();
  });
  albumTrigger.addEventListener("click",openAlbum);
  albumTrigger.hidden=false;
  store.subscribe(refresh);
  refresh(store.current);

  function discover(action) {
    void change(store.current?.playerId,{sceneId:scene,...action}).catch(()=>{
      toast.textContent="暫時無法儲存這份發現，請再試一次。";
      clearTimeout(toastTimer);
      toastTimer=setTimeout(()=>toast.textContent="",5500);
    });
  }
  function resetClicks(){lastLemon=clicks=0;}
  document.addEventListener("click",event=>{
    if(!event.target.closest?.("[data-postal-hotspot=lemon]"))resetClicks();
  },true);
  function hotspot(id,label,task){
    const button=control("",task,"postal-hotspot postal-hotspot-"+id);
    button.dataset.postalHotspot=id;
    button.setAttribute("aria-label",label);
    return button;
  }

  return {
    mount(route){
      hotspots?.remove();
      resetClicks();
      scene=({plaza:"scene.plaza",gacha:"scene.gacha",cottage:"scene.cottage","cottage-room":"scene.cottage"})[route];
      if(!scene)return;
      const header=document.querySelector("#venue .scene-head");
      const mountPoint=route==="cottage"?document.querySelector(".cottage-exterior-stage"):
        route==="cottage-room"?document.querySelector(".cottage-room-heading"):header;
      hotspots=el("div","postal-hotspots");
      if(route==="plaza"){
        const lemon=hotspot("lemon","檸檬",()=>{
          const now=performance.now();
          clicks=now-lastLemon<=1800?clicks+1:1;
          lastLemon=now;
          if(clicks===5){resetClicks();discover({clickTarget:"char.lemon",clickCount:5});}
        });
        const lemonArt=portraits["char.lemon"]?.expressions?.neutral?.path;
        lemon.append(lemonArt?image(lemonArt,""):el("span","","檸檬"));
        lemon.addEventListener("blur",resetClicks);
        const xiaoxu=hotspot("xiaoxu","角落的小序",()=>discover({objectKey:"secret.letter.xiaoxu"}));
        xiaoxu.append(image(hotspotArt.xiaoxu,""));
        hotspots.append(lemon,xiaoxu);
      }else if(route==="gacha"){
        const gift=hotspot("amon","角落的禮物盒",()=>discover({objectKey:"secret.letter.amon"}));
        gift.append(image(hotspotArt.amon,""));
        hotspots.append(gift);
      }else{
        const lamp=hotspot("lamp","點亮窗燈",()=>{
          lamp.setAttribute("aria-pressed","true");
          discover({objectKey:"secret.cottageLampFallback"});
        });
        lamp.setAttribute("aria-pressed",String(status()?.flags["secret.cottageLampFallback"]===true));
        const lantern=image("assets/ui/gilded/cottage-window-lantern.png","");
        lantern.classList.add("postal-lantern");
        lamp.append(lantern);
        hotspots.append(lamp);
      }
      (mountPoint??header).append(hotspots);
    }
  };
}
