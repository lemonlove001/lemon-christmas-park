import {createStoryPlayer} from "./story-player.js";
import {normalizeStory,readStory,updateStory} from "./story-progress.js";
import {createStarlightCollection} from "./starlight-ui.js";
import {winterInvitationFrom,winterInvitationId} from "./winter-invitation.js";
import {createResidentLines,meetsStoryCondition} from "./story-activities.js";
import {createWinterMemories} from "./winter-memories.js";
import {createSecretPost} from "./secret-post.js";
import {createFinaleUI} from "./finale-ui.js";
import {awardFinale,finalChapter,groupPhoto,ownsFinaleReward} from "./finale-progress.js";

const titleId="story.prologue";
const plazaMoods={
  "beat.003":{"char.lemon":"neutral"},
  "beat.004":{"char.lemon":"surprised"},
  "beat.005":{"char.lemon":"wry"},
  "beat.006":{"char.lemon":"happy"},
  "beat.007":{"char.lemon":"neutral"},
  "beat.008":{"char.lemon":"happy"}
};
const routes=new Map([
  ["scene.title","entrance"],["scene.plaza","plaza"],["scene.gacha","gacha"],["scene.cottage","cottage"],
  ["scene.bakery","patisserie"],["scene.lab","fruit-merge"],["scene.sorting","gift-sort"],
  ["scene.dressup","wardrobe"],["scene.archive","collection"]
]);
const backgrounds={
  entrance:"assets/backgrounds/entrance.webp",
  "fruit-merge":"assets/minigames/fruit_merge/backgrounds/fruit_merge_bg.webp",
  "gift-sort":"assets/minigames/gift_sort/backgrounds/gift_sort_bg.webp",
  collection:"assets/story/archive-background.webp"
};
const read = async file=>{
  const result=await fetch("./data/story/"+file);
  if(!result.ok)throw new Error("故事資料暫時無法載入。");
  return result.json();
};

export function prologueWithWelcome(story) {
  // RC2 puts the welcome after the last interactive beat in the original text.
  const paragraphs=story.sourceText.split(/\r?\n\r?\n/);
  const start=paragraphs.findIndex(text=>text.startsWith("*門後傳來"));
  if(start<0)throw new Error("RC2 序章缺少小序歡迎段落。");
  const ending=paragraphs.slice(start).map((text,index)=>{
    const id="welcome."+String(index+1).padStart(3,"0");
    const dialogue=/^\*\*(?:小序：\*\*)?「(.+?)」(?:\*\*)?$/.exec(text);
    return dialogue?{id,type:"dialogue",speaker:"小序",text:dialogue[1]}:
      {id,type:"narration",text:text.replace(/^\*|\*$/g,"")};
  });
  return {...story,script:[...story.script,...ending]};
}

function bookRoute(route) {
  if(route==="cottage-room")return "cottage";
  if(route.startsWith("patisserie-"))return "patisserie";
  return route;
}

