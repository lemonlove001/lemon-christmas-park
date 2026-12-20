import { ACHIEVEMENTS, RARITIES, TYPES, createEngine, makeCatalog, taipeiDay } from "./festival-core.js";
import { createStore } from "./festival-store.js";
import { createCottage } from "./cottage-core.js";
import { createGiftSort } from "./gift-sort-save.js";
import { createFruitGame } from "./fruit-save.js";
import { createPatisserie } from "./patisserie-core.js";
import {createHandbook} from "./handbook-core.js";
import {createWardrobe} from "./dressup-core.js";
import { art, button, collectionTile, el, link, makeArt, rarityBadge } from "./festival-art.js";

const labels = { free:"每日免費單抽", single:"單抽", ten:"十連抽" };
const sectionNames = { gacha:"星願抽卡廣場", exchange:"星願兌換商店", bag:"遊園背包" };
export const collectionNumber = (entry) => `No. ${String(entry.number).padStart(2, "0")}`;
const stamp = new Intl.DateTimeFormat("zh-TW", { dateStyle:"short", timeStyle:"short", timeZone:"Asia/Taipei" });

async function read(name) {
  const response = await fetch(`./data/${name}.json`);
  if (!response.ok) throw new Error(`無法載入 ${name}。`);
  return response.json();
}

