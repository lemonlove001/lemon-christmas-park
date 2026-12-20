export const composer = "PeriTune（むつき醒 / Sei Mutsuki）";
export const composerUrl = "https://peritune.com/";
export const licenseUrl = "https://creativecommons.org/licenses/by/4.0/";

function track(id, area, title, filename, source, loop = null) {
  return {
    id, area, title, url: new URL("./assets/audio/" + filename, import.meta.url),
    source: new URL("blog/" + source + "/", composerUrl).href,
    loop,
  };
}

// Times in seconds. Only near-silent padding is bypassed on the four standard MP3s.
export const tracks = {
  title: track("title", "樂園首頁", "Snowy_Day3", "bgm_01_title.mp3", "2018/12/12/snowy_day3", { head: .29, tail: 1.08, blend: .12 }),
  plaza: track("plaza", "中央廣場", "Powder_Snow", "bgm_02_plaza.mp3", "2021/12/24/powder_snow", { head: .095, tail: .57, blend: .10 }),
  gacha: track("gacha", "抽卡屋", "Nocturnal_Bloom", "bgm_03_gacha.mp3", "2024/04/25/nocturnal_bloom"),
  cottage: track("cottage", "聖誕小屋", "Pale_Warmth", "bgm_04_cottage.mp3", "2024/12/05/pale_warmth", { head: .49, tail: 1.25, blend: .11 }),
  bakery: track("bakery", "聖誕甜點店", "Cafe_Seaside", "bgm_05_bakery.mp3", "2023/07/31/cafe_seaside"),
  merge: track("merge", "水果合成遊戲", "Positive3", "bgm_06_merge.mp3", "2015/10/28/positive3", { head: .245, tail: .75, blend: .11 }),
  sorting: track("sorting", "小序的禮物整理術", "Petite_Walk", "bgm_07_sorting.mp3", "2024/12/30/petite_walk"),
  dressup: track("dressup", "聖誕換裝小舖", "Catnap", "bgm_08_dressup.mp3", "2023/11/10/catnap"),
};

const mappedRoutes = new Map([
  ["entrance", "title"], ["gacha", "gacha"], ["cottage", "cottage"], ["cottage-room", "cottage"],
  ["patisserie", "bakery"], ["fruit-merge", "merge"], ["gift-sort", "sorting"], ["wardrobe", "dressup"],
]);

export function trackForRoute(route) {
  if (route.startsWith("patisserie-")) return tracks.bakery;
  return tracks[mappedRoutes.get(route) || "plaza"];
}

