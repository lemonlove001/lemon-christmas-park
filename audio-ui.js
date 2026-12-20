import { tracks, composer, composerUrl, licenseUrl } from "./audio-tracks.js";
import { el } from "./festival-art.js";

const messages = {
  waiting: "點一下啟用音樂，即可開始播放",
  loading: "正在載入音樂",
  switching: "正在載入下一首",
  playing: "播放中",
  off: "背景音樂已關閉",
  muted: "樂園已靜音",
  paused: "離開畫面時暫停",
  error: "音樂載入失敗，仍可繼續遊園",
  unsupported: "此瀏覽器無法播放樂園音樂",
};

function link(title, url) {
  const item = el("a", "", title);
  item.href = url;
  item.target = "_blank";
  item.rel = "noopener noreferrer";
  return item;
}

function musicCredits() {
  const rows = Object.values(tracks).map(track => el("li", "music-credit",
    el("strong", "", track.title),
    el("span", "", track.area + " · " + composer),
    el("span", "", link("曲目原始來源", track.source), " · ", link("CC BY 4.0", licenseUrl)),
    el("span", "", track.loop ? "一般版 MP3。播放器略過近無聲頭尾，並在循環接點短交疊。原檔保留。"
      : "原作者提供的 Loop MP3。使用原始循環，原檔保留。")));
  return el("details", "music-credits",
    el("summary", "", "樂園音樂製作與致謝"),
    el("p", "", "Music by ", link("PeriTune", composerUrl), "（むつき醒 / Sei Mutsuki）"),
    el("p", "", link("PeriTune 使用規約", "https://peritune.com/about/"), " · ", link("授權說明", licenseUrl)),
    el("ul", "", ...rows));
}

function button(label) {
  const control = el("button", "story-button", label);
  control.type = "button";
  return control;
}

function checkbox(label) {
  const input = el("input", "");
  input.type = "checkbox";
  return { input, node: el("label", "music-check", input, label) };
}

function slider(label, id) {
  const input = el("input", "");
  input.id = id;
  input.type = "range";
  input.min = "0";
  input.max = "100";
  input.step = "1";
  const caption = el("label", "", label);
  caption.htmlFor = id;
  const output = el("output", "music-percent");
  output.htmlFor = id;
  return { input, output, node: el("div", "music-range", caption, output, input) };
}

export function createAudioUI(audio, legacySound, openTitleSettings) {
  const titleAudio = document.querySelector("[data-title-audio]");
  const mute = document.querySelector("[data-audio-mute]");
  const quickSound = document.querySelector('[data-preference="sound"]');
  const bgm = checkbox("背景音樂");
  const volume = slider("背景音樂音量", "park-bgm-volume");
  const sfx = checkbox("互動音效");
  const effects = slider("音效音量", "park-sfx-volume");
  const nowPlaying = el("strong", "");
  const byline = el("span", "", composer);
  const statusText = el("p", "music-status");
  statusText.setAttribute("role", "status");
  const resume = button("啟用音樂");
  const retry = button("重試載入");
  const reset = button("恢復預設設定");
  const panel = el("section", "music-settings",
    el("h3", "", "樂園之聲"),
    el("div", "music-now", el("span", "", "目前曲目"), nowPlaying, byline),
    statusText,
    bgm.node, volume.node, sfx.node, effects.node,
    el("div", "music-actions", resume, retry, reset),
    musicCredits());
  panel.setAttribute("aria-label", "樂園之聲");

  function update() {
    const { prefs, status } = audio;
    bgm.input.checked = prefs.enabled;
    sfx.input.checked = prefs.sfxEnabled ?? legacySound();
    for (const [control, value] of [[volume, prefs.volume], [effects, prefs.sfxVolume]]) {
      const amount = Math.round(value * 100);
      control.input.value = String(amount);
      control.output.value = amount + "%";
    }
    const current = audio.audible ?? audio.track;
    const title = audio.audible ? current.title : current.title + "（待播放）";
    if (nowPlaying.textContent !== title) nowPlaying.textContent = title;
    if (statusText.textContent !== messages[status]) statusText.textContent = messages[status];
    panel.dataset.audioState = status;
    panel.dataset.audioTrack = current.id;
    resume.hidden = status !== "waiting";
    retry.hidden = status !== "error";
    mute.setAttribute("aria-pressed", String(prefs.muted));
    mute.title = prefs.muted ? "解除全站靜音" : "全站快速靜音";
    const muteLabel = prefs.muted ? "取消靜音" : "靜音";
    mute.querySelector("[data-audio-label]").textContent = muteLabel;
    mute.setAttribute("aria-label", muteLabel);
    quickSound.setAttribute("aria-pressed", String(sfx.input.checked));
    const titleAction = {
      off: "開啟樂園音樂", muted: "取消靜音", waiting: "啟用樂園音樂", error: "重試樂園音樂",
      loading: "音樂載入中", playing: "暫停樂園音樂", switching: "暫停樂園音樂",
      paused: "暫停樂園音樂", unsupported: "音樂無法播放",
    }[status];
    titleAudio.querySelector("[data-audio-label]").textContent = titleAction;
    titleAudio.setAttribute("aria-pressed", String(status === "playing" || status === "switching"));
    titleAudio.disabled = status === "unsupported" || status === "loading";
  }

  titleAudio.addEventListener("click", () => {
    if (audio.status === "error") audio.retry();
    else if (!audio.prefs.enabled) audio.setPreference("enabled", true);
    else if (audio.prefs.muted) audio.setPreference("muted", false);
    else if (audio.status === "waiting") audio.unlock();
    else audio.setPreference("enabled", false);
  });
  document.querySelector("[data-title-music-settings]").addEventListener("click", () => openTitleSettings(panel));
  mute.addEventListener("click", () => audio.setPreference("muted", !audio.prefs.muted));
  quickSound.addEventListener("click", () => audio.setPreference("sfxEnabled", !sfx.input.checked));
  bgm.input.addEventListener("change", () => audio.setPreference("enabled", bgm.input.checked));
  volume.input.addEventListener("input", () => audio.setPreference("volume", Number(volume.input.value) / 100));
  sfx.input.addEventListener("change", () => audio.setPreference("sfxEnabled", sfx.input.checked));
  effects.input.addEventListener("input", () => audio.setPreference("sfxVolume", Number(effects.input.value) / 100));
  resume.addEventListener("click", () => audio.unlock());
  retry.addEventListener("click", () => audio.retry());
  reset.addEventListener("click", () => audio.resetPreferences());
  audio.addEventListener("change", update);
  document.addEventListener("click", event => {
    if (event.isTrusted && !event.target.closest("[data-title-audio], [data-title-music-settings], [data-audio-mute], .music-settings")) {
      if (audio.status === "waiting") audio.unlock();
    }
  }, { capture: true });
  update();
  return { panel, update };
}

