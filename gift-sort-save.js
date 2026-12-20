import {addToRack,availableTiles,generateBoard,planShuffle} from "./gift-sort-board.js";

const isObject=value=>value && typeof value==="object" && !Array.isArray(value);
const integer=(value,min,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const guid=value=>typeof value==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const check=(condition,message)=>{if(!condition)throw Error(message);};
export const giftAids=["undo","shuffle","stash"];

export function createGiftSort(config,themes,sharedRewards,dayOf) {
  const modes=new Map(config.difficulties.map(level=>[level.id,level]));
  const themeById=new Map(themes.map(theme=>[theme.id,theme]));
  const icons=new Map(themes.flatMap(theme=>theme.tiles.map(tile=>[tile.id,tile])));
  const cached=new Map();

  function level(seed,difficulty,theme) {
    const key=seed+"/"+difficulty+"/"+theme;
    if(!cached.has(key)){
      const generated=generateBoard(seed,modes.get(difficulty),themeById.get(theme).tiles.map(tile=>tile.id),{...config,theme});
      cached.set(key,{board:generated.board,pattern:generated.pattern});
      if(cached.size>12)cached.delete(cached.keys().next().value);
    }
    return cached.get(key);
  }

  function empty() {
    return {version:config.version,tutorial:false,recentTheme:themes[0].id,recentDifficulty:config.difficulties[0].id,active:null};
  }

  function start(difficulty,theme,seed) {
    check(modes.has(difficulty)&&themeById.has(theme),"找不到這個難度或牌面主題。");
    const id=crypto.randomUUID();
    const random=seed??(crypto.getRandomValues(new Uint32Array(1))[0]||1);
    const stage=level(random,difficulty,theme);
    return {id,seed:random,difficulty,theme,version:config.version,pattern:stage.pattern,
      board:structuredClone(stage.board),rack:[],temp:[],groups:[],used:[],undo:null,score:0,elapsed:0};
  }

  const count=run=>run.board.length+run.rack.length+run.temp.length;
  const movable=run=>availableTiles(run.board,config);
  const isWon=run=>!count(run);
  const uniqueAids=value=>Array.isArray(value)&&new Set(value).size===value.length&&value.every(id=>giftAids.includes(id));
  const layoutFields=["x","y","z","w","h"];
  const snapshot=run=>structuredClone({board:run.board,rack:run.rack,temp:run.temp,groups:run.groups,score:run.score});
  const tally=tiles=>{
    const result=new Map();
    for(const tile of tiles)result.set(tile.kind,(result.get(tile.kind)??0)+1);
    return result;
  };

  function validParts(parts,origin) {
    if(!isObject(parts)||!Array.isArray(parts.board)||!Array.isArray(parts.rack)||!Array.isArray(parts.temp)||
      !Array.isArray(parts.groups)||parts.rack.length>config.rackSize||parts.temp.length>config.tempSize||
      parts.groups.length>origin.board.length/config.match || !parts.groups.every(group=>Array.isArray(group)&&group.length===config.match&&
        group[0] && group.every(tile=>tile?.kind===group[0].kind)) || parts.score!==parts.groups.length*config.points)return false;
    const all=[...parts.board,...parts.rack,...parts.temp,...parts.groups.flat()];
    if(all.length!==origin.board.length)return false;
    const authored=new Map(origin.board.map(tile=>[tile.id,tile]));
    const seen=new Set();
    for(const tile of all){
      const original=authored.get(tile?.id);
      if(!original||seen.has(tile.id)||!layoutFields.every(key=>tile[key]===original[key]))return false;
      seen.add(tile.id);
    }
    const initial=tally(origin.board), actual=tally(all);
    return initial.size===actual.size && [...initial].every(([kind,n])=>actual.get(kind)===n) &&
      [...tally(parts.rack).values()].every(n=>n<config.match);
  }

  function validActive(run) {
    if(!isObject(run)||!guid(run.id)||run.version!==config.version||!modes.has(run.difficulty)||!themeById.has(run.theme)||
      !integer(run.seed,1,0xffffffff)||!integer(run.elapsed,0)||!uniqueAids(run.used))return false;
    const initial=level(run.seed,run.difficulty,run.theme);
    return run.pattern===initial.pattern&&validParts(run,initial)&&(run.undo===null||(!run.used.includes("undo")&&validParts(run.undo,initial)));
  }

  function validState(state) {
    check(isObject(state)&&state.version===config.version&&typeof state.tutorial==="boolean"&&modes.has(state.recentDifficulty)
      &&themeById.has(state.recentTheme),"禮物整理術遊戲設定無效。");
  }

  function normalize(save) {
    const state=save.giftSort;
    if(state.active===null || (validActive(state.active)&&!save.history.some(row=>row.kind==="minigame"&&row.id===state.active.id)))return save;
    return {...save,giftSort:{...state,active:null}};
  }

  function canAid(run,aid) {
    if(run.used.includes(aid)||isWon(run))return false;
    if(aid==="undo")return Boolean(run.undo);
    if(aid==="stash")return run.rack.length>0&&run.temp.length<config.tempSize;
    return aid==="shuffle"&&run.rack.length<config.rackSize&&run.board.length>=2;
  }

  function move(run,kind,id) {
    if(kind==="pick"||kind==="return"){
      const source=kind==="return"?run.temp:run.board;
      const tile=source.find(item=>item.id===id);
      if(!tile || run.rack.length>=config.rackSize || (kind==="pick"&&!movable(run).has(id)))return null;
      if(!run.used.includes("undo"))run.undo=snapshot(run);
      source.splice(source.indexOf(tile),1);
      const into=addToRack(run.rack,tile,config.match);
      run.rack=into.rack;
      if(into.group){
        run.groups.push(into.group);
        run.score+=config.points;
      }
      return {tile,group:into.group,kind};
    }
    if(!canAid(run,kind))return null;
    if(kind==="undo"){
      Object.assign(run,run.undo);
      run.undo=null;
    } else if(kind==="shuffle"){
      const result=planShuffle(run,config);
      if(!result)return null;
      run.board=result.board;
    } else if(kind==="stash"){
      run.temp.push(...run.rack.splice(0,config.tempSize-run.temp.length));
    }
    run.used.push(kind);
    return {kind};
  }

  function needsRescue(run){
    return run.rack.length>=config.rackSize;
  }

  function summary(save) {
    const difficulties=Object.fromEntries(config.difficulties.map(({id})=>[id,{wins:0,best:null,unassisted:null}]));
    const stats={difficulties,plays:0,groups:0,last:null};
    for(const item of save.history){
      if(item.kind!=="minigame"||item.game!=="gift_sort")continue;
      stats.plays++;
      stats.groups+=item.groups;
      if(item.outcome!=="abandoned")stats.last=item;
      if(item.outcome!=="won")continue;
      const row=difficulties[item.difficulty];
      row.wins++;
      row.best=Math.min(row.best??Infinity,item.elapsed);
      if(!item.used.length)row.unassisted=Math.min(row.unassisted??Infinity,item.elapsed);
    }
    return stats;
  }

  function settle(save,run,outcome,at=new Date()) {
    if(save.history.some(item=>item.kind==="minigame"&&item.id===run.id))return false;
    check(save.arrivalGift&&save.giftSort.active?.id===run.id&&validActive(run),"這局進度已經更新，請重新進入。");
    check(outcome==="won"?isWon(run):outcome==="lost"?needsRescue(run):outcome==="abandoned"&&!isWon(run),"仍可繼續整理禮物。");
    const day=dayOf(at),rule=modes.get(run.difficulty);
    const previous=summary(save).difficulties[run.difficulty];
    const row={kind:"minigame",game:"gift_sort",id:run.id,at:at.toISOString(),day,outcome,difficulty:run.difficulty,theme:run.theme,
      groups:run.groups.length,score:run.score,remaining:count(run),elapsed:run.elapsed,used:[...run.used],
      newBest:outcome==="won"&&(previous.best===null||run.elapsed<previous.best),
      coins:outcome==="won"?Math.min(rule.reward,sharedRewards.creditStatus(save,day).left):0};
    save.history.push(row);
    save.coins+=row.coins;
    save.giftSort.active=null;
    return row;
  }

  function validateCredit(record,ledger) {
    const rule=modes.get(record.difficulty);
    const previous=ledger.giftBest.get(record.difficulty);
    const wins=record.outcome==="won";
    const earned=ledger.days.get(record.day)??0;
    check(guid(record.id)&&rule&&themeById.has(record.theme)&&["won","lost","abandoned"].includes(record.outcome)&&
      integer(record.groups,0,rule.count/config.match)&&integer(record.elapsed,0)&&record.score===record.groups*config.points&&
      record.remaining===rule.count-record.groups*config.match&&wins===(record.remaining===0)&&
      uniqueAids(record.used)&&record.newBest===(wins&&(previous===undefined||record.elapsed<previous))&&
      record.day===dayOf(new Date(record.at))&&
      record.coins===(wins?Math.min(rule.reward,Math.max(0,sharedRewards.rewards.daily_shared_cap-earned)):0),"禮物整理術結算紀錄無效。");
    if(wins)ledger.giftBest.set(record.difficulty,Math.min(previous??Infinity,record.elapsed));
    ledger.days.set(record.day,earned+record.coins);
  }

  return {config,themes,modes,themeById,icons,empty,start,validState,validActive,normalize,count,movable,isWon,needsRescue,
    canAid,move,summary,settle,validateCredit};
}
