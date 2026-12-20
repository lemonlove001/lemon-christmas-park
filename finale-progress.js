export const fourthChapter="chapter.04";
export const finalChapter="chapter.05";
export const groupPhoto="cg.final_group_photo";
export const directorLetterId="letter.director";
export const plazaLight="state.plaza_permanent_light";
export const winterCard="card.our_winter";
export const guardian={id:"title.starlight_guardian",name:"星光守護者",condition:"完成〈為你而亮的星光〉。"};

const list=value=>Array.isArray(value)?value:[];
export const ownsFinaleReward=(state,id)=>list(state?.finale?.rewardIds).includes(id);
export const activeFinaleTitle=save=>save?.storyV1?.finale?.equippedTitleId===guardian.id&&
  ownsFinaleReward(save.storyV1,guardian.id)?guardian:null;

export function equipFinaleTitle(save,id){
  const state=save.storyV1;
  const finale=state?.finale;
  if(id&&!ownsFinaleReward(state,id))throw Error("這個稱號尚未解鎖。");
  if(!finale||(finale.equippedTitleId??null)===id)return false;
  save.storyV1={...state,finale:{...finale,equippedTitleId:id}};
  return true;
}

export function awardFinale(state,definitions){
  if(!state.playedStoryIds.includes(finalChapter))return state;
  const finale=state.finale;
  const earned=list(finale?.rewardIds);
  const missing=definitions.map(reward=>reward.id).filter(id=>!earned.includes(id));
  const needsPhoto=definitions.some(reward=>reward.id===groupPhoto)&&!state.unlockedCgIds.includes(groupPhoto);
  if(!needsPhoto&&!missing.length)return state;
  return {...state,finale:{...finale,rewardIds:[...earned,...missing]},
    unlockedCgIds:needsPhoto?[...state.unlockedCgIds,groupPhoto]:state.unlockedCgIds};
}
