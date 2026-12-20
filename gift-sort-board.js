export function randomFrom(seed) {
  let n=seed>>>0||1;
  return () => {
    n^=n<<13; n^=n>>>17; n^=n<<5;
    return (n>>>0)/0x100000000;
  };
}

export function shuffled(array,rng) {
  const copy=[...array];
  for(let i=copy.length-1;i>0;i--){
    const j=Math.floor(rng()*(i+1));
    [copy[i],copy[j]]=[copy[j],copy[i]];
  }
  return copy;
}

export function isBlocked(tile,other,config) {
  if(other.z<=tile.z)return false;
  const {effectiveFace}=config.art;
  const x=(tile.w+other.w)*effectiveFace/2-Math.abs(tile.x-other.x);
  const y=(tile.h+other.h)*effectiveFace/2-Math.abs(tile.y-other.y);
  return x>0 && y>0 && x*y>config.board.overlap*tile.w*tile.h;
}

export function availableTiles(board,config) {
  return new Set(board.filter(tile=>!board.some(other=>isBlocked(tile,other,config))).map(tile=>tile.id));
}

export function legalOrder(board,config,rng) {
  const waiting=new Map(board.map(tile=>[tile.id,0]));
  const opens=new Map(board.map(tile=>[tile.id,[]]));
  for(const low of board)for(const high of board)if(isBlocked(low,high,config)){
    waiting.set(low.id,waiting.get(low.id)+1);
    opens.get(high.id).push(low);
  }
  const ready=board.filter(tile=>!waiting.get(tile.id));
  const order=[];
  while(ready.length){
    const index=Math.floor(rng()*ready.length);
    const [tile]=ready.splice(index,1);
    order.push(tile);
    for(const low of opens.get(tile.id)){
      const next=waiting.get(low.id)-1;
      waiting.set(low.id,next);
      if(!next)ready.push(low);
    }
  }
  return order;
}

const patterns={
  tower:(x,y)=>Math.abs(x)*.68+Math.abs(y)*1.05,
  bow:(x,y)=>Math.abs(Math.abs(x)-1.65)*.65+Math.abs(y)/(1+Math.abs(x)*.39),
  wreath:(x,y)=>Math.abs(Math.hypot(x*.83,y)-2.04),
  symmetry:(x,y)=>Math.abs(x)*.52+Math.abs(y)*.73+Math.abs((Math.round(y)+1)%2)*.24,
};

function geometry(rule,config,rng) {
  const {width,height,tile,step}=config.board;
  const depth=rule.layers[0]+Math.floor(rng()*(rule.layers[1]-rule.layers[0]+1));
  const pattern=rule.patterns[Math.floor(rng()*rule.patterns.length)];
  const weights=Array.from({length:depth},(_,i)=>1- .23*i/(depth-1));
  const total=weights.reduce((a,b)=>a+b,0);
  const counts=weights.map(weight=>Math.floor(rule.count*weight/total));
  for(let i=0,left=rule.count-counts.reduce((a,b)=>a+b,0);i<left;i++)counts[i%depth]++;
  const board=[];
  for(const [z,limit] of counts.entries()){
    const candidates=[];
    const offsetX=[0,.26,-.26,.13,-.13,.33][z];
    const offsetY=[0,.22,-.22,.12,-.12,.19][z];
    for(let row=0;row<5;row++)for(let col=0;col<7;col++){
      const x=(col-3)*step, y=(row-2)*.895;
      candidates.push({x:Number((width/2+x+offsetX).toFixed(3)),y:Number((height/2+y+offsetY).toFixed(3)),
        rank:patterns[pattern](x,y)+rng()*(rule.id==="easy"?.56:1.06)});
    }
    candidates.sort((a,b)=>a.rank-b.rank);
    for(const {x,y} of candidates.slice(0,limit))board.push({id:"g"+board.length,x,y,z,w:tile,h:tile});
  }
  return {board,pattern,depth};
}

export function addToRack(rack,tile,match) {
  const peers=rack.filter(other=>other.kind===tile.kind);
  if(peers.length+1===match)return {rack:rack.filter(other=>other.kind!==tile.kind),group:[...peers,tile]};
  const index=rack.findLastIndex(other=>other.kind===tile.kind);
  return {rack:index===-1?[...rack,tile]:[...rack.slice(0,index+1),tile,...rack.slice(index+1)],group:null};
}

