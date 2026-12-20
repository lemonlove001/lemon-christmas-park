import {createLetterReader} from "./letter-reader.js";

const el = (tag,classes,text) => {
  const node=document.createElement(tag);
  if(classes)node.className=classes;
  if(text)node.textContent=text;
  return node;
};
const button = (label,task,classes="storybook-button") => {
  const control=el("button",classes,label);
  control.type="button";
  control.addEventListener("click",task);
  return control;
};

function portrait(character,asset) {
  const figure=el("figure","storybook-person");
  figure.dataset.character=character.id;
  const slot=el("div","storybook-portrait");
  const name=el("figcaption","",character.name);
  const image=el("img");
  const failed=new Set();
  image.alt="";
  image.decoding="async";
  const natural=asset?.expressions[asset.naturalKey]?.path;
  image.addEventListener("error",()=>{
    failed.add(image.getAttribute("src"));
    if(natural&&!failed.has(natural)){
      image.src=natural;
      figure.dataset.expression=asset.naturalKey;
    }else{
      image.hidden=true;
      figure.dataset.expression="";
    }
  });
  slot.append(image);
  figure.append(slot,name);
  return {
    figure,
    show(expression,isSpeaking) {
      const variant=asset?.expressions[expression];
      const variantPath=variant?.path&&!failed.has(variant.path)?variant.path:null;
      const path=variantPath||(natural&&!failed.has(natural)?natural:null);
      figure.classList.toggle("is-speaking",isSpeaking);
      figure.dataset.expression=variantPath?expression:(path?asset.naturalKey:"");
      image.hidden=!path;
      if(path&&image.getAttribute("src")!==path)image.src=path;
      if(!path)image.removeAttribute("src");
    }
  };
}

