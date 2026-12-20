import { trackForRoute, tracks } from "./audio-tracks.js";

const SAVE_KEY = "lemon-park.audio.v1";
const FADE = 1.5;
const INTERRUPT_FADE = .06;
const defaults = { enabled: true, volume: .35, muted: false, sfxEnabled: null, sfxVolume: 1 };
const unit = (value, fallback) => typeof value === "number" && Number.isFinite(value)
  ? Math.min(1, Math.max(0, value)) : fallback;

function readSettings() {
  try {
    const data = JSON.parse(localStorage.getItem(SAVE_KEY)) ?? {};
    const positions = Object.fromEntries(Object.keys(tracks).flatMap(id => {
      const value = data.positions?.[id];
      return typeof value === "number" && Number.isFinite(value) && value >= 0 ? [[id, value]] : [];
    }));
    return {
      prefs: {
        enabled: typeof data.enabled === "boolean" ? data.enabled : defaults.enabled,
        muted: data.muted === true,
        volume: unit(data.volume, defaults.volume),
        sfxEnabled: typeof data.sfxEnabled === "boolean" ? data.sfxEnabled : null,
        sfxVolume: unit(data.sfxVolume, defaults.sfxVolume),
      },
      positions,
    };
  } catch {
    return { prefs: { ...defaults }, positions: {} };
  }
}

function playbackLoop(buffer, window) {
  if (!window) return { buffer, first: 0, start: 0, end: buffer.duration };
  const rate = buffer.sampleRate;
  const first = Math.round(window.head * rate);
  const end = buffer.length - Math.round(window.tail * rate);
  const count = Math.round(window.blend * rate);
  if (end - first <= 2 * count) return { buffer, first: 0, start: 0, end: buffer.duration };

  // Blend only the tail of the decoded playback buffer into the first phrase.
  // The original MP3 stays byte-for-byte intact.
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const tail = end - count + i;
      samples[tail] = samples[tail] * (1 - t) + samples[first + i] * t;
    }
  }
  return { buffer, first: first / rate, start: (first + count) / rate, end: end / rate };
}

function position(voice, now) {
  const { offset, startAt, loop } = voice;
  const elapsed = offset + Math.max(0, now - startAt);
  return elapsed < loop.end ? elapsed : loop.start + (elapsed - loop.end) % (loop.end - loop.start);
}

function gainAt(voice, now) {
  const { from, to, start, end } = voice.fade;
  const t = end <= start ? 1 : unit((now - start) / (end - start), 0);
  return from + (to - from) * t;
}

function ramp(voice, to, start, end) {
  const from = gainAt(voice, start);
  const param = voice.gain.gain;
  param.cancelScheduledValues(start);
  param.setValueAtTime(from, start);
  param.linearRampToValueAtTime(to, end);
  voice.fade = { from, to, start, end };
}

export class AudioManager extends EventTarget {
  constructor() {
    super();
    const { prefs, positions } = readSettings();
    this.prefs = prefs;
    this.positions = positions;
    this.track = trackForRoute("entrance");
    this.AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    this.voices = new Map();
    this.retiring = new Set();
    this.decodeQueue = Promise.resolve();
    this.foreground = !document.hidden;
    document.addEventListener("visibilitychange", () => this.setForeground(!document.hidden));
    globalThis.addEventListener("pagehide", () => this.setForeground(false));
    globalThis.addEventListener("pageshow", () => this.setForeground(!document.hidden));
  }

  setScene(route) {
    const track = trackForRoute(route);
    if (track === this.track) return;
    this.track = track;
    this.failed = null;
    this.abortLoad();
    this.sync();
  }

  unlock() {
    if (!this.AudioContext || !this.foreground || !this.prefs.enabled || this.prefs.muted) return;
    try {
      this.createContext();
      if (this.context.state === "running") {
        this.sync();
      } else {
        this.context.resume().then(() => this.sync()).catch(() => this.emit());
      }
    } catch {
      this.emit();
    }
  }

  createContext() {
    if (this.context) return;
    const context = new this.AudioContext();
    this.master = context.createGain();
    this.effects = context.createGain();
    this.master.gain.value = this.prefs.volume;
    this.effects.gain.value = this.effectLevel();
    this.master.connect(context.destination);
    this.effects.connect(context.destination);
    context.addEventListener("statechange", () => this.contextChanged());
    this.context = context;
  }

  setPreference(key, value) {
    this.prefs[key] = key === "volume" || key === "sfxVolume" ? unit(value, defaults[key]) : Boolean(value);
    this.applyPreferences();
    if (key === "enabled" || key === "muted") this.unlock();
  }

  resetPreferences() {
    this.prefs = { ...defaults };
    this.applyPreferences();
    this.unlock();
  }

  applyPreferences() {
    if (this.master) this.master.gain.setTargetAtTime(this.prefs.volume, this.context.currentTime, .025);
    this.updateEffects();
    this.persist();
    this.sync();
  }

  retry() {
    this.failed = null;
    this.unlock();
    this.sync();
  }

  setForeground(value) {
    if (this.foreground === value) return;
    this.foreground = value;
    this.updateEffects();
    if (value) this.unlock();
    this.sync();
  }

  contextChanged() {
    // An OS-level interruption (such as a phone call) can suspend the Web Audio clock.
    // If the engine resumes on its own, reuse the requested track and saved offset.
    this.sync();
  }

  effectLevel() {
    return !this.prefs.muted && this.foreground && (this.prefs.sfxEnabled ?? this.legacySound)
      ? this.prefs.sfxVolume : 0;
  }

  updateEffects() {
    if (this.effects) this.effects.gain.setTargetAtTime(this.effectLevel(), this.context.currentTime, .015);
  }

