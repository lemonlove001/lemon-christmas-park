import {art,button,el,link} from "./festival-art.js";
import {taipeiDay} from "./festival-core.js";
import {CHECK_IN_COINS} from "./handbook-core.js";
import {activePostalTitle,equipPostalTitle,hasPostalTitle,postalTitles} from "./secret-post-rules.js";
import {activeFinaleTitle,equipFinaleTitle,guardian,ownsFinaleReward} from "./finale-progress.js";
import {activeVisitorTitle,equipVisitorTitle,hasVisitorTitle,visitorTitle} from "./committee-progress.js";

export const handbookName="小序的每日遊園手帳";
export const handbookRoutes=["tasks","achievements","titles"];
const categories={tasks:"每日任務",achievements:"永久成就",titles:"我的稱號"};
const sayings={
  welcome:"今天也來收集一點點聖誕幸福吧！",
  task:"又完成了一件小小的遊園心願！",
  gift:"這是小序替你準備的今日幸福禮物！",
  achievement:"哇！這份特別的回憶已經被記下來啦！",
  all:"今天去了好多地方呢，記得也要好好休息唷！",
};
const formatDay=new Intl.DateTimeFormat("zh-TW",{dateStyle:"medium",timeZone:"Asia/Taipei"});
const resetAt=day=>new Date(Date.parse(day+"T00:00:00+08:00")+86_400_000);
const icon=(path,cls="handbook-icon")=>art(path,cls);
const complete=(day,id)=>Object.hasOwn(day.completed,id);

function meter(label,value,total) {
  const counter=el("progress");
  counter.max=total;
  counter.value=value;
  counter.setAttribute("aria-label",label);
  return el("div","handbook-meter",counter,el("span","",value+"／"+total));
}

