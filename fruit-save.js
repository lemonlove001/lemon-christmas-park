const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const integer = (value, min=0, max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value>=min && value<=max;
const uuid = (value) => typeof value==="string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const number = (value, min, max) => Number.isFinite(value) && value>=min && value<=max;
const date = (value) => typeof value==="string" && Number.isFinite(Date.parse(value));
const requireFruit = (value, reason) => { if (!value) throw new Error("水果遊戲存檔：" + reason); };

export function createFruitGame(config, sharedRewards, dayOf) {
  const {fruits, world, version} = config;
  const count = fruits.length;
  const levels = fruits.map(fruit => fruit.level);
  const drops = fruits.filter(fruit => fruit.weight>0);
  const totalWeight = drops.reduce((sum, fruit) => sum+fruit.weight,0);
  const byLevel = level => fruits[level-1];
  const emptyStats = () => ({score:0,highest:0,merged:fruits.map(()=>0),miracles:0,combo:0});
  const empty = () => ({version,tutorial:false,bestScore:0,highest:0,active:null});
  const radius = level => byLevel(level).diameter*world.baseDiameter/2;
  const yieldCoins = score => Math.min(config.rewards.runCap,Math.floor(score/config.rewards.perScore));

  function validStats(stats) {
    return object(stats) && integer(stats.highest,0,count) && integer(stats.miracles) && integer(stats.combo) &&
      Array.isArray(stats.merged) && stats.merged.length===count && stats.merged.every((n,i)=>integer(n) && (!n || (i>0 && i<stats.highest))) &&
      (!stats.miracles || stats.highest===count) &&
      stats.combo<=stats.miracles+stats.merged.reduce((sum,n)=>sum+n,0) &&
      integer(stats.score) && stats.score===stats.miracles*config.miracle.score+stats.merged.reduce((sum,n,i)=>sum+n*fruits[i].score,0);
  }

  function validActive(run) {
    return object(run) && run.version===version && uuid(run.id) && uuid(run.editor) && date(run.savedAt) &&
      integer(run.rng,1,0xffffffff) && drops.some(f=>f.level===run.current) && drops.some(f=>f.level===run.next) &&
      number(run.x,world.left,world.right) && number(run.cooldown,0,config.timing.cooldownMs) &&
      number(run.overflow,0,config.timing.overflowMs) && number(run.comboTime,0,config.timing.comboMs) &&
      integer(run.chain,0) && run.chain<=run.stats?.combo && validStats(run.stats) &&
      Array.isArray(run.bodies) && run.bodies.length<=Math.ceil((world.floor-world.top)*(world.right-world.left)/(Math.PI*radius(1)**2)) &&
      new Set(run.bodies.map(b=>b?.id)).size===run.bodies.length && run.bodies.every(b=>
        object(b) && uuid(b.id) && integer(b.level,1,run.stats.highest) &&
        number(b.x,world.left-40,world.right+40) && number(b.y,world.top,world.height) &&
        number(b.angle,-Math.PI,Math.PI) && number(b.vx,-80,80) && number(b.vy,-80,80) && number(b.spin,-2,2) &&
        number(b.grace,0,Math.max(config.timing.dropGraceMs,config.timing.mergeGraceMs)) && typeof b.sleep==="boolean");
  }

  function select(run) {
    let n=run.rng;
    n^=n<<13; n^=n>>>17; n^=n<<5;
    run.rng=n>>>0;
    let point=run.rng/0x100000000*totalWeight;
    for(const fruit of drops) {
      point-=fruit.weight;
      if(point<0) return fruit.level;
    }
    return drops.at(-1).level;
  }

  function start() {
    const run={
      version,id:crypto.randomUUID(),editor:crypto.randomUUID(),rng:crypto.getRandomValues(new Uint32Array(1))[0]||1,
      current:0,next:0,x:(world.left+world.right)/2,bodies:[],stats:emptyStats(),cooldown:0,overflow:0,
      chain:0,comboTime:0,savedAt:new Date().toISOString(),
    };
    run.current=select(run);
    run.next=select(run);
    return run;
  }

  function checkpoint(save, run) {
    const state=save.fruitMerge;
    requireFruit(state.active?.id===run.id && state.active.editor===run.editor,"這局已在其他視窗更新，請重新進入遊戲。");
    requireFruit(validActive(run),"本局進度無法寫入。");
    state.active=run;
    state.highest=Math.max(state.highest,run.stats.highest);
  }

  function settle(save, run, at=new Date()) {
    if(save.history.some(item=>item.kind==="minigame" && item.id===run.id)) return false;
    requireFruit(save.arrivalGift && save.fruitMerge.active?.id===run.id &&
      save.fruitMerge.active.editor===run.editor && validStats(run.stats),"這局尚未開始或已在其他視窗更新。");
    const state=save.fruitMerge, day=dayOf(at);
    const priorBest=summary(save).previousBest;
    const record={kind:"minigame",game:"fruit_merge",id:run.id,at:at.toISOString(),day,stats:run.stats,
      coins:Math.min(yieldCoins(run.stats.score),sharedRewards.creditStatus(save,day).left),
      newBest:run.stats.score>priorBest};
    save.history.push(record);
    save.coins+=record.coins;
    state.active=null;
    state.bestScore=Math.max(state.bestScore,run.stats.score);
    state.highest=Math.max(state.highest,run.stats.highest);
    return record;
  }

  function summary(save) {
    const result={completed:0,merges:0,royals:0,miracles:0,combo:0,previousBest:0,last:null};
    for(const row of save.history) {
      if(row.kind!=="minigame" || row.game!=="fruit_merge") continue;
      result.completed++;
      result.merges+=row.stats.merged.reduce((sum,n)=>sum+n,0);
      result.royals+=row.stats.merged.at(-1);
      result.miracles+=row.stats.miracles;
      result.combo=Math.max(result.combo,row.stats.combo);
      result.previousBest=Math.max(result.previousBest,row.stats.score);
      result.last=row;
    }
    return result;
  }

  function validateCredit(record, ledger) {
    const available=Math.max(0,sharedRewards.rewards.daily_shared_cap-(ledger.days.get(record.day)??0));
    requireFruit(uuid(record.id) && validStats(record.stats) && record.day===dayOf(new Date(record.at)) &&
      record.coins===Math.min(yieldCoins(record.stats.score),available) &&
      record.newBest===(record.stats.score>ledger.fruitBest),"結算紀錄或共用額度無效。");
    ledger.days.set(record.day,(ledger.days.get(record.day)??0)+record.coins);
    ledger.fruitBest=Math.max(ledger.fruitBest,record.stats.score);
    ledger.fruitHighest=Math.max(ledger.fruitHighest,record.stats.highest);
  }

  function validateState(state,ledger) {
    requireFruit(object(state) && state.version===version && typeof state.tutorial==="boolean" &&
      state.bestScore===ledger.fruitBest && integer(state.highest,ledger.fruitHighest,count),"水果進化紀錄無效。");
  }

  function normalize(save) {
    const value=save.fruitMerge;
    if(value.active===null || (validActive(value.active) && !save.history.some(row=>row.kind==='minigame' && row.id===value.active.id))) return save;
    return {...save,fruitMerge:{...value,active:null}};
  }

  return {config,levels,radius,byLevel,empty,validActive,select,start,checkpoint,settle,summary,normalize,
    validateCredit,validateState,yieldCoins};
}