  async playEffect(legacyEnabled, render) {
    this.legacySound = legacyEnabled;
    if (!this.AudioContext || !this.effectLevel()) return;
    try {
      this.createContext();
      if (this.context.state !== "running") await this.context.resume();
      this.updateEffects();
      if (this.effectLevel()) render(this.context, this.effects);
    } catch {
      // Existing UI feedback stays optional when audio is unavailable.
    }
  }

  get status() {
    if (!this.prefs.enabled) return "off";
    if (this.prefs.muted) return "muted";
    if (!this.AudioContext) return "unsupported";
    if (!this.foreground) return "paused";
    if (this.failed === this.track) return "error";
    if (this.context?.state !== "running") return "waiting";
    if (this.audible) return this.loading ? "switching" : "playing";
    return "loading";
  }

  emit() {
    this.dispatchEvent(new Event("change"));
  }

  sync() {
    if (!this.foreground || !this.prefs.enabled || this.prefs.muted || this.context?.state !== "running") {
      this.abortLoad();
      this.pause();
    } else if (this.failed !== this.track && this.audible !== this.track) {
      const active = this.voices.get(this.track.id);
      if (active) this.play(this.track, active.loop);
      else if (this.cached?.track === this.track) this.play(this.track, this.cached.loop);
      else if (this.loading?.track !== this.track) this.load();
    }
    this.emit();
  }

  abortLoad() {
    this.loading?.controller.abort();
    this.loading = null;
  }

  async load() {
    const track = this.track;
    const controller = new AbortController();
    const pending = { track, controller };
    this.loading = pending;
    const timeout = setTimeout(() => controller.abort(), 20000);
    const matches = () => this.loading === pending && !controller.signal.aborted;
    try {
      const response = await fetch(track.url, { signal: controller.signal });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const bytes = await response.arrayBuffer();
      if (!matches()) return;
      const decode = this.decodeQueue.then(() => matches() ? this.context.decodeAudioData(bytes) : null);
      this.decodeQueue = decode.catch(() => {});
      const buffer = await decode;
      if (!matches() || !buffer || !this.foreground || this.context.state !== "running") return;
      this.loading = null;
      const loop = playbackLoop(buffer, track.loop);
      this.play(track, loop);
    } catch (error) {
      if (this.loading !== pending) return;
      this.fail(track, error);
    } finally {
      clearTimeout(timeout);
      if (this.loading === pending && controller.signal.aborted) this.fail(track, new Error("Audio request timed out"));
    }
  }

  fail(track, problem) {
    this.loading = null;
    this.failed = track;
    this.pause();
    console.warn("Park BGM:", track.title, problem);
    this.emit();
  }

  play(track, loop) {
    try {
      this.startTrack(track, loop);
    } catch (error) {
      this.fail(track, error);
    }
  }

  startTrack(track, loop) {
    const now = this.context.currentTime;
    clearTimeout(this.fadeTimer);
    const active = this.voices.get(track.id);
    let start = Math.max(now, ...Array.from(this.retiring, voice => voice.stopAt));
    let donor = [...this.voices.values()].find(voice => voice !== active);
    if (!active && this.voices.size === 2) {
      const [louder, quieter] = [...this.voices.values()].sort((a, b) => gainAt(b, now) - gainAt(a, now));
      donor = louder;
      start = now + INTERRUPT_FADE;
      this.retire(quieter, start);
    }
    const voice = active ?? this.startVoice(track, loop, start);
    this.cached = { track, loop };
    this.audible = track;
    const end = start + FADE;
    ramp(voice, 1, start, end);
    if (donor) {
      ramp(donor, 0, start, end);
      this.fadeTimer = setTimeout(() => {
        if (this.voices.get(donor.track.id) === donor) this.retire(donor, end);
      }, 1000 * (end - now));
    }
    this.checkpointTimer ??= setInterval(() => this.persist(), 5000);
    this.emit();
  }

  startVoice(track, loop, startAt) {
    const source = this.context.createBufferSource();
    source.buffer = loop.buffer;
    source.loop = true;
    source.loopStart = loop.start;
    source.loopEnd = loop.end;
    const gain = this.context.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(this.master);
    const saved = this.positions[track.id];
    const offset = saved >= loop.first && saved < loop.end ? saved : loop.first;
    source.start(startAt, offset);
    const voice = { track, loop, source, gain, startAt, offset, fade: { from: 0, to: 0, start: startAt, end: startAt } };
    this.voices.set(track.id, voice);
    return voice;
  }

  retire(voice, when) {
    const now = this.context.currentTime;
    this.positions[voice.track.id] = position(voice, when);
    this.voices.delete(voice.track.id);
    if (when > now) ramp(voice, 0, now, when);
    voice.stopAt = Math.max(when, now);
    this.retiring.add(voice);
    voice.source.onended = () => {
      voice.source.disconnect();
      voice.gain.disconnect();
      this.retiring.delete(voice);
    };
    voice.source.stop(voice.stopAt);
  }

  pause() {
    if (!this.voices.size) return;
    const now = this.context.currentTime;
    clearTimeout(this.fadeTimer);
    clearInterval(this.checkpointTimer);
    this.checkpointTimer = null;
    for (const voice of this.voices.values()) this.retire(voice, now);
    for (const voice of this.retiring) {
      if (voice.stopAt > now) {
        this.positions[voice.track.id] = position(voice, now);
        voice.stopAt = now;
        voice.source.stop(now);
      }
    }
    this.audible = null;
    this.persist();
  }

  persist() {
    const now = this.context?.currentTime ?? 0;
    for (const voice of this.voices.values()) this.positions[voice.track.id] = position(voice, now);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ ...this.prefs, positions: this.positions }));
    } catch {
      // Playback remains available when browser storage is unavailable.
    }
  }
}

