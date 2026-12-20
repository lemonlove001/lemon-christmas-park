const lists = ["unlockedStoryIds","playedStoryIds","collectedStarlightIds","unlockedCgIds","readLetterIds"];
const isRecord = value => !!value && typeof value==="object" && !Array.isArray(value);
const cursorKey = id => "readingPosition."+id;
const visitedKey = id => "furthestBeat."+id;
const skipKey = id => "skipped."+id;

export function normalizeStory(value, defaults) {
  if (value===undefined) return structuredClone(defaults);
  if (!isRecord(value) || ![undefined,0,defaults.schemaVersion].includes(value.schemaVersion)) {
    throw new Error("故事存檔版本或格式無法讀取。");
  }
  const next = {...structuredClone(defaults),...value,schemaVersion:defaults.schemaVersion};
  for (const key of lists) {
    if (!Array.isArray(next[key]) || !next[key].every(id=>typeof id==="string")) {
      throw new Error("故事存檔的閱讀清單格式無效。");
    }
  }
  if (!isRecord(next.flags) || !isRecord(next.counters) || !isRecord(next.settings)) {
    throw new Error("故事存檔的閱讀設定格式無效。");
  }
  if (next.lastStoryId!==null && typeof next.lastStoryId!=="string") throw new Error("無法辨識上次閱讀的故事。");
  next.settings={...defaults.settings,...next.settings};
  if (typeof next.settings.autoPlay!=="boolean") throw new Error("故事自動播放設定無法讀取。");
  return next;
}

export function readStory(state,id,length) {
  const completed = state.playedStoryIds.includes(id);
  const cursor = state.counters[cursorKey(id)];
  const position = Number.isInteger(cursor) && cursor>=0 && cursor<length && !completed ? cursor : 0;
  const furthest=state.counters[visitedKey(id)];
  const visited=Number.isInteger(furthest)&&furthest>=position&&furthest<length?furthest:position;
  return {unlocked:completed||state.unlockedStoryIds.includes(id),completed,position,visited,skipped:state.flags[skipKey(id)]===true,
    auto:state.settings.autoPlay};
}

export function updateStory(state,id,action) {
  const next = {...state};
  const wasUnlocked=state.unlockedStoryIds.includes(id);
  if (action.type==="unlock") {
    if (!wasUnlocked) {
      next.unlockedStoryIds=[...state.unlockedStoryIds,id];
      next.lastStoryId=id;
    }
  } else if (action.type==="auto") {
    next.settings={...state.settings,autoPlay:action.enabled};
  } else if (wasUnlocked && !state.playedStoryIds.includes(id)) {
    next.lastStoryId=id;
    if (action.type==="position" || action.type==="letterAccepted") {
      const furthest=state.counters[visitedKey(id)];
      next.counters={...state.counters,[cursorKey(id)]:action.index,
        [visitedKey(id)]:Math.max(Number.isInteger(furthest)?furthest:0,action.index)};
    }
    if (action.type==="finish" || action.type==="skip") {
      next.playedStoryIds=[...state.playedStoryIds,id];
      if(action.type==="skip")next.flags={...state.flags,[skipKey(id)]:true};
    }
  }
  if (action.type==="letterAccepted" && !state.readLetterIds.includes(action.letterId)) {
    next.readLetterIds=[...state.readLetterIds,action.letterId];
  }
  return next;
}
