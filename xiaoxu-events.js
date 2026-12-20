const priority = {finale: 100, starlight: 80, secret_letter: 75, gacha_ssr: 65,
  first_visit: 55, return_visit: 55, night_visit: 45, gacha_duplicate: 40, inactive: 10};

export function companionEvent(id, key = id) {
  return {id, key, priority: priority[id] ?? 35};
}

export function visitEvents(firstVisit, now) {
  const events = [companionEvent(firstVisit ? "first_visit" : "return_visit")];
  if (now.getHours() >= 18 || now.getHours() < 6) events.push(companionEvent("night_visit"));
  return events;
}

export function isChristmas(now) {
  return now.getMonth() === 11 && now.getDate() === 25;
}

function added(before = [], after = []) {
  const known = new Set(before);
  return after.filter(id => !known.has(id));
}

export function committedEvents(before, after, byId, source) {
  if (!before || !after || before.playerId !== after.playerId ||
      !["game", "story"].includes(source)) return [];
  const result = [];
  const notify = (id, key) => result.push(companionEvent(id, key));
  if (source === "game") {
    const oldRuns = new Set(before.history.map(row => row.id));
    for (const row of after.history) {
      if (row.kind !== "minigame" || oldRuns.has(row.id)) continue;
      if (row.game === "patisserie") notify("dessert_done", row.id);
      if (row.game === "fruit_merge") notify("fruit_game_done", row.id);
      if (row.game === "gift_sort" && ["won", "lost"].includes(row.outcome)) notify("gift_game_done", row.id);
    }
    const oldWorks = new Set(before.patisserie?.journal.map(work => work.id));
    for (const work of after.patisserie?.journal ?? []) {
      if (work.mode === "free" && !oldWorks.has(work.id)) notify("dessert_done", work.id);
    }
    if (JSON.stringify(before.cottage?.items) !== JSON.stringify(after.cottage?.items)) {
      notify("cottage_saved", after.revision);
    }
    const latest = after.latest;
    if (latest?.id === before.latest?.id && latest?.revealed.every(Boolean) &&
        before.latest.revealed.some(open => !open)) {
      const draw = after.history.findLast(row => row.kind === "draw" && row.id === latest.id);
      if (draw?.results.some(card => byId.get(card.id)?.rarity === "SSR")) notify("gacha_ssr", latest.id);
      if (draw?.results.some(card => card.kind !== "new")) notify("gacha_duplicate", latest.id);
    }
    const oldDaily = before.handbook?.daily;
    const daily = after.handbook?.daily;
    if (daily) {
      const previous = oldDaily?.day === daily.day ? Object.keys(oldDaily.completed) : [];
      for (const id of added(previous, Object.keys(daily.completed))) notify("daily_done", daily.day + "/" + id);
    }
  }
  const oldStory = before.storyV1;
  const story = after.storyV1;
  for (const id of added(oldStory?.collectedStarlightIds, story?.collectedStarlightIds)) {
    notify("starlight", id);
  }
  for (const id of added(oldStory?.secretPostOffice?.unlockedLetterIds, story?.secretPostOffice?.unlockedLetterIds)) {
    notify("secret_letter", id);
  }
  if (source === "story" && added(oldStory?.playedStoryIds, story?.playedStoryIds).includes("chapter.05")) {
    notify("finale", "chapter.05");
  }
  return result;
}
