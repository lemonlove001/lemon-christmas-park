const atlasUrl = "./assets/xiaoxu/atlas/xiaoxu-v2";

export const baseStates = {
  XS01: {label: "待機與眨眼", state: "idle"},
  XS02: {label: "開心歡呼", state: "waving"},
  XS03: {label: "驚訝", state: "jumping"}
};

export function createXiaoxuSprite(data, art) {
  const frame = document.createElement("span");
  frame.className = "xs-sprite";
  frame.setAttribute("aria-hidden", "true");
  const atlas = new Image();
  atlas.className = "xs-atlas";
  atlas.alt = "";
  atlas.draggable = false;
  const portrait = new Image();
  portrait.className = "xs-portrait";
  portrait.alt = "";
  portrait.draggable = false;
  const fallback = document.createElement("span");
  fallback.className = "xs-art-fallback";
  fallback.textContent = "小序";
  fallback.hidden = true;
  frame.append(atlas, portrait, fallback);
  let missingAtlas = false;
  let currentPortrait;
  let fallbackState = "idle";
  let state = data.states.idle;
  let activeRun = false;
  let oldFrame;

  atlas.addEventListener("load", () => { missingAtlas = false; fallback.hidden = true; });
  atlas.addEventListener("error", () => {
    if (atlas.src.endsWith(".webp")) atlas.src = atlasUrl + ".png";
    else { missingAtlas = true; fallback.hidden = !portrait.hidden; }
  });
  portrait.addEventListener("error", () => {
    if (!currentPortrait) return;
    show(fallbackState, null, activeRun);
  });

  function draw(index = 0) {
    const value = state.row + ":" + index;
    if (oldFrame === value) return;
    oldFrame = value;
    atlas.style.left = (index * -100) + "%";
    atlas.style.top = (state.row * -100) + "%";
  }

  function show(atlasState, portraitId, animate) {
    const entry = art.states[portraitId];
    currentPortrait = entry?.file;
    fallbackState = entry?.fallbackAtlasState ?? atlasState;
    activeRun = animate;
    state = data.states[fallbackState] ?? data.states.idle;
    frame.dataset.art = entry ? portraitId : fallbackState;
    frame.classList.toggle("xs-motion", animate && Boolean(entry));
    frame.classList.toggle("xs-static", Boolean(entry));
    frame.classList.toggle("xs-celebrate", animate && fallbackState === "jumping" && !entry);
    portrait.hidden = !entry;
    atlas.hidden = Boolean(entry);
    fallback.hidden = Boolean(entry) || !missingAtlas;
    if (entry) {
      if (portrait.getAttribute("src") !== "./" + currentPortrait) portrait.src = "./" + currentPortrait;
    } else {
      if (!atlas.getAttribute("src")) atlas.src = atlasUrl + ".webp";
      draw();
    }
  }

  function tick(elapsed) {
    if (!activeRun || currentPortrait || state.type !== "animation") return Infinity;
    // Let idle complete once per blink interval. All other atlas reactions play one cycle.
    const time = state === data.states.idle ? elapsed % Math.max(4800, state.frames * state.frameMs) : elapsed;
    const duration = state.frames * state.frameMs;
    if (time >= duration) {
      draw(state === data.states.idle ? 0 : state.frames - 1);
      return state === data.states.idle ? Math.max(4800, duration) - time : Infinity;
    }
    draw(Math.floor(time / state.frameMs));
    return state.frameMs - time % state.frameMs;
  }

  return {frame, show, draw, tick};
}
