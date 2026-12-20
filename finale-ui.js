import {el} from "./festival-art.js";
import {createLetterReader} from "./letter-reader.js";
import {directorLetterId,ownsFinaleReward,plazaLight,winterCard} from "./finale-progress.js";
import {cardTitle,framePath,makeCardPreview,saveCardPng} from "./winter-card.js";

const artRoot="assets/story/finale/";
function button(label,callback,classes="storybook-button"){
  const node=el("button",classes,label);
  node.type="button";
  node.addEventListener("click",callback);
  return node;
}
function frame(id,title){
  const heading=el("h2","",title);
  heading.id=id+"-title";
  heading.tabIndex=-1;
  const dialog=el("dialog","storybook finale-dialog");
  dialog.id=id;
  dialog.setAttribute("aria-labelledby",heading.id);
  dialog.append(el("header","storybook-heading",heading,button("關閉",()=>dialog.close())));
  document.body.append(dialog);
  return {dialog,heading};
}

export function createFinaleUI({store,state,canRead,chapters,play,director,photo}) {
  const archive=document.querySelector("#finale-collection");
  const [fourth,last]=chapters;
  const title=el("h3","","主線回顧");
  const memorabilia=el("h4","","冬日紀念");
  const archiveFourth=button("",()=>void play(fourth,archiveFourth),"story-button");
  const archiveFinal=button("重讀："+last.title,()=>void play(last,archiveFinal),"story-button");
  const plaza=button("",()=>void play(last,plaza),"story-button is-primary");
  plaza.dataset.finaleEntry=last.id;
  archiveFourth.dataset.finaleEntry=fourth.id;
  const openCard=button(cardTitle,openWinterCard,"story-button");
  const openMail=button("來自園長的信",openDirector,"story-button");
  archive.append(title,el("div","finale-choices",archiveFourth,archiveFinal),
    memorabilia,el("div","finale-choices",openCard,openMail));

  const star=el("div","plaza-wish-star");
  star.setAttribute("aria-hidden","true");
  const starImage=el("img");
  starImage.alt="";
  starImage.addEventListener("error",()=>{starImage.hidden=true;star.classList.add("plaza-star-fallback");},{once:true});
  star.append(starImage);
  document.querySelector("#venue-art").append(star);
  let onPlaza=false;

  const winter=frame("finale-winter-card",cardTitle);
  const card=makeCardPreview();
  const cardNotice=el("p","finale-feedback");
  cardNotice.setAttribute("role","status");
  const favorite=button("收藏紀念卡",()=>void toggleFavorite());
  const exportButton=button("下載 PNG",async()=>{
    cardNotice.textContent="";
    exportButton.disabled=true;
    try{await saveCardPng(photo.original);}
    catch{cardNotice.textContent="暫時無法下載 PNG，請再試一次。";}
    finally{exportButton.disabled=card.image.hidden;}
  },"storybook-button storybook-primary");
  card.image.addEventListener("error",()=>{
    card.image.hidden=true;
    exportButton.disabled=true;
    cardNotice.textContent="原始合照暫時無法顯示，紀念卡已保留。";
  });
  card.frame.addEventListener("error",()=>{card.frame.hidden=true;card.card.classList.add("finale-card-fallback");});
  winter.dialog.append(card.card,el("div","finale-actions",favorite,exportButton),cardNotice);
  winter.dialog.addEventListener("close",()=>{card.image.removeAttribute("src");openCard.focus({preventScroll:true});});

  const mail=frame("finale-director-letter","來自園長的信");
  mail.dialog.classList.add("postal-dialog");
  const reader=createLetterReader();
  const hint=el("p","finale-signature-note","署名待園長確認");
  const letterNotice=el("p","finale-feedback");
  letterNotice.setAttribute("role","status");
  let reading,phase="closed";
  const alternate=button("拆開信封",()=>void unfold());
  const skip=button("略過拆信動畫",showPaper);
  const stage=el("div","postal-stage",reader.envelope,el("div","postal-opening-actions",alternate,skip));
  mail.dialog.append(hint,stage,reader.paper,letterNotice);
  mail.dialog.addEventListener("close",()=>{
    if(mail.dialog.open)return;
    phase="closed";
    reader.reset();
    openMail.focus({preventScroll:true});
  });

  const owned=id=>ownsFinaleReward(state(),id);
  function refresh(){
    const current=state();
    const chapter4=canRead(fourth);
    const finished=current.playedStoryIds.includes(last.id)&&owned(plazaLight);
    const completed=current.playedStoryIds.includes(fourth.id);
    const lit=owned(plazaLight);
    archive.hidden=!chapter4&&!finished;
    archiveFourth.hidden=!chapter4;
    archiveFourth.textContent=(completed?"重讀：":"閱讀：")+fourth.title;
    archiveFinal.hidden=!finished;
    title.hidden=!chapter4&&!finished;
    openCard.hidden=!owned(winterCard);
    openMail.hidden=!owned(directorLetterId);
    memorabilia.hidden=openCard.hidden&&openMail.hidden;
    plaza.hidden=!canRead(last);
    plaza.textContent=finished?"重讀："+last.title:"點亮願望之星";
    star.hidden=!onPlaza;
    star.dataset.lit=String(lit);
    if(onPlaza&&lit&&!starImage.hasAttribute("src"))starImage.src=artRoot+"wish_star.png";
    const saved=current.finale?.favoriteCard===true;
    favorite.textContent=saved?"取消收藏":"收藏紀念卡";
    favorite.setAttribute("aria-pressed",String(saved));
  }
  store.subscribe(refresh);
  refresh();

  function openWinterCard(){
    if(!owned(winterCard)||document.querySelector("dialog[open]"))return;
    cardNotice.textContent="";
    card.image.hidden=false;
    exportButton.disabled=false;
    card.image.src=photo.path;
    if(!card.frame.hasAttribute("src"))card.frame.src=framePath;
    winter.dialog.showModal();
    winter.heading.focus({preventScroll:true});
  }
  async function toggleFavorite(){
    const owner=store.current?.playerId;
    try{
      await store.updateStoryV1((value,save)=>{
        if(save.playerId!==owner||!ownsFinaleReward(value,winterCard))return value;
        return {...value,finale:{...value.finale,favoriteCard:!value.finale.favoriteCard}};
      });
    }catch{cardNotice.textContent="暫時無法儲存收藏，請再試一次。";}
  }
  function openDirector(){
    if(!owned(directorLetterId)||document.querySelector("dialog[open]"))return;
    // This RC2 letter separates its Markdown title, paragraphs and final signature block.
    const [, ...parts]=director.body.split(/\r?\n\r?\n/);
    const signature=parts.pop().split(/\r?\n/);
    const wasRead=state().readLetterIds.includes(directorLetterId);
    reading={owner:store.current?.playerId,wasRead};
    phase="ready";
    reader.configure({id:director.id,title:director.title,paragraphs:parts,signature,theme:{
      paper:"#fff8e8",ivory:"#f7ebd6",gold:"#b0874c",rose:"#a46a79",wax:"#cc8f9f"
    },art:{seal:artRoot+"director_seal.png",corner:artRoot+"director_corner.png"},
    envelope:{label:"拆開園長寄來的信封",ribbon:false}},
    {opened:wasRead,onOpen:()=>void unfold(),actions:[{
      label:wasRead?"完成閱讀":"標記已讀",primary:true,onActivate:event=>void finishLetter(event.currentTarget)
    }]});
    stage.hidden=false;
    alternate.hidden=false;
    skip.hidden=true;
    letterNotice.textContent="";
    reader.showEnvelope(true);
    mail.dialog.showModal();
    mail.heading.focus({preventScroll:true});
  }
  async function unfold(){
    if(phase!=="ready")return;
    const opened=reading;
    phase="opening";
    alternate.hidden=true;
    skip.hidden=false;
    if(await reader.unfold(!opened.wasRead)&&reading===opened)showPaper();
  }
  function showPaper(){
    if(phase!=="opening")return;
    phase="paper";
    stage.hidden=true;
    reader.showPaper({focus:true});
  }
  async function finishLetter(control){
    if(phase!=="paper"||control.disabled)return;
    const opened=reading;
    control.disabled=true;
    try{
      if(!opened.wasRead)await store.updateStoryV1((value,save)=>{
        if(save.playerId!==opened.owner||!ownsFinaleReward(value,directorLetterId)||
          value.readLetterIds.includes(directorLetterId))return value;
        return {...value,readLetterIds:[...value.readLetterIds,directorLetterId]};
      });
      if(reading===opened)mail.dialog.close();
    }catch{letterNotice.textContent="暫時無法儲存已讀狀態，請再試一次。";}
    finally{control.disabled=false;}
  }

  return {
    mount(route,container){
      onPlaza=route==="plaza";
      if(onPlaza)container?.append(plaza);
      refresh();
    }
  };
}
