import {normalizeStory} from "./story-progress.js";
import {meetsStoryCondition} from "./story-activities.js";

export const postalTitles=[
  {id:"title.secret_diary_reader",name:"秘密日記讀者",condition:"發現小序的秘密基地。"},
  {id:"title.winter_secret_collector",name:"冬日秘密收藏家",condition:"讀完八封冬日密信。"}
];
export const collectorTitle=postalTitles[1].id;
const list=value=>Array.isArray(value)?value:[];
export const letterIds=state=>list(state?.secretPostOffice?.unlockedLetterIds);
export const hasPostalTitle=(save,id)=>list(save?.storyV1?.secretPostOffice?.titleIds).includes(id);
export const activePostalTitle=save=>postalTitles.find(title=>
  save?.storyV1?.secretPostOffice?.equippedTitleId===title.id&&hasPostalTitle(save,title.id));

export function equipPostalTitle(save,id){
  const post=save.storyV1?.secretPostOffice;
  if(id&&!hasPostalTitle(save,id))throw Error("這個稱號尚未解鎖。");
  if(!post||(!post.equippedTitleId&&!id))return false;
  save.storyV1={...save.storyV1,secretPostOffice:{...post,equippedTitleId:id}};
  return true;
}

export function createSecretPostRules(letters,events,defaults,isFruit) {
  const byLetter=new Map(letters.map(letter=>[letter.id,letter]));
  const known=new Set(byLetter.keys());
  const normalize=value=>normalizeStory(value,defaults);
  for(const event of events){
    const [id]=event.unlocks;
    const letter=byLetter.get(id);
    if(!letter||JSON.stringify(letter.trigger)!==JSON.stringify(event.trigger)){
      throw Error("秘密郵局事件映射無法對應："+event.id);
    }
  }

  function reconcile(state,save,action={}) {
    const post=state.secretPostOffice??{};
    const unlocked=new Set(letterIds(state));
    const discoveries=new Set(list(post.discoveredEventIds));
    const titles=new Set(list(post.titleIds));
    const mark=action.readId&&known.has(action.readId)&&unlocked.has(action.readId)&&!state.readLetterIds.includes(action.readId);
    const readIds=new Set(mark?[...state.readLetterIds,action.readId]:state.readLetterIds);
    const otherReads=[...readIds].filter(id=>known.has(id)&&id!=="letter.blueberry").length;
    const flags={...state.flags};
    if(action.objectKey==="secret.cottageLampFallback"&&action.sceneId==="scene.cottage"){
      flags["secret.cottageLampFallback"]=true;
    }
    const dessert=unlocked.has("letter.aurie")||save.patisserie?.journal?.some(work=>
      work.mode==="free"&&work.design?.decorations?.some(part=>isFruit(part.asset)));
    const context={
      state:{...state,flags:{...flags,
        "saved.randomDressup":flags["saved.randomDressup"]===true||flags["saved.dressup.random"]===true||flags.savedRandomDressup===true,
        "completed.freeFruitDessert":flags["completed.freeFruitDessert"]===true||dessert===true},
      counters:{...state.counters,"secretLetters.otherReadCount":otherReads}},
      history:save.history,sceneId:action.sceneId,objectKey:action.objectKey,
      clickTarget:action.clickTarget,clickCount:action.clickCount
    };
    let changed=Boolean(mark)||flags["secret.cottageLampFallback"]!==state.flags["secret.cottageLampFallback"];
    for(const event of events){
      const [id]=event.unlocks;
      if(discoveries.has(event.id)||unlocked.has(id)||readIds.has(id)||meetsStoryCondition(event.trigger,context)){
        changed||=!discoveries.has(event.id)||!unlocked.has(id)||event.rewards.some(reward=>!titles.has(reward));
        discoveries.add(event.id);
        unlocked.add(id);
        event.rewards.forEach(reward=>titles.add(reward));
      }
    }
    if(letters.every(letter=>readIds.has(letter.id))&&!titles.has(collectorTitle)){
      titles.add(collectorTitle);
      changed=true;
    }
    if(!changed)return state;
    return {...state,flags,readLetterIds:mark?[...state.readLetterIds,action.readId]:state.readLetterIds,
      secretPostOffice:{...post,unlockedLetterIds:[...unlocked],discoveredEventIds:[...discoveries],titleIds:[...titles]}};
  }
  return {normalize,reconcile};
}
