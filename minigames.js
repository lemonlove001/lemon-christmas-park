import {art, button, el, link} from "./festival-art.js";
import {taipeiDay} from "./festival-core.js";

const greetings = [
  "歡迎來到聖誕遊戲嘉年華！今天想挑戰什麼遊戲呢？",
  "玩累了也可以去甜點店，做一個漂亮的蛋糕唷！",
];
const fullRewardGreeting = "今天的檸檬幣獎勵都領完啦！不過遊戲還是可以繼續玩喔！";

function gameCard(game, hasRoute) {
  const isOpen = game.status === "open" && game.route && hasRoute(game.route);
  const title = el("h3", "", game.name);
  title.id = "minigame-" + game.id;
  const cover = art(game.cover, "carnival-card-image", game.coverAlt);
  cover.loading = "lazy";
  const action = isOpen ? link("開始遊玩", game.route, true)
    : el("button", "story-button carnival-coming-soon", "即將開放");
  if (isOpen) action.setAttribute("aria-label", "開始遊玩 " + game.name);
  else {
    action.type = "button";
    action.disabled = true;
    action.setAttribute("aria-label", game.name + " 即將開放");
  }
  const card = el("article", "carnival-card",
    cover,
    el("div", "carnival-card-copy",
      el("div", "carnival-card-caption", title, el("p", "", game.description),
        el("div", "carnival-card-meta", el("span", "", game.category),
          isOpen ? el("span", "carnival-open", "正式開放") : null)),
      el("div", "carnival-card-action", action)));
  card.dataset.game = game.id;
  card.setAttribute("aria-labelledby", title.id);
  return card;
}

export async function createMinigameLobby(festival, {hasRoute, showStory, closeStory, playChime}) {
  const response = await fetch("./data/minigames.json");
  if (!response.ok) throw new Error("小遊戲清單暫時無法載入。");
  const games = (await response.json()).sort((a, b) => a.order - b.order);
  const {store, artwork, patisserie: sharedRewards} = festival;
  const cap = sharedRewards.rewards.daily_shared_cap;
  let panel = null, rewardValue, rewardMeter, timer, greetingIndex = 0;
  const current = () => store.current ? sharedRewards.creditStatus(store.current, taipeiDay()) : null;

  function refreshReward() {
    if (!panel) return;
    const earned = current()?.coins;
    rewardValue.replaceChildren(artwork.currency("coins", earned ?? "—", false), el("span", "", "／" + cap));
    if (earned === undefined) {
      rewardMeter.removeAttribute("value");
      rewardMeter.removeAttribute("aria-valuetext");
    } else {
      rewardMeter.value = earned;
      rewardMeter.setAttribute("aria-valuetext", `${earned}／${cap} 枚檸檬幣`);
    }
  }

  function speak() {
    playChime();
    const line = current()?.left === 0 ? fullRewardGreeting : greetings[greetingIndex++ % greetings.length];
    showStory("小序｜聖誕遊戲嘉年華", line, [["知道了", closeStory, true]]);
  }

  function refreshClock() {
    refreshReward();
    timer = setTimeout(refreshClock, 30_000 - Date.now() % 30_000);
  }

  function mount(target, background) {
    clearTimeout(timer);
    panel = target;
    if (!panel) return;
    const panorama = art(background, "carnival-panorama", "冬日聖誕嘉年華全景，中央廣場兩側有旋轉木馬、摩天輪與暖燈攤位");
    panorama.fetchPriority = "high";
    const rewardTitle = el("h3", "", "今日遊戲獎勵");
    rewardTitle.id = "carnival-reward-title";
    rewardValue = el("span", "carnival-reward-value");
    rewardMeter = el("progress", "carnival-reward-meter");
    rewardMeter.max = cap;
    rewardMeter.setAttribute("aria-labelledby", rewardTitle.id);
    const mascot = button("和小序說話", speak);
    mascot.classList.add("carnival-mascot");
    const icon = el("span", "mascot-art");
    icon.setAttribute("aria-hidden", "true");
    mascot.prepend(icon);
    const rewards = el("section", "carnival-reward",
      el("div", "carnival-reward-summary",
        el("div", "carnival-reward-label", rewardTitle, rewardValue), rewardMeter), mascot);
    rewards.setAttribute("aria-labelledby", rewardTitle.id);
    const grid = el("div", "carnival-games", ...games.map(game => gameCard(game, hasRoute)));
    panel.replaceChildren(panorama, rewards, grid);
    refreshClock();
  }

  store.subscribe(refreshReward);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshReward(); });
  return {mount};
}
