import { TYPES } from "./festival-core.js";
import { art, button, collectionTile, el, rarityBadge } from "./festival-art.js";
import { collectionNumber } from "./festival-ui.js";

const $ = (selector) => document.querySelector(selector);
const categoryLabels = { food:"甜點飲品", decorations:"節慶裝飾", gifts:"驚喜禮物", accessories:"穿戴配件", special:"角色珍藏" };
const filters = { type:"all", rarity:"all", character:"all", ownership:"all", query:"" };
let festival;
let activeDetail;
const characterFor = (id) => festival.characters.find((character) => character.id === id);

function searchable(entry, owned) {
  const character = characterFor(entry.characterId);
  const publicFields = [collectionNumber(entry), entry.rarity, TYPES[entry.type], entry.type === "card" ? character?.name : null];
  const details = owned ? [entry.name, entry.theme, entry.description, entry.dialogue, entry.usage, entry.displayName, character?.name, character?.personality] : [];
  return [...publicFields, ...details].filter(Boolean).join(" ").toLocaleLowerCase("zh-Hant");
}

function renderProgress(save) {
  const catalog = festival.engine.catalog;
  const score = (entries) => `${entries.filter((entry) => save?.acquired.includes(entry.id)).length}/${entries.length}`;
  const total = score(catalog);
  $("#archive-total-progress").textContent = total;
  $("#archive-progress").replaceChildren(
    el("strong", "", "全圖鑑 " + total),
    ...Object.entries(TYPES).map(([type, title]) => el("span", "", title + " " + score(catalog.filter((entry) => entry.type === type)))),
  );
  $("#archive-character-progress").replaceChildren(...festival.characters.map((c) => el("span", "", c.name + " " +
    score(catalog.filter((entry) => entry.type === "card" && entry.characterId === c.id)))));
}

function renderCollections() {
  const grid = $("#collection-grid");
  const save = festival.store.current;
  const entries = festival.engine.catalog.filter((entry) => {
    const owned = save?.acquired.includes(entry.id) ?? false;
    return (filters.type === "all" || entry.type === filters.type) &&
      (filters.rarity === "all" || entry.rarity === filters.rarity) &&
      (filters.character === "all" || entry.characterId === filters.character) &&
      (filters.ownership === "all" || filters.ownership === "owned" && owned ||
        filters.ownership === "locked" && !owned || filters.ownership === "new" && save?.newIds.includes(entry.id)) &&
      (!filters.query || searchable(entry, owned).includes(filters.query));
  });
  grid.replaceChildren();
  for (const entry of entries) {
    const owned = save?.acquired.includes(entry.id);
    const title = owned ? entry.name : festival.publicName(entry);
    const visual = owned ? art(entry.image) : festival.artwork.lockedVisual(entry);
    const subtitle = owned ? entry.theme || entry.displayName || categoryLabels[entry.category] : "尚未取得";
    const detail = button("查看詳情", () => openCollectionDetail(entry));
    detail.setAttribute("aria-label", owned ? `查看${entry.name}詳情` : `${collectionNumber(entry)} ${title} ${entry.rarity} 尚未取得，查看詳情`);
    const tile = collectionTile({
      visual, title, className: "collectible" + (owned ? "" : " is-locked"),
      metadata: [
        rarityBadge(entry.rarity),
        owned ? el("span", "", `持有 ×${save.inventory[entry.id]}`) : el("span", "", "🔒 尚未取得"),
        save?.newIds.includes(entry.id) ? el("span", "festival-new", "NEW") : null,
        el("small", "", collectionNumber(entry)),
      ],
      subtitle: owned ? (subtitle || TYPES[entry.type]) : null,
      actions: [detail],
    });
    tile.dataset.collectionId = entry.id;
    grid.append(tile);
  }
  grid.setAttribute("aria-busy", "false");
  $("#result-summary").textContent = `顯示 ${entries.length} / ${festival.engine.catalog.length} 件收藏`;
  $("#empty-state").hidden = entries.length !== 0;
  renderProgress(save);
}

function openImagePreview(entry, owned, title) {
  const preview = $("#collection-image-dialog");
  $("#collection-image-title").textContent = title;
  $("#collection-image-view").replaceChildren(owned ? art(entry.image, "", title) : festival.artwork.lockedVisual(entry));
  preview.showModal();
}

