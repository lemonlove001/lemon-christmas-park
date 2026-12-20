const keepDays = 32;
const keepEvents = 96;
const dayMs = 86_400_000;
const own = (object,key) => Object.hasOwn(object,key);
const object = value => value && typeof value === "object" && !Array.isArray(value);
const number = value => Number.isSafeInteger(value) && value >= 0;
const timestamp = value => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const dayString = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && timestamp(value+"T00:00:00.000Z");
const dayAt = day => Date.parse(day+"T00:00:00.000Z");
const shiftedDay = (day,delta) => new Date(dayAt(day)+delta*dayMs).toISOString().slice(0,10);
const emptyDay = day => ({day,completed:{},claimed:[],viewed:false});
const check = (valid,field) => { if(!valid) throw Error("遊園手帳存檔無效："+field); };
export const CHECK_IN_COINS = 20;
export const isHandbookReward = record => record.kind==="check-in" || record.kind==="achievement-reward";

export function createHandbook(questConfig,achievementConfig,locations,catalog,legacyNames,taipeiDay) {
  const {daily:quests,bonus} = questConfig;
  const {groups,titles} = achievementConfig;
  const entries = groups.flatMap(group=>group.achievements);
  check(entries.every(entry=>[20,50,100,150].includes(entry.rewardCoins)),"成就獎勵設定");
  const achievements = new Map(entries.map(entry=>[entry.id,{
    ...entry,name:legacyNames[entry.id]??entry.name,legacy:own(legacyNames,entry.id),
  }]));
  const rewards = new Map([...quests,bonus].map(quest=>[quest.id,quest]));
  const byEvent = new Map(quests.map(quest=>[quest.event,quest]));
  const dailyMax = [...quests,bonus].reduce((sum,quest)=>sum+quest.coins,0);
  const areas = locations.filter(area=>area.status==="open" && area.scene!=="entrance");
  const areaByScene = new Map(areas.map(area=>[area.scene,area]));
  const byId = new Map(catalog.map(entry=>[entry.id,entry]));
  const seasonEvents = new Set([
    ...byEvent.keys(),"location_visited","collection_updated","patisserie_work_saved","fruit_merge_level_reached","royal_lemon_miracle",
  ]);
  const definitions = {
    ssr:catalog.filter(entry=>entry.rarity==="SSR"),items:catalog.filter(entry=>entry.type==="item"),
    treasures:catalog.filter(entry=>entry.type==="treasure"),furniture:catalog.filter(entry=>entry.type==="furniture"),
    collection:catalog,
  };

  const earned = (save,id) => own(legacyNames,id) ? own(save.achievements,id) : own(save.handbook.unlocked,id);
  const dateOf = (save,id) => own(legacyNames,id) ? save.achievements[id] : save.handbook.unlocked[id];
  const earnedTitles = save => titles.filter(title=>earned(save,title.achievement)).map(title=>title.id);
  const activeTitle = save => titles.find(title=>title.id===save?.handbook.equipped);
  const creditId = (day,id) => day+":"+id;

  function progress(save,entry) {
    const {metric,id,target} = entry, state = save.handbook;
    if(earned(save,id) && metric==="places") return {value:areas.length,target:areas.length};
    if(earned(save,id) && target) return {value:target,target};
    if(own(definitions,metric)) {
      const list=definitions[metric];
      return {value:list.filter(entry=>save.acquired.includes(entry.id)).length,target:target??list.length};
    }
    const counts={
      places:areas.filter(area=>own(state.visited,area.scene)).length,
      visits:state.visitDays,
      characters:new Set(save.acquired.map(id=>byId.get(id)).filter(entry=>entry?.type==="card").map(entry=>entry.characterId)).size,
      roomFurniture:save.cottage.items.filter(item=>!item.cardId && byId.get(item.collectionId)?.type==="furniture").length,
      roomObjects:save.cottage.items.length,
      perfectOrders:save.patisserie.perfect,journal:save.patisserie.journal.length,
      fruitBest:save.fruitMerge.bestScore,
    };
    const goal=target??(metric==="places"?areas.length:1);
    return {value:Math.min(goal,earned(save,id)?goal:counts[metric]??0),target:goal};
  }

  function unlock(save,id,at) {
    if(!earned(save,id)) save.handbook.unlocked[id]=at;
  }

  function checkMetrics(save,metrics,at) {
    for(const entry of achievements.values()) {
      if(entry.legacy || !metrics.includes(entry.metric) || earned(save,entry.id)) continue;
      const {value,target}=progress(save,entry);
      if(target>0 && value>=target) unlock(save,entry.id,at);
    }
  }

  function advance(state,day) {
    if(day>state.daily.day) state.daily=emptyDay(day);
    return state.daily;
  }

  function note(save,event,id,at,score) {
    const state=save.handbook;
    if(state.recent.some(row=>row.id===id)) return false;
    state.recent.push({id,event,at});
    if(state.recent.length>keepEvents) state.recent.shift();
    const day=taipeiDay(new Date(at)), today=advance(state,day);
    const task=byEvent.get(event);
    if(task && today.day===day && (task.score===undefined || score>=task.score)) today.completed[task.id]??=at;
    return true;
  }

  function visit(save,scene,at=new Date()) {
    const state=save.handbook;
    const day=taipeiDay(at), stamp=at.toISOString();
    if(day<state.daily.day) return false;
    const current=advance(state,day);
    let changed=false;
    if(!own(current.completed,"entrance")) {
      // A calendar-day ID remains unique even when the bounded recent list is full.
      note(save,"park_entered","entry:"+day,stamp);
      if(!state.lastVisit || day>state.lastVisit) {
        state.lastVisit=day;
        state.visitDays++;
      }
      checkMetrics(save,["visits"],stamp);
      changed=true;
    }
    if(areaByScene.has(scene) && !own(state.visited,scene)) {
      state.visited[scene]=stamp;
      note(save,"location_visited","area:"+scene,stamp);
      checkMetrics(save,["places"],stamp);
      changed=true;
    }
    if(scene==="tasks" && !current.viewed) {
      current.viewed=true;
      changed=true;
    }
    return changed;
  }

  function needsVisit(save,scene,at=new Date()) {
    const today=view(save,at);
    return !today.closed && (!own(today.completed,"entrance") ||
      (areaByScene.has(scene) && !own(save.handbook.visited,scene)) || (scene==="tasks" && !today.viewed));
  }

  function markViewed(save,at=new Date()) {
    const state=save.handbook, day=taipeiDay(at);
    if(day<state.daily.day) return false;
    const today=advance(state,day);
    if(today.viewed) return false;
    today.viewed=true;
    return true;
  }

  function view(save,at=new Date()) {
    const day=taipeiDay(at);
    const state=save?.handbook;
    const current=state?.daily.day===day ? state.daily : emptyDay(day);
    return {...current,closed:Boolean(state && day<state.daily.day)};
  }

  function hasClaim(save,at=new Date()) {
    const current=view(save,at);
    if(!save?.arrivalGift || current.closed) return false;
    return quests.some(task=>own(current.completed,task.id) && !current.claimed.includes(task.id)) ||
      (current.claimed.length>=bonus.requiredClaims && !current.claimed.includes(bonus.id));
  }

  function claim(save,id,expectedDay,at=new Date()) {
    const state=save.handbook, day=taipeiDay(at);
    if(expectedDay!==day || day<state.daily.day) throw Error("今日日期已更新，請查看新的每日任務。");
    const current=advance(state,day);
    const task=rewards.get(id);
    if(!task || !save.arrivalGift) throw Error("目前無法領取這份獎勵。");
    if(current.claimed.includes(id)) return false;
    const eligible=id===bonus.id ? current.claimed.length>=bonus.requiredClaims : own(current.completed,id);
    if(!eligible) throw Error("尚未完成這份獎勵的領取條件。");
    const record={kind:"quest",id:creditId(day,id),reward:id,day,at:at.toISOString(),coins:task.coins};
    current.claimed.push(id);
    save.history.push(record);
    save.coins+=record.coins;
    return record;
  }

  function addReward(save,record) {
    const state=save.handbook;
    if(record.kind==="check-in") {
      if(!state.checkInDate || record.day>state.checkInDate) state.checkInDate=record.day;
    } else {
      state.achievementClaims[record.achievement]=record.at;
    }
    save.history.push(record);
    save.coins+=record.coins;
    return record;
  }

  function checkIn(save,expectedDay,at=new Date()) {
    const day=taipeiDay(at);
    const {checkInDate,daily}=save.handbook;
    if(day!==expectedDay || day<daily.day || (checkInDate && day<checkInDate))
      throw Error("今日日期已更新，請重新確認簽到日期。");
    if(!save.arrivalGift) throw Error("請先領取入園禮。");
    if(day===checkInDate) return false;
    return addReward(save,{kind:"check-in",id:"check-in:"+day,day,at:at.toISOString(),coins:CHECK_IN_COINS});
  }

  function claimAchievement(save,id,at=new Date()) {
    const entry=achievements.get(id);
    if(!save.arrivalGift || !entry || !earned(save,id)) throw Error("尚未達成這項成就。");
    if(own(save.handbook.achievementClaims,id)) return false;
    return addReward(save,{kind:"achievement-reward",id:"achievement-reward:"+id,achievement:id,
      at:at.toISOString(),coins:entry.rewardCoins});
  }

  function restoreRewards(save,records) {
    const ids=new Set(save.history.filter(isHandbookReward).map(record=>record.id));
    for(const record of records) {
      if(ids.has(record.id)) continue;
      check(save.arrivalGift,"此存檔早於入園禮，請選擇已入園的備份");
      // Restoring an earlier snapshot can roll back progress, including the original unlock.
      // Carry the previously awarded credit forward so that earning it again cannot pay twice.
      validateReward(record);
      ids.add(record.id);
      addReward(save,record);
    }
  }

  function validateReward(record) {
    check(object(record) && timestamp(record.at),"獎勵時間");
    if(record.kind==="check-in") {
      check(record.day===taipeiDay(new Date(record.at)) && record.id==="check-in:"+record.day &&
        record.coins===CHECK_IN_COINS,"簽到獎勵交易");
    } else {
      const entry=achievements.get(record.achievement);
      check(record.kind==="achievement-reward" && entry && record.id==="achievement-reward:"+entry.id &&
        record.coins===entry.rewardCoins,"成就獎勵交易");
    }
  }

  function validateRewardClaims(save,ledger) {
    const {checkInDate,achievementClaims}=save.handbook;
    const claims=new Map();
    let latest=null;
    for(const record of ledger.values()) {
      if(record.kind==="achievement-reward") claims.set(record.achievement,record.at);
      else if(!latest || record.day>latest) latest=record.day;
    }
    check(checkInDate===latest && Object.keys(achievementClaims).length===claims.size &&
      Object.entries(achievementClaims).every(([id,at])=>claims.get(id)===at),"獎勵狀態與交易不一致");
  }

  function equip(save,id) {
    if(id!==null && !save.handbook.titles.includes(id)) throw Error("這個稱號尚未解鎖。");
    if(save.handbook.equipped===id) return false;
    save.handbook.equipped=id;
    return true;
  }

  function capture(save) {
    return {ledgerSize:save.history.length,room:JSON.stringify(save.cottage.items),
      journal:new Set(save.patisserie.journal.map(work=>work.id))};
  }

  function fruitMilestones(save,stats,at,runId) {
    if(!stats) return;
    for(const [id,qualified,event] of [
      ["first_merge",stats.merged.some(Boolean),"fruit_merge_level_reached"],
      ["crown_lemon",stats.merged.at(-1)>0,"fruit_merge_level_reached"],
      ["royal_miracle",stats.miracles>0,"royal_lemon_miracle"],
    ]) {
      if(!qualified || earned(save,id)) continue;
      unlock(save,id,at);
      if(runId) note(save,event,runId+":"+id,at);
    }
  }

  function giftMilestones(save,record) {
    if(record.outcome!=="won") return;
    unlock(save,"gift_first",record.at);
    if(record.difficulty==="normal") unlock(save,"gift_normal",record.at);
    if(record.difficulty==="hard") {
      unlock(save,"gift_hard",record.at);
      if(!record.used.length) unlock(save,"gift_solo",record.at);
    }
  }

  function synchronize(save,before,at=new Date()) {
    const state=save.handbook, stamp=at.toISOString();
    for(const row of save.history.slice(before.ledgerSize)) {
      if(row.kind==="draw") {
        note(save,"gacha_completed","draw:"+row.id,row.at);
        unlock(save,"first_draw",row.at);
      }
      if(row.kind==="draw" || row.kind==="exchange") {
        note(save,"collection_updated","collection:"+row.id,row.at);
        checkMetrics(save,["characters"],row.at);
      }
      if(row.kind!=="minigame") continue;
      if(row.game==="patisserie") {
        note(save,"patisserie_order_completed","order:"+row.id,row.at);
        checkMetrics(save,["perfectOrders"],row.at);
      } else if(row.game==="fruit_merge") {
        note(save,"fruit_merge_completed","fruit:"+row.id,row.at,row.stats.score);
        fruitMilestones(save,row.stats,row.at,row.id);
        checkMetrics(save,["fruitBest"],row.at);
      } else if(row.game==="gift_sort" && row.outcome==="won") {
        note(save,"gift_sort_completed","gift:"+row.id,row.at);
        giftMilestones(save,row);
      }
    }
    if(before.room!==JSON.stringify(save.cottage.items)) {
      note(save,"cottage_saved","room:"+crypto.randomUUID(),stamp);
      unlock(save,"first_room",stamp);
      checkMetrics(save,["roomFurniture","roomObjects"],stamp);
    }
    for(const work of save.patisserie.journal) {
      if(before.journal.has(work.id)) continue;
      note(save,"patisserie_work_saved","work:"+work.id,work.date);
      unlock(save,"first_work",work.date);
      checkMetrics(save,["journal"],work.date);
    }
    const run=save.fruitMerge.active;
    if(run) fruitMilestones(save,run.stats,stamp,run.id);
    state.titles=earnedTitles(save);
    advance(state,taipeiDay(at));
    const cutoff=shiftedDay(state.daily.day,1-keepDays);
    if(state.archive.cutoff<cutoff) {
      save.history=save.history.filter(row=>{
        if(row.kind!=="quest" || row.day>=cutoff) return true;
        state.archive.coins+=row.coins;
        return false;
      });
      state.archive.cutoff=cutoff;
    }
  }

  function migrate(save,at=new Date()) {
    const start=taipeiDay(at), arrival=save.history.find(row=>row.kind==="arrival");
    const state={
      started:start,daily:emptyDay(start),archive:{cutoff:shiftedDay(start,1-keepDays),coins:0},
      visited:{},visitDays:Number(Boolean(arrival)),lastVisit:arrival?taipeiDay(new Date(arrival.at)):null,
      unlocked:{},titles:[],equipped:null,recent:[],
    };
    const next={...save,version:7,handbook:state};
    if(arrival) unlock(next,"first_visit",arrival.at);
    if(save.cottage.started) unlock(next,"first_room",null);
    if(save.patisserie.journal.length) unlock(next,"first_work",null);
    const family=new Set();
    let perfect=0;
    for(const row of save.history) {
      if(row.kind==="draw") unlock(next,"first_draw",row.at);
      if(row.kind==="draw" || row.kind==="exchange") {
        const cards=row.kind==="draw"?row.results.map(result=>result.id):[row.id];
        for(const id of cards) {
          const entry=byId.get(id);
          if(entry?.type==="card") family.add(entry.characterId);
        }
        if(family.size>=achievements.get("family").target) unlock(next,"family",row.at);
      }
      if(row.kind!=="minigame") continue;
      if(row.game==="patisserie" && row.stars===5) {
        perfect++;
        if(perfect===1) unlock(next,"perfect_order",row.at);
        if(perfect===achievements.get("head_baker").target) unlock(next,"head_baker",row.at);
      } else if(row.game==="fruit_merge") {
        fruitMilestones(next,row.stats,null,null);
        if(row.stats.score>=achievements.get("fruit_master").target) unlock(next,"fruit_master",row.at);
      } else if(row.game==="gift_sort") giftMilestones(next,row);
    }
    fruitMilestones(next,save.fruitMerge.active?.stats,null,null);
    checkMetrics(next,["roomFurniture","roomObjects","journal"],null);
    state.titles=earnedTitles(next);
    return next;
  }

  function validate(save) {
    const state=save.handbook;
    check(object(state) && dayString(state.started) && object(state.daily) && dayString(state.daily.day) &&
      state.daily.day>=state.started && typeof state.daily.viewed==="boolean","日期");
    check(object(state.daily.completed) && Object.entries(state.daily.completed).every(([id,at])=>
      rewards.has(id) && id!==bonus.id && timestamp(at) && taipeiDay(new Date(at))===state.daily.day),"每日完成進度");
    const claims=state.daily.claimed;
    check(Array.isArray(claims) && claims.length===new Set(claims).size &&
      claims.every(id=>own(state.daily.completed,id) || id===bonus.id) &&
      (!claims.includes(bonus.id) || claims.length>bonus.requiredClaims),"現行領取狀態");
    check(object(state.archive) && state.archive.cutoff===shiftedDay(state.daily.day,1-keepDays) &&
      number(state.archive.coins) && state.archive.coins%5===0 &&
      (!state.archive.coins || save.arrivalGift) &&
      state.archive.coins<=dailyMax*Math.max(0,(dayAt(state.archive.cutoff)-dayAt(state.started))/dayMs),"舊獎勵彙總");
    check(number(state.visitDays) && (state.visitDays===0 ? state.lastVisit===null : dayString(state.lastVisit)) &&
      object(state.visited) && Object.entries(state.visited).every(([id,at])=>/^[a-z0-9-]{1,64}$/.test(id) && timestamp(at)),"造訪資料");
    check(object(state.unlocked) && Object.entries(state.unlocked).every(([id,at])=>
      achievements.has(id) && !own(legacyNames,id) && (at===null || timestamp(at))),"永久成就");
    if(save.version>=9) {
      check((state.checkInDate===null || dayString(state.checkInDate)) && object(state.achievementClaims) &&
        Object.entries(state.achievementClaims).every(([id,at])=>achievements.has(id) && timestamp(at)),"額外獎勵領取狀態");
    }
    const titleIds=earnedTitles(save);
    check(Array.isArray(state.titles) && state.titles.length===titleIds.length && state.titles.every((id,i)=>id===titleIds[i]) &&
      (state.equipped===null || state.titles.includes(state.equipped)),"稱號");
    check(Array.isArray(state.recent) && state.recent.length<=keepEvents && state.recent.every(row=>
      object(row) && typeof row.id==="string" && /^[a-z0-9_:-]{1,128}$/i.test(row.id) &&
      seasonEvents.has(row.event) && timestamp(row.at)) &&
      new Set(state.recent.map(row=>row.id)).size===state.recent.length,"近期事件");
  }

  function validateCredit(save,record,ledger) {
    const {archive,daily,started}=save.handbook;
    const reward=rewards.get(record.reward);
    const {day,at}=record;
    check(reward && day===taipeiDay(new Date(at)) && day>=archive.cutoff && day>=started && day<=daily.day &&
      record.id===creditId(day,record.reward) && record.coins===reward.coins,"獎勵交易");
    const claimed=ledger.get(day)??new Set();
    check(!claimed.has(record.reward) && (record.reward!==bonus.id || claimed.size>=bonus.requiredClaims),"重複領取或幸福禮物資格");
    claimed.add(record.reward);
    ledger.set(day,claimed);
  }

  function validateClaims(save,ledger) {
    const {daily}=save.handbook;
    const claimed=ledger.get(daily.day)??new Set();
    check(claimed.size===daily.claimed.length && daily.claimed.every(id=>claimed.has(id)) &&
      (!claimed.size || save.arrivalGift),"領取與交易不一致");
  }

  return {quests,bonus,dailyMax,groups,achievements,titles,areas,earned,dateOf,activeTitle,progress,visit,needsVisit,markViewed,
    view,hasClaim,claim,checkIn,claimAchievement,restoreRewards,validateReward,validateRewardClaims,
    equip,capture,synchronize,migrate,validate,validateCredit,validateClaims};
}

