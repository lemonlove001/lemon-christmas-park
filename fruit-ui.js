import {art,button,el} from "./festival-art.js";
import {taipeiDay} from "./festival-core.js";
import {createFruitPhysics} from "./fruit-physics.js";
import {makeFruitRenderer,preloadGraphics} from "./fruit-render.js";

export const fruitScene={scene:"fruit-merge",name:"合成超級大檸檬"};

const sayings={
  welcome:"歡迎來到水果疊疊樂！讓兩顆相同的水果碰在一起，就會變成更大的水果唷！",
  first:"成功啦！看，它們變成新的水果了！",
  chain:"哇！水果們接二連三地變身了！",
  lemon:"是檸檬耶！距離傳說中的皇冠檸檬只差一步了！",
  crown:"傳說中的超級大檸檬出現啦！你太厲害了！",
  miracle:"兩顆皇冠檸檬相遇了！這一定是聖誕節的奇蹟！",
  warning:"小心唷，水果快要裝不下啦！",
  end:"今天也收集了好多甜甜的水果呢！要不要再挑戰一次？",
  cap:"今天的檸檬幣獎勵都領完啦，不過我們還可以繼續挑戰最高分！",
};
const sum = values => values.reduce((total,n)=>total+n,0);

export function createFruitUI(festival,{showStory,closeStory,playChime}) {
  const {fruitMerge:model,store,patisserie,artwork,engine}=festival;
  const {config}=model, {world,physics:settings,timing}=config;
  const rewardToday = () => store.current ? patisserie.creditStatus(store.current,taipeiDay()) : null;
  const cap=patisserie.rewards.daily_shared_cap;
  let panel=null, session=null, generation=0, busy=false, timer=0, unsubscribe, refreshReward;
  let listeners;

  function information() {
    if(session && !session.paused) pause();
    const rules=el("div","fruit-help",
      el("p","","左右移動選位置，放開手指或點一下就能掉落。鍵盤用方向鍵移動、空白鍵或 Enter 掉落。"),
      el("p","","兩顆相同的水果碰到就會合成。水果持續高於警戒線，本局便會結算。"),
      el("p","","兩顆皇冠檸檬相遇會觸發皇家檸檬奇蹟！"),
      el("p","","完成一局後，每 "+config.rewards.perScore+" 分可獲得 1 枚檸檬幣，每局至多 "+config.rewards.runCap+" 枚。和甜點店共用每日 "+cap+" 枚額度，用完仍可繼續挑戰。"));
    showStory("怎麼玩",rules,[["知道了",closeStory,true]]);
  }

  function rewardCard() {
    const number=el("span","fruit-reward-count");
    const line=el("p","fruit-reward-left");
    const meter=el("progress");
    meter.max=cap;
    meter.setAttribute("aria-label","今日共用遊戲獎勵");
    refreshReward=()=>{
      const credit=rewardToday();
      number.replaceChildren(artwork.currency("coins",credit?.coins??"—",false),el("span","","／"+cap));
      if(credit)meter.value=credit.coins;
      else meter.removeAttribute("value");
      line.textContent=credit ? credit.left ? "今日剩餘 "+credit.left+" 枚" : "今日獎勵已領完，仍可繼續遊玩。" : "";
    };
    refreshReward();
    return el("section","fruit-reward",el("div","fruit-reward-title",el("strong","","今日遊戲獎勵"),number),meter,line);
  }

  function clock() {
    refreshReward?.();
    timer=setTimeout(clock,30_000-Date.now()%30_000);
  }

  function mascot(line) {
    const quote=el("p","",line);
    quote.setAttribute("role","status");
    const token=el("span","mascot-art");
    token.setAttribute("aria-hidden","true");
    return el("div","fruit-mascot",token,quote);
  }

  function showFruit(fruit) {
    if(session && !session.paused)pause();
    showStory(fruit.name,el("div","fruit-photo",
      art(fruit.image,"",fruit.name),el("p","fruit-eyebrow","Lv. "+fruit.level+" · "+fruit.character),
      el("p","",fruit.description)),[["關閉",closeStory,true]],false);
  }

  function evolution(highest) {
    const list=el("ol","fruit-levels");
    for(const fruit of config.fruits) {
      const locked=fruit.level>highest;
      const name=el("span","fruit-level-label","Lv. "+fruit.level+(locked?" · 未解鎖":""));
      const peek=button(fruit.name,()=>showFruit(fruit));
      peek.className="fruit-level"+(locked?" is-locked":"");
      peek.setAttribute("aria-label",fruit.name+"，第 "+fruit.level+" 階"+(locked?"，未解鎖":""));
      peek.replaceChildren(art(fruit.image,"",""),name,el("span","",fruit.name));
      list.append(el("li","",peek));
    }
    return el("section","fruit-evolution",el("h3","","水果進化"),list);
  }

  const best = (value,label) => el("div","fruit-stat",el("span","",label),el("strong","",String(value)));

  function entry() {
    if(!panel)return;
    const current=store.current;
    const state=current?.fruitMerge;
    const high=model.byLevel(state?.highest);
    const last=current ? model.summary(current).last : null;
    panel.replaceChildren(el("div","fruit-entry",
      el("div","fruit-entry-art",art(config.background,"fruit-entry-background","冬日洛可可聖誕廣場"),
        art("assets/story/transparent/lime.webp","fruit-entry-resident","")),
      el("div","fruit-entry-card",
        el("div","fruit-stats",best(state?.bestScore??0,"個人最高分"),best(high?.name??"尚未發現","最高水果")),
        mascot(state?.tutorial?"把相同的水果放在一起，今天會合成哪一顆呢？":sayings.welcome),
        el("div","fruit-actions",
          state?.active?button("繼續上次遊戲",()=>void launch(true),true):null,
          button("開始遊戲",()=>askStart(Boolean(state?.active)),!state?.active),
          button("遊戲說明",information),
          last?button("上局結算",()=>result(last)):null),
        rewardCard())),
    evolution(state?.highest??0));
  }

  function askStart(hasRun) {
    if(!hasRun){void launch(false);return;}
    showStory("重新開始？","本局尚未結算。重新開始會放棄目前這局，並且不發放本局獎勵。",
      [["保留本局",closeStory],["重新開始",()=>{closeStory();void launch(false);},true]],false);
  }

  function errorMessage(error) {
    showStory("小序的提醒",error.message,[["知道了",closeStory,true]],false);
  }

  async function launch(resume) {
    if(busy || !panel)return;
    busy=true;
    const token=generation;
    try {
      const assets=await preloadGraphics(config);
      if(token!==generation || !panel)return;
      const current=store.current;
      const original=current?.fruitMerge.active;
      const run=await store.transact(save=>{
        engine.claimArrival(save);
        const state=save.fruitMerge;
        if((state.active?.id??null)!==(original?.id??null))throw Error("遊戲進度已更新，請重新確認。");
        if(resume && !state.active)throw Error("這局遊戲已結束。");
        const value=resume ? {...state.active,editor:crypto.randomUUID()} : model.start();
        state.active=value;
        return value;
      },current?.revision??null);
      if(token!==generation || !panel)return;
      closeSession(false);
      play(run,assets);
    } catch(error){if(token===generation && panel){entry();errorMessage(error);}}
    finally{busy=false;}
  }

  function checkpoint(state) {
    if(state.sim.ended || state.conflict)return;
    const run=state.sim.snapshot();
    state.lastSave=state.sim.time;
    state.dirty=false;
    void store.transact(save=>model.checkpoint(save,run)).catch(error=>{
      if(session!==state)return;
      state.conflict=true;
      pause(false);
      state.prompt.querySelector("p").textContent=error.message;
      state.prompt.querySelector("button").textContent="返回遊戲入口";
    });
  }

  function pause(save=true, message="遊戲已暫停。") {
    const state=session;
    if(!state || state.sim.ended)return;
    state.paused=true;
    cancelAnimationFrame(state.frame);
    state.frame=0;
    state.prompt.querySelector("p").textContent=message;
    state.prompt.hidden=false;
    state.pad.setAttribute("aria-disabled","true");
    state.toggle.textContent="繼續遊戲";
    if(save) checkpoint(state);
  }

  async function resume(state) {
    if(state.conflict){closeSession(false);entry();return;}
    if(state.sim.ended || !state.paused || state.starting)return;
    state.starting=true;
    try{
      const save=store.current;
      if(!save || save.fruitMerge.active?.id!==state.sim.run.id ||
        save.fruitMerge.active.editor!==state.sim.run.editor)throw Error("遊戲已在其他視窗更新。");
      if(!save.fruitMerge.tutorial)await store.transact(next=>{next.fruitMerge.tutorial=true;});
      if(session!==state || document.hidden || !document.hasFocus())return;
      state.paused=false;
      state.prompt.hidden=true;
      state.pad.removeAttribute("aria-disabled");
      state.toggle.textContent="暫停";
      state.pad.focus({preventScroll:true});
      state.kick();
    }catch(error){errorMessage(error);}
    finally{state.starting=false;}
  }

  function closeSession(save) {
    if(!session)return;
    const state=session;
    if(save && !state.sim.ended) checkpoint(state);
    session=null;
    cancelAnimationFrame(state.frame);
    state.resize.disconnect();
    state.events.abort();
    state.sim.destroy();
  }

  function confirmExit(hash) {
    pause();
    showStory("離開這局？","會保存目前進度，你可以稍後回來繼續。本局尚未結算，離開時不發放獎勵。",
      [["留在這裡",closeStory],["離開並儲存",()=>{
        closeStory();
        closeSession(true);
        location.hash=hash;
      },true]],false);
  }

  async function settle(state) {
    if(state.settling)return;
    state.settling=true;
    state.pad.setAttribute("aria-disabled","true");
    state.toggle.disabled=true;
    state.renderer.draw(state.sim,state.guide);
    const run=state.sim.snapshot();
    try {
      const record=await store.transact(save=>model.settle(save,run));
      if(session===state){
        const settled=record||store.current.history.find(item=>item.id===run.id && item.game==="fruit_merge");
        state.toggle.disabled=false;
        state.toggle.textContent="查看結算";
        state.toggle.onclick=()=>result(settled);
        state.restart.textContent="再玩一次";
        result(settled);
      }
    } catch(error) {
      if(session===state)showStory("結算暫停",error.message,
        [["關閉",closeStory],["重試結算",()=>{closeStory();void settle(state);},true]],false);
    } finally {state.settling=false;}
  }

  function result(record) {
    if(!record || !panel)return;
    const {stats,coins,newBest}=record, save=store.current, left=rewardToday()?.left;
    const fruit=model.byLevel(stats.highest);
    const content=el("div","fruit-result",
      newBest?el("strong","fruit-new-record","刷新個人紀錄！"):null,
      el("div","fruit-result-feature",fruit?art(fruit.image,"fruit-result-image",""):null,
        el("div","",best(stats.score,"本局分數"),el("p","fruit-result-highest","本局最高水果　"+(fruit?.name??"－")))),
      el("div","fruit-result-stats",best(save.fruitMerge.bestScore,"個人最高分"),best(sum(stats.merged),"合成次數"),
        best(stats.merged.at(-1),"皇冠檸檬"),best(stats.miracles,"皇家檸檬奇蹟"),
        best(stats.combo,"最長連鎖")),
      el("p","fruit-result-coins",artwork.currency("coins","+"+coins),el("span","","今日剩餘 "+left+" 枚")),
      mascot(left===0?sayings.cap:sayings.end));
    showStory("水果派對結算",content,
      [["返回遊戲大廳",()=>{closeStory();location.hash="minigames";}],
        ["再玩一次",()=>{closeStory();void launch(false);},true]],false);
  }

  function play(run,assets) {
    const events=new AbortController();
    const listen=(node,type,callback,options={})=>node.addEventListener(type,callback,{...options,signal:events.signal});
    let highest=Math.max(run.stats.highest,store.current.fruitMerge.highest);
    const score=best(run.stats.score,"本局分數");
    const record=best(store.current.fruitMerge.bestScore,"個人最高分");
    const incoming=el("div","fruit-incoming");
    const metrics=el("div","fruit-game-metrics",score,record,incoming);
    const pad=el("div","fruit-pad");
    pad.tabIndex=0;
    pad.setAttribute("role","group");
    pad.setAttribute("aria-label","水果掉落區。左右方向鍵移動，空白鍵或 Enter 掉落");
    const canvas=el("canvas");
    canvas.setAttribute("aria-hidden","true");
    pad.append(canvas);
    const greeting=mascot(store.current.fruitMerge.tutorial?"水果快到警戒線時，記得留意剩下的空間唷！":sayings.welcome);
    const speech=greeting.querySelector("p");
    const prompt=el("div","fruit-pause",el("div","",el("p","",store.current.fruitMerge.tutorial?"玩法準備就緒。":"左右移動，放開或點一下就能把水果放進玻璃箱。")));
    const stage=el("div","fruit-play-stage",pad,prompt);
    stage.style.backgroundImage='url("./'+config.background+'")';
    const toggle=button("繼續遊戲",()=>{if(!sim.ended){if(s.paused)void resume(s);else pause();}});
    const restart=button("重新開始",()=>{if(!sim.ended)pause();askStart(!sim.ended);});
    const guideButton=button("輔助線",()=>{
      s.guide=!s.guide;
      guideButton.setAttribute("aria-pressed",String(s.guide));
      renderer.draw(sim,s.guide);
    });
    guideButton.setAttribute("aria-pressed","true");
    const controls=el("div","fruit-actions",toggle,restart,guideButton,button("遊戲說明",information));
    const evolutionHolder=el("div","fruit-evolution-holder",evolution(highest));
    panel.replaceChildren(el("div","fruit-play",
      el("div","fruit-play-left",metrics,controls,rewardCard(),greeting),stage,evolutionHolder));
    panel.closest("#stage").scrollTop=0;
    const renderer=makeFruitRenderer(canvas,model,assets);
    let toastAt=-Infinity, mergeCount=sum(run.stats.merged), pointer=null;

    function say(line,force=false) {
      if(!force && sim.time-toastAt<timing.minToastMs)return;
      speech.textContent=line;
      toastAt=sim.time;
    }

    function metricsRefresh() {
      score.lastElementChild.textContent=String(sim.run.stats.score);
      const fruit=model.byLevel(sim.run.next);
      incoming.replaceChildren(art(fruit.image,"",fruit.name),el("span","","下一顆"));
      if(sim.run.stats.highest>highest){
        highest=sim.run.stats.highest;
        evolutionHolder.replaceChildren(evolution(highest));
      }
    }

    function onEvent(event) {
      if(event.type==="end"){void settle(s);return;}
      if(event.type==="warning"){say(sayings.warning);return;}
      mergeCount++;
      renderer.burst(event,sim.time);
      metricsRefresh();
      playChime();
      if(event.miracle)say(config.miracle.label+" "+sayings.miracle,true);
      else if(event.level===8 && sim.run.stats.merged[7]===1)say(sayings.crown,true);
      else if(event.level===7 && sim.run.stats.merged[6]===1)say(sayings.lemon,true);
      else if(event.chain>1)say("COMBO ×"+event.chain+"！ "+sayings.chain);
      else if(mergeCount===1)say(sayings.first,true);
      s.dirty=true;
    }

    const sim=createFruitPhysics(model,assets.Matter,run,onEvent);
    const resize=new ResizeObserver(()=>{renderer.size();renderer.draw(sim,s.guide);});
    let last=0, lag=0;
    const s={
      sim, renderer, pad, prompt, toggle, restart, events, resize, lastSave:0, dirty:false, frame:0, guide:true, paused:true,
      kick(){last=0;lag=0;s.frame=requestAnimationFrame(tick);},
    };
    session=s;
    function tick(now) {
      if(s.paused || sim.ended)return;
      lag+=Math.min(last?now-last:0,settings.stepMs*settings.maxSteps);
      last=now;
      while(lag>=settings.stepMs && !sim.ended){sim.step();lag-=settings.stepMs;}
      if(!sim.ended && s.dirty && sim.time-s.lastSave>=timing.checkpointMs)checkpoint(s);
      renderer.draw(sim,s.guide);
      if(!sim.ended)s.frame=requestAnimationFrame(tick);
    }

    function aim(event) {
      const box=pad.getBoundingClientRect();
      sim.aim((event.clientX-box.left)/box.width*world.width);
    }

    function drop() {
      if(!s.paused && sim.drop()) {metricsRefresh();checkpoint(s);}
    }

    listen(pad,"pointermove",event=>{
      if(!s.paused && (event.pointerType==="mouse" || event.pointerId===pointer))aim(event);
    });
    listen(pad,"pointerdown",event=>{
      if(s.paused || sim.ended || !event.isPrimary || event.button!==0)return;
      event.preventDefault();
      pointer=event.pointerId;
      pad.setPointerCapture(pointer);
      pad.focus({preventScroll:true});
      aim(event);
    });
    listen(pad,"pointerup",event=>{
      if(pointer!==event.pointerId)return;
      pointer=null;
      if(!s.paused){aim(event);drop();}
    });
    listen(pad,"pointercancel",()=>{pointer=null;});
    listen(pad,"keydown",event=>{
      if(s.paused || sim.ended || !["ArrowLeft","ArrowRight","Enter"," "].includes(event.key))return;
      event.preventDefault();
      if(event.key==="ArrowLeft" || event.key==="ArrowRight") sim.aim(sim.x+(event.key==="ArrowLeft"?-1:1)*world.baseDiameter/5);
      else if(!event.repeat)drop();
    });
    listen(window,"blur",()=>{if(!s.paused)pause();});
    listen(window,"pagehide",()=>{if(!s.paused)pause();});
    listen(document,"visibilitychange",()=>{if(document.hidden&&!s.paused)pause();});
    listen(document,"click",event=>{
      const link=event.target.closest?.('a[href^="#"]');
      if(!link || link.hash==="#fruit-merge" || sim.ended || event.defaultPrevented ||
        event.button!==0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)return;
      event.preventDefault();
      confirmExit(link.hash);
    },{capture:true});

    const ready=button(store.current.fruitMerge.tutorial?"繼續遊戲":"開始掉落",()=>void resume(s),true);
    prompt.firstElementChild.append(ready);
    pad.setAttribute("aria-disabled","true");
    metricsRefresh();
    renderer.size();
    renderer.draw(sim,s.guide);
    resize.observe(canvas);
    ready.focus({preventScroll:true});
  }

  function mount(target) {
    if(!panel && !target)return;
    generation++;
    closeSession(true);
    clearTimeout(timer);
    unsubscribe?.();
    listeners?.abort();
    panel=target;
    refreshReward=null;
    if(!panel)return;
    listeners=new AbortController();
    document.addEventListener("visibilitychange",()=>{if(!document.hidden) refreshReward?.();},{signal:listeners.signal});
    unsubscribe=store.subscribe(()=>refreshReward?.());
    entry();
    clock();
  }

  return {mount};
}
