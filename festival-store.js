import { LEGACY_KEY, SAVE_KEY, makeSave } from "./festival-core.js";
import { isHandbookReward } from "./handbook-core.js";

const receiptsKey = playerId => SAVE_KEY + ".handbook-rewards." + playerId;

export function createStore(engine, storage = localStorage, locks = navigator.locks, events = window) {
  const subscribers = new Set();
  let current = null;
  let problem = null;
  let enrichStory;

  const archivedRewards = playerId => JSON.parse(storage.getItem(receiptsKey(playerId)) ?? "[]");

  function publish(next, error = null, source, base) {
    current = next;
    problem = error;
    for (const listener of subscribers) {
      try { listener(current, problem, source, base); }
      catch (error) { console.error(error); }
    }
  }

  function read() {
    const raw = storage.getItem(SAVE_KEY);
    return raw === null ? null : engine.validate(JSON.parse(raw));
  }

  function load() {
    try {
      const value = read();
      publish(value && engine.upgrade(value));
    }
    catch { publish(null, "本機存檔無法讀取。請先匯出備份或匯入有效存檔。"); }
  }

  function seed() {
    let legacy;
    try { legacy = JSON.parse(storage.getItem(LEGACY_KEY)); }
    catch { /* An invalid legacy value is left in place. */ }
    return makeSave(legacy);
  }

  function locked(callback) {
    if (!locks?.request) return Promise.reject(new Error("這個瀏覽環境無法安全同步存檔。請用支援 Web Locks 的瀏覽器開啟安全網址。"));
    return locks.request(SAVE_KEY, { mode: "exclusive" }, callback);
  }

  function commit(next, source, base) {
    next.revision = crypto.randomUUID();
    next.updatedAt = new Date().toISOString();
    engine.validate(next);
    if (enrichStory) {
      const storyV1 = enrichStory(next);
      if (storyV1 !== undefined) next.storyV1 = storyV1;
    }
    try { storage.setItem(SAVE_KEY, JSON.stringify(next)); }
    catch { throw new Error("存檔寫入失敗，這筆變更未成立。請檢查瀏覽器儲存空間。"); }
    publish(next, null, source, base);
  }

  function transact(update, expected) {
    return locked(() => {
      const existing = read();
      if (expected !== undefined && expected !== (existing?.revision ?? null)) {
        publish(existing && engine.upgrade(existing));
        throw new Error("存檔已在其他視窗或操作中更新，請重新確認。");
      }
      const eventBase = current?.revision === existing?.revision ? current : null;
      const base = existing ?? seed();
      const next = engine.upgrade(base);
      const hadArrival = next.arrivalGift;
      const previous = engine.handbook?.capture(next);
      const result = update(next);
      if (result !== false || !existing || next !== base) {
        if(next.version>=9 && !hadArrival && next.arrivalGift)
          engine.handbook.restoreRewards(next,archivedRewards(next.playerId));
        if(previous) engine.handbook.synchronize(next,previous);
        // The pre-operation snapshot lets listeners distinguish same-tab activities from imports.
        commit(next, "game", eventBase);
      }
      else publish(existing);
      return result;
    });
  }

  function raw() { return storage.getItem(SAVE_KEY); }

  // Story writes share the game lock, but keep the existing save envelope intact.
  function updateStoryV1(update) {
    return locked(() => {
      const existing = read();
      if (!existing) throw new Error("遊園存檔尚未建立。");
      const storyV1 = update(existing.storyV1, existing);
      if (storyV1 === existing.storyV1) return false;
      const player = {...existing, storyV1};
      engine.validate(player);
      const display = engine.upgrade(player);
      try { storage.setItem(SAVE_KEY, JSON.stringify(player)); }
      catch { throw new Error("目前無法儲存故事閱讀紀錄。"); }
      publish(display, null, "story", existing);
      return true;
    });
  }

  function exportRaw() {
    const stored = raw();
    if (stored === null) return null;
    try {
      const value = engine.validate(JSON.parse(stored));
      const migrated = engine.upgrade(value);
      return migrated === value ? stored : JSON.stringify(migrated);
    } catch {
      // Keep damaged data available for manual recovery.
      return stored;
    }
  }

  function replace(replacement, expectedRaw) {
    return locked(() => {
      const existing = raw();
      if (existing !== expectedRaw) throw new Error("存檔已更新，請重新確認覆蓋。");
      const source = replacement ? engine.validate(structuredClone(replacement)) : makeSave({
        name: current?.nickname, ...current?.settings, welcomed: false,
      });
      const next = engine.upgrade(source);
      if (next.version>=9) {
        let displayed;
        if (existing!==null) {
          try { displayed=engine.validate(JSON.parse(existing)); }
          catch { /* Invalid data can still be backed up and replaced. */ }
        }
        const outgoing=displayed?.history.filter(isHandbookReward) ?? [];
        const samePlayer=displayed?.playerId===next.playerId;
        if (next.arrivalGift) {
          const incoming=archivedRewards(next.playerId);
          if (samePlayer) incoming.push(...outgoing);
          engine.handbook.restoreRewards(next,incoming);
        }
        // Preserve previously paid credits before switching players or resetting progress.
        if (outgoing.length && (!samePlayer || !next.arrivalGift)) {
          const key=receiptsKey(displayed.playerId);
          const receipts=new Map([...archivedRewards(displayed.playerId),...outgoing].map(record=>[record.id,record]));
          try { storage.setItem(key,JSON.stringify([...receipts.values()])); }
          catch { throw new Error("獎勵領取紀錄備份失敗，這次覆蓋未執行。"); }
        }
      }
      if (existing !== null) {
        try { storage.setItem(SAVE_KEY + ".backup", existing); }
        catch { throw new Error("舊存檔備份失敗，這次覆蓋未執行。"); }
      }
      commit(next, "replace");
    });
  }

  events?.addEventListener("storage", (event) => {
    if (event.key === SAVE_KEY || event.key === null) load();
  });
  load();
  return {
    get current() { return current; },
    get problem() { return problem; },
    subscribe(listener) { subscribers.add(listener); return () => subscribers.delete(listener); },
    setStoryEnricher(enrich) { enrichStory = enrich; },
    transact, updateStoryV1, replace, raw, exportRaw, backup: () => storage.getItem(SAVE_KEY + ".backup"),
  };
}
