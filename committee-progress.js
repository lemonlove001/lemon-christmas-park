import {meetsStoryCondition} from "./story-activities.js";

export const committeeRoute="committee";
export const committeeId="secret.dev_committee";
export const crestId="credits.committeeLogo";
export const crestActivations=7;
export const visitorTitle={
  id:"title.peeked_dev_team",name:"偷看開發組的旅人",condition:"發現樂園製作委員會留下的紀錄。"
};

const list=value=>Array.isArray(value)?value:[];
export const committeeUnlocked=state=>list(state?.unlockedStoryIds).includes(committeeId);
export const hasVisitorTitle=state=>list(state?.committee?.titleIds).includes(visitorTitle.id);
export const activeVisitorTitle=save=>
  save?.storyV1?.committee?.equippedTitleId===visitorTitle.id&&hasVisitorTitle(save.storyV1)?visitorTitle:null;

export function unlockCommittee(state,definition,clickCount){
  if(definition.id!==committeeId||definition.reward.id!==visitorTitle.id||
    !meetsStoryCondition(definition.trigger,{state,clickTarget:crestId,clickCount}))return state;
  const unlocked=committeeUnlocked(state),earned=hasVisitorTitle(state);
  if(unlocked&&earned)return state;
  return {...state,unlockedStoryIds:unlocked?state.unlockedStoryIds:[...state.unlockedStoryIds,committeeId],committee:{
    ...state.committee,titleIds:earned?state.committee.titleIds:[...list(state.committee?.titleIds),visitorTitle.id]
  }};
}

export function equipVisitorTitle(save,id){
  const state=save.storyV1;
  if(id&&!hasVisitorTitle(state))throw Error("這個稱號尚未解鎖。");
  const existing=state?.committee;
  if(!existing||(existing.equippedTitleId??null)===id)return false;
  save.storyV1={...state,committee:{...existing,equippedTitleId:id}};
  return true;
}
