const secretLetters = new Set([
  "letter.lemon","letter.amon","letter.lemonade","letter.lime","letter.aurie","letter.blueberry","letter.amber","letter.xiaoxu"
]);
const inRange = (value, from, to) => from<=to ? value>=from && value<=to : value>=from || value<=to;
const pad = value => String(value).padStart(2,"0");

export function meetsStoryCondition(condition, context) {
  const {state, now, sceneId, allowDaytime, starIds, history=[], journal=[]}=context;
  switch (condition.type) {
    case "click_count_gte": return context.clickTarget===condition.target&&context.clickCount>=condition.value;
    case "hidden_object_interaction": return sceneId===condition.sceneId&&context.objectKey===condition.objectKey;
    case "always": return true;
    case "all": return condition.conditions.every(rule=>meetsStoryCondition(rule,context));
    case "any": return condition.conditions.some(rule=>meetsStoryCondition(rule,context));
    case "time_range": return inRange(pad(now.getHours())+":"+pad(now.getMinutes()),condition.from,condition.to);
    case "date_range": return inRange(pad(now.getMonth()+1)+"-"+pad(now.getDate()),condition.from,condition.to);
    case "event_completed": return state.playedStoryIds.includes(condition.id);
    case "starlight_owned": return state.collectedStarlightIds.includes(condition.id);
    case "starlight_count_gte":
      return starIds.filter(id=>state.collectedStarlightIds.includes(id)).length>=condition.value;
    case "location_visit": return sceneId===condition.sceneId;
    case "replay_or_fallback": return allowDaytime || state.flags[condition.key]===true;
    case "counter_gte": {
      let count=state.counters[condition.key]??0;
      if(condition.key==="merge.completedCount"){
        const settled=new Set(history.filter(item=>item.kind==="minigame"&&item.game==="fruit_merge").map(item=>item.id));
        count=Math.max(count,settled.size);
      }
      if(condition.key==="secretLetters.readCount"){
        count=Math.max(count,new Set(state.readLetterIds.filter(id=>secretLetters.has(id))).size);
      }
      return count>=condition.value;
    }
    case "flag": {
      let value=state.flags[condition.key]===true;
      if(condition.key==="saved.dressup.random")value||=state.flags.savedRandomDressup===true;
      if(condition.key==="completed.bakery"){
        value||=history.some(item=>item.kind==="minigame"&&item.game==="patisserie")||journal.some(entry=>entry.mode==="free");
      }
      return value===condition.equals;
    }
    default: return false;
  }
}

export function createResidentLines(dialogues) {
  const pools=new Map();
  const recent=new Map();
  for(const line of dialogues){
    if(!pools.has(line.characterId))pools.set(line.characterId,[]);
    pools.get(line.characterId).push(line);
  }
  return (id,context)=>{
    const eligible=(pools.get(id)??[]).filter(line=>meetsStoryCondition(line.conditions,context));
    const fresh=eligible.filter(line=>line.id!==recent.get(id));
    const choices=fresh.length?fresh:eligible;
    const total=choices.reduce((sum,line)=>sum+line.weight,0);
    let draw=Math.random()*total;
    for(const line of choices){
      draw-=line.weight;
      if(draw<0){
        recent.set(id,line.id);
        return line;
      }
    }
  };
}
