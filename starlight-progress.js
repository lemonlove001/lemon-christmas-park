import {normalizeStory} from "./story-progress.js";

const readableDate = value => typeof value==="string" && Number.isFinite(Date.parse(value));
const record = value => !!value && typeof value==="object" && !Array.isArray(value);

function evidence(save,state) {
  const result = {};
  const visit=save.handbook?.visited?.plaza;
  if (readableDate(visit) || state.unlockedStoryIds.includes("event.first.plaza")) {
    result["firstVisit.plaza"]=readableDate(visit)?visit:null;
  }
  for (const item of save.history) {
    if (item.kind==="draw" && (item.id!==save.latest?.id || save.latest.revealed.every(Boolean))) {
      result["completed.gacha"]??=item.at;
    }
    if (item.kind!=="minigame") continue;
    if (item.game==="patisserie") result["completed.bakery"]??=item.at;
    if (item.game==="fruit_merge") result["completed.merge"]??=item.at;
    if (item.game==="gift_sort" && ["won","lost"].includes(item.outcome)) result["completed.sorting"]??=item.at;
  }
  if (save.cottage?.items?.length) result["saved.cottage"]=save.cottage.updatedAt??null;
  for (const entry of save.patisserie?.journal??[]) {
    if (entry.mode==="free" && (!result["completed.bakery"] || entry.date<result["completed.bakery"])) {
      result["completed.bakery"]=entry.date;
    }
  }
  return result;
}

export function createStarlightRules(definitions,defaults) {
  const ids = new Set(definitions.map(star=>star.id));
  const byFlag = new Map(definitions.map(star=>[star.trigger.key,star]));
  const owned = state => definitions.filter(star=>state?.collectedStarlightIds?.includes(star.id));
  const normalize = value => normalizeStory(value,defaults);

  function award(state,proof) {
    const earned = Object.entries(proof).filter(([key])=>byFlag.has(key)&&
      !state.collectedStarlightIds.includes(byFlag.get(key).id));
    if (!earned.length) return state;
    const receipts=record(state.starlightReceipts)?{...state.starlightReceipts}:{};
    const flags={...state.flags};
    const added = earned.map(([key,date])=>{
      const star=byFlag.get(key);
      flags[key]=true;
      receipts[star.id]={at:readableDate(date)?date:null};
      return star.id;
    });
    return {...state,flags,starlightReceipts:receipts,collectedStarlightIds:[...state.collectedStarlightIds,...added]};
  }

  function backfill(value,save) {
    const state=normalize(value);
    if(owned(state).length===definitions.length)return value;
    const next=award(state,evidence(save,state));
    return next===state?value:next;
  }

  function toggleFavorite(value,id) {
    const state=normalize(value);
    if (!ids.has(id)||!state.collectedStarlightIds.includes(id)) return value;
    const list=Array.isArray(state.favoriteStarlightIds)?state.favoriteStarlightIds:[];
    return {...state,favoriteStarlightIds:list.includes(id)?list.filter(other=>other!==id):[...list,id]};
  }
  return {owned,normalize,backfill,award,toggleFavorite};
}

// Future chapter entry points can consume these gates without altering story progress.
export function chapterAvailability(state, rules) {
  const count = rules.owned(state).length;
  return {chapterFour:count>=4,chapterFive:count>=7 && state?.playedStoryIds.includes("chapter.04")};
}