export function openCollectionDetail(entry) {
  const save = festival.store.current;
  const owned = save?.acquired.includes(entry.id);
  const dialog = $("#detail-dialog");
  const character = characterFor(entry.characterId);
  const visual = $("#dialog-visual");
  const title = owned ? entry.name : festival.publicName(entry);
  activeDetail = entry.id;
  const picture = owned ? art(entry.image, "", title) : festival.artwork.lockedVisual(entry);
  const zoom = el("button", "collection-detail-media collection-image-zoom", picture, el("span", "", "放大圖片"));
  zoom.type = "button";
  zoom.setAttribute("aria-label", `放大${title}圖片`);
  zoom.addEventListener("click", () => openImagePreview(entry, owned, title));
  visual.replaceChildren(zoom);
  $("#dialog-badges").replaceChildren(rarityBadge(entry.rarity), el("span", "collection-category", TYPES[entry.type]));
  $("#dialog-character").textContent = character && (owned || entry.type === "card")
    ? owned ? `${character.emoji} ${character.name}｜${character.personality}` : character.name
    : TYPES[entry.type];
  $("#dialog-title").textContent = title;
  $("#dialog-theme").textContent = owned ? entry.theme || entry.displayName || categoryLabels[entry.category] || TYPES[entry.type] : "🔒 尚未取得";
  $("#dialog-description").textContent = owned ? entry.description : "在星願抽卡廣場取得或指定兌換後，即可查看完整收藏。";
  const quote = $("#dialog-quote");
  quote.hidden = !(owned && entry.dialogue);
  quote.textContent = owned && entry.dialogue ? `「${entry.dialogue}」` : "";
  const rows = [["圖鑑編號", collectionNumber(entry)], ["稀有度", entry.rarity]];
  if (owned && entry.usage) rows.push(["用途", entry.usage]);
  if (owned && entry.placement) rows.push(["擺放類型", entry.placement]);
  if (owned && entry.composite) rows.push(["素材註記", "組合家具，不拆分放置"]);
  if (owned) rows.push(["持有", `×${save.inventory[entry.id]}`]);
  $("#dialog-meta").replaceChildren(...rows.flatMap(([label, value]) => [el("dt", "", label), el("dd", "", value)]));
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  if (owned && save.newIds.includes(entry.id)) {
    festival.store.transact((next) => {
      if (!next.newIds.includes(entry.id)) return false;
      next.newIds = next.newIds.filter((id) => id !== entry.id);
    }).catch(() => { $("#dialog-status").textContent = "NEW 標記未能儲存，請稍後再試。"; });
  }
}

export function initializeCollection(controller) {
  festival = controller;
  const group = $("#character-filters");
  for (const [id, title] of [["all", "全部成員"], ...festival.characters.map((c) => [c.id, `${c.emoji} ${c.name}`])]) {
    const tab = el("button", "", title);
    tab.type = "button";
    tab.dataset.character = id;
    group.append(tab);
  }
  function updateButtons(key) {
    for (const choice of document.querySelectorAll(`#${key}-filters button`)) {
      const active = choice.dataset[key] === filters[key];
      choice.classList.toggle("is-active", active);
      choice.setAttribute("aria-pressed", String(active));
    }
  }
  for (const key of ["type", "rarity", "character", "ownership"]) {
    $(`#${key}-filters`).addEventListener("click", (event) => {
      const choice = event.target.closest("button");
      if (!choice) return;
      filters[key] = choice.dataset[key];
      updateButtons(key);
      renderCollections();
    });
    updateButtons(key);
  }
  $("#search").addEventListener("input", (event) => {
    filters.query = event.currentTarget.value.trim().toLocaleLowerCase("zh-Hant");
    renderCollections();
  });
  $("#reset-filters").addEventListener("click", () => {
    for (const key of ["type", "rarity", "character", "ownership"]) {
      filters[key] = "all";
      updateButtons(key);
    }
    filters.query = $("#search").value = "";
    renderCollections();
  });
  $("#filters").addEventListener("submit", (event) => event.preventDefault());
  const dialog = $("#detail-dialog");
  const imageDialog = $("#collection-image-dialog");
  $("[data-close-dialog]").addEventListener("click", () => dialog.close());
  $("[data-close-image]").addEventListener("click", () => imageDialog.close());
  imageDialog.addEventListener("click", (event) => { if (event.target === imageDialog) imageDialog.close(); });
  imageDialog.addEventListener("close", () => {
    $("#collection-image-view").replaceChildren();
    if (dialog.open) $(".collection-image-zoom")?.focus({ preventScroll:true });
  });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => {
    $("#dialog-status").textContent = "";
    if (!$("#collection").hidden) {
      (document.querySelector(`[data-collection-id="${CSS.escape(activeDetail)}"] button`) ?? $("#collection-title")).focus({ preventScroll:true });
    }
  });
  let lastCollectionState = "";
  festival.store.subscribe((save) => {
    const next = JSON.stringify([save?.acquired, save?.newIds, save?.inventory]);
    if (next !== lastCollectionState) {
      lastCollectionState = next;
      renderCollections();
    }
  });
  renderCollections();
}
