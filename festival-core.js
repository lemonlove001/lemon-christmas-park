import { emptyCottage } from "./cottage-core.js";
import { emptyPatisserie } from "./patisserie-core.js";
import {newWardrobe} from "./dressup-core.js";
import {isHandbookReward} from "./handbook-core.js";

export const RARITIES = ["N", "R", "SR", "SSR"];
export const TYPES = { card: "人物", item: "聖誕小物", treasure: "專屬珍藏", furniture: "家具" };
export const ACHIEVEMENTS = {
  firstCharacter: "初次遇見人物", firstSR: "初遇 SR", firstSSR: "初遇 SSR", characterSet: "一位角色的三張故事",
  allSSR: "七位星光使者", allItems: "聖誕小物全收集", allTreasures: "專屬珍藏全收集",
  allFurniture: "聖誕家具全收集", complete: "樂園的所有星光",
};
export const SAVE_KEY = "lemon-park.save.v2";
export const LEGACY_KEY = "lemon-park.player.v1";
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });
const own = (object, key) => Object.hasOwn(object, key);
const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const int = (value, min = 0) => Number.isSafeInteger(value) && value >= min;
const time = (value) => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const idString = (value) => typeof value === "string" && /^[a-z\d-]{8,80}$/i.test(value);
const requireValid = (condition, field) => { if (!condition) throw new Error(`存檔欄位無效：${field}`); };
const choices = (array, test) => Array.isArray(array) && array.every(test) && new Set(array).size === array.length;
const pick = (array, random) => array[Math.floor(random() * array.length)];

