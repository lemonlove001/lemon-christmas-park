import { initializeCollection, openCollectionDetail } from "./app.js";
import { mountMap } from "./map.js";
import { createFestival } from "./festival-ui.js";
import { createCottageUI } from "./cottage-ui.js";
import { createPatisserieUI, pastryScenes } from "./patisserie-ui.js";
import {createGiftSortUI,giftScene} from "./gift-sort-ui.js";
import { createFruitUI, fruitScene } from "./fruit-ui.js";
import { createMinigameLobby } from "./minigames.js";
import { el } from "./festival-art.js";
import {createHandbookUI,handbookName,handbookRoutes} from "./handbook-ui.js";
import {createWardrobeUI} from "./dressup-ui.js";
import {createMagicWorkshop} from "./magic-workshop.js";
import {createParkStories} from "./park-stories.js";
import {createAnnouncementBoard} from "./announcements.js";
import {activePostalTitle} from "./secret-post-rules.js";
import {activeFinaleTitle} from "./finale-progress.js";
import {createCommitteeRoom} from "./committee-room.js";
import {activeVisitorTitle,committeeRoute} from "./committee-progress.js";
import { AudioManager } from "./audio-manager.js";
import { createAudioUI } from "./audio-ui.js";
import { LEGACY_KEY, SAVE_KEY } from "./festival-core.js";
import { createXiaoxuCompanion } from "./xiaoxu-companion.js";
import { createTravelerNameplate, loadTravelerUI } from "./traveler-ui.js";

const $ = (selector) => document.querySelector(selector);
const game = $("#game");
const hudNameplate=createTravelerNameplate({hud:true});
$(".game-hud").prepend(hudNameplate);
const story = $("#story-dialog");
const content = $("#story-content");
const actions = $("#story-actions");
let festival;
let xiaoxu;
let cottage;
let patisserie;
let minigameLobby;
let fruit;
let gifts;
let handbook;
let wardrobe;
let magicWorkshop;
let parkStories;
let announcements;
let committee;
let travelerUI;
const player = () => festival?.store.current;
const closeStory = () => story.close();
const venues = new Map();
let route;
let lastLine = -1;
const audio = new AudioManager();
const audioUI = createAudioUI(audio, () => player()?.settings.sound ?? false, panel => {
  showStory("音樂設定", panel, [], false);
});

const utilityScenes = [
  { scene:"cottage-room", name:"我的聖誕小屋", background:"assets/backgrounds/cottage_empty.webp", description:"小屋資料暫時無法載入。", features:[] },
  { scene: "bag", name: "遊園背包", background: "assets/backgrounds/park_map.webp" },
  { scene: "exchange", name: "星願兌換商店", background: "assets/ui/gilded/exchange/shop-bg.png" },
  ...handbookRoutes.map(scene=>({scene,name:handbookName,background:"assets/backgrounds/park_map.webp"})),
  ...pastryScenes,
  fruitScene,
  giftScene,
];

const lines = [
  "中央的聖誕樹掛滿了檸檬片。你有找到最高處那顆星星嗎？",
  "沿著暖暖的窗光走，你會看到一本比小屋還大的故事書。",
  "雪地上的腳印把每個園區連在一起。今天想先往哪邊走呢？",
  "我替你望著廣場的路燈。有空就回來和小序打聲招呼！",
];

function displayedTitle(save) {
  return activeVisitorTitle(save)??activeFinaleTitle(save)??activePostalTitle(save)??festival?.handbook.activeTitle(save);
}

function updateHud() {
  const save = player();
  const title=displayedTitle(save);
  if(travelerUI){
    travelerUI.updateNameplate(hudNameplate,save,title,festival.artwork);
    if(story.open&&story.dataset.variant==="settings")refreshSettingsNameplate(save,title);
  }
  $("#handbook-dot").hidden=!festival?.handbook.hasClaim(save);
  audioUI.update();
  const dailySummary=$("#plaza-task-summary");
  if(dailySummary&&festival?.handbook){
    const model=festival.handbook;
    const today=model.view(save);
    const complete=model.quests.filter(task=>Object.hasOwn(today.completed,task.id)).length;
    const pending=today.closed||!save?.arrivalGift?0:model.quests.filter(task=>
      Object.hasOwn(today.completed,task.id)&&!today.claimed.includes(task.id)).length+
      Number(today.claimed.length>=model.bonus.requiredClaims&&!today.claimed.includes(model.bonus.id));
    dailySummary.textContent=(complete===model.quests.length?"今日任務全部完成":"今日完成 "+complete+"／"+model.quests.length)+
      " · "+(pending?"待領取 "+pending+" 份獎勵":"目前無待領取獎勵");
  }
  announcements?.refreshBadge();
}

