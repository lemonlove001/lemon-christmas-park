import {art,button,el,link} from "./festival-art.js";
import {taipeiDay} from "./festival-core.js";
import {giftAids} from "./gift-sort-save.js";

export const giftScene={scene:"gift-sort",name:"小序的禮物整理術"};
const aidNames={undo:"復原",shuffle:"重新洗牌",stash:"暫時收納"};
const time=ms=>{
  if(ms===null)return "—";
  const seconds=Math.floor(ms/1000);
  return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
};
function speak(line){
  const mascot=el("span","mascot-art");
  mascot.setAttribute("aria-hidden","true");
  const quote=el("p","",line);
  quote.setAttribute("role","status");
  return el("div","gift-mascot",mascot,quote);
}

export function createGiftSortUI(festival,{showStory,closeStory,playChime}) {
  const {giftSort:model,patisserie,store,engine,artwork}=festival;
  const {config,icons,modes,themes,themeById}=model;
  let panel=null,events,interval,view="entry",busy=false,epoch=0,result=null;
  let difficulty,themed,runningSince=null,timedId=null,paused=true,line="",warned=false,currentTimer=null;
  const state=()=>store.current?.giftSort;
  const run=()=>state()?.active;
  const credit=()=>store.current?patisserie.creditStatus(store.current,taipeiDay()):null;
  const remaining=()=>credit()?.left??patisserie.rewards.daily_shared_cap;
  const elapsed=value=>value.elapsed+(runningSince!==null&&timedId===value.id?Math.max(0,Math.floor(performance.now()-runningSince)):0);
  const stop=()=>{runningSince=null;timedId=null;};
  const startClock=value=>{timedId=value.id;runningSince=performance.now();};
  const message=(title,text)=>showStory(title,text,[["知道了",closeStory,true]],false);

  function rules(){
    if(view==="play")pause();
    const list=el("div","gift-help",
      el("p","","挑選沒有被上層遮住的方牌。收納欄最多七張，集齊三張相同圖案就會自動消除。"),
      el("p","","復原、重新洗牌、暫時收納每局各可成功使用一次。復原會回到上次選牌前，已使用的輔助次數會保留。"),
      el("p","","暫存最多三張，點擊暫存牌即可送回。盤面和兩個收納區都清空才算通關。遊玩時間只供個人紀錄使用。"));
    showStory("整理方法",list,[["知道了",closeStory,true]],false);
  }

  function meterForDisplay(){
    const used=credit()?.coins??0,cap=patisserie.rewards.daily_shared_cap;
    const progress=el("progress");
    progress.max=cap;progress.value=used;
    progress.setAttribute("aria-label","今日共用遊戲獎勵");
    return el("section","gift-reward",el("div","gift-reward-label",el("strong","","今日遊戲獎勵"),
      artwork.currency("coins",used,false),el("span","","／"+cap)),progress,
      el("p","",remaining()?"今日剩餘 "+remaining()+" 枚":"今日仍可繼續遊玩。"));
  }

  function records(){
    const summary=store.current?model.summary(store.current):null;
    const rows=[...modes.values()].map(level=>{
      const stats=summary?.difficulties[level.id];
      return el("li","",el("strong","",level.label+"・"+level.name),
        el("span","", "通關 "+(stats?.wins??0)+" 次 · 最快 "+time(stats?.best??null)+" · 無輔助 "+time(stats?.unassisted??null)));
    });
    showStory("個人遊戲紀錄",el("div","gift-records",el("p","", "累計遊玩 "+(summary?.plays??0)+" 局 · 消除 "+(summary?.groups??0)+" 組"),
      el("ul","",...rows)),[["關閉",closeStory,true]],false);
  }

  function entryChoices(name,label,value,options,onChange) {
    const group=el("fieldset","gift-choice-set",el("legend","",label));
    for(const option of options) {
      const input=el("input");
      input.type="radio";
      input.name=name;
      input.value=option.id;
      input.checked=value===option.id;
      input.addEventListener("change",()=>{if(input.checked)onChange(input.value);});
      group.append(el("label","gift-choice",input,option.content));
    }
    return group;
  }

  function entry(){
    currentTimer=null;
    const value=state(),last=store.current?model.summary(store.current).last:null;
    panel.replaceChildren(el("div","gift-entry",
      el("div","gift-entry-stage",art(config.art.background,"gift-entry-art","聖誕禮物工坊與空白工作桌"),
        art("assets/story/xiaoxu-neutral.webp","gift-entry-resident","")),
      el("div","gift-entry-controls",
        speak(value?.tutorial?"今天想和小序一起整理哪一批禮物？":config.lines.welcome),
        el("div","gift-entry-selects",
          entryChoices("gift-difficulty","難度",difficulty,[...modes.values()].map(mode=>({
            id:mode.id,content:el("span","gift-choice-copy",el("strong","",mode.label),
              el("small","",mode.name),el("small","",mode.count+" 張牌")),
          })),next=>{difficulty=next;}),
          entryChoices("gift-theme","牌面主題",themed,themes.map(theme=>({
            id:theme.id,content:el("span","gift-choice-copy",el("strong","",theme.name),
              el("span","gift-theme-icons",...theme.tiles.slice(0,3).map(tile=>art(tile.image,"","")))),
          })),next=>{themed=next;})),
        el("div","gift-actions",
          value?.active?button("繼續上次遊戲",resumeLast,true):null,
          button("開始遊戲",()=>askNew(difficulty,themed),!value?.active),
          button("個人遊戲紀錄",records),button("遊戲說明",rules),last?button("上局結算",()=>showResult(last)):null),
        meterForDisplay())));
  }

  function tileNode(tile,click,{blocked=false,where="board"}={}){
    const icon=icons.get(tile.kind);
    const buttonTile=button(icon.name,click);
    buttonTile.className="gift-tile"+(blocked?" is-blocked":"");
    buttonTile.dataset.tile=tile.id;
    buttonTile.dataset.kind=tile.kind;
    buttonTile.setAttribute("aria-label",icon.name+(blocked?"（被上層遮住）":where==="temp"?"（送回收納欄）":""));
    if(blocked){
      buttonTile.setAttribute("aria-disabled","true");
      buttonTile.tabIndex=-1;
    }
    if(where==="rack")buttonTile.disabled=true;
    const motif=art(icon.image,"gift-motif","");
    const [x,y,w,h]=config.art.tileIcon;
    Object.assign(motif.style,{left:(x+icon.offset[0])*100+"%",top:(y+icon.offset[1])*100+"%",
      width:w*icon.size*100+"%",height:h*icon.size*100+"%"});
    buttonTile.replaceChildren(art(config.art.tile,"gift-tile-face",""),motif);
    return buttonTile;
  }

  function trayNode(value){
    const tray=el("div","gift-tray",art(config.art.tray,"gift-tray-art",""));
    tray.style.aspectRatio=String(config.art.trayAspect);
    tray.setAttribute("aria-label","七格收納托盤");
    for(const [index,[x,y]] of config.art.slots.entries()){
      const contents=value.rack[index];
      const slot=el("div","gift-slot",contents?tileNode(contents,()=>{},{where:"rack"}):null);
      slot.dataset.slot=String(index);
      slot.setAttribute("aria-label","第 "+(index+1)+" 格"+(contents?"："+icons.get(contents.kind).name:"，空格"));
      const [width,height]=config.art.slotSize;
      Object.assign(slot.style,{left:x*100+"%",top:y*100+"%",width:width*100+"%",height:height*100+"%"});
      tray.append(slot);
    }
    return tray;
  }

  const stat=(label,value)=>el("div","gift-stat",el("span","",label),el("strong","",String(value)));
  function aidButtons(value){
    return el("div","gift-aids",...giftAids.map(id=>{
      const count=value.used.includes(id)?0:1;
      const control=button(aidNames[id],()=>void act(id));
      control.disabled=!model.canAid(value,id) || (paused&&!model.needsRescue(value));
      control.setAttribute("aria-label",aidNames[id]+"，剩餘 "+count+" 次");
      control.append(el("small",""," "+count+" 次"));
      return control;
    }));
  }

  function renderPlay(effect){
    const value=run();
    if(!value){view="entry";entry();return;}
    const active=model.movable(value);
    const board=el("div","gift-board");
    board.setAttribute("aria-label","多層禮物牌盤");
    board.style.aspectRatio=config.board.width+"/"+config.board.height;
    const rescue=model.needsRescue(value);
    for(const tile of value.board){
      const blocked=!active.has(tile.id);
      const node=tileNode(tile,()=>{if(!blocked)void act("pick",tile.id);},{blocked});
      node.dataset.layer=tile.z;
      if(paused||rescue)node.disabled=true;
      Object.assign(node.style,{left:tile.x/config.board.width*100+"%",top:tile.y/config.board.height*100+"%",
        width:tile.w/config.board.width*100+"%",height:tile.h/config.board.height*100+"%",zIndex:tile.z+1});
      board.append(node);
    }
    const tray=trayNode(value);
    const worktop=el("section","gift-worktop",board,tray);
    worktop.style.backgroundImage='url("./'+config.art.background+'")';
    if(effect?.kind==="shuffle")board.classList.add("is-shuffling");
    if(effect?.kind==="stash")tray.classList.add("is-stashing");
    if(effect?.group && !matchMedia("(prefers-reduced-motion: reduce)").matches){
      const previous=effect.beforeRack;
      const last=Math.min(config.rackSize-1,previous.length);
      for(const tile of effect.group){
        const index=previous.indexOf(tile.id);
        const [x,y]=config.art.slots[index===-1?last:index];
        const [width,height]=config.art.slotSize;
        const ghost=el("span","gift-slot gift-match-ghost",tileNode(tile,()=>{},{where:"rack"}));
        ghost.setAttribute("aria-hidden","true");
        Object.assign(ghost.style,{left:x*100+"%",top:y*100+"%",width:width*100+"%",height:height*100+"%"});
        tray.append(ghost);
        ghost.addEventListener("animationend",()=>ghost.remove(),{once:true});
      }
      const stars=el("span","gift-match-spark","✦　+30　✧");
      stars.setAttribute("aria-hidden","true");tray.append(stars);
      stars.addEventListener("animationend",()=>stars.remove(),{once:true});
    }
    const outside=el("div","gift-temp",el("strong","","暫時收納"),
      ...Array.from({length:config.tempSize},(_,index)=>{
        const item=value.temp[index];
        const control=item?tileNode(item,()=>void act("return",item.id),{where:"temp"}):null;
        if(control)control.disabled=paused||rescue;
        return el("div","gift-temp-cell",control);
      }));
    const timer=stat("遊玩時間",time(elapsed(value)));
    currentTimer=timer.lastElementChild;
    const status=el("div","gift-stats",stat("難度",modes.get(value.difficulty).label),stat("剩餘方牌",model.count(value)),stat("分數",value.score),timer);
    const controls=el("div","gift-actions",
      paused?null:button("暫停",pause),
      button("重新開始",()=>askNew(value.difficulty,value.theme)),button("遊戲說明",rules));
    const menu=el("aside","gift-game-tools",controls,meterForDisplay(),speak(line||"把相同的禮物放在一起吧。"));
    const rescuePanel=rescue?el("section","gift-rescue",el("strong","","收納欄已滿"),
      el("p","","可使用仍有次數的復原或暫時收納，也可以結束這局。"),
      button("結束這局",()=>void finish("lost"),true)):null;
    if(paused && !rescue){
      worktop.append(el("div","gift-pause-note",el("p","","遊戲已暫停"),button("繼續整理",resume,true)));
    }
    panel.replaceChildren(el("div","gift-playing",status,worktop,
      el("aside","gift-aid-panel",aidButtons(value),outside,rescuePanel),menu));
    if(effect?.from && !effect.group && effect.tile){
      const target=tray.querySelector('[data-tile="'+effect.tile.id+'"]');
      if(target && !matchMedia("(prefers-reduced-motion: reduce)").matches){
        const rect=target.getBoundingClientRect();
        const dx=effect.from.x-(rect.left+rect.width/2),dy=effect.from.y-(rect.top+rect.height/2);
        target.animate([{transform:"translate("+dx+"px,"+dy+"px) scale(.91)",opacity:.55},{transform:"none",opacity:1}],
          {duration:240,easing:"ease-out"});
      }
    }
  }

  function render(){
    if(!panel)return;
    if(view==="play")renderPlay();
    else if(view==="result" && result)showResult(result);
    else entry();
  }

  async function perform(update){
    if(busy || !panel)return null;
    busy=true;
    const id=epoch;
    try{
      const response=await store.transact(update,store.current?.revision??null);
      return epoch===id?response:null;
    }catch(error){
      if(epoch===id){message("小序的提醒",error.message);render();}
      return null;
    }finally{busy=false;}
  }

  function askNew(nextMode,nextTheme){
    if(!run()){void launch(nextMode,nextTheme);return;}
    pause();
    showStory("開始新局？","目前這局尚未結算。開始新局會放棄這局，這局不發放獎勵。",[
      ["保留進度",closeStory],["開始新局",()=>{closeStory();void launch(nextMode,nextTheme);},true],
    ],false);
  }

  async function launch(nextMode,nextTheme){
    const started=await perform(save=>{
      engine.claimArrival(save);
      const profile=save.giftSort;
      if(profile.active)model.settle(save,profile.active,"abandoned");
      const tutorial=!profile.tutorial;
      profile.active=model.start(nextMode,nextTheme);
      profile.recentDifficulty=nextMode;profile.recentTheme=nextTheme;profile.tutorial=true;
      return {value:profile.active,tutorial};
    });
    if(!started)return;
    difficulty=nextMode;themed=nextTheme;
    paused=started.tutorial;view="play";warned=false;result=null;
    line=started.tutorial?config.lines.welcome:"今天又有一批禮物來啦。";
    if(!paused)startClock(started.value);
    renderPlay();
    if(started.tutorial)showStory("小序的禮物工坊",config.lines.welcome+" 點選沒有被遮住的牌，三張一樣就能收好。",[
      ["開始整理",()=>{closeStory();resume();},true],
    ]);
  }

  function resumeLast(){
    if(!run())return;
    view="play";paused=true;line="小序替你留著這一批禮物。";
    renderPlay();
  }

  function resume(){
    const current=run();
    if(!current||model.needsRescue(current))return;
    paused=false;
    startClock(current);
    renderPlay();
    panel.querySelector(".gift-board .gift-tile:not([disabled]):not([aria-disabled])")?.focus({preventScroll:true});
  }

  function saveTime(){
    const current=run();
    if(!current||timedId!==current.id)return;
    const value=elapsed(current),revision=store.current.revision;
    stop();
    if(busy)return;
    void store.transact(save=>{
      if(save.giftSort.active?.id!==current.id)return false;
      save.giftSort.active.elapsed=value;
    },revision).catch(()=>{});
  }

  function pause(){
    if(view!=="play"||paused)return;
    paused=true;
    saveTime();
    renderPlay();
  }

  async function act(kind,id){
    const current=run();
    if(!current||busy||(paused && !model.needsRescue(current)))return;
    const node=id?panel.querySelector('.gift-playing [data-tile="'+id+'"]'):null;
    const rect=node?.getBoundingClientRect();
    const from=rect?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null;
    const spent=elapsed(current);
    const modeAtStart=model.needsRescue(current);
    const response=await perform(save=>{
      const value=save.giftSort.active;
      if(value?.id!==current.id)return false;
      const effect=model.move(value,kind,id);
      if(!effect)return false;
      value.elapsed=spent;
      const final=model.isWon(value)?"won":model.needsRescue(value) &&
        !model.canAid(value,"undo")&&!model.canAid(value,"stash")?"lost":null;
      if(final)return {effect,record:model.settle(save,value,final)};
      return {effect,value};
    });
    if(!response){
      if(kind==="shuffle" && panel){
        line="這個盤面目前排不出經驗證的解法。洗牌次數已保留。";
        renderPlay();
      }
      return;
    }
    const {effect,record,value}=response;
    if(record){stop();showResult(record);return;}
    if(config.lines[kind])line=config.lines[kind];
    else if(effect.group && value.groups.length===1)line=config.lines.first;
    else if(!warned&&value.rack.length===5){line=config.lines.warning;warned=true;}
    if(value.rack.length<4)warned=false;
    if(effect.group||giftAids.includes(kind))playChime();
    if(model.needsRescue(value)){paused=true;stop();}
    else if(modeAtStart){paused=false;startClock(value);}
    else if(!paused)startClock(value);
    renderPlay({...effect,from,beforeRack:current.rack.map(tile=>tile.id)});
    if(node && document.activeElement===document.body)panel.querySelector(".gift-board .gift-tile:not([disabled]):not([aria-disabled])")?.focus({preventScroll:true});
  }

  async function finish(outcome){
    const current=run();
    if(!current)return;
    const spent=elapsed(current);
    const record=await perform(save=>{
      const active=save.giftSort.active;
      if(active?.id!==current.id)return false;
      active.elapsed=spent;
      return model.settle(save,active,outcome);
    });
    if(record){stop();showResult(record);}
  }

  function showResult(record){
    currentTimer=null;
    result=record;view="result";
    const won=record.outcome==="won";
    if(won)playChime();
    const caption=won?config.lines[record.difficulty]:config.lines.lost;
    const heading=el("h3","",won?"整理完成":"休息一下，再來挑戰");
    const hero=el("div","gift-result-hero",heading,
      won?art("assets/xiaoxu/states/XS06_proud.png","gift-celebration",""):null);
    hero.style.backgroundImage='url("./'+config.art.background+'")';
    panel.replaceChildren(el("section","gift-result"+(won?" is-won":""),hero,
      el("p","",modes.get(record.difficulty).name+" · "+themeById.get(record.theme).name),
      el("div","gift-result-score",stat("最終分數",record.score)),
      el("div","gift-result-stats",stat("遊玩時間",time(record.elapsed)),
        stat("消除組數",record.groups),stat("使用輔助",record.used.length)),
      won&&record.newBest?el("p","gift-record-tag","刷新最快通關紀錄！"):null,
      won&&!record.used.length?el("p","gift-record-tag","達成無輔助通關！"):null,
      el("div","gift-earned",artwork.currency("coins","+"+record.coins),el("span","","今日剩餘 "+remaining()+" 枚")),
      speak(caption),won&&remaining()===0?el("p","",config.lines.cap):null,
      el("div","gift-actions",button("再玩一次",()=>askNew(record.difficulty,record.theme),true),
        button("更換難度或牌面",()=>{view="entry";result=null;entry();}),link("返回遊戲大廳","minigames"))));
    heading.tabIndex=-1;heading.focus({preventScroll:true});
  }

  function mount(target){
    if(target===panel)return;
    if(panel)saveTime();
    stop();
    epoch++;
    clearInterval(interval);
    events?.abort();
    panel=target;currentTimer=null;view="entry";result=null;
    if(!panel)return;
    difficulty=state()?.recentDifficulty??config.difficulties[0].id;
    themed=state()?.recentTheme??themes[0].id;
    entry();
    events=new AbortController();
    const {signal}=events;
    document.addEventListener("visibilitychange",()=>{if(document.hidden)pause();},{signal});
    window.addEventListener("blur",pause,{signal});
    window.addEventListener("pagehide",saveTime,{signal});
    interval=setInterval(()=>{
      const value=run();
      if(currentTimer&&value)currentTimer.textContent=time(elapsed(value));
      const meter=panel?.querySelector(".gift-reward progress");
      const today=credit();
      if(meter&&today&&meter.value!==today.coins)meter.closest(".gift-reward").replaceWith(meterForDisplay());
    },350);
  }
  return {mount};
}