export function createHandbookUI(festival,onDayChange,titleBadge) {
  const {store,handbook:model,engine,artwork,giftImage}=festival;
  const {quests,bonus}=model;
  let holder,tab="tasks",container,tabs,caption,running=false;
  let speech="",pendingTask=false,pendingAchievement=false,holdingWelcome=false;
  let date=taipeiDay(),firstShownDay=null;
  let observed=observe(store.current);

  function observe(save) {
    const today=model.view(save);
    return {player:save?.playerId,revision:save?.revision,day:today.day,
      complete:Object.keys(today.completed).length,
      unlocked:Object.keys(save?.handbook.unlocked??{}).length+Object.keys(save?.achievements??{}).length};
  }

  function speak(line) {
    speech=line;
    if(caption)caption.textContent=speech;
  }

  function greet(save) {
    const day=model.view(save);
    if(tab==="tasks" && !day.viewed && firstShownDay!==day.day) {
      firstShownDay=day.day;
      holdingWelcome=true;
      speak(sayings.welcome);
    } else if(tab==="achievements" && pendingAchievement) {
      speak(sayings.achievement);
      pendingAchievement=false;
    } else if(tab==="tasks" && pendingTask && !holdingWelcome) {
      speak(Object.keys(day.completed).length===quests.length?sayings.all:sayings.task);
      pendingTask=false;
    }
  }

  async function perform(label,mutate) {
    if(running) return;
    running=true;
    holdingWelcome=false;
    try {
      const response=await store.transact(mutate);
      if(response && holder) speak(typeof label==="function"?label(response):label);
    } catch(error) { if(holder) speak(error.message); }
    finally { running=false; }
  }

  function focusable(control,id) {
    control.dataset.handbookAction=id;
    return control;
  }

  function rail(name,condition,image) {
    return el("div","handbook-card-head",icon(image),
      el("div","",el("h4","",name),el("p","",condition)));
  }

  function taskCard(task,day) {
    const done=complete(day,task.id),claimed=day.claimed.includes(task.id);
    const claim=focusable(button(claimed?"已領取":"領取獎勵",()=>{
      const all=Object.keys(day.completed).length===quests.length;
      void perform(all?sayings.all:sayings.task,save=>model.claim(save,task.id,day.day));
    },done&&!claimed),"claim-"+task.id);
    claim.setAttribute("aria-label",(claimed?"已領取 ":"領取獎勵 ")+task.name);
    claim.disabled=!done||claimed||day.closed;
    const destination=focusable(link("前往任務",task.route),"go-"+task.id);
    destination.setAttribute("aria-label","前往任務 "+task.name);
    const card=el("article","handbook-card handbook-task-note",icon(engine.byId.get(task.icon).image),
      el("div","handbook-task-copy",
        el("div","handbook-task-heading",el("h4","",task.name),el("span","handbook-state",claimed?"已領取":done?"可領取":"進行中")),
        el("p","handbook-task-description",task.condition),
        el("div","handbook-task-progress",artwork.currency("coins",task.coins),meter(task.name,Number(done),1))),
      el("div","handbook-actions",destination,claim));
    card.dataset.quest=task.id;
    card.dataset.taskState=claimed?"claimed":done?"ready":"pending";
    card.tabIndex=-1;
    return card;
  }

  function checkInCard(save,day) {
    const signed=save.handbook.checkInDate===day.day;
    const ready=save.arrivalGift && !day.closed && !signed &&
      (!save.handbook.checkInDate || save.handbook.checkInDate<day.day);
    const action=focusable(button(signed?"今日已簽到":"今日簽到",()=>void perform(
      "簽到成功，獲得 "+CHECK_IN_COINS+" 檸檬幣！",next=>model.checkIn(next,day.day)),ready),"check-in");
    action.disabled=!ready;
    const card=el("section","handbook-today",el("div","handbook-today-row",el("h3","","每日簽到"),action),
      artwork.currency("coins",CHECK_IN_COINS));
    card.dataset.quest="check-in";
    card.tabIndex=-1;
    return card;
  }

  function daily(save) {
    const day=model.view(save), confirmed=day.claimed.filter(id=>id!==bonus.id);
    const claimed=day.claimed.includes(bonus.id);
    const ready=confirmed.length>=bonus.requiredClaims && !claimed;
    const completeCount=Object.keys(day.completed).length;
    const available=quests.filter(task=>complete(day,task.id) && !day.claimed.includes(task.id)).length+Number(ready);
    const received=quests.filter(task=>day.claimed.includes(task.id)).reduce((total,task)=>total+task.coins,0)+(claimed?bonus.coins:0);
    const reset=resetAt(day.day);
    const dateLine=el("time","",formatDay.format(new Date(day.day+"T00:00:00+08:00")));
    dateLine.dateTime=day.day;
    const next=el("time","",formatDay.format(reset)+" 00:00");
    next.dateTime=reset.toISOString();
    const claim=focusable(button(claimed?"已領取":"領取幸福禮物",
      ()=>void perform(sayings.gift,nextSave=>model.claim(nextSave,bonus.id,day.day)),ready),"claim-"+bonus.id);
    claim.disabled=!ready||day.closed;
    const present=el("section","handbook-bonus",
      rail(bonus.name,bonus.condition,giftImage),
      meter("幸福禮物領取進度",Math.min(confirmed.length,bonus.requiredClaims),bonus.requiredClaims),
      el("div","handbook-card-row",artwork.currency("coins",bonus.coins),claim));
    present.dataset.quest=bonus.id;
    present.tabIndex=-1;
    return el("div","handbook-daily",
      checkInCard(save,day),
      el("section","handbook-today",
        el("div","handbook-today-row",el("h3","","今日任務"),dateLine),
        meter("今日完成任務",completeCount,quests.length),
        el("p","","可領取 "+available+" 份 · 今日已領 "+received+"／"+model.dailyMax+" 檸檬幣"),
        el("p","", "下次重置　",next,"（台灣時間）"),
        day.closed?el("p","","裝置日期早於最近的遊園紀錄，請確認裝置時間。"):null),
      present,
      el("div","handbook-grid",...quests.map(task=>taskCard(task,day))));
  }

  function achievementCard(save,entry,group) {
    const unlocked=model.earned(save,entry.id), at=model.dateOf(save,entry.id);
    if(entry.hidden && !unlocked) return null;
    const claimed=Object.hasOwn(save.handbook.achievementClaims,entry.id);
    const action=unlocked?focusable(button(claimed?"已領取":"領取獎勵",()=>void perform(
      "成就獎勵已入帳，獲得 "+entry.rewardCoins+" 檸檬幣！",next=>model.claimAchievement(next,entry.id)),!claimed),
      "achievement-"+entry.id):null;
    if(action) {
      action.disabled=claimed||!save.arrivalGift;
      action.setAttribute("aria-label",(claimed?"已領取 ":"領取獎勵 ")+entry.name);
    }
    const progress=model.progress(save,entry);
    const card=el("article","handbook-card"+(unlocked?" handbook-earned":""),
      rail(entry.name,entry.condition,engine.byId.get(group.icon).image),
      entry.alias?el("p","handbook-alias","亦稱「"+entry.alias+"」"):null,
      meter(entry.name,progress.value,progress.target),
      el("p","handbook-state",unlocked?(at?"已解鎖 · "+formatDay.format(new Date(at)):"已補認定（原解鎖日期未保存）"):"尚未解鎖"),
      el("div","handbook-card-row",artwork.currency("coins",entry.rewardCoins),action));
    card.dataset.achievement=entry.id;
    card.tabIndex=-1;
    return card;
  }

  function achievements(save) {
    const visible=[...model.achievements.values()].filter(entry=>!entry.hidden || model.earned(save,entry.id));
    const count=visible.filter(entry=>model.earned(save,entry.id)).length;
    return el("div","handbook-groups",
      el("p","handbook-tally","已解鎖 "+count+"／"+visible.length+" 枚徽章"),
      ...model.groups.map(group=>{
        const cards=group.achievements.map(({id})=>achievementCard(save,model.achievements.get(id),group)).filter(Boolean);
        return cards.length?el("section","handbook-group",el("h3","",group.name),el("div","handbook-grid",...cards)):null;
      }));
  }

  function titleCards(save) {
    const current=activeVisitorTitle(save)??activeFinaleTitle(save)??activePostalTitle(save)??model.activeTitle(save);
    const outfit=(next,id)=>{
      if(id===visitorTitle.id){
        equipPostalTitle(next,null);
        equipFinaleTitle(next,null);
        return equipVisitorTitle(next,id);
      }
      const clearedVisitor=equipVisitorTitle(next,null);
      if(id===guardian.id){
        equipPostalTitle(next,null);
        return equipFinaleTitle(next,id)||clearedVisitor;
      }
      const clearedFinale=equipFinaleTitle(next,null);
      if(postalTitles.some(title=>title.id===id))return equipPostalTitle(next,id)||clearedFinale||clearedVisitor;
      const clearedPostal=equipPostalTitle(next,null);
      return model.equip(next,id)||clearedFinale||clearedPostal||clearedVisitor;
    };
    const hide=focusable(button("不展示稱號",()=>void perform("已隱藏稱號。",next=>outfit(next,null))),"hide-title");
    hide.disabled=!current;
    return el("div","handbook-titles",
      el("div","title-current",titleBadge(current),el("div","title-current-name",el("small","","目前稱號"),el("h3","",current?.name??"未展示")),hide),
      el("div","handbook-grid title-grid",...[...model.titles,...postalTitles,guardian,...(hasVisitorTitle(save.storyV1)?[visitorTitle]:[])].map(title=>{
        const postal=postalTitles.includes(title);
        const ending=title===guardian;
        const secret=title===visitorTitle;
        const requirement=postal||ending||secret?title.condition:model.achievements.get(title.achievement).condition;
        const unlocked=secret|| (ending?ownsFinaleReward(save.storyV1,title.id):
          postal?hasPostalTitle(save,title.id):save.handbook.titles.includes(title.id));
        const active=current?.id===title.id;
        const action=unlocked ? focusable(button(active?"使用中":"使用稱號",()=>void perform("已使用「"+title.name+"」。",next=>outfit(next,title.id)),!active),"use-"+title.id) : null;
        if(action) {
          action.disabled=active;
          action.setAttribute("aria-label",(active?"使用中 ":"使用稱號 ")+title.name);
        }
        const card=el("article","handbook-card title-card",titleBadge(title),el("h4","",title.name),el("p","",requirement),
          el("div","handbook-card-row",el("span","handbook-state",unlocked?"已解鎖":"尚未解鎖"),action));
        card.dataset.title=title.id;
        card.dataset.titleState=active?"active":unlocked?"earned":"locked";
        card.tabIndex=-1;
        return card;
      })));
  }

  function refresh() {
    if(!holder) return;
    const selected=document.activeElement;
    const action=container.contains(selected)?selected.dataset.handbookAction:null;
    const card=action?selected.closest("[data-quest],[data-title],[data-achievement]"):null;
    for(const control of tabs.children) control.setAttribute("aria-pressed",String(tab===control.dataset.handbookTab));
    const save=store.current;
    container.replaceChildren(save?({tasks:daily,achievements,titles:titleCards})[tab](save):
      el("p","",store.problem??"手帳正在準備中。"));
    if(action) {
      const replacement=container.querySelector('[data-handbook-action="'+action+'"]');
      if(replacement && !replacement.disabled) replacement.focus({preventScroll:true});
      else if(card) {
        const marker=card.getAttributeNames().find(name=>["data-quest","data-title","data-achievement"].includes(name));
        container.querySelector("["+marker+'="'+card.getAttribute(marker)+'"]')?.focus({preventScroll:true});
      }
    }
  }

  function mount(route,panel) {
    holder=panel;
    if(!panel) {container=null;tabs=null;caption=null;holdingWelcome=false;return;}
    tab=route;
    tabs=el("div","handbook-tabs");
    tabs.setAttribute("role","group");
    tabs.setAttribute("aria-label","手帳分類");
    for(const [key,title] of Object.entries(categories)) {
      const control=button(title,()=>{
        holdingWelcome=false;
        tab=key;
        greet(store.current);
        refresh();
      });
      control.dataset.handbookTab=key;
      tabs.append(control);
    }
    caption=el("p","",speech||sayings.welcome);
    caption.setAttribute("role","status");
    container=el("div","handbook-content");
    const mascot=el("span","mascot-art");
    mascot.setAttribute("role","img");
    mascot.setAttribute("aria-label","小序");
    holder.replaceChildren(tabs,el("div","handbook-mascot",mascot,caption),container);
    greet(store.current);
    refresh();
  }

  store.subscribe(save=>{
    const next=observe(save);
    if(observed.player===next.player && next.revision!==observed.revision) {
      pendingAchievement||=next.unlocked>observed.unlocked;
      pendingTask||=next.complete>(next.day===observed.day?observed.complete:0);
    } else if(observed.player!==next.player && observed.player) {
      firstShownDay=null;
      holdingWelcome=false;
      pendingTask=false;
      pendingAchievement=false;
      speak(sayings.welcome);
    }
    observed=next;
    if(holder) {greet(save);refresh();}
  });

  function checkDay() {
    if(document.hidden) return;
    const today=taipeiDay();
    if(today===date) return;
    date=today;
    pendingTask=false;
    if(holder) {
      greet(store.current);
      refresh();
      if(tab==="tasks" && store.current && !document.hidden) void store.transact(model.markViewed).catch(()=>{});
    }
    onDayChange();
  }
  setInterval(checkDay,1_000);
  window.addEventListener("focus",checkDay);
  document.addEventListener("visibilitychange",checkDay);
  return {mount};
}