function playChime() {
  void audio.playEffect(player()?.settings.sound, (context, destination) => {
    const now = context.currentTime;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.frequency.setValueAtTime(659.25, now);
    tone.frequency.setValueAtTime(783.99, now + .07);
    volume.gain.setValueAtTime(.0001, now);
    volume.gain.exponentialRampToValueAtTime(.045, now + .025);
    volume.gain.exponentialRampToValueAtTime(.0001, now + .23);
    tone.connect(volume).connect(destination);
    tone.onended = () => { tone.disconnect(); volume.disconnect(); };
    tone.start(now);
    tone.stop(now + .24);
  });
}

function showStory(title, message, buttons = [], mascot = true, portrait, variant, residentId) {
  const sameConversation=story.open&&story.dataset.variant==="resident"&&variant==="resident";
  const focusIndex=sameConversation?[...actions.children].indexOf(document.activeElement):-1;
  story.dataset.variant=variant??"";
  if(residentId)story.dataset.resident=residentId;
  else delete story.dataset.resident;
  if(variant==="resident"){
    const backdrop=route==="collection"?"assets/story/archive-background.webp":venues.get(route)?.background??"assets/backgrounds/park_map.webp";
    story.style.setProperty("--resident-backdrop","url(./"+backdrop+")");
  }else story.style.removeProperty("--resident-backdrop");
  $("#story-title").textContent = title;
  story.classList.toggle("with-mascot", mascot);
  const residentStage=story.querySelector(".resident-stage");
  const residentArt = story.querySelector(".story-resident");
  residentStage.hidden=!portrait;
  residentArt.hidden = !portrait;
  if (portrait) residentArt.src = portrait;
  else residentArt.removeAttribute("src");
  content.replaceChildren();
  actions.replaceChildren();
  if (typeof message === "string") {
    const paragraph = document.createElement("p");
    paragraph.textContent = message;
    content.append(paragraph);
  } else {
    content.append(message);
  }
  for (const [label, action, primary] of buttons) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "story-button";
    button.classList.toggle("is-primary", Boolean(primary));
    button.textContent = label;
    button.addEventListener("click", action);
    actions.append(button);
  }
  if (!story.open) story.showModal();
  else if(focusIndex>=0)actions.children[focusIndex]?.focus({preventScroll:true});
}

function greeting(now = new Date()) {
  const hour = now.getHours();
  const salutation = hour < 11 ? "早安" : hour < 18 ? "午安" : "晚安";
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let christmas = Date.UTC(now.getFullYear(), 11, 25);
  if (day > christmas) christmas = Date.UTC(now.getFullYear() + 1, 11, 25);
  const days = (christmas - day) / 86400000;
  const countdown = days === 0 ? "今天就是聖誕節，聖誕快樂！" : `距離聖誕節還有 ${days} 天。`;
  return `${salutation}，${player()?.nickname ?? "遊客"}！${countdown}`;
}

function sayHello() {
  playChime();
  const line=parkStories?.dailyLine("char.xiaoxu");
  const portrait=parkStories?.residentPortrait("char.xiaoxu")??"assets/story/xiaoxu-neutral.webp";
  if(line){
    showStory("小序",line,[["再聊一句",sayHello],["繼續遊園",closeStory,true]],false,portrait,"resident","char.xiaoxu");
    return;
  }
  const choice = Math.floor(Math.random() * (lines.length - (lastLine >= 0 ? 1 : 0)));
  lastLine = lastLine >= 0 && choice >= lastLine ? choice + 1 : choice;
  showStory("小序", `${greeting()} ${lines[lastLine]}`, [["再聊一句", sayHello], ["繼續遊園", closeStory, true]],false,portrait,"resident","char.xiaoxu");
}

function talkToResident(resident){
  if(resident.id==="char.xiaoxu"){
    sayHello();
    return;
  }
  const line=parkStories?.dailyLine(resident.id);
  if(!line)return;
  playChime();
  showStory(resident.name,line,[["再聊一句",()=>talkToResident(resident)],["繼續遊園",closeStory,true]],
    false,parkStories?.residentPortrait(resident.id),"resident",resident.id);
}

