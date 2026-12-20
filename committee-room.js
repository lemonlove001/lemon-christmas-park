import {el,link} from "./festival-art.js";
import {createLetterReader} from "./letter-reader.js";
import {normalizeStory} from "./story-progress.js";
import {committeeId,committeeRoute,committeeUnlocked,crestActivations,crestId,
  hasVisitorTitle,unlockCommittee,visitorTitle} from "./committee-progress.js";

const root="assets/story/committee/";
const clickWindow=15_000;

function press(label,callback,classes="story-button"){
  const node=el("button",classes,label);
  node.type="button";
  node.addEventListener("click",callback);
  return node;
}

function picture(path,className=""){
  const img=el("img",className);
  img.alt="";
  img.decoding="async";
  img.draggable=false;
  img.addEventListener("error",()=>img.hidden=true,{once:true});
  img.src=path;
  return img;
}

export function createCommitteeRoom({store,credits,closeCredits,play}){
  const room=document.querySelector("#"+committeeRoute);
  const host=room.querySelector("[data-committee-body]");
  const heading=room.querySelector("h2");
  const archive=document.querySelector("#committee-collection");
  const openArchive=link("秘密會議室",committeeRoute);
  const archiveBadge=el("img","committee-archive-badge");
  archiveBadge.alt="";
  archiveBadge.addEventListener("error",()=>archiveBadge.remove(),{once:true});
  archive.append(archiveBadge,openArchive);

  const creditsStatus=el("p","committee-status");
  creditsStatus.setAttribute("role","status");
  const crest=press("",()=>void activate(),"committee-crest");
  crest.dataset.creditsEmblem=crestId;
  crest.setAttribute("aria-label","製作委員會徽章");
  crest.append(el("span","committee-crest-fallback","✦"),picture(root+"committee_crest.png"));
  credits.append(el("div","committee-credit-row",crest,el("span","","樂園製作委員會")),creditsStatus);

  const reader=createLetterReader();
  const dialog=el("dialog","storybook committee-document");
  dialog.id="committee-document";
  const title=el("h2","","機密文件");
  title.id="committee-document-title";
  title.tabIndex=-1;
  dialog.setAttribute("aria-labelledby",title.id);
  const close=press("關閉",()=>dialog.close(),"storybook-button");
  const stamp=el("div","committee-stamp");
  stamp.setAttribute("aria-hidden","true");
  dialog.append(el("header","storybook-heading",title,close),stamp,reader.paper);
  document.body.append(dialog);

  let pending,loaded,rendered=false,requested=false,opening=false,firstTime=0,clicks=0,opener;
  const unlocked=()=>committeeUnlocked(store.current?.storyV1);
  const reset=()=>{firstTime=clicks=0;};
  crest.addEventListener("blur",reset);
  crest.addEventListener("keydown",event=>{
    if(event.repeat&&(event.key==="Enter"||event.key===" "))event.preventDefault();
  });
  document.addEventListener("click",event=>{
    if(!crest.contains(event.target))reset();
  },true);

  async function data(path){
    const response=await fetch("data/story/"+path);
    if(!response.ok)throw Error("會議資料暫時無法載入。");
    return response.json();
  }
  function load(){
    return pending??=Promise.all([data("committee.json"),data("17_save_compatibility.json"),
      data("committee_asset_manifest.json").catch(()=>({})),data("committee_members.json").catch(()=>({members:[]}))])
      .then(([{committee},contract,assets,{members}])=>{
      if(committee.id!==committeeId||committee.trigger.target!==crestId||committee.trigger.value!==crestActivations||
        committee.reward.id!==visitorTitle.id||committee.messages.length!==16||committee.files.length!==3){
        throw Error("會議原稿的索引不完整。");
      }
      loaded={committee,defaults:contract.saveContract.defaultValue,assets,members};
      return loaded;
    }).catch(error=>{pending=null;throw error;});
  }
  const asset=file=>loaded?.assets[file]?.path??root+file;

  async function activate(){
    if(opening)return;
    const now=performance.now();
    if(!clicks||now-firstTime>clickWindow){firstTime=now;clicks=0;}
    if(++clicks<crestActivations)return;
    reset();
    opening=true;
    creditsStatus.textContent="";
    const owner=store.current?.playerId;
    try{
      const {committee,defaults}=await load();
      if(store.problem)throw Error(store.problem);
      if(!store.current&&!owner)await store.transact(()=>false);
      const playerId=owner??store.current?.playerId;
      if(!playerId)return;
      await store.updateStoryV1((value,save)=>{
        if(save.playerId!==playerId)return value;
        const state=normalizeStory(value,defaults);
        const next=unlockCommittee(state,committee,crestActivations);
        return next===state?value:next;
      });
      if(store.current?.playerId===playerId&&unlocked()){
        closeCredits();
        location.hash=committeeRoute;
      }
    }catch{creditsStatus.textContent="暫時無法開啟這份紀錄，請稍後再試。";}
    finally{opening=false;}
  }

  function openDocument(file,control){
    if(!unlocked()||dialog.open)return;
    opener=control;
    title.textContent=file.title;
    stamp.replaceChildren(el("span","committee-stamp-label","機密"),picture(asset("confidential_stamp.png")));
    reader.configure({
      id:file.id,title:file.title,paragraphs:file.body.split(/\r?\n\r?\n/),signature:[file.author],
      theme:{paper:"#fff7e9",ivory:"#f1dfcb",gold:"#9c6c42",rose:"#8a3d50"}
    },{opened:true,actions:[]});
    dialog.showModal();
    reader.showPaper({focus:true});
  }
  dialog.addEventListener("close",()=>{
    if(dialog.open)return;
    reader.reset();
    stamp.replaceChildren();
    opener?.focus({preventScroll:true});
    opener=null;
  });

  function render(){
    const {committee,members}=loaded;
    room.querySelector("[data-committee-portrait]").replaceChildren(picture(asset("committee_room_bg.png")));
    const frame=picture(asset("committee_title_frame.png"));
    heading.before(frame);
    void frame.decode().then(()=>heading.parentElement.classList.add("committee-frame-ready")).catch(()=>{
      heading.parentElement.classList.add("committee-frame-fallback");
    });
    const byName=new Map(members.map(member=>[member.displayName,member]));
    const speakers=[...new Set(committee.messages.map(message=>message.speaker))];
    const roster=members.length?el("section","committee-roster",el("h4","","委員會成員"),
      el("ul","",...members.map(member=>el("li","",picture(member.avatar,"committee-avatar"),
        el("strong","",member.displayName),el("span","",member.role))))):null;
    const log=el("ol","committee-chat-log",...committee.messages.map(message=>{
      const member=byName.get(message.speaker);
      const item=el("li","committee-message",member?picture(member.avatar,"committee-avatar"):null,
        el("div","committee-message-body",el("span","committee-speaker",message.speaker),el("p","",message.text)));
      if(member)item.dataset.member=member.id;
      item.dataset.beat=message.id;
      item.dataset.tone=String(speakers.indexOf(message.speaker)%4);
      return item;
    }));
    const showAgain=play?press("重播會議",()=>play(committee,asset("committee_room_bg.png"),showAgain)):null;
    const chat=el("article","committee-panel committee-chat",
      el("header","committee-panel-heading",el("h3","",committee.title),showAgain),roster,log,
      el("p","committee-conclusion",committee.conclusion));
    const folders=el("aside","committee-panel committee-folders",el("h3","","機密文件"),
      el("ul","",...committee.files.map(file=>{
        const control=press(file.title,()=>openDocument(file,control),"committee-folder");
        control.dataset.fileId=file.id;
        const art=picture(asset("committee_folder.png"));
        const number=el("span","committee-folder-no","文件 "+file.id.split(".").at(-1));
        control.prepend(art,number);
        control.setAttribute("aria-label",file.title);
        return el("li","",control);
      })));
    host.replaceChildren(folders,chat);
    rendered=true;
  }

  async function enter(){
    if(!unlocked()||rendered||requested)return;
    requested=true;
    host.replaceChildren(el("p","committee-status","正在開啟會議紀錄…"));
    try{
      await load();
      if(unlocked()&&location.hash==="#"+committeeRoute)render();
    }catch{
      if(location.hash==="#"+committeeRoute){
        host.replaceChildren(el("p","committee-status","暫時無法讀取會議紀錄。"),
          press("再試一次",()=>void enter()));
      }
    }finally{requested=false;}
  }

  function refresh(){
    archive.hidden=!unlocked();
    const badgeEarned=hasVisitorTitle(store.current?.storyV1);
    archiveBadge.hidden=!badgeEarned;
    if(badgeEarned&&!archiveBadge.hasAttribute("src"))archiveBadge.src=root+"secret_visitor_badge.png";
    if(!unlocked()&&location.hash==="#"+committeeRoute&&!room.hidden){
      if(dialog.open)dialog.close();
      location.hash="collection";
    }
  }
  store.subscribe(refresh);
  refresh();
  return {unlocked,enter};
}
