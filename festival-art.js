export function el(tag, className = "", ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

export function button(label, action, primary = false) {
  const node = el("button", "story-button" + (primary ? " is-primary" : ""), label);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

export function link(label, hash, primary = false) {
  const node = el("a", "story-button" + (primary ? " is-primary" : ""), label);
  node.href = "#" + hash;
  return node;
}

export function art(path, className = "", alt = "") {
  const img = el("img", className);
  img.src = "./" + path;
  img.alt = alt;
  img.decoding = "async";
  return img;
}

export function collectionTile({ visual, title, metadata, subtitle, actions, className = "", defer = true }) {
  const media = el("div", "collection-card-media", visual);
  if (defer) for (const image of media.querySelectorAll("img")) image.loading = "lazy";
  return el("article", ("collection-card " + className).trim(), media,
    el("div", "collection-card-info", el("h3", "collection-card-name", title),
      el("div", "collection-card-meta", ...metadata),
      subtitle ? el("p", "collection-card-subtitle", subtitle) : null),
    el("div", "collection-card-actions", ...actions));
}

export function rarityBadge(rank) {
  const node = el("span", "rarity", rank);
  node.dataset.rank = rank;
  return node;
}

export function makeArt(config) {
  function currency(key, value, fullName = true) {
    const { path, name } = config.currency[key];
    const container = el("span", "festival-currency", art(path), el("span", "", String(value) + (fullName ? " " + name : "")));
    if (!fullName) container.setAttribute("aria-label", `${name} ${value}`);
    return container;
  }

  function cardBack(entry) {
    const map = config.cardBacks[entry.type];
    const path = typeof map === "string" ? map : map[entry.rarity];
    const container = el("span", "festival-back", art(path));
    container.style.setProperty("--rank", config.palette[entry.rarity]);
    if (entry.type !== "card") container.append(el("span", "festival-back-rank", entry.rarity));
    return container;
  }

  function lockedVisual(entry) {
    return entry.type === "card" ? cardBack(entry) : art(entry.image, "festival-silhouette");
  }

  function gift(opening = false, rarity = "N") {
    const display = el("div", "festival-gift" + (opening ? " is-opening" : ""));
    display.dataset.rarity = rarity;
    display.style.setProperty("--rank", config.palette[rarity]);
    display.style.setProperty("--opening", `${config.timing.opening}ms`);
    display.setAttribute("aria-hidden", "true");
    for (const [name, layer] of Object.entries(config.gift)) {
      const image = art(layer.path, "gift-" + name);
      image.style.setProperty("--x", layer.x + "%");
      image.style.setProperty("--y", layer.y + "%");
      image.style.setProperty("--size", layer.size + "%");
      display.append(image);
    }
    display.append(el("span", "gift-light"), el("span", "gift-sparks", { N:"❄　·　❄", R:"✧　✦　✧", SR:"✦　⋈　✧", SSR:"✧　✶　✦" }[rarity]));
    return display;
  }

  return { currency, cardBack, lockedVisual, gift, config };
}