export async function createFestival({ showStory, closeStory, playChime, showDetail, onInsufficientCoins }) {
  const [rules, config, characters, cards, items, furniture, furnitureLayout, pastryAssets, pastryCompatibility, pastryOrders, pastryLayout, fruitConfig, giftConfig, giftThemes,
    questConfig,achievementConfig,map,wardrobeData] = await Promise.all(
    ["festival", "gacha_assets", "characters", "cards", "items", "furniture", "furniture_layout",
      "patisserie_assets","patisserie_compatibility","patisserie_orders","patisserie_layout","fruit_merge","gift_sort","gift_sort_themes",
      "daily_quests","achievements","park_map","dressup/catalog"].map(read),
  );
  const catalog = makeCatalog(cards, items, furniture);
  const cottage = createCottage(furnitureLayout, catalog);
  const patisserie = createPatisserie(pastryAssets,pastryCompatibility,pastryOrders,pastryLayout,characters,cards);
  const fruitMerge = createFruitGame(fruitConfig,patisserie,taipeiDay);
  const giftSort = createGiftSort(giftConfig,giftThemes,patisserie,taipeiDay);
  const handbook=createHandbook(questConfig,achievementConfig,map.locations,catalog,ACHIEVEMENTS,taipeiDay);
  const wardrobe=createWardrobe(wardrobeData,characters);
  const engine = createEngine(rules, catalog, cottage, patisserie, fruitMerge, giftSort, handbook, wardrobe);
  const store = createStore(engine);
  if (store.current) void store.transact(() => false).catch(() => {});
  const artwork = makeArt(config);
  const characterNames = new Map(characters.map((character) => [character.id, character.name]));
  const drawDialog = document.querySelector("#festival-draw");
  const drawSurface = document.querySelector("#festival-draw-content");
  const spotlightDialog = document.querySelector("#festival-spotlight-dialog");
  let venue;
  let panel;
  let busy = false;
  let openingTimer;
  let activeDraw;
  let lastDrawView;
  let bagType = "card";
  const exchangeFilters = { type:"", rarity:"", characterId:"" };
  const get = () => store.current;
  const pending = (save = get()) => Boolean(save?.latest?.revealed.includes(false));
  const latest = (save = get()) => save?.history.findLast((record) => record.kind === "draw");
  const publicName = (entry) => entry.type === "card" ? characterNames.get(entry.characterId) : TYPES[entry.type];
  const message = (title, value) => showStory(title, value, [["知道了", closeStory, true]], false);

  async function perform(operation) {
    if (busy) return;
    busy = true;
    try { return await operation(); }
    catch (error) { message("小序的提醒", error.message); }
    finally { busy = false; }
  }

  function confirm(title, content, label, change) {
    showStory(title, content, [["取消", closeStory], [label, () => {
      closeStory();
      void perform(change);
    }, true]], false);
  }

  function balances(save = get()) {
    return el("div", "festival-balances", artwork.currency("coins", save?.coins ?? "—"), artwork.currency("fragments", save?.fragments ?? "—"));
  }

  function prizeProgress(save) {
    const list = el("ul", "pity-list");
    for (const [key, label] of Object.entries({character:"人物保底", sr:"SR 以上保底", ssr:"SSR 保底"})) {
      const progress = el("progress");
      progress.max = rules.pity[key];
      progress.value = save.pity[key];
      progress.setAttribute("aria-label", label);
      list.append(el("li", "", el("span", "", label), progress, el("strong", "", `${save.pity[key]} / ${rules.pity[key]}`)));
    }
    return list;
  }

  function showRules() {
    const list = el("ul", "festival-rule-list");
    for (const rank of RARITIES) list.append(el("li", "", `${rank}　${rules.rates[rank]}% · ${rules.counts[rank]} 種`));
    message("卡池機率與保底", el("div", "",
      el("p", "", "基礎機率先抽稀有度，再從符合條件的收藏等機率選取。"),
      list,
      el("p", "", "連續 4 抽無人物、9 抽無 SR 以上、29 抽無 SSR，下一抽各自保底。多個保底同時生效時取交集，在符合條件的稀有度間依基礎相對權重抽取。"),
      el("p", "", "十連至少一件 SR 以上。免費與付幣抽卡共用保底。七張 SSR 集齊前，只會抽到尚未取得的 SSR，指定兌換也計入。"),
      el("p", "", "可擺放物品重複時累積數量。其餘重複收藏會依稀有度轉成星願碎片。")));
  }

  function drawRequest(mode) {
    const save = get();
    if (!save) return;
    if (pending(save)) { message("還有禮物等你", "請先揭曉上一筆抽卡結果。"); return; }
    if (mode === "free" && save.freeDate === taipeiDay()) { message("今日免費抽已使用", "每日台灣時間 00:00 更新，次數不累積。"); return; }
    if (save.coins < rules.costs[mode]) {
      message("檸檬幣不足", balances(save));
      onInsufficientCoins?.(mode);
      return;
    }
    const cost = artwork.currency("coins", rules.costs[mode]);
    confirm(`確認${labels[mode]}`, el("div", "", el("p", "", rules.name), el("p", "", "本次費用 ", cost)), "確認開盒", async () => {
      const record = await store.transact((next) => engine.draw(next, mode), save.revision);
      if (venue === "gacha") openDraw(record, true);
    });
  }

  function renderGacha(save) {
    const gift = artwork.gift();
    const form = el("div", "festival-gacha-copy",
      el("p", "festival-kicker", "星願抽卡祭"), el("h3", "", rules.name), balances(save),
    );
    if (pending(save)) form.append(el("p", "festival-notice", "上一次的禮物正等你翻開。"),
      button("接續揭曉", () => openDraw(latest()), true));
    const draws = el("div", "festival-draw-buttons");
    for (const mode of ["free", "single", "ten"]) {
      const control = button(labels[mode], () => drawRequest(mode), mode === "ten");
      control.append(mode === "free" ? el("small", "", save.freeDate === taipeiDay() ? "今日已用" : "今日可用") : artwork.currency("coins", rules.costs[mode], false));
      control.disabled = pending(save) || (mode === "free" && save.freeDate === taipeiDay());
      draws.append(control);
    }
    form.append(draws, prizeProgress(save), el("div", "festival-links",
      button("機率與保底", showRules),
      button("抽卡歷史", () => showHistory("抽卡歷史", new Set(["draw"]))),
      save.latest && !pending(save) ? button("上次結果", () => openDraw(latest())) : null,
      link("卡池圖鑑", "collection"), link("星願兌換商店", "exchange"), link("成就", "achievements")));
    panel.append(el("div", "festival-gacha-layout", el("div", "festival-plinth", gift), form));
  }

  function resultNote(result) {
    if (result.kind === "new") return el("strong", "festival-new", "NEW");
    if (result.kind === "stack") return el("span", "", `持有 ×${result.quantity}`);
    return el("span", "festival-duplicate", "重複轉換 ", artwork.currency("fragments", "+" + result.fragments));
  }

  function showHistory(title, kinds) {
    const save = get();
    const list = el("ol","festival-history");
    const titleRow=(label,when)=>el("header","festival-history-row",el("strong","",label),when);
    const itemFace=(entry)=>el("span","festival-history-item",art(entry.image,"festival-history-icon"),rarityBadge(entry.rarity),el("span","",entry.name));
    for (const record of [...save.history].reverse().filter((entry) => kinds.has(entry.kind))) {
      const when=el("time","",stamp.format(new Date(record.at)));
      when.dateTime=record.at;
      if (record.kind === "draw") {
        const prizes = el("ul");
        record.results.forEach((result, index) => {
          const entry = engine.byId.get(result.id);
          const open = record.id !== save.latest?.id || save.latest.revealed[index];
          prizes.append(open
            ? el("li","festival-history-prize",itemFace(entry),resultNote(result))
            : el("li","festival-history-pending","第 "+(index+1)+" 份禮物待揭曉"));
        });
        list.append(el("li","",titleRow(labels[record.mode],when),
          record.cost?artwork.currency("coins","−"+record.cost):null,prizes));
      } else if (record.kind === "arrival") {
        list.append(el("li","",titleRow("首次入園禮",when),artwork.currency("coins","+"+record.coins)));
      } else {
        const entry = engine.byId.get(record.id);
        list.append(el("li","",titleRow(record.kind==="exchange"?"指定兌換":"分解一件",when),itemFace(entry),
          artwork.currency("fragments", record.kind === "exchange" ? "-" + record.cost : "+" + record.fragments)));
      }
    }
    showStory(title,list.childElementCount?list:"目前還沒有紀錄。",[["知道了",closeStory,true]],false,undefined,"history");
  }

  function select(label, values, currentValue, change) {
    const select = el("select");
    for (const [value, title] of values) {
      const option = el("option", "", title);
      option.value = value;
      select.append(option);
    }
    select.value = currentValue;
    select.addEventListener("change", () => change(select.value));
    return el("label", "festival-select", el("span", "", label), select);
  }

  function renderExchange(save) {
    const grid = el("div","festival-shelf exchange-shelf");
    const filterValues = {
      type:["分類", [["", "全部分類"], ...Object.entries(TYPES)]],
      rarity:["稀有度", [["", "全部稀有度"], ...RARITIES.map((rarity) => [rarity, rarity])]],
      characterId:["角色", [["", "全部角色"], ...characterNames]],
    };
    const controls = Object.entries(filterValues).map(([key, [label, values]]) => select(label, values, exchangeFilters[key], (value) => {
      exchangeFilters[key] = value;
      fillExchange(grid, save);
    }));
    const wallet=el("div","exchange-wallet",link("返回抽卡廣場","gacha"),
      el("div","exchange-shards",el("strong","","星願碎片"),artwork.currency("fragments",save.fragments,false)));
    panel.append(el("div","exchange-tools",wallet,el("div","festival-filterbar exchange-filters",...controls)),grid);
    fillExchange(grid, save);
  }

  function fillExchange(grid, save) {
    const entries = engine.catalog.filter((entry) => !save.acquired.includes(entry.id) && Object.entries(exchangeFilters).every(([key, value]) => !value || entry[key] === value));
    grid.replaceChildren();
    for (const entry of entries) {
      const cost = rules.exchange[entry.rarity];
      const pick = button("指定兌換", () => confirm("確認指定兌換",
        el("div", "", el("p", "", `${collectionNumber(entry)} · ${publicName(entry)} · ${entry.rarity}`), artwork.currency("fragments", cost)),
        "確認兌換", async () => {
          const record = await store.transact((next) => engine.exchange(next, entry.id), save.revision);
          showStory("兌換成功", el("div", "", el("p", "", entry.name), awardNotice(record.awards)),
            [["查看收藏", () => { closeStory(); showDetail(entry); }, true], ["關閉", closeStory]]);
        }));
      pick.setAttribute("aria-label", `指定兌換 ${collectionNumber(entry)} ${publicName(entry)} ${entry.rarity}`);
      if (save.fragments < cost) {
        pick.disabled = true;
        pick.textContent = "碎片不足";
      }
      grid.append(collectionTile({
        visual: artwork.lockedVisual(entry), title: publicName(entry),
        metadata: [rarityBadge(entry.rarity), el("small", "", collectionNumber(entry)), artwork.currency("fragments", cost)],
        actions: [pick], className: "is-locked",
      }));
    }
    if (!entries.length) grid.append(el("p", "festival-notice", "沒有符合條件的未取得收藏。"));
  }

  function renderBag(save) {
    const grid = el("div", "festival-shelf bag-shelf");
    const controls = el("div", "festival-filterbar bag-filters");
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "背包分類");
    for (const [type, name] of [...Object.entries(TYPES), ["resources", "遊戲資源"]]) {
      const tab = button(name, () => {
        bagType = type;
        for (const item of controls.children) item.setAttribute("aria-pressed", String(item === tab));
        fillBag(grid, save);
      });
      const icon = el("i", "bag-tab-icon");
      icon.setAttribute("aria-hidden", "true");
      tab.prepend(icon);
      tab.dataset.bagType = type;
      tab.setAttribute("aria-pressed", String(type === bagType));
      controls.append(tab);
    }
    panel.append(controls, el("div", "festival-section-head bag-toolbar", link("星願成就", "achievements"),
      button("取得與分解紀錄", () => showHistory("取得與分解紀錄", new Set(["arrival", "draw", "exchange", "dismantle"])))),
      grid);
    fillBag(grid, save);
  }

  function fillBag(grid, save) {
    grid.dataset.bagType = bagType;
    grid.replaceChildren();
    if (bagType === "resources") { grid.append(balances(save)); return; }
    const entries = engine.catalog.filter((entry) => save.acquired.includes(entry.id) && entry.type === bagType);
    for (const entry of entries) {
      const quantity = save.inventory[entry.id];
      const placed = save.cottage.placed[entry.id] ?? 0;
      const available = engine.availableToBreak(save, entry.id);
      const dismantle = available > 0 ? button("分解一件", () => confirm("確認分解",
        el("div", "", el("p", "", `${entry.name}　分解後持有 ×${quantity - 1}`), artwork.currency("fragments", "+" + rules.fragments[entry.rarity])),
        "確認分解一件", async () => {
          const result = await store.transact((next) => engine.dismantle(next, entry.id), save.revision);
          message("分解完成", artwork.currency("fragments", "+" + result.fragments));
        })) : null;
      const detail = button("查看詳情", () => showDetail(entry));
      detail.setAttribute("aria-label", `查看${entry.name}詳情`);
      grid.append(collectionTile({
        visual: art(entry.image), title: entry.name,
        metadata: [rarityBadge(entry.rarity), el("span", "", `持有 ×${quantity}`), placed ? el("span", "", `小屋已放 ×${placed}`) : null],
        actions: [dismantle, detail],
      }));
    }
    if (!entries.length) grid.append(el("p", "festival-notice", "這一頁還沒有收藏。"));
  }

  function awardNotice(awards) {
    if (!awards.length) return null;
    return el("div", "festival-notice", el("strong", "", "小序祝賀你達成新成就！"),
      el("ul", "", ...awards.map((id) => el("li", "", ACHIEVEMENTS[id]))),
      awards.includes("complete") ? el("p", "", "小序　" + rules.mascot.complete[0]) : null);
  }

  function highest(record) {
    return RARITIES[Math.max(...record.results.map((result) => RARITIES.indexOf(engine.byId.get(result.id).rarity)))];
  }

  function updateDraw(record, index) {
    void perform(async () => {
      await store.transact((save) => engine.reveal(save, record.id, index));
      if (!drawDialog.open || activeDraw?.id !== record.id) return;
      const hand = drawSurface.querySelector(".festival-hand");
      const cards = Array.from(hand.children);
      const focused = document.activeElement;
      const visibleTop = drawDialog.getBoundingClientRect().top;
      const scrollTop = drawDialog.scrollTop;
      const anchor = index ?? cards.findIndex((card) => card.getBoundingClientRect().bottom > visibleTop);
      const anchorTop = cards[anchor]?.getBoundingClientRect().top;
      const revealed = get().latest.revealed;
      let restoreFocus;
      let updated = false;

      revealed.forEach((open, slot) => {
        const old = cards[slot];
        if (!open || old.querySelector(".is-revealed")) return;
        const next = drawTile(record, slot, true, slot === index);
        updated = true;
        old.replaceWith(next);
        if (old.contains(focused)) restoreFocus = next.querySelector(".festival-flip");
      });
      if (!updated) return;

      const complete = revealed.every(Boolean);
      const status=drawSurface.querySelector(".festival-result-status");
      status.textContent=drawStatus(revealed);
      status.dataset.complete=String(complete);
      if (complete) {
        const oldActions = drawSurface.querySelector(".festival-links");
        const nextActions = drawActions(record, true);
        oldActions.replaceWith(nextActions);
        if (oldActions.contains(focused)) restoreFocus = nextActions.lastElementChild;
        appendDrawOutcome(record);
      }

      const nextAnchorTop = hand.children[anchor]?.getBoundingClientRect().top;
      drawDialog.scrollTop = anchorTop === undefined ? scrollTop : drawDialog.scrollTop + nextAnchorTop - anchorTop;
      restoreFocus?.focus({ preventScroll: true });
      const entry = index === undefined ? record.results.map((result) => engine.byId.get(result.id)).find(({rarity}) => rarity === "SSR")
        : engine.byId.get(record.results[index].id);
      if (entry?.rarity === "SSR") showSpotlight(entry);
      playChime();
    });
  }

  function drawTile(record, index, open, turning = false) {
    const result = record.results[index];
    const entry = engine.byId.get(result.id);
    const visual = turning
      ? el("span", "festival-flip-card", el("span", "turn-back", artwork.cardBack(entry)), el("span", "turn-front", art(entry.image)))
      : el("span", "festival-flip-card", open ? art(entry.image) : artwork.cardBack(entry));
    const action = button(open ? "查看詳情" : "翻開", () => open ? showDetail(entry) : updateDraw(record, index));
    action.classList.add("festival-flip");
    if (open) action.classList.add("is-revealed");
    action.setAttribute("aria-label", open ? `查看${entry.name}詳情` : `翻開第 ${index + 1} 張 ${entry.rarity} 禮物`);
    const tile = collectionTile({
      visual, title: open ? entry.name : `第 ${index + 1} 張`,
      metadata: [rarityBadge(entry.rarity), open ? resultNote(result) : null],
      actions: [action], className: turning ? "is-turning" : "", defer: false,
    });
    tile.dataset.drawSlot = index;
    return tile;
  }

  function drawStatus(revealed) {
    return revealed.every(Boolean) ? "禮物已全部揭曉" : `已揭曉 ${revealed.filter(Boolean).length} / ${revealed.length}`;
  }

  function drawActions(record, complete) {
    return el("div", "festival-links",
      complete ? null : button("全部揭曉", () => updateDraw(record), true),
      button(complete ? "關閉結果" : "稍後接續", () => {
        rememberDrawView();
        drawDialog.close();
      }));
  }

  function drawStory(entry, spotlight) {
    return el("section", spotlight ? "festival-spotlight" : "festival-single-story",
      spotlight ? art(entry.image) : null,
      el("div", "", el("small", "", entry.rarity + (spotlight ? " · 星光特寫" : "")), el("h3", "", entry.name),
        el("p", "", entry.description), entry.dialogue ? el("blockquote", "", entry.dialogue) : null));
  }

  function showSpotlight(entry) {
    const story = drawStory(entry, true);
    story.querySelector("h3").id = "festival-spotlight-title";
    const close = button("收起特寫", () => spotlightDialog.close());
    close.autofocus = true;
    story.lastElementChild.append(close);
    const scrollTop = drawDialog.scrollTop;
    const opener = document.activeElement;
    spotlightDialog.replaceChildren(story);
    spotlightDialog.addEventListener("close", () => {
      if (!drawDialog.open) return;
      if (drawDialog.contains(opener)) opener.focus({ preventScroll: true });
      drawDialog.scrollTop = scrollTop;
    }, { once: true });
    spotlightDialog.showModal();
  }

  function appendDrawOutcome(record) {
    if (record.results.length === 1) {
      drawSurface.append(drawStory(engine.byId.get(record.results[0].id), false));
    }
    const rank = highest(record);
    const choose = (lines) => lines[Math.floor(Math.random() * lines.length)];
    const line = choose(rules.mascot[rank]);
    const response = record.results.some((result) => result.kind !== "new") ? `${line} ${choose(rules.mascot.duplicate)}` : line;
    drawSurface.append(el("div", "festival-mascot-line", el("span", "mascot-art"), el("p", "", "小序　" + response)));
    if (record.awards.length && !get().latest.celebrated) {
      store.transact((next) => {
        if (next.latest?.id !== record.id || next.latest.celebrated) return false;
        next.latest.celebrated = true;
        return true;
      }).then((first) => {
        if (first && drawDialog.open && activeDraw?.id === record.id) drawSurface.append(awardNotice(record.awards));
      }).catch(() => {});
    }
  }

  function renderCards(record) {
    const save = get();
    if (save.latest?.id !== record.id) { drawDialog.close(); return; }
    const revealed = save.latest.revealed;
    const complete = revealed.every(Boolean);
    const hand = el("div", "festival-hand" + (record.results.length === 1 ? " is-single" : ""),
      ...revealed.map((open, index) => drawTile(record, index, open)));
    hand.style.setProperty("--flip", artwork.config.timing.flip + "ms");
    const status = el("p", "festival-result-status", drawStatus(revealed));
    status.dataset.complete=String(complete);
    status.setAttribute("role", "status");
    drawSurface.replaceChildren(status, hand, drawActions(record, complete));
    if (complete) appendDrawOutcome(record);
    drawDialog.scrollTop = lastDrawView?.id === record.id ? lastDrawView.scrollTop : 0;
  }

  function openDraw(record, animate = false) {
    if (!record) return;
    clearTimeout(openingTimer);
    activeDraw = record;
    if (!drawDialog.open) drawDialog.showModal();
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      renderCards(record);
      return;
    }
    const gift = artwork.gift(true, highest(record));
    const floatingEntry = engine.byId.get(record.results.find((result) => engine.byId.get(result.id).rarity === highest(record)).id);
    gift.append(el("div", "gift-rising-card", artwork.cardBack(floatingEntry)));
    const finish = () => {
      clearTimeout(openingTimer);
      if (drawDialog.open && activeDraw?.id === record.id) {
        renderCards(record);
        drawSurface.querySelector(".festival-flip")?.focus({ preventScroll: true });
      }
    };
    drawSurface.replaceChildren(gift, el("p", "festival-result-status", "星光正在打開禮盒…"), button("跳過開盒動畫", finish));
    drawDialog.scrollTop = 0;
    openingTimer = setTimeout(finish, artwork.config.timing.opening);
  }

  function rememberDrawView() {
    if (activeDraw && drawSurface.querySelector(".festival-hand")) {
      lastDrawView = { id: activeDraw.id, scrollTop: drawDialog.scrollTop };
    }
  }

  drawDialog.addEventListener("cancel", rememberDrawView);
  drawDialog.querySelector("form").addEventListener("submit", rememberDrawView);
  drawDialog.addEventListener("close", () => {
    if (drawDialog.open) return;
    clearTimeout(openingTimer);
    if (spotlightDialog.open) spotlightDialog.close();
    activeDraw = null;
  });

  function render() {
    if (!panel || !sectionNames[venue]) return;
    const save = get();
    panel.replaceChildren();
    if (!save) { panel.append(el("p", "festival-notice", store.problem || "正在準備遊園存檔…")); return; }
    ({ gacha:renderGacha, exchange:renderExchange, bag:renderBag })[venue](save);
  }

  function mount(next, target) {
    venue = next;
    panel = target;
    render();
    return Boolean(sectionNames[venue]);
  }

  function refreshDay() {
    const today = taipeiDay();
    if (today !== currentDay) {
      currentDay = today;
      if (venue === "gacha") render();
    }
  }
  let currentDay = taipeiDay();
  setInterval(refreshDay, 15000);
  window.addEventListener("focus", refreshDay);
  store.subscribe(render);

  function download(raw, name) {
    if (!raw) { message("沒有可匯出的存檔", "首次進入樂園後會建立存檔。"); return; }
    const url = URL.createObjectURL(new Blob([raw], { type:"application/json" }));
    const anchor = el("a");
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function saveTools() {
    const save = get();
    const info = el("p", "", save ? `存檔 v${save.version} · 台灣時間 ${stamp.format(new Date(save.updatedAt))}` : store.problem || "尚未建立存檔");
    const input = el("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.setAttribute("aria-label", "選擇要匯入的 JSON 存檔");
    input.addEventListener("change", async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        const imported = engine.validate(JSON.parse(await file.text()));
        const expectedRaw = store.raw();
        confirm("確認匯入並覆蓋",
          `將以「${imported.nickname}」的存檔 v${imported.version}（${stamp.format(new Date(imported.updatedAt))}）取代目前進度。會先備份現有存檔。`,
          "確認覆蓋", async () => {
            await store.replace(imported, expectedRaw);
            message("匯入完成", "已載入選取的存檔。");
          });
      } catch (error) { message("無法匯入存檔", error.message); }
    });
    const reset = button("重置進度", () => confirm("重置遊園進度", "將開始新的收藏進度，暱稱與音效偏好會保留。舊進度可匯出備份。",
      "繼續確認", async () => {
        const expectedRaw = store.raw();
        confirm("最後確認", "已確認要重置目前的貨幣、抽卡、收藏與成就？",
          "確認重置", async () => {
            await store.replace(null, expectedRaw);
            closeStory();
            window.location.hash = "entrance";
          });
      }));
    return el("section", "festival-save-tools", el("h3", "", "遊園存檔"), info,
      el("div", "festival-links", button("匯出 JSON", () => perform(() => download(store.exportRaw(), "lemon-park-v2.0.0-save.json"))),
        button("匯出上一份備份", () => perform(() => download(store.backup(), "lemon-park-save-backup.json"))), reset),
      el("label", "", "匯入 JSON", input),
      el("p", "", "存檔保存在這個瀏覽器。若改用 GitHub Pages 或其他裝置，可用匯出和匯入搬遷。"));
  }

  return { engine, store, rules, artwork, characters, publicName, mount, saveTools, cottage, patisserie, fruitMerge, giftSort, handbook, wardrobe, map, giftImage:config.gift.closed.path };
}