export function taipeiDay(date = new Date()) {
  const values = Object.fromEntries(dayFormat.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function makeCatalog(cards, items, furniture) {
  return [...cards.map((entry) => ({ ...entry, type: "card" })),
    ...items.map((entry) => ({ ...entry, type: entry.category === "special" ? "treasure" : "item" })),
    ...furniture.map((entry) => ({ ...entry, type: "furniture" }))]
    .map((entry, index) => ({
      ...entry, number: index + 1, stackable: entry.type === "furniture" || /桌面擺飾|壁掛/.test(entry.usage ?? ""),
    }));
}

export function makeSave(legacy = {}, at = new Date(), id = crypto.randomUUID()) {
  const name = typeof legacy?.name === "string" ? legacy.name.trim().slice(0, 20) : "";
  return {
    version: 2, playerId: id, nickname: name || "遊客", revision: crypto.randomUUID(), updatedAt: at.toISOString(),
    settings: { music: legacy?.music === true, sound: legacy?.sound === true, welcomed: legacy?.welcomed === true },
    arrivalGift: false, coins: 0, fragments: 0, freeDate: null,
    pity: { character: 0, sr: 0, ssr: 0 }, acquired: [], inventory: {}, newIds: [],
    history: [], latest: null, achievements: {}, cottage: { placed: {} }, wardrobe: { layers: {} },
  };
}

export function createEngine(rules, catalog, cottage = null, patisserie = null, fruitMerge = null, giftSort = null, handbook = null, wardrobe = null) {
  const byId = new Map(catalog.map((entry) => [entry.id, entry]));
  const byRarity = Object.fromEntries(RARITIES.map((rarity) => [rarity, catalog.filter((entry) => entry.rarity === rarity)]));
  const all = (entries, seen) => entries.length > 0 && entries.every((entry) => seen.has(entry.id));
  const category = (type) => catalog.filter((entry) => entry.type === type);
  const characters = [...new Set(category("card").map((entry) => entry.characterId))];
  if (catalog.length !== 46 || byId.size !== 46 || RARITIES.some((rank) => byRarity[rank].length !== rules.counts[rank])) {
    throw new Error("正式卡池數量或稀有度與規格不相符。");
  }

  function earned(acquired) {
    const seen = new Set(acquired);
    return {
      firstCharacter: category("card").some((entry) => seen.has(entry.id)),
      firstSR: byRarity.SR.some((entry) => seen.has(entry.id)),
      firstSSR: byRarity.SSR.some((entry) => seen.has(entry.id)),
      characterSet: characters.some((id) => all(category("card").filter((entry) => entry.characterId === id), seen)),
      allSSR: all(byRarity.SSR, seen), allItems: all(category("item"), seen), allTreasures: all(category("treasure"), seen),
      allFurniture: all(category("furniture"), seen), complete: all(catalog, seen),
    };
  }

  function awardAchievements(save, timestamp) {
    const newly = [];
    for (const [key, unlocked] of Object.entries(earned(save.acquired))) {
      if (unlocked && !save.achievements[key]) {
        save.achievements[key] = timestamp;
        newly.push(key);
      }
    }
    return newly;
  }

  function rarity(available, random) {
    let chance = random() * available.reduce((sum, rank) => sum + rules.rates[rank], 0);
    return available.find((rank) => (chance -= rules.rates[rank]) < 0) ?? available.at(-1);
  }

  function roll(save, forceBatchSR, random = Math.random, baseOnly = false) {
    const character = !baseOnly && save.pity.character >= rules.pity.character - 1;
    const sr = !baseOnly && (forceBatchSR || save.pity.sr >= rules.pity.sr - 1);
    const ssr = !baseOnly && save.pity.ssr >= rules.pity.ssr - 1;
    const unseenSSR = baseOnly ? [] : byRarity.SSR.filter((entry) => !save.acquired.includes(entry.id));
    const buckets = RARITIES.map((rank) => {
      if ((ssr && rank !== "SSR") || (sr && !["SR", "SSR"].includes(rank))) return [];
      const source = rank === "SSR" && unseenSSR.length ? unseenSSR : byRarity[rank];
      return character ? source.filter((entry) => entry.type === "card") : source;
    });
    const rank = rarity(RARITIES.filter((_, index) => buckets[index].length), random);
    return pick(buckets[RARITIES.indexOf(rank)], random);
  }

  function obtain(save, entry) {
    if (!save.acquired.includes(entry.id)) {
      save.acquired.push(entry.id);
      save.inventory[entry.id] = 1;
      save.newIds.push(entry.id);
      return { id: entry.id, kind: "new", quantity: 1, fragments: 0 };
    }
    if (entry.stackable) {
      save.inventory[entry.id] += 1;
      return { id: entry.id, kind: "stack", quantity: save.inventory[entry.id], fragments: 0 };
    }
    const fragments = rules.fragments[entry.rarity];
    save.fragments += fragments;
    return { id: entry.id, kind: "duplicate", quantity: 1, fragments };
  }

  function claimArrival(save, at = new Date()) {
    if (save.arrivalGift) return false;
    save.arrivalGift = true;
    save.coins += rules.arrivalCoins;
    save.history.push({ kind: "arrival", at: at.toISOString(), coins: rules.arrivalCoins });
    return true;
  }

  function draw(save, mode, at = new Date(), random = Math.random, transactionId = crypto.randomUUID()) {
    if (!own(rules.costs, mode)) throw new Error("無效的抽卡方式。");
    if (!save.arrivalGift) throw new Error("請先領取入園禮。");
    if (save.latest?.revealed.includes(false)) throw new Error("請先揭曉上一筆抽卡結果。");
    const date = taipeiDay(at);
    if (mode === "free" && save.freeDate === date) throw new Error("今日的免費單抽已使用。");
    const cost = rules.costs[mode];
    if (save.coins < cost) throw new Error("檸檬幣不足。");
    save.coins -= cost;
    if (mode === "free") save.freeDate = date;
    const size = mode === "ten" ? 10 : 1;
    const results = [];
    let hasSR = false;
    for (let index = 0; index < size; index += 1) {
      const entry = roll(save, size === 10 && index === 9 && !hasSR, random);
      const isSR = ["SR", "SSR"].includes(entry.rarity);
      hasSR ||= isSR;
      save.pity.character = entry.type === "card" ? 0 : save.pity.character + 1;
      save.pity.sr = isSR ? 0 : save.pity.sr + 1;
      save.pity.ssr = entry.rarity === "SSR" ? 0 : save.pity.ssr + 1;
      results.push(obtain(save, entry));
    }
    const timestamp = at.toISOString();
    const record = { kind: "draw", id: transactionId, at: timestamp, mode, cost, results, awards: awardAchievements(save, timestamp) };
    save.history.push(record);
    save.latest = { id: record.id, revealed: results.map(() => false), celebrated: false };
    return record;
  }

  function reveal(save, transactionId, index) {
    if (save.latest?.id !== transactionId) throw new Error("這筆抽卡已更新，請開啟最新結果。");
    if (index !== undefined && (!int(index) || index >= save.latest.revealed.length)) throw new Error("無效的翻牌位置。");
    save.latest.revealed = save.latest.revealed.map((value, position) => value || index === undefined || position === index);
  }

  function exchange(save, id, at = new Date()) {
    const entry = byId.get(id);
    if (!entry || save.acquired.includes(id)) throw new Error("只能兌換尚未取得的收藏。");
    const cost = rules.exchange[entry.rarity];
    if (save.fragments < cost) throw new Error("星願碎片不足。");
    save.fragments -= cost;
    obtain(save, entry);
    const timestamp = at.toISOString();
    const record = { kind:"exchange", id, at:timestamp, cost, awards:awardAchievements(save, timestamp) };
    save.history.push(record);
    return record;
  }

  function availableToBreak(save, id) {
    if (!byId.get(id)?.stackable) return 0;
    return Math.max(0, (save.inventory[id] ?? 0) - Math.max(1, save.cottage.placed[id] ?? 0));
  }

  function dismantle(save, id, at = new Date()) {
    if (!availableToBreak(save, id)) throw new Error("須保留至少一件，已放置物品不能分解。");
    const fragments = rules.fragments[byId.get(id).rarity];
    save.inventory[id] -= 1;
    save.fragments += fragments;
    const record = { kind:"dismantle", id, at:at.toISOString(), fragments };
    save.history.push(record);
    return record;
  }

  function validate(save) {
    requireValid(object(save) && (save.version === 2 || (cottage && save.version === 3) ||
      (cottage && patisserie && save.version === 4) || (cottage && patisserie && fruitMerge &&
        (save.version === 5 || (giftSort && (save.version === 6 || (handbook &&
          (save.version === 7 || (wardrobe && [8,9].includes(save.version))))))))), "版本");
    requireValid(idString(save.playerId) && idString(save.revision) && time(save.updatedAt), "玩家 ID、版本序列或更新時間");
    requireValid(typeof save.nickname === "string" && save.nickname.trim() === save.nickname && save.nickname.length > 0 && save.nickname.length <= 20, "暱稱");
    requireValid(object(save.settings) && ["sound", "music", "welcomed"].every((key) => typeof save.settings[key] === "boolean"), "玩家設定");
    requireValid(typeof save.arrivalGift === "boolean" && int(save.coins) && int(save.fragments), "贈禮或貨幣");
    requireValid(save.freeDate === null || (typeof save.freeDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(save.freeDate) && time(save.freeDate + "T00:00:00.000Z")), "免費抽日期");
    requireValid(object(save.pity) && Object.keys(rules.pity).every((key) => int(save.pity[key]) && save.pity[key] < rules.pity[key]), "保底");
    requireValid(choices(save.acquired, (id) => byId.has(id)) && choices(save.newIds, (id) => save.acquired.includes(id)), "取得或 NEW");
    requireValid(object(save.inventory) && Object.keys(save.inventory).length === save.acquired.length &&
      save.acquired.every((id) => own(save.inventory, id) && int(save.inventory[id], 1) && (byId.get(id).stackable || save.inventory[id] === 1)), "持有數量");
    requireValid(object(save.cottage?.placed) && Object.entries(save.cottage.placed).every(([id, qty]) => byId.get(id)?.stackable && own(save.inventory, id) && int(qty) && qty <= save.inventory[id]), "小屋已放置數量");
    if (save.version >= 3) cottage.validate(save);
    requireValid(object(save.wardrobe?.layers) && Object.values(save.wardrobe.layers).every((id) => id === null || save.acquired.includes(id)), "換裝欄位");
    const milestones = earned(save.acquired);
    requireValid(object(save.achievements) && Object.entries(save.achievements).every(([key, value]) => milestones[key] === true && time(value)) &&
      Object.entries(milestones).every(([key, value]) => value === own(save.achievements, key)), "成就");
    if(save.version>=7) handbook.validate(save);
    if(save.version>=8) wardrobe.validate(save.dressup);
    validateHistory(save);
    return save;
  }

  function validateHistory(save) {
    requireValid(Array.isArray(save.history), "紀錄");
    const counts = new Map();
    const drawIds = new Set();
    const awarded = new Map();
    const freeDays = new Set();
    const minigames = {records:new Map(),days:new Map(),completed:0,perfect:0,fruitBest:0,fruitHighest:0,giftBest:new Map()};
    const minigameIds = new Set();
    const questCredits = new Map();
    const handbookRewards = new Map();
    const expectedPity = { character:0, sr:0, ssr:0 };
    let coins = 0, fragments = 0, arrival = false, lastDraw, freeDate = null;
    for (const record of save.history) {
      requireValid(object(record) && time(record.at), "紀錄時間");
      if (record.kind === "arrival") {
        requireValid(!arrival && record.coins === rules.arrivalCoins, "入園禮紀錄");
        arrival = true;
        coins += record.coins;
        if(save.version>=7) coins+=save.handbook.archive.coins;
        continue;
      }
      requireValid(arrival, "交易須在入園禮後");
      if(record.kind==="quest") {
        requireValid(save.version>=7,"每日任務紀錄版本");
        handbook.validateCredit(save,record,questCredits);
        coins+=record.coins;
        continue;
      }
      if(isHandbookReward(record)) {
        requireValid(save.version>=9 && !handbookRewards.has(record.id),"額外獎勵版本或重複領取");
        handbook.validateReward(record);
        handbookRewards.set(record.id,record);
        coins+=record.coins;
        requireValid(int(coins),"歷史餘額");
        continue;
      }
      if (record.kind === "minigame") {
        requireValid(patisserie && save.version >= 4 && !minigameIds.has(record.id), "小遊戲紀錄版本或重複領取");
        minigameIds.add(record.id);
        if (record.game==="fruit_merge" && save.version>=5) fruitMerge.validateCredit(record,minigames);
        else if (record.game==="gift_sort" && save.version>=6) giftSort.validateCredit(record,minigames);
        else patisserie.validateCredit(record,minigames,taipeiDay);
        coins += record.coins;
        requireValid(int(coins), "歷史餘額");
        continue;
      } else if (record.kind === "draw") {
        requireValid(idString(record.id) && !drawIds.has(record.id) && own(rules.costs, record.mode) && record.cost === rules.costs[record.mode] &&
          Array.isArray(record.results) && record.results.length === (record.mode === "ten" ? 10 : 1), "抽卡紀錄");
        drawIds.add(record.id);
        coins -= record.cost;
        if (record.mode === "free") {
          freeDate = taipeiDay(new Date(record.at));
          requireValid(!freeDays.has(freeDate), "每日免費紀錄");
          freeDays.add(freeDate);
        }
        let hasSR = false;
        for (const result of record.results) {
          const entry = byId.get(result?.id);
          requireValid(entry, "抽卡收藏 ID");
          const sr = entry.rarity === "SR" || entry.rarity === "SSR";
          requireValid((expectedPity.character < rules.pity.character - 1 || entry.type === "card") &&
            (expectedPity.sr < rules.pity.sr - 1 || sr) && (expectedPity.ssr < rules.pity.ssr - 1 || entry.rarity === "SSR"), "保底紀錄");
          expectedPity.character = entry.type === "card" ? 0 : expectedPity.character + 1;
          expectedPity.sr = sr ? 0 : expectedPity.sr + 1;
          expectedPity.ssr = entry.rarity === "SSR" ? 0 : expectedPity.ssr + 1;
          hasSR ||= sr;
          const existing = counts.get(entry.id) ?? 0;
          requireValid(entry.rarity !== "SSR" || !existing || byRarity.SSR.every((item) => counts.has(item.id)), "SSR 防重複紀錄");
          const type = !existing ? "new" : entry.stackable ? "stack" : "duplicate";
          const quantity = type === "duplicate" ? 1 : existing + 1;
          const reward = type === "duplicate" ? rules.fragments[entry.rarity] : 0;
          requireValid(result.kind === type && result.quantity === quantity && result.fragments === reward, "抽卡數量或碎片紀錄");
          counts.set(entry.id, quantity);
          fragments += reward;
        }
        requireValid(record.mode !== "ten" || hasSR, "十連保證紀錄");
        lastDraw = record;
      } else if (record.kind === "exchange") {
        const entry = byId.get(record.id);
        requireValid(entry && !counts.has(entry.id) && record.cost === rules.exchange[entry.rarity], "兌換紀錄");
        fragments -= record.cost;
        counts.set(entry.id, 1);
      } else if (record.kind === "dismantle") {
        const entry = byId.get(record.id);
        requireValid(entry?.stackable && counts.get(entry.id) > 1 && record.fragments === rules.fragments[entry.rarity], "分解紀錄");
        counts.set(entry.id, counts.get(entry.id) - 1);
        fragments += record.fragments;
      } else {
        requireValid(false, "紀錄類型");
      }
      requireValid(int(coins) && int(fragments), "歷史餘額");
      if (record.kind !== "dismantle") {
        const expected = Object.entries(earned([...counts.keys()])).filter(([key, value]) => value && !awarded.has(key)).map(([key]) => key);
        requireValid(choices(record.awards, (award) => expected.includes(award)) && record.awards.length === expected.length, "成就紀錄");
        for (const award of record.awards) awarded.set(award, record.at);
      }
    }
    requireValid(coins === save.coins && fragments === save.fragments && arrival === save.arrivalGift && freeDate === save.freeDate &&
      counts.size === save.acquired.length && save.acquired.every((id) => counts.get(id) === save.inventory[id]) &&
      Object.keys(expectedPity).every((key) => expectedPity[key] === save.pity[key]) &&
      Object.entries(save.achievements).every(([key, value]) => awarded.get(key) === value), "交易與存檔不一致");
    requireValid(lastDraw ? object(save.latest) && save.latest.id === lastDraw.id && Array.isArray(save.latest.revealed) &&
      save.latest.revealed.length === lastDraw.results.length && save.latest.revealed.every((value) => typeof value === "boolean") &&
      typeof save.latest.celebrated === "boolean" && (!save.latest.celebrated || (lastDraw.awards.length && save.latest.revealed.every(Boolean)))
      : save.latest === null, "最近抽卡或揭曉狀態");
    if (save.version >= 4) patisserie.validateState(save.patisserie,minigames);
    if (save.version >= 5) fruitMerge.validateState(save.fruitMerge,minigames);
    if (save.version >= 6) giftSort.validState(save.giftSort);
    if (save.version >= 7) handbook.validateClaims(save,questCredits);
    if (save.version >= 9) handbook.validateRewardClaims(save,handbookRewards);
  }

  function upgrade(save,at=new Date()) {
    const room = cottage && save.version === 2 ? { ...save, version:3, cottage:emptyCottage(new Date(save.updatedAt)) } : save;
    const bakery = patisserie && room.version === 3 ? { ...room, version:4, patisserie:emptyPatisserie() } : room;
    if (!fruitMerge) return bakery;
    const fruit = fruitMerge.normalize(bakery.version===4 ? {...bakery,version:5,fruitMerge:fruitMerge.empty()} : bakery);
    if (!giftSort) return fruit;
    const gifts=giftSort.normalize(fruit.version===5 ? {...fruit,version:6,giftSort:giftSort.empty()} : fruit);
    const book=handbook && gifts.version===6 ? handbook.migrate(gifts,at) : gifts;
    if(!wardrobe)return book;
    const withWardrobe=book.version===7?{...book,version:8,dressup:newWardrobe()}:book;
    if(withWardrobe.version<8)return withWardrobe;
    const dressed=wardrobe.upgrade(withWardrobe.dressup);
    if(withWardrobe.version===8) {
      return {...withWardrobe,version:9,dressup:dressed,
        handbook:{...withWardrobe.handbook,checkInDate:null,achievementClaims:{}}};
    }
    return dressed===withWardrobe.dressup?withWardrobe:{...withWardrobe,dressup:dressed};
  }

  return { byId, catalog, draw, reveal, exchange, dismantle, availableToBreak, claimArrival, roll, validate, upgrade, handbook };
}