function saveWarning(error) {
  showStory("遊園存檔", festival?.store.problem || error.message, [["關閉", closeStory, true]], false);
}

function mainArea(scene) {
  if(scene==="cottage-room") return "cottage";
  if(scene==="exchange") return "gacha";
  if(scene==="fruit-merge" || scene==="gift-sort" || scene==="patisserie" || scene.startsWith("patisserie-")) return "minigames";
  return scene;
}

async function enterPark(scene) {
  if (!festival) return;
  const before = player();
  const area=mainArea(scene);
  if (before?.arrivalGift && before.settings.welcomed && !festival.handbook.needsVisit(before,area)) return false;
  try {
    const result = await festival.store.transact((save) => {
      const firstVisit = !save.settings.welcomed;
      const gift = festival.engine.claimArrival(save);
      const visited=festival.handbook.visit(save,area);
      if (!firstVisit && !gift && !visited) return false;
      save.settings.welcomed = true;
      return { firstVisit, gift };
    });
    if (!(result?.firstVisit || result?.gift) || route === "entrance" || story.open) return Boolean(result?.firstVisit);
    const intro = result.firstVisit
      ? `${greeting()} 我是小序。點一下地圖上的建築，就能拜訪抽卡廣場、遊戲樂園、收藏館、小屋和換裝小舖。我會在中央的聖誕樹旁等你！`
      : "星願抽卡祭開始了！小序為你準備了一份入園禮。";
    showStory(result.firstVisit ? "小序｜歡迎入園" : "小序｜星願抽卡祭",
      el("div", "", el("p", "", intro), result.gift ? festival.artwork.currency("coins", "+" + festival.rules.arrivalCoins) : null),
      [["開始探索", closeStory, true]]);
    return Boolean(result.firstVisit);
  } catch (error) { if (route !== "entrance") saveWarning(error); }
}

const ambienceKey = "lemon-park.ambience.v1";
function readAmbience() {
  try { return localStorage.getItem(ambienceKey) !== "off"; }
  catch { return true; }
}
document.documentElement.dataset.ambience = readAmbience() ? "on" : "off";

function ambienceControl() {
  const control = el("input");
  control.type = "checkbox";
  control.checked = document.documentElement.dataset.ambience === "on";
  control.addEventListener("change", () => {
    const value = control.checked ? "on" : "off";
    document.documentElement.dataset.ambience = value;
    try { localStorage.setItem(ambienceKey, value); }
    catch { /* The current session can still change the visual setting. */ }
  });
  return el("label", "scene-ambience-control", control, "場景特效");
}

function refreshSettingsNameplate(save=player(),title=displayedTitle(save)) {
  const preview=story.querySelector(".settings-title .traveler");
  const draft=story.querySelector("#nickname")?.value.trim();
  if(preview)travelerUI.updateNameplate(preview,save,title,festival.artwork,draft||"遊客");
}

function openSettings() {
  const form = document.createElement("form");
  form.innerHTML = '<label for="nickname">玩家暱稱</label><input id="nickname" name="nickname" type="text" maxlength="20" autocomplete="off">';
  const input = form.querySelector("input");
  input.value = player()?.nickname ?? "遊客";
  async function saveName() {
    if (!festival) return;
    try {
      const name = input.value.trim() || "遊客";
      await festival.store.transact((save) => { save.nickname = name; });
      story.close();
    } catch (error) { saveWarning(error); }
  }
  form.addEventListener("submit", (event) => { event.preventDefault(); saveName(); });
  const titleLink=el("a","story-button","管理稱號");
  titleLink.href="#titles";
  titleLink.addEventListener("click",closeStory);
  const identity=el("section","settings-identity",form,
    travelerUI?el("div","settings-title",createTravelerNameplate(),titleLink):null,
    festival&&travelerUI?travelerUI.settings(festival.store):null);
  showStory("遊園設定", el("div","traveler-settings",identity,wardrobe?.avatar(),
    ambienceControl(),festival?.saveTools(),audioUI.panel),
    [["儲存暱稱", saveName, true]],false,undefined,"settings");
  input.addEventListener("input",()=>refreshSettingsNameplate());
  refreshSettingsNameplate();
}