export function verifyPlan(board,rack,temp,plan,config) {
  let pending=[...board], held=[...rack], staged=[...temp];
  for(const {id,from} of plan){
    if(held.length>=config.rackSize)return false;
    const source=from==="temp"?staged:pending;
    const index=source.findIndex(tile=>tile.id===id);
    if(index===-1)return false;
    const tile=source[index];
    if(from!=="temp" && pending.some(other=>isBlocked(tile,other,config)))return false;
    source.splice(index,1);
    held=addToRack(held,tile,config.match).rack;
  }
  return !pending.length&&!held.length&&!staged.length;
}

export function generateBoard(seed,rule,kinds,config) {
  const rng=randomFrom(seed);
  const {board,pattern,depth}=geometry(rule,config,rng);
  const order=legalOrder(board,config,rng);
  const palette=shuffled(kinds,rng).slice(0,rule.icons[config.theme]);
  const rest=[];
  for(let i=0;i<rule.count/config.match;i++)rest.push(palette[i%palette.length]);
  const sequence=[];
  while(rest.length){
    const batch=[];
    for(let i=0;i<rule.interleave;i++){
      const index=rest.findIndex(kind=>!batch.includes(kind));
      if(index===-1)break;
      batch.push(...rest.splice(index,1));
    }
    if(rule.id==="easy")sequence.push(...batch,...[...batch].reverse(),...batch);
    else if(rule.id==="normal")sequence.push(...batch,...batch.flatMap(kind=>[kind,kind]));
    else sequence.push(...batch,...batch,...batch);
  }
  order.forEach((tile,index)=>{tile.kind=sequence[index];});
  const plan=order.map(({id})=>({id,from:"board"}));
  if(!verifyPlan(board,[],[],plan,config)){
    // The same acyclic geometry also admits consecutive triples. Validate before offering it.
    order.forEach((tile,index)=>{tile.kind=palette[Math.floor(index/config.match)%palette.length];});
    if(!verifyPlan(board,[],[],plan,config))throw Error("關卡無法驗證，請重新開始。");
  }
  return {board,pattern,depth,plan};
}

export function planShuffle(run,config) {
  if(run.rack.length>=config.rackSize || run.board.length<2)return null;
  const ordered=legalOrder(run.board,config,randomFrom(run.seed^0x26ab46c9));
  const remaining=new Map();
  for(const tile of ordered)remaining.set(tile.kind,(remaining.get(tile.kind)??0)+1);
  let pending=[...ordered], held=[...run.rack], staged=[...run.temp];
  const replacements=new Map(),plan=[];
  while(pending.length || staged.length || held.length){
    const kinds=shuffled([...new Set(held.length?held.map(tile=>tile.kind):[...remaining.keys(),...staged.map(tile=>tile.kind)])],
      randomFrom(run.seed+plan.length+513));
    const kind=kinds.sort((a,b)=>held.filter(tile=>tile.kind===b).length-held.filter(tile=>tile.kind===a).length).find(key=>{
      const need=config.match-held.filter(tile=>tile.kind===key).length;
      return need<=config.rackSize-held.length && need<=(remaining.get(key)??0)+staged.filter(tile=>tile.kind===key).length;
    });
    if(!kind)return null;
    const need=config.match-held.filter(tile=>tile.kind===kind).length;
    for(let index=0;index<need;index++){
      const tempIndex=staged.findIndex(tile=>tile.kind===kind);
      let tile,source;
      if(tempIndex!==-1){
        [tile]=staged.splice(tempIndex,1);
        source="temp";
      }else{
        tile={...pending.shift(),kind};
        replacements.set(tile.id,tile);
        remaining.set(kind,remaining.get(kind)-1);
        source="board";
      }
      plan.push({id:tile.id,from:source});
      held=addToRack(held,tile,config.match).rack;
    }
  }
  const board=run.board.map(tile=>replacements.get(tile.id));
  if(!board.some((tile,i)=>tile.kind!==run.board[i].kind) || !verifyPlan(board,run.rack,run.temp,plan,config))return null;
  return {board,plan};
}

