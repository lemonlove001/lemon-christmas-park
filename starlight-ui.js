import {listLooks} from "./magic-storage.js";
import {createStarlightRules} from "./starlight-progress.js";

const el=(tag,text,className)=>{
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(className)node.className=className;
  return node;
};
const dateLabel=new Intl.DateTimeFormat("zh-Hant",{dateStyle:"medium",timeZone:"Asia/Taipei"});

export function createStarlightCollection(store,definitions,defaults) {
  const rules=createStarlightRules(definitions,defaults);
  const dialog=document.querySelector("#starlight-dialog");
  const trigger=document.querySelector("#starlight-open");
  const meter=document.querySelector("#starlight-meter");
  const collection=document.querySelector("#starlight-list");
  const notice=document.querySelector("#starlight-notice");
  const live=document.querySelector("#starlight-toast");
  let lastPlayer, lastOwned=new Set(), lookChecked, timer;
  const readState=()=>{
    try{return rules.normalize(store.current?.storyV1);}
    catch{return null;}
  };

  store.setStoryEnricher(save=>{
    try{return rules.backfill(save.storyV1,save);}
    catch{return save.storyV1;}
  });
  trigger.hidden=false;
  trigger.addEventListener("click",()=>{
    dialog.showModal();
    render();
  });

  function render() {
    const state=readState();
    const amount=rules.owned(state).length;
    meter.textContent=amount+"/"+definitions.length;
    trigger.querySelector("span").textContent=meter.textContent;
    if(!dialog.open && collection.childElementCount)return;
    const open=new Set([...collection.querySelectorAll("details[open][data-star]")].map(card=>card.dataset.star));
    const focused=collection.contains(document.activeElement)?document.activeElement.dataset.favorite:null;
    const earnedSet=new Set(rules.owned(state).map(star=>star.id));
    collection.replaceChildren(...definitions.map(star=>{
      const gained=earnedSet.has(star.id);
      const favorite=Array.isArray(state?.favoriteStarlightIds)&&state.favoriteStarlightIds.includes(star.id);
      const card=el("li",null,gained?"is-earned":"");
      const details=el(gained?"details":"div");
      if(gained){
        details.open=open.has(star.id);
        details.dataset.star=star.id;
      }
      const label=el(gained?"summary":"div",null,"starlight-heading");
      const icon=el("span",gained?"✦":"◇","starlight-icon");
      icon.setAttribute("aria-hidden","true");
      label.append(icon,el("strong",star.name),el("span",gained?(favorite?"已收藏":"已取得"):"待收集","starlight-label"));
      details.append(label,el("p",star.description));
      if(gained) {
        details.append(el("p",star.message,"starlight-blessing"));
        const timestamp=state.starlightReceipts?.[star.id]?.at;
        if(typeof timestamp==="string"&&Number.isFinite(Date.parse(timestamp)))details.append(el("small",dateLabel.format(new Date(timestamp))));
        const control=el("button",favorite?"取消收藏":"收藏星光","storybook-button");
        control.type="button";
        control.dataset.favorite=star.id;
        control.setAttribute("aria-pressed",String(favorite));
        control.addEventListener("click",()=>void store.updateStoryV1(value=>rules.toggleFavorite(value,star.id))
          .catch(()=>notice.textContent="暫時無法儲存星光收藏。"));
        details.append(control);
      }
      card.append(details);
      return card;
    }));
    if(focused)collection.querySelector("[data-favorite='"+focused+"']")?.focus();
  }

  function announce(stars) {
    clearTimeout(timer);
    live.replaceChildren(...stars.map(star=>el("div",null,"starlight-toast-row")));
    [...live.children].forEach((row,index)=>row.append(el("strong","✦ "+stars[index].name),el("span",stars[index].message)));
    timer=setTimeout(()=>live.replaceChildren(),6500);
  }

  function refresh(save) {
    const earned=rules.owned(readState());
    const fresh=earned.filter(star=>!lastOwned.has(star.id));
    if(save?.playerId===lastPlayer&&fresh.length)announce(fresh);
    lastPlayer=save?.playerId;
    lastOwned=new Set(earned.map(star=>star.id));
    render();
    if(save&&lookChecked!==save.playerId) {
      lookChecked=save.playerId;
      void listLooks().then(looks=>{
        const own=looks.filter(entry=>entry.playerId===save.playerId && entry.look?.format==="lemon-park.magic-look" &&
          entry.look.version===1 && typeof entry.createdAt==="string");
        const look=own.find(entry=>entry.storyOrigin==="random")??own[0];
        if(look)void fromLook(look);
      }).catch(()=>{});
    }
  }
  store.subscribe(refresh);
  refresh(store.current);

  function award(key,date,playerId) {
    if(!playerId)return Promise.resolve(false);
    return store.updateStoryV1((value,save)=>{
      if(save.playerId!==playerId)return value;
      const state=rules.normalize(value);
      const next=rules.award(state,{[key]:date});
      return next===state?value:next;
    }).catch(()=>{
      notice.textContent="目前無法儲存星光紀錄。";
      return false;
    });
  }
  function fromLook(look) {
    if(!look.playerId)return Promise.resolve(false);
    return store.updateStoryV1((value,save)=>{
      if(save.playerId!==look.playerId)return value;
      const state=rules.normalize(value);
      const next=rules.award(state,{"saved.dressup":look.createdAt});
      const random=look.storyOrigin==="random"&&state.flags.savedRandomDressup!==true;
      if(state.flags.savedDressup===true&&!random)return next===state?value:next;
      return {...next,flags:{...next.flags,savedDressup:true,...(random?{savedRandomDressup:true,"saved.dressup.random":true}:{})}};
    }).catch(()=>{
      notice.textContent="目前無法儲存造型與星光紀錄。";
      return false;
    });
  }
  return {
    arrive:()=>award("firstVisit.plaza",new Date().toISOString(),store.current?.playerId),
    fromLook,
    reconcile:()=>store.current?store.updateStoryV1((value,save)=>rules.backfill(value,save)).catch(()=>false):Promise.resolve(false)
  };
}