function visit(location) {
  playChime();
  if (location.status === "open") {
    window.location.hash = location.scene;
    return;
  }
  showStory(location.name, location.description,
    [["留在地圖", () => story.close()], ["參觀場景", () => {
      story.close();
      window.location.hash = location.scene;
    }, true]]);
}

function renderVenue(venue, returnToPlaza) {
  const section = $("#venue");
  const panel = $("#venue-panel");
  section.dataset.venue = venue.scene;
  const art = $("#venue-art");
  art.style.backgroundImage = venue.background ? `url("./${venue.background}")` : "";
  $("#venue-title").textContent = venue.name;
  section.querySelector(".exchange-keeper").hidden=venue.scene!=="exchange";
  const isFestival = ["gacha", "exchange", "bag"].includes(venue.scene);
  panel.classList.toggle("festival-panel", isFestival);
  const isCottage = ["cottage","cottage-room"].includes(venue.scene);
  panel.classList.toggle("cottage-panel",isCottage);
  const isPastry = Boolean(patisserie?.hasScene(venue.scene));
  panel.classList.toggle("pastry-panel", isPastry);
  const isFruit = venue.scene === fruitScene.scene;
  const back = section.querySelector(".scene-head a");
  const isGift = venue.scene === giftScene.scene;
  const isLobby = venue.scene === "minigames";
  back.href = returnToPlaza ? "#plaza" : isFruit || isGift ? "#minigames" : "#park";
  back.textContent = returnToPlaza ? "返回中央廣場" : isFruit || isGift ? "返回遊戲大廳" : "返回中央地圖";
  panel.classList.toggle("fruit-panel",isFruit);
  panel.classList.toggle("gift-sort-panel",isGift);
  const isHandbook=handbookRoutes.includes(venue.scene);
  const isWardrobe=venue.scene==="wardrobe" && venue.status==="open";
  const winterLayout = isHandbook || isCottage || isWardrobe || isLobby || isPastry || isFruit || isGift;
  section.classList.toggle("winter-utility", winterLayout);
  const storyEntry = section.querySelector(".park-story-entry");
  storyEntry.classList.toggle("winter-story-footer", winterLayout);
  if (venue.scene==="patisserie") panel.before(storyEntry);
  else if (winterLayout) panel.after(storyEntry);
  else back.parentElement.append(storyEntry);
  panel.classList.toggle("handbook-panel",isHandbook);
  panel.classList.toggle("dress-panel",isWardrobe);
  panel.classList.toggle("carnival-panel", isLobby);
  handbook?.mount(null,null);
  magicWorkshop?.mount(null);
  fruit?.mount(isFruit ? panel : null);
  gifts?.mount(isGift ? panel : null);
  if(isFruit || isGift) {
    cottage?.mount(null,null);
    patisserie?.mount(null,null);
    festival?.mount(null,null);
    minigameLobby?.mount(null);
    return;
  }
  if (isLobby) {
    cottage?.mount(null, null);
    patisserie?.mount(null, null);
    festival?.mount(null, null);
    if (minigameLobby) minigameLobby.mount(panel, venue.background);
    else panel.replaceChildren(el("p", "", "小遊戲清單暫時無法載入，請重新整理。"));
    return;
  }
  minigameLobby?.mount(null);
  if(isWardrobe) {
    cottage?.mount(null,null);
    patisserie?.mount(null,null);
    festival?.mount(null,null);
    if(magicWorkshop) magicWorkshop.mount(panel);
    else panel.replaceChildren(el("p","","換裝素材暫時無法載入，請重新整理。"));
    return;
  }
  if(isHandbook) {
    cottage?.mount(null,null);
    patisserie?.mount(null,null);
    festival?.mount(null,null);
    if(handbook) handbook.mount(venue.scene,panel);
    else panel.replaceChildren(el("p","","手帳資料暫時無法載入，請重新整理。"));
    return;
  }
  if (cottage?.mount(venue.scene,panel)) {
    if (venue.scene==="cottage") panel.querySelector(".cottage-doorway-copy").append(storyEntry);
    patisserie?.mount(null,null);
    festival.mount(null,null);
    return;
  }
  if (patisserie?.mount(venue.scene,panel)) {
    festival.mount(null,null);
    return;
  }
  if (festival?.mount(venue.scene, panel)) return;
  if (isFestival) {
    panel.replaceChildren(el("p", "", "抽卡祭資料暫時無法載入，請重新整理。"));
    return;
  }
  const state = document.createElement("h3");
  state.textContent = venue.status === "preparing" ? "籌備中" : "廣場告示";
  const description = document.createElement("p");
  description.textContent = venue.description;
  const features = document.createElement("ul");
  features.className = "feature-slots";
  features.setAttribute("aria-label", "預留功能");
  for (const feature of venue.scene==="plaza"?[]:venue.features??[]) {
    const item = document.createElement("li");
    item.textContent = feature;
    features.append(item);
  }
  panel.replaceChildren(state);
  if (venue.scene !== "plaza") panel.append(description);
  if(features.childElementCount)panel.append(features);
  if (venue.scene === "plaza") {
    $("#plaza-greeting-line").replaceChildren(description);
    const taskLink = el("a", "story-button", "每日任務");
    taskLink.href = "#tasks";
    taskLink.setAttribute("aria-describedby","plaza-task-summary");
    const announcement=el("button","story-button","活動公告");
    announcement.type="button";
    announcement.setAttribute("aria-haspopup","dialog");
    const summary=el("p","plaza-task-summary");
    summary.id="plaza-task-summary";
    panel.append(el("nav","plaza-actions",taskLink,announcement),summary);
    announcements?.bind(announcement);
    updateHud();
  }
}