export function createStoryPlayer({onProgress,onClose}) {
  let session, timer;
  const dialog=el("dialog","storybook storybook-player");
  dialog.setAttribute("aria-labelledby","storybook-title");
  const sheet=el("article","storybook-sheet");
  const header=el("header","storybook-heading");
  const kicker=el("p","storybook-kicker");
  const title=el("h2","","");
  title.id="storybook-title";
  title.tabIndex=-1;
  const close=button("關閉",()=>dialog.close());
  const heading=el("div");
  heading.append(kicker,title);
  header.append(heading,close);
  const stage=el("div","storybook-stage");
  const backing=el("img","storybook-setting");
  backing.alt="";
  const cast=el("div","storybook-cast");
  const artwork=el("img","storybook-cg");
  artwork.alt="";
  artwork.setAttribute("aria-hidden","true");
  const wish=el("div","storybook-wish");
  wish.setAttribute("aria-hidden","true");
  wish.hidden=true;
  const wishImage=el("img");
  wishImage.alt="";
  wishImage.addEventListener("error",()=>{wishImage.hidden=true;wish.classList.add("storybook-wish-fallback");},{once:true});
  const sparks=Array.from({length:7},(_,index)=>{
    const spark=el("span","","✦");
    spark.style.setProperty("--ray",index*360/7+"deg");
    spark.style.setProperty("--delay",index*45+"ms");
    return spark;
  });
  wish.append(wishImage,...sparks);
  stage.append(backing,cast,artwork,wish);
  const text=el("section","storybook-text");
  const line=el("div","storybook-line");
  line.setAttribute("aria-live","polite");
  line.setAttribute("aria-atomic","true");
  const speaker=el("p","storybook-speaker");
  const dialogue=el("p","storybook-dialogue");
  line.append(speaker,dialogue);
  const count=el("span","storybook-count");
  const progress=el("progress","storybook-reading-progress");
  progress.setAttribute("aria-label","劇情閱讀進度");
  text.append(count,line,progress);
  const history=el("section","storybook-history");
  history.hidden=true;
  history.setAttribute("aria-label","劇情回顧");
  history.tabIndex=-1;
  const steps=el("ol");
  history.append(steps);
  const tools=el("div","storybook-tools");
  const prev=button("上一句",()=>move(-1));
  const next=button("下一句",()=>move(1,true),"storybook-button storybook-primary");
  const reader=createLetterReader();
  stage.append(reader.envelope);
  const auto=button("自動播放",()=>{
    session.auto=!session.auto;
    onProgress({type:"auto",enabled:session.auto});
    reflectControls();
    schedule();
  });
  const recap=button("劇情回顧",()=>setHistory(history.hidden));
  const skip=button("跳過",()=>session.story.confirmSkip?confirmSkip(true):finish("skip"));
  const confirmation=el("section","storybook-skip-confirm");
  confirmation.hidden=true;
  const keepReading=button("繼續閱讀",()=>confirmSkip(false));
  const acceptSkip=button("確認跳過",()=>finish("skip"),"storybook-button storybook-primary");
  const skipMessage=el("p");
  confirmation.append(skipMessage,keepReading,acceptSkip);
  const nav=el("div","storybook-nav");
  nav.append(prev,next);
  const extras=el("div","storybook-extras");
  extras.append(auto,recap,skip);
  tools.append(nav,extras);
  const notice=el("p","storybook-notice");
  notice.setAttribute("role","status");
  sheet.append(header,stage,reader.paper,text,history,tools,confirmation,notice);
  dialog.append(sheet);
  document.body.append(dialog);

  function clearTimer(){window.clearTimeout(timer);}
  const needsEnvelope=()=>session.letter?.first===session.index+1;
  const inLetter=()=>session.letter && session.index>=session.letter.first && session.index<session.letter.after;
  const storySteps=()=>session.story.script.map((beat,index)=>({beat,index})).filter(({index})=>
    !session.letter || index<=session.letter.first || index>=session.letter.after);
  function schedule() {
    clearTimer();
    if(!dialog.open||document.hidden||!session?.auto||!history.hidden||!confirmation.hidden||needsEnvelope()||inLetter()||session.transition)return;
    const units=Array.from(session.story.script[session.index].text).length;
    timer=window.setTimeout(()=>move(1),Math.max(2700,Math.min(7500,units*95+1250)));
  }

  function reflectControls(){
    const atEnd=session.index===session.story.script.length-1;
    prev.disabled=session.index===0;
    next.disabled=auto.disabled=recap.disabled=false;
    next.textContent=needsEnvelope()?"拆開邀請函":atEnd?"讀完劇情":"下一句";
    auto.setAttribute("aria-pressed",String(session.auto));
    auto.textContent=session.auto?"暫停自動":"自動播放";
  }

  function updateArtwork(){
    const frame=session?.artwork;
    const show=!!(frame?.ready && session.index>=frame.first && session.index<=frame.last);
    stage.classList.toggle("is-showing-cg",show);
    artwork.setAttribute("aria-hidden",String(!show));
    cast.toggleAttribute("inert",show);
  }

  function confirmSkip(show){
    confirmation.hidden=!show;
    nav.hidden=extras.hidden=show;
    if(show)keepReading.focus();
    else skip.focus();
    schedule();
  }

  function showLine({focusLetter=false}={}){
    const reading=Boolean(inLetter());
    stage.hidden=text.hidden=nav.hidden=auto.hidden=reading;
    skip.hidden=false;
    if(reading){
      clearTimer();
      reader.showPaper({focus:focusLetter});
      recap.disabled=false;
      return;
    }
    reader.hidePaper();
    const beat=session.story.script[session.index];
    const lighting=Boolean(session.story.lightOnBeat&&beat.id===session.story.lightOnBeat);
    stage.classList.toggle("is-wish-lighting",lighting);
    wish.hidden=!lighting;
    if(lighting&&!wishImage.hasAttribute("src"))wishImage.src="assets/story/finale/wish_star.png";
    updateArtwork();
    cast.hidden=session.index<session.quietCastUntil;
    const speaking=session.byName.get(beat.speaker);
    const visibleCast=beat.type==="narration"||!speaking?[]:session.visibleCast[session.index];
    cast.classList.toggle("has-finale-speaker",Boolean(session.story.lightOnBeat&&speaking));
    for(const [id,entry] of session.cast) {
      entry.figure.hidden=!visibleCast.includes(id);
      const mood=session.frames[session.index]?.[id];
      entry.show(mood,id===speaking?.id);
    }
    const steps=storySteps();
    const position=steps.findIndex(step=>step.index===session.index)+1;
    count.textContent=position+" / "+steps.length;
    progress.max=steps.length;
    progress.value=position;
    dialogue.scrollTop=0;
    speaker.textContent=beat.type==="narration"?"旁白":beat.speaker;
    reader.showEnvelope(needsEnvelope());
    dialogue.textContent=beat.text;
    reflectControls();
    schedule();
  }

  function move(delta,activateEnvelope=false) {
    if(!session||!history.hidden||!confirmation.hidden||session.finishing||session.transition||inLetter())return;
    const position=session.index+delta;
    if(position<0)return;
    if(delta>0&&needsEnvelope()){
      if(activateEnvelope)void openLetter();
      return;
    }
    if(position===session.story.script.length){void finish("finish");return;}
    goTo(position);
  }

  function goTo(position){
    session.index=session.letter && position>=session.letter.first&&position<session.letter.after?session.letter.first:position;
    session.visited=Math.max(session.visited,session.index);
    if(inLetter())session.letterOpened=true;
    showLine({focusLetter:Boolean(inLetter())});
    void onProgress({type:"position",index:session.index});
  }

  async function openLetter(){
    if(!session||!needsEnvelope()||!history.hidden||session.transition||session.finishing)return;
    const current=session;
    current.transition=true;
    clearTimer();
    prev.disabled=next.disabled=auto.disabled=recap.disabled=true;
    const animate=!current.letterOpened;
    current.letterOpened=true;
    const first=current.letter.first;
    void onProgress({type:"position",index:first});
    const ready=await reader.unfold(animate);
    if(!ready||session!==current||!dialog.open||current.finishing)return;
    current.transition=false;
    current.index=first;
    current.visited=Math.max(current.visited,first);
    showLine({focusLetter:true});
  }

  async function acceptLetter(){
    if(!session||!inLetter()||session.transition||session.finishing||!history.hidden)return;
    const current=session;
    current.transition=true;
    clearTimer();
    recap.disabled=true;
    const {after,config}=current.letter;
    void onProgress({type:"letterAccepted",index:after,letterId:config.id});
    const ready=await reader.leave();
    if(!ready||session!==current||!dialog.open||current.finishing)return;
    current.transition=false;
    current.index=after;
    current.visited=Math.max(current.visited,after);
    showLine();
    next.focus({preventScroll:true});
  }

  async function finish(type) {
    if(!session||session.finishing)return;
    const reading=session;
    reading.finishing=true;
    clearTimer();
    const saved=await onProgress({type});
    if(!dialog.open||session!==reading)return;
    if(saved===false){
      reading.finishing=false;
      reading.auto=false;
      if(!confirmation.hidden)confirmSkip(false);
      reflectControls();
      return;
    }
    dialog.close();
  }

  function setHistory(show,jumpTo) {
    history.hidden=!show;
    recap.textContent=show?"返回閱讀":"劇情回顧";
    if(show){
      clearTimer();
      stage.hidden=text.hidden=nav.hidden=auto.hidden=skip.hidden=true;
      reader.hidePaper();
      const current=session.index;
      steps.replaceChildren(...storySteps().filter(({index})=>index<=session.visited).map(({beat,index})=>{
        const letter=session.letter?.first===index;
        const item=el("li");
        const label=el("span","storybook-history-speaker",letter?"信件":beat.type==="narration"?"旁白":beat.speaker);
        const jump=button(letter?"重讀冬日邀請函":beat.text,()=>setHistory(false,index),"storybook-history-line");
        if(index===current||(letter&&inLetter()))jump.setAttribute("aria-current","step");
        item.append(label,jump);
        return item;
      }));
      history.focus();
    } else if(dialog.open){
      if(jumpTo!==undefined)goTo(jumpTo);
      else {
        const reading=Boolean(inLetter());
        showLine({focusLetter:reading});
        if(!reading)recap.focus();
      }
    }
  }
  dialog.addEventListener("keydown",event=>{
    if(!session||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!history.hidden||!confirmation.hidden||inLetter()||session.transition)return;
    if(event.key==="ArrowLeft"||event.key==="ArrowRight"){
      event.preventDefault();
      move(event.key==="ArrowLeft"?-1:1);
    }
  });
  dialog.addEventListener("cancel",event=>{
    if(confirmation.hidden)return;
    event.preventDefault();
    confirmSkip(false);
  });
  dialog.addEventListener("close",()=>{
    if(dialog.open)return;
    clearTimer();
    reader.reset();
    artwork.removeAttribute("src");
    stage.classList.remove("is-showing-cg");
    stage.classList.remove("is-finale-stage");
    stage.classList.remove("is-wish-lighting");
    wish.hidden=true;
    cast.removeAttribute("inert");
    session=null;
    onClose();
  });
  document.addEventListener("visibilitychange",schedule);

  return {
    get open(){return dialog.open;},
    close(){if(dialog.open)dialog.close();},
    feedback(message){notice.textContent=message;},
    openStory({story,characters,assets,backdrop,moods={},position=0,visited=0,autoPlay=false,replay=false,quietCastUntil=0,
      letterRead=false}) {
      if(dialog.open)return;
      const byName=new Map(characters.map(character=>[character.name,character]));
      const ids=new Set([story.characterId,...(story.cast??[]),...story.script.map(beat=>byName.get(beat.speaker)?.id)].filter(Boolean));
      const entries=new Map(characters.filter(character=>ids.has(character.id)).map(character=>
        [character.id,portrait(character,assets.characters[character.id])]));
      cast.replaceChildren(...Array.from(entries.values(),entry=>entry.figure));
      let recent = [];
      const visibleCast = story.script.map(beat => {
        const speaker = byName.get(beat.speaker)?.id;
        if (speaker) recent = [speaker, ...recent.filter(id => id !== speaker)].slice(0, 2);
        return recent.length ? recent : [story.characterId ?? entries.keys().next().value];
      });
      const state={};
      const frames=story.script.map(beat=>{
        const character=byName.get(beat.speaker);
        if(beat.expression&&character)state[character.id]=beat.expression;
        Object.assign(state,moods[beat.id]);
        return {...state};
      });
      const cg=assets.cg[story.cgId];
      stage.classList.toggle("is-finale-stage",Boolean(story.lightOnBeat));
      backing.onerror=()=>{
        backing.hidden=true;
      };
      backing.hidden=!backdrop;
      if(backdrop)backing.src=backdrop;
      else backing.removeAttribute("src");
      kicker.textContent=story.sceneName;
      title.textContent=story.title;
      notice.textContent="";
      const find=id=>story.script.findIndex(beat=>beat.id===id);
      const letter=story.letter?{config:story.letter,first:find(story.letter.beforeBeat),after:find(story.letter.afterBeat)}:null;
      reader.reset();
      const letterOpened=Boolean(letter&&(letterRead||Math.max(position,visited)>=letter.first));
      if(letter) reader.configure(letter.config,{opened:letterOpened,onOpen:()=>void openLetter(),
        actions:[{label:"接受冬日邀請",primary:true,onActivate:()=>void acceptLetter()}]});
      session={story,byName,cast:entries,frames,visibleCast,index:position,visited:replay?story.script.length-1:Math.max(position,visited),
        letter,letterOpened,transition:false,quietCastUntil,
        auto:autoPlay,finishing:false};
      extras.hidden=false;
      confirmation.hidden=true;
      skipMessage.textContent=story.lightOnBeat?"跳過後會完成最終章並收下結局紀念。你可以稍後重讀。":
        story.finaleChapter?"跳過後會完成這一章，你可以稍後重讀。":
          "跳過後會完成這篇小劇場、收藏紀念插畫（若有），也可以稍後重讀。";
      if(cg&&!cg.reserved&&find(cg.firstBeat)>=0){
        const frame={first:find(cg.firstBeat),last:find(cg.lastBeat),ready:false};
        session.artwork=frame;
        artwork.alt=cg.title;
        artwork.src=cg.path;
        void artwork.decode().then(()=>{
          if(session?.artwork!==frame)return;
          frame.ready=true;
          updateArtwork();
        }).catch(()=>{});
      }
      setHistory(false);
      dialog.showModal();
      dialog.scrollTop=0;
      // Focus the chapter title before reading controls so the first beat is announced in context.
      title.focus({preventScroll:true});
      showLine({focusLetter:Boolean(inLetter())});
    }
  };
}
