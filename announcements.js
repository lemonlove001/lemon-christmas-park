import {el} from "./festival-art.js";

const storagePrefix="lemon-park.announcements.read.v1.";
const dateLabel=new Intl.DateTimeFormat("zh-Hant",{dateStyle:"medium",timeZone:"Asia/Taipei"});
const hasBody=notice=>typeof notice.body==="string"&&Boolean(notice.body.trim());
const receipt=notice=>notice.id+"@"+notice.publishedAt+(hasBody(notice)?"":"#pending-body");

export function publishedAnnouncements(data,isAvailable,now=Date.now()) {
  return data.announcements.filter(notice=>notice.enabled===true &&
    (notice.publishImmediately===true || (hasBody(notice) &&
      typeof notice.publishedAt==="string" && Date.parse(notice.publishedAt)<=now &&
      (!notice.requiredFeature||isAvailable(notice.requiredFeature)))))
    .sort((a,b)=>Number(Boolean(b.pinned))-Number(Boolean(a.pinned))||
      Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
}

export function createAnnouncementBoard({isAvailable,hasScene,readerId}) {
  const dialog=document.querySelector("#announcement-dialog");
  const filters=dialog.querySelector("select");
  const list=dialog.querySelector("#announcement-list");
  let source,loading,entry;
  let targets=[];
  const temporary=new Map();
  async function read(file) {
    const response=await fetch(file);
    if(!response.ok)throw new Error("暫時無法讀取佈告欄。");
    return response.json();
  }
  function load() {
    return loading??=Promise.all([read("./data/announcements.json"),read("./data/story/02_characters.json")])
      .then(([data,{characters}])=>{
        source={data,authors:new Map(characters.map(person=>[person.id,person.name]))};
        filters.replaceChildren(new Option("全部公告",""),...data.categories.map(category=>new Option(category,category)));
        refreshBadge();
      }).catch(error=>{loading=null;throw error;});
  }
  function receipts() {
    const key=storagePrefix+(readerId()??"visitor");
    const known=temporary.get(key)??new Set();
    try {
      const values=JSON.parse(localStorage.getItem(key))??[];
      if(Array.isArray(values))for(const value of values)known.add(value);
    }catch{}
    temporary.set(key,known);
    return {key,known};
  }
  function canNavigate(note){
    return hasScene(note.targetSceneId)&&(!note.requiredFeature||isAvailable(note.requiredFeature));
  }
  function refreshTargets(){
    if(!dialog.open)return;
    for(const {note,slot} of targets){
      const ready=canNavigate(note);
      if(slot.dataset.ready===String(ready))continue;
      slot.dataset.ready=String(ready);
      const target=el(ready?"a":"button","storybook-button notice-target",ready?"前往對應場景":"籌備中");
      if(ready){
        target.href="#"+note.targetSceneId;
        target.addEventListener("click",event=>{
          if(!canNavigate(note)){
            event.preventDefault();
            refreshTargets();
            return;
          }
          dialog.close();
        });
      }else{
        target.type="button";
        target.disabled=true;
      }
      slot.replaceChildren(target);
    }
  }
  function refreshBadge(){
    refreshTargets();
    if(!entry?.isConnected||!source)return;
    const {known}=receipts();
    const count=publishedAnnouncements(source.data,isAvailable).filter(notice=>!known.has(receipt(notice))).length;
    entry.textContent=count?"活動公告 · "+count+" 則未讀":"活動公告";
  }
  function render(){
    const {data,authors}=source;
    const {key,known}=receipts();
    const visible=publishedAnnouncements(data,isAvailable).filter(note=>!filters.value||note.category===filters.value);
    targets=[];
    list.replaceChildren(...visible.map(note=>{
      const marker=el("span","notice-flags");
      if(note.pinned)marker.append(el("span","","置頂"));
      const unread=el("span","","未讀");
      if(!known.has(receipt(note)))marker.append(unread);
      const label=el("summary","notice-title",el("strong","",note.title),marker);
      const names=[note.authorId,...(note.coAuthorIds??[])].map(id=>authors.get(id)).filter(Boolean);
      const published=Date.parse(note.publishedAt);
      const card=el("details","notice-paper",label,
        el("p","notice-byline",[note.category,names.join("與"),Number.isFinite(published)?dateLabel.format(published):""].filter(Boolean).join(" · ")),
        hasBody(note)?el("p","notice-body",note.body):el("p","notice-body-pending","公告正文待提供。"));
      card.dataset.notice=note.id;
      if(note.targetSceneId){
        const slot=el("div","notice-action");
        targets.push({note,slot});
        card.append(slot);
      }
      card.addEventListener("toggle",()=>{
        if(!card.open)return;
        known.add(receipt(note));
        try{localStorage.setItem(key,JSON.stringify([...known]));}catch{}
        unread.remove();
        refreshBadge();
      });
      return card;
    }));
    if(!visible.length)list.append(el("p","notice-empty",filters.value?"此分類暫無已發布公告。":"目前沒有已發布公告。"));
    refreshTargets();
  }
  filters.addEventListener("change",()=>{if(source)render();});
  async function open(){
    filters.value="";
    filters.disabled=true;
    targets=[];
    list.replaceChildren(el("p","notice-empty","正在開啟佈告欄…"));
    if(!dialog.open)dialog.showModal();
    try{
      await load();
      filters.disabled=false;
      if(dialog.open)render();
    }catch(error){
      if(dialog.open)list.replaceChildren(el("p","notice-empty",error.message));
    }
  }
  return {
    bind(button){
      entry=button;
      entry.addEventListener("click",()=>void open());
      void load().catch(()=>{});
    },
    refreshBadge
  };
}