function showRoute() {
  let requested = window.location.hash.slice(1);
  // The accessibility skip link uses a fragment without changing the scene.
  if (requested === "main") return;
  if(requested===committeeRoute&&!committee?.unlocked()){
    requested="collection";
    history.replaceState(history.state,"","#collection");
  }
  const standalone=["entrance","park","collection",committeeRoute];
  const next=standalone.includes(requested)||venues.has(requested)?requested:"entrance";
  if(route===undefined && next!=="entrance" && next!==committeeRoute && parkStories?.shouldInvite()){
    history.replaceState(null,"","#entrance");
    showRoute();
    void parkStories.invite(destination=>{location.hash=next==="park"?destination:next;}).then(opened=>{
      if(!opened&&route==="entrance")location.hash=next;
    });
    return;
  }
  if (next === route) return;
  const previous = route;
  if(next==="tasks"&&previous==="plaza")history.replaceState({...history.state,plazaTaskReturn:true},"");
  route = next;
  audio.setScene(next);
  if (previous !== undefined || next !== "entrance") {
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  }
  const venue = venues.get(next);
  const screen=standalone.includes(next)?next:"venue";
  game.hidden = next === "entrance";
  for (const section of document.querySelectorAll(".screen")) section.hidden = section.id !== screen;
  if (screen === "venue") renderVenue(venue,next==="tasks"&&history.state?.plazaTaskReturn===true);
  else {
    festival?.mount(null, null);
    cottage?.mount(null,null);
    patisserie?.mount(null,null);
    minigameLobby?.mount(null);
    fruit?.mount(null);
    gifts?.mount(null);
    handbook?.mount(null,null);
    magicWorkshop?.mount(null);
  }
  $("#stage").scrollTop = 0;
  for (const link of document.querySelectorAll(".quick-dock a")) {
    if (link.hash === "#" + next || (next === "cottage-room" && link.hash === "#cottage") ||
      (link.hash==="#tasks" && handbookRoutes.includes(next))) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const current = document.getElementById(screen);
  parkStories?.mount(next,current.querySelector(".park-story-entry"),venue?.background);
  xiaoxu?.route(next);
  if(next===committeeRoute)void committee.enter();
  if (previous || next !== "entrance") {
    current.classList.remove("arriving");
    void current.offsetWidth;
    current.classList.add("arriving");
    current.querySelector("h1, h2").focus({ preventScroll: true });
  }
  if(next!=="entrance"&&next!==committeeRoute){
    void enterPark(next).then(async firstVisit=>{
      if (route === next && player() && firstVisit !== undefined) xiaoxu?.enter(firstVisit);
      if(route!==next||!parkStories)return;
      if(next==="plaza")await parkStories.arrive();
      if(route===next){
        const auto=()=>{if(route===next && !document.querySelector("dialog[open]:not(#story-dialog)"))void parkStories.tryAuto();};
        if(story.open)story.addEventListener("close",auto,{once:true});
        else auto();
      }
    });
  }
}

async function initialize() {
  let companionReady;
  for (const venue of utilityScenes) venues.set(venue.scene, venue);
  try {
    for (const key of [SAVE_KEY, LEGACY_KEY]) {
      const raw = localStorage.getItem(key);
      const backup = key + ".pre-v180";
      if (raw !== null && localStorage.getItem(backup) === null) localStorage.setItem(backup, raw);
    }
  } catch (error) { console.warn("無法保存更新前的本機存檔副本。", error); }
  try {
    festival = await createFestival({ showStory, closeStory, playChime, showDetail:openCollectionDetail,
      onInsufficientCoins:mode=>xiaoxu?.notify("insufficient_coins", mode + ":" + festival.store.current?.revision) });
    companionReady = createXiaoxuCompanion({store:festival.store, byId:festival.engine.byId,
      dock:$(".quick-dock"), stage:$("#stage")}).catch(error=>{
      console.warn("小序陪伴暫時無法載入。", error);
    });
    cottage = createCottageUI(festival,{showStory,closeStory});
    patisserie = createPatisserieUI(festival,{showStory,closeStory,playChime});
    fruit = createFruitUI(festival,{showStory,closeStory,playChime});
    gifts = createGiftSortUI(festival,{showStory,closeStory,playChime});
    travelerUI = await loadTravelerUI();
    handbook = createHandbookUI(festival,updateHud,travelerUI.badge);
    wardrobe = createWardrobeUI(festival,{showStory,closeStory,map:festival.map});
    magicWorkshop = createMagicWorkshop(wardrobe,{
      playerId:()=>festival.store.current?.playerId,
      onSaved:record=>{
        xiaoxu?.notify("outfit_saved", record.id);
        void parkStories?.fromLook(record);
      }
    });
    festival.store.subscribe(updateHud);
    initializeCollection(festival);
  } catch (error) {
    console.error(error);
    $("#result-summary").textContent = "收藏資料暫時無法載入。";
  }
  if (festival) {
    try {
      parkStories=await createParkStories(festival.store,{talk:talkToResident,backdropFor:scene=>venues.get(scene)?.background,
        isFruit:id=>festival.patisserie.assets.get(id)?.category==="fruits"});
    }
    catch(error) { console.error(error); }
    committee=createCommitteeRoom({store:festival.store,credits:audioUI.panel.querySelector(".music-credits"),closeCredits:closeStory,
      play:parkStories?(record,background,opener)=>parkStories.replayCommittee(record,background,opener):null});
    try {
      minigameLobby = await createMinigameLobby(festival, {hasRoute: (scene) => venues.has(scene), showStory, closeStory, playChime});
    } catch (error) { console.error(error); }
  }
  $(".gate-button").addEventListener("click",event=>{
    if(event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||!parkStories?.shouldInvite())return;
    event.preventDefault();
    void parkStories.invite(destination=>{location.hash=destination;});
  });
  updateHud();
  announcements=createAnnouncementBoard({
    readerId:()=>festival?.store.current?.playerId,
    isAvailable:feature=>({"park":true,"starlight":Boolean(parkStories),"patisserie":Boolean(patisserie),
      "secret-letters":parkStories?.postOfficeReady===true,
      "wardrobe":Boolean(magicWorkshop)})[feature]===true,
    hasScene:scene=>{
      const venue=venues.get(scene);
      return scene==="park"||scene==="collection"||Boolean(venue&&(!venue.status||venue.status==="open"));
    }
  });
  $("[data-settings]").addEventListener("click", openSettings);
  story.querySelector(".story-resident").addEventListener("error", event => { event.currentTarget.hidden = true; });
  $("#plaza-greeting-action").addEventListener("click", sayHello);
  document.querySelector(".skip-link").addEventListener("click", (event) => {
    event.preventDefault();
    $("#main").focus();
  });
  try {
    let map=festival?.map;
    if(!map) {
      const response=await fetch("./data/park_map.json");
      if(!response.ok) throw new Error(`園區地圖設定載入失敗（${response.status}）`);
      map=await response.json();
    }
    for (const location of map.locations) venues.set(location.scene, location);
    mountMap({ map, onLocation: visit, onMascot: sayHello });
  } catch (error) {
    console.error(error);
    $("#map-viewport").textContent = "園區地圖暫時無法載入。請重新整理，或從下方快捷列前往收藏館。";
  }
  xiaoxu = await companionReady;
  window.addEventListener("hashchange", showRoute);
  showRoute();
}

initialize();