export async function createParkStories(store,{talk,backdropFor,isFruit}) {
  const ending=Promise.all([read("10_finale.json"),read("director_letter.json")]).catch(error=>{
    console.error("主線結局資料未能載入",error);
    return null;
  });
  const mail=Promise.all([read("07_secret_letters.json"),read("08_hidden_events.json"),
    read("letter_asset_manifest.json").catch(()=>({ids:{}}))]).catch(error=>{
    console.error("冬日秘密郵局資料未能載入",error);
    return null;
  });
  const [people,scenes,assets,contract,intro,starlight,daily,mini]=await Promise.all([
    ...["02_characters.json","04_scene_events.json","asset_manifest.json","17_save_compatibility.json","03_prologue.json","06_starlight.json"].map(read),
    read("05_daily_dialogues.json"),read("09_mini_theaters.json")
  ]);
  const defaults=contract.saveContract.defaultValue;
  const pickLine=createResidentLines(daily.dialogues);
  const starIds=starlight.starlights.map(star=>star.id);
  const theaters=mini.theaters.filter(book=>book.provenance.status==="verbatim").map(book=>({
    ...book,sceneName:"冬日小劇場",confirmSkip:true
  }));
  const books=new Map(scenes.events.map(event=>[routes.get(event.sceneId),
    {...event,sceneName:scenes.scenes.find(scene=>scene.id===event.sceneId)?.name}]));
  books.set("entrance",{...prologueWithWelcome(intro.story),sceneName:"冬日邀請函",letter:winterInvitationFrom(intro.story)});
  const stars=createStarlightCollection(store,starlight.starlights,defaults);
  const initial=new Set();
  let entry, opening, active, onInvitationEnded, discovering=false;
  const player=createStoryPlayer({onProgress:write,onClose:()=>{
    updateEntry();
    if(active?.opener?.isConnected)active.opener.focus({preventScroll:true});
  }});
  const postal=await mail;
  let postOffice;
  if(postal){
    try{
      postOffice=createSecretPost({store,defaults,letters:postal[0].letters,events:postal[1].events,
        characters:people.characters,portraits:assets.characters,letterAssets:postal[2],isFruit});
    }catch(error){console.error("冬日秘密郵局未能啟用",error);}
  }
  const conclusion=await ending;
  const finale=conclusion?.[0];
  const canRead=(book,state=storyState(),save=store.current)=>
    meetsStoryCondition(book.trigger,activityContext(state,save));
  const finaleUI=finale?createFinaleUI({store,state:storyState,canRead,play:openTheater,
    chapters:[
      {...finale.chapter4,sceneId:"scene.archive",sceneName:"主線・第四章",confirmSkip:true,finaleChapter:true},
      {...finale.chapter5,sceneId:"scene.plaza",sceneName:"主線・最終章",confirmSkip:true,finaleChapter:true,cgId:groupPhoto}
    ],director:conclusion[1].directorLetter,photo:assets.cg[groupPhoto]}):null;
  createWinterMemories({theaters,assets,status,play:openTheater,ownsCg:id=>{
    const state=storyState();
    return state.unlockedCgIds.includes(id)&&(id!==groupPhoto||ownsFinaleReward(state,id));
  }});
  store.subscribe(refresh);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
  window.setInterval(refresh,60_000);
  await stars.reconcile();

  function storyState(value=store.current?.storyV1){
    try{return normalizeStory(value,defaults);}
    catch{return defaults;}
  }

  function activityContext(state=storyState(),save=store.current,allowDaytime=false) {
    return {state,allowDaytime,starIds,sceneId:entry?.book.sceneId,now:new Date(),
      history:save?.history,journal:save?.patisserie?.journal};
  }

  function dailyLine(id){
    return pickLine(id,activityContext())?.text;
  }

  function refresh(){
    updateEntry();
    const target=entry;
    const playerId=store.current?.playerId;
    if(discovering||!playerId||!target?.theaters.some(({book})=>!status(book).unlocked&&
      meetsStoryCondition(book.trigger,activityContext())))return;
    discovering=true;
    void store.updateStoryV1((value,save)=>{
      if(entry!==target||save.playerId!==playerId)return value;
      const state=normalizeStory(value,defaults);
      const context=activityContext(state,save);
      const unlocked=target.theaters.map(item=>item.book).filter(book=>
        !state.unlockedStoryIds.includes(book.id)&&!state.playedStoryIds.includes(book.id)&&meetsStoryCondition(book.trigger,context));
      return unlocked.length?{...state,unlockedStoryIds:[...state.unlockedStoryIds,...unlocked.map(book=>book.id)]}:value;
    }).catch(()=>{}).finally(()=>{
      discovering=false;
      if(entry!==target)refresh();
    });
  }

  function status(book){
    const state=storyState();
    return {...readStory(state,book.id,book.script.length),letterRead:state.readLetterIds.includes(winterInvitationId)};
  }
  const attempted=book=>initial.has((store.current?.playerId??"unsaved")+"/"+book.id);
  function updateEntry(){
    if(!entry)return;
    const {book,control}=entry;
    let state;
    try{state=status(book);}catch{state={};}
    const subject=book.id===titleId?"冬日邀請函":book.id==="event.first.plaza"?"廣場劇情":"首次相遇";
    control.hidden=book.id===titleId&&!state.unlocked&&!attempted(book);
    control.textContent=(state.completed?"重讀":state.unlocked?"繼續":"閱讀")+subject;
    let discovered=false;
    for(const item of entry.theaters) {
      const {book:theater,button}=item;
      const reading=status(theater);
      const ready=reading.unlocked||meetsStoryCondition(theater.trigger,activityContext());
      const daytime=!ready&&meetsStoryCondition(theater.trigger,activityContext(storyState(),store.current,true));
      button.hidden=!ready&&!daytime;
      button.textContent=daytime?"白天也能閱讀："+theater.title:(reading.completed?"重讀：":"閱讀：")+theater.title;
      discovered||=(ready||daytime)&&!reading.completed;
    }
    entry.discovery.hidden=!discovered;
  }

  function warning(){
    const message="可以繼續閱讀，目前無法儲存故事進度。";
    if(entry?.notice)entry.notice.textContent=message;
    player.feedback(message);
  }

  async function persist(book,action,playerId=store.current?.playerId) {
    return store.updateStoryV1((value,save)=>{
      if(save.playerId!==playerId){
        if(book.finaleChapter)throw Error("遊園存檔已切換。");
        return value;
      }
      const state=normalizeStory(value,defaults);
      if(book.finaleChapter&&!canRead(book,state,save))throw Error("主線解鎖條件尚未達成。");
      let next=updateStory(state,book.id,action);
      const cg=assets.cg[book.cgId];
      if(book.confirmSkip&&action.type==="skip"&&next.flags["skipped."+book.id]===true){
        const skipped=Array.isArray(next.skippedStoryIds)?next.skippedStoryIds:[];
        if(!skipped.includes(book.id))next.skippedStoryIds=[...skipped,book.id];
      }
      if(["finish","skip"].includes(action.type)&&next.playedStoryIds.includes(book.id)){
        if(book.id===finalChapter)next=awardFinale(next,finale.rewards);
        else if(book.confirmSkip&&cg&&!cg.reserved&&!next.unlockedCgIds.includes(book.cgId)){
          next.unlockedCgIds=[...next.unlockedCgIds,book.cgId];
        }
      }
      return JSON.stringify(next)===JSON.stringify(value)?value:next;
    });
  }

  async function write(action) {
    const reading=active;
    if(!reading)return;
    try{
      if(!reading.volatile)await persist(reading.book,action,reading.playerId);
    }catch{
      if(reading.book.finaleChapter){
        player.feedback("目前無法儲存主線進度。請再試一次。");
        return false;
      }
      reading.volatile=true;
      warning();
    }
    if(active===reading && reading.book.id===titleId && ["finish","skip"].includes(action.type)){
      const go=onInvitationEnded;
      onInvitationEnded=null;
      if(go){
        player.close();
        go(routes.get(reading.book.interaction.nextSceneId)??"park");
      }
    }
  }

  async function openTheater(book,opener){
    if(player.open||opening||document.querySelector("dialog[open]"))return;
    if(book.finaleChapter&&!canRead(book))return;
    const homeRoute=routes.get(book.sceneId);
    const backdrop=backgrounds[homeRoute]??backdropFor(homeRoute);
    const target=entry;
    const playerId=store.current?.playerId;
    let state=status(book),temporary=false;
    const guard={book};
    opening=guard;
    try{
      if(!state.unlocked){
        if(!meetsStoryCondition(book.trigger,activityContext(storyState(),store.current,true)))return;
        try{await persist(book,{type:"unlock"},playerId);}
        catch{temporary=true;}
        state=status(book);
      }
      if(entry!==target||playerId!==store.current?.playerId||document.querySelector("dialog[open]"))return;
      if(temporary&&book.finaleChapter){
        if(entry?.notice)entry.notice.textContent="目前無法儲存主線進度。請再試一次。";
        return;
      }
      active={book,volatile:temporary,playerId,opener};
      onInvitationEnded=null;
      player.openStory({story:book,characters:people.characters,assets,backdrop,position:state.position,
        visited:state.visited,replay:state.completed,autoPlay:state.auto&&!state.completed});
      if(temporary)warning();
    }finally{
      if(opening===guard)opening=null;
    }
  }

  async function start(manual,afterInvitation) {
    if(!entry||player.open||opening)return false;
    const target=entry;
    const {book}=entry;
    opening=target;
    let state,temporary=false;
    target.control.disabled=true;
    try{
      try{state=status(book);}
      catch{state=readStory(defaults,book.id,book.script.length);temporary=true;}
      if(!manual&&(state.unlocked||attempted(book)))return false;
      if(!store.current && !store.problem && book.id===titleId){
        try{await store.transact(()=>false);}
        catch{temporary=true;}
      }
      if(entry!==target)return false;
      if(!state.unlocked&&!temporary){
        try{
          const added=await persist(book,{type:"unlock"});
          if(!manual&&!added)return false;
        }catch{temporary=true;}
      }
      if(entry!==target)return false;
      if(temporary)initial.add((store.current?.playerId??"unsaved")+"/"+book.id);
      updateEntry();
      active={book,volatile:temporary,playerId:store.current?.playerId};
      onInvitationEnded=afterInvitation??(book.id===titleId&&!state.completed?(destination=>{location.hash=destination;}):null);
      player.openStory({story:book,characters:people.characters,assets,backdrop:target.backdrop,
        moods:book.id==="event.first.plaza"?plazaMoods:undefined,position:state.position,visited:state.visited,
        autoPlay:state.auto,replay:state.completed,quietCastUntil:book.id===titleId?intro.story.script.length:0,
        letterRead:state.letterRead});
      if(temporary)warning();
      return true;
    }finally{
      if(opening===target)opening=null;
      target.control.disabled=false;
    }
  }

  return {
    replayCommittee(committee,backdrop,opener){
      if(player.open||opening||document.querySelector("dialog[open]"))return;
      const book={id:committee.id,title:committee.title,sceneName:"製作委員會・秘密會議室",
        script:[...committee.messages,{id:"committee.conclusion",type:"narration",text:committee.conclusion}]};
      active={book,opener,volatile:true};
      onInvitationEnded=null;
      player.openStory({story:book,characters:[],assets,backdrop,replay:true});
    },
    mount(route,container,backdrop) {
      postOffice?.mount(route);
      if(entry){ entry.container.hidden=true;entry.container.replaceChildren(); }
      opening=active=entry=null;
      player.close();
      const book=books.get(bookRoute(route));
      if(!book||!container){
        finaleUI?.mount(route);
        return;
      }
      const control=document.createElement("button");
      control.type="button";
      control.className="story-button";
      control.addEventListener("click",()=>void start(true));
      const notice=document.createElement("p");
      notice.className="plaza-story-notice";
      notice.setAttribute("role","status");
      const resident=people.characters.find(person=>person.homeSceneId===book.sceneId)??
        (book.sceneId==="scene.sorting"?people.characters.find(person=>person.id==="char.xiaoxu"):null);
      const winter=document.createElement("div");
      winter.className="winter-story-controls";
      const discovery=document.createElement("span");
      discovery.className="winter-discovery";
      discovery.textContent="發現新的冬日故事";
      discovery.setAttribute("role","status");
      const sceneTheaters=theaters.filter(theater=>theater.sceneId===book.sceneId).map(theater=>{
        const button=document.createElement("button");
        button.className="story-button";
        button.type="button";
        button.addEventListener("click",()=>void openTheater(theater));
        return {book:theater,button};
      });
      if(resident){
        const chat=document.createElement("button");
        chat.type="button";
        chat.className="story-button";
        chat.textContent="和"+resident.name+"聊天";
        chat.addEventListener("click",()=>talk(resident));
        winter.append(chat);
      }
      winter.append(discovery,...sceneTheaters.map(item=>item.button));
      container.append(control,winter,notice);
      container.hidden=false;
      entry={book,control,notice,container,theaters:sceneTheaters,discovery,backdrop:backgrounds[bookRoute(route)]??backdrop};
      finaleUI?.mount(route,container);
      refresh();
    },
    shouldInvite(){
      const book=books.get("entrance");
      if(attempted(book))return false;
      try{return !status(book).unlocked;}
      catch{return true;}
    },
    invite(after){return start(false,after);},
    tryAuto(){return start(false);},
    postOfficeReady:Boolean(postOffice),
    dailyLine,
    residentPortrait(id) {
      const art = assets.characters[id];
      return art?.expressions[art.naturalKey]?.path;
    },
    arrive:stars.arrive,
    fromLook:stars.fromLook
  };
}
