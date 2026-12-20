import {el} from "./festival-art.js";
import {companionEvent, committedEvents, isChristmas, visitEvents} from "./xiaoxu-events.js";
import {createXiaoxuSprite} from "./xiaoxu-sprite.js";

const idleDelay = 180000;
const eventLifetime = 45000;
const eventGap = 1800;
const typeGap = 12000;
const queueLimit = 6;
const closeSymbol = "×";
const time = () => performance.now();
const actionLabels = {pet: "摸摸", poke: "戳戳", feed: "餵餅乾", praise: "稱讚", rest: "陪休息", chat: "聊天"};

function button(label, className, ...children) {
  const node = el("button", className, ...(children.length ? children : [label]));
  node.type = "button";
  node.setAttribute("aria-label", label);
  return node;
}

export async function createXiaoxuCompanion({store, byId, dock, stage}) {
  const load = async name => {
    const response = await fetch("./data/" + name + ".json");
    if (!response.ok) throw Error("小序素材載入失敗：" + name);
    return response.json();
  };
  const [data, art] = await Promise.all([load("xiaoxu_dialogues"), load("xiaoxu_art")]);
  const eventData = new Map(data.events.map(item => [item.id, item]));
  const eggs = new Map(data.eggs.map(item => [item.id, item]));
  const sprite = createXiaoxuSprite(data, art);
  const mascot = button("與小序互動", "xs-mascot", sprite.frame);
  const foldIcon = el("span", "xs-fold-icon", "−");
  foldIcon.setAttribute("aria-hidden", "true");
  const fold = button("收起小序", "xs-fold", foldIcon);
  const summon = button("召喚小序", "xs-summon", "召喚小序");
  const panelClose = button("關閉小序互動", "xs-close", closeSymbol);
  const toastClose = button("關閉小序提示", "xs-close", closeSymbol);
  const motionToggle = button("小序動畫", "xs-preference", "小序動畫");
  const panelLine = el("p", "xs-panel-line");
  const toastLabel = el("strong", "xs-toast-label");
  const toastLine = el("p", "xs-toast-line");
  const toast = el("div", "xs-toast", el("div", "", toastLabel, toastLine), toastClose);
  const status = el("span", "sr-only");
  status.setAttribute("role", "status");
  const controls = el("div", "xs-actions");
  const panel = el("section", "xs-panel", el("header", "", el("h2", "", "小序的陪伴時光"), panelClose),
    panelLine, controls, el("footer", "", motionToggle));
  panel.id = "xiaoxu-interactions";
  panel.setAttribute("aria-label", "小序的陪伴時光");
  mascot.setAttribute("aria-controls", panel.id);
  mascot.setAttribute("aria-expanded", "false");
  const root = el("aside", "xs-companion", panel, el("div", "xs-corner", mascot, fold, summon), status);
  root.setAttribute("aria-label", "小序陪伴");
  root.hidden = panel.hidden = toast.hidden = true;
  dock.previousElementSibling.append(root);
  document.querySelector("#park-notices").append(toast);

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const queue = [];
  const seen = new Set();
  const recent = new Map();
  const lastLine = new Map();
  let owner = store.current?.playerId;
  let folded = false;
  let motion = true;
  let scene;
  let visible = false;
  let entered = false;
  let timer;
  let active;
  let rest;
  let idleAt = Infinity;
  let since = time();
  let lastEvent = -Infinity;
  let sequence = {id: null, count: 0};
  let fed = 0;
  let christmas = false;
  let maskUpdate = false;

  function setPanel(value, restoreFocus = false) {
    panel.hidden = !value;
    mascot.setAttribute("aria-expanded", String(value));
    if (value) panelLine.textContent = active?.text ?? "";
    if (restoreFocus && visible && !folded) mascot.focus({preventScroll: true});
  }

  function showPose() {
    const pose = active ?? (rest ? {state:"failed", portrait:"XS07"} : {state:"idle"});
    sprite.show(pose.state, pose.portrait, motion && !reduced.matches);
    root.dataset.state = sprite.frame.dataset.art;
    root.dataset.line = active?.lineId ?? "";
    since = time();
  }

  function stop() {
    clearTimeout(timer);
    active = null;
    toast.hidden = true;
    status.textContent = "";
    root.dataset.line = "";
  }

  function speak(item, now) {
    active = {...item, started: now, until: now + (item.kind === "event" ? 5400 : 4100)};
    if (item.id === "inactive") rest = "idle";
    if (item.kind === "event") lastEvent = now;
    toastLabel.textContent = "小序" + (item.label ? " · " + item.label : "");
    toastLine.textContent = item.text;
    toast.hidden = !panel.hidden;
    panelLine.textContent = item.text;
    status.textContent = "小序：" + item.text;
    showPose();
  }

  function stageEvent(event) {
    queue.push(event);
    queue.sort((left, right) => right.priority - left.priority);
    if (queue.length > queueLimit) queue.pop();
  }

  function deferInterruptedEvent(now) {
    if (active?.queued && now - active.started < 1200) stageEvent(active.queued);
  }

  function enqueue(event) {
    const now = time();
    const key = event.id + ":" + event.key;
    if (!eventData.has(event.id) || seen.has(key) || now - (recent.get(event.id) ?? -Infinity) < typeGap) return;
    seen.add(key);
    if (seen.size > 128) seen.delete(seen.values().next().value);
    recent.set(event.id, now);
    stageEvent({...event, deadline: now + eventLifetime});
    if (visible && document.querySelector("dialog[open]")) renderAvailability();
    run();
  }

  function run() {
    clearTimeout(timer);
    if (!visible || folded) return;
    const now = time();
    if (active && now >= active.until) { stop(); showPose(); }
    if (now >= idleAt) {
      idleAt = Infinity;
      if (!rest) {
        const event = eventData.get("inactive");
        rest = "idle";
        speak({...event, kind:"event", lineId:event.id, portrait:art.events.inactive}, now);
      }
    }
    for (let index = queue.length - 1; index >= 0; index--) {
      if (queue[index].deadline <= now) queue.splice(index, 1);
    }
    const next = queue[0];
    const mayInterrupt = active?.kind === "event" && next?.priority >= 75 && next.priority > active.priority;
    if (next && (!active && now >= lastEvent + eventGap || mayInterrupt)) {
      queue.shift();
      if (mayInterrupt) deferInterruptedEvent(now);
      const event = eventData.get(next.id);
      speak({...event, priority:next.priority, queued:next, kind:"event",
        lineId:event.id, portrait:art.events[event.id]}, now);
    }
    const frameIn = sprite.tick(now - since);
    const nextEvent = queue.length && !active ? lastEvent + eventGap : Infinity;
    const delay = Math.min(frameIn, (active?.until ?? Infinity) - now, idleAt - now, nextEvent - now);
    if (Number.isFinite(delay)) timer = setTimeout(run, Math.max(12, delay));
  }

  function boostActivity(event) {
    if (!visible || folded) return;
    idleAt = time() + idleDelay;
    if (rest === "idle" && !root.contains(event.target)) {
      rest = undefined;
      if (active?.id === "inactive") stop();
      if (!active) showPose();
    }
    run();
  }

  function renderAvailability() {
    maskUpdate = false;
    const modal = document.querySelector("dialog[open]");
    const playing = (scene === "fruit-merge" && store.current?.fruitMerge?.active && stage.querySelector(".fruit-play")) ||
      (scene === "gift-sort" && stage.querySelector(".gift-playing"));
    const editing = stage.querySelector(".cottage-viewport.is-editing, .pastry-workspace");
    const next = Boolean(scene && scene !== "entrance" && !modal && !playing && !editing && !document.hidden &&
      !document.fullscreenElement && window.innerHeight > 365);
    if (next === visible) return;
    visible = next;
    root.hidden = !next;
    // A story or result window can open immediately after the save that raised the event.
    if (!next) deferInterruptedEvent(time());
    stop();
    setPanel(false);
    idleAt = next ? time() + idleDelay : Infinity;
    if (next && !folded) { showPose(); run(); }
  }

  function updateAvailability() {
    if (maskUpdate) return;
    maskUpdate = true;
    queueMicrotask(renderAvailability);
  }

  function syncPreferences(save) {
    const preferences = save?.storyV1?.xiaoxuCompanion;
    const nextFolded = preferences?.folded === true;
    const nextMotion = preferences?.animation !== false;
    if (folded !== nextFolded) {
      folded = nextFolded;
      if (folded) { stop(); setPanel(false); rest = undefined; sequence = {id:null,count:0}; queue.length = 0; }
      idleAt = folded ? Infinity : time() + idleDelay;
    }
    motion = nextMotion;
    motionToggle.setAttribute("aria-pressed", String(motion));
    motionToggle.textContent = motion ? "動畫開啟" : "動畫關閉";
    mascot.hidden = fold.hidden = folded;
    summon.hidden = !folded;
    if (visible && !folded) { showPose(); run(); }
  }

  async function savePreference(field, value, focus) {
    const animationWasOn = motion;
    try {
      await store.updateStoryV1(state => ({...state, xiaoxuCompanion:{...state?.xiaoxuCompanion, [field]:value}}));
      if (focus && visible) focus.focus({preventScroll: true});
    } catch {
      status.textContent = "暫時無法儲存小序設定。";
      motionToggle.setAttribute("aria-pressed", String(animationWasOn));
    }
  }

  function egg(id) {
    const entry = eggs.get(id);
    speak({...entry, kind:"egg", label:entry.title, lineId:id, portrait:art.eggs[id]}, time());
    run();
  }

  function interact(action) {
    if (!visible || folded) return;
    const {id, lines, state} = action;
    sequence = {id, count:sequence.id === id ? sequence.count + 1 : 1};
    if (id === "feed") fed++;
    rest = id === "rest" ? "manual" : undefined;
    if (id === "poke" && sequence.count === 10) { egg("poke10"); return; }
    if (id === "pet" && sequence.count === 5) { egg("pet5"); return; }
    if (id === "feed" && fed === 6) { egg("feed6"); return; }
    const choices = lines.filter(line => lastLine.get(id) !== line.id);
    const line = choices[Math.floor(Math.random() * choices.length)];
    lastLine.set(id, line.id);
    idleAt = time() + idleDelay;
    speak({id, state, kind:"interaction", lineId:line.id, text:line.text, portrait:art.interactions[id]}, time());
    run();
  }

  for (const action of data.interactions) {
    const control = button(actionLabels[action.id], "xs-action",
      el("span", "xs-action-icon", action.emoji), actionLabels[action.id]);
    control.querySelector("span").setAttribute("aria-hidden", "true");
    control.dataset.action = action.id;
    control.addEventListener("click", () => interact(action));
    controls.append(control);
  }
  mascot.addEventListener("click", () => {
    if (rest) {
      rest = undefined;
      egg("sleep_tap");
      return;
    }
    if (!christmas && isChristmas(new Date())) {
      christmas = true;
      egg("christmas");
      return;
    }
    const opening = panel.hidden;
    setPanel(opening, !opening);
    toast.hidden = true;
    if (opening) controls.querySelector("button")?.focus({preventScroll: true});
  });
  fold.addEventListener("click", () => void savePreference("folded", true, summon));
  summon.addEventListener("click", () => void savePreference("folded", false, mascot));
  panelClose.addEventListener("click", () => setPanel(false, true));
  toastClose.addEventListener("click", () => { stop(); showPose(); run(); mascot.focus({preventScroll: true}); });
  motionToggle.addEventListener("click", () => void savePreference("animation", !motion));
  document.addEventListener("keydown", event => {
    boostActivity(event);
    if (event.key === "Escape" && !panel.hidden) {
      event.preventDefault();
      setPanel(false, true);
    }
  });
  document.addEventListener("pointerdown", event => {
    boostActivity(event);
    if (!root.contains(event.target) && !panel.hidden) setPanel(false);
  }, {passive:true});
  document.addEventListener("scroll", boostActivity, {capture:true, passive:true});
  document.addEventListener("visibilitychange", renderAvailability);
  document.addEventListener("fullscreenchange", renderAvailability);
  window.addEventListener("resize", renderAvailability);
  reduced.addEventListener("change", () => { if (visible && !folded) { showPose(); run(); } });
  new MutationObserver(updateAvailability).observe(stage, {childList:true, subtree:true});
  const modalObserver = new MutationObserver(records=>{
    if (records.some(record=>record.target instanceof HTMLDialogElement)) updateAvailability();
  });
  modalObserver.observe(document.body, {subtree:true, attributes:true, attributeFilter:["open"]});

  store.subscribe((save, problem, source, base) => {
    if (scene === "fruit-merge" || scene === "gift-sort") updateAvailability();
    if (save?.playerId !== owner || source === "replace") {
      owner = save?.playerId;
      queue.length = 0;
      seen.clear();
      recent.clear();
      lastLine.clear();
      lastEvent = -Infinity;
      rest = undefined;
      entered = false;
      fed = 0;
      christmas = false;
      sequence = {id:null,count:0};
      stop();
    }
    const preferences = save?.storyV1?.xiaoxuCompanion;
    if (folded !== (preferences?.folded === true) || motion !== (preferences?.animation !== false)) syncPreferences(save);
    else if (!active && visible && !folded && !root.dataset.state) { showPose(); run(); }
    if (!problem && !folded && entered) {
      const events = committedEvents(base, save, byId, source);
      events.sort((left, right) => right.priority - left.priority);
      for (const event of events) enqueue(event);
    }
  });
  syncPreferences(store.current);
  return {
    route(next) {
      if (scene === next) return;
      scene = next;
      rest = undefined;
      sequence = {id:null,count:0};
      stop();
      setPanel(false);
      if (next === "entrance") { queue.length = 0; entered = false; }
      renderAvailability();
      if (visible && !folded) { idleAt = time() + idleDelay; showPose(); run(); }
    },
    enter(first) {
      if (entered || scene === "entrance") return;
      entered = true;
      for (const event of visitEvents(first, new Date())) if (!folded) enqueue(event);
    },
    notify(id, key) { if (!folded && entered) enqueue(companionEvent(id, key)); }
  };
}
