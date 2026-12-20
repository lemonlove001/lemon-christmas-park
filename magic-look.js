export const format = "lemon-park.magic-look";
const version = 1;
const bodies = ["female", "male"];
export const initialLook = () => ({body:"female", choices:{}, locks:[]});

export function createLookRules(catalog, rng = Math.random) {
  const byId = new Map(catalog.items.map(item => [item.id, item]));
  const available = catalog.items.filter(item => item.enabled && item.referenceStatus==="reference-ready");
  const categories = new Set(catalog.categories.map(category => category.id));
  const conflicts = (left, right) => [left,right].some((item,index) =>
    item.conflicts.includes(index ? left.id : right.id) || item.conflicts.includes(index ? left.category : right.category)
  );
  const options = (category, body) => available.filter(item => item.category===category &&
    (category==="body" || item.genderCompatibility.includes(body)));
  const candidates = (look, category) => options(category, look.body).filter(item =>
    Object.entries(look.choices).every(([slot,id]) => slot===category || !conflicts(item, byId.get(id))));
  const pick = values => values[Math.floor(rng()*values.length)];

  function changeBody(look, body) {
    if (look.locks.includes("body") && look.body!==body) throw new Error("請先解除本體鎖定。");
    const choices = {...look.choices};
    for (const [slot,id] of Object.entries(choices)) {
      if (byId.get(id).genderCompatibility.includes(body)) continue;
      if (look.locks.includes(slot)) throw new Error("「"+byId.get(id).name+"」已鎖定，請先解鎖再切換本體。");
      delete choices[slot];
    }
    return {...look,body,choices};
  }

  function choose(look, category, id) {
    if (category==="body") return changeBody(look, id==="body-male"?"male":"female");
    if (look.locks.includes(category)) throw new Error("請先解鎖此分類。");
    const choices = {...look.choices};
    if (!id) {
      delete choices[category];
      return {...look,choices};
    }
    const item = options(category,look.body).find(item => item.id===id);
    if (!item) throw new Error("此素材與目前本體不相容。");
    for (const [slot,selected] of Object.entries(choices)) {
      if (slot===category || !conflicts(item,byId.get(selected))) continue;
      if (look.locks.includes(slot)) throw new Error("與已鎖定的「"+byId.get(selected).name+"」衝突。");
      delete choices[slot];
    }
    choices[category]=id;
    return {...look,choices};
  }

  function toggleLock(look, category) {
    if (look.locks.includes(category)) return {...look,locks:look.locks.filter(slot => slot!==category)};
    if (category!=="body" && !look.choices[category]) throw new Error("請先選擇此分類的素材。");
    return {...look,locks:[...look.locks,category]};
  }

  function randomOne(look, category) {
    if (look.locks.includes(category)) return look;
    if (category==="body") {
      const next = bodies.filter(gender => gender!==look.body && Object.values(look.choices).every(id =>
        byId.get(id).genderCompatibility.includes(gender)));
      return next.length ? changeBody(look,pick(next)) : look;
    }
    const different = candidates(look,category).filter(item => item.id!==look.choices[category]);
    return different.length ? choose(look,category,pick(different).id) : look;
  }

  function randomAll(look) {
    const choices = Object.fromEntries(Object.entries(look.choices).filter(([slot]) => look.locks.includes(slot)));
    const legalBodies = bodies.filter(body => Object.values(choices).every(id => byId.get(id).genderCompatibility.includes(body)));
    let next = {...look,choices,body:look.locks.includes("body")?look.body:pick(legalBodies)};
    const separates = ["top","bottom"];
    const hasSeparates = separates.some(slot => choices[slot]);
    const canDress = !hasSeparates && candidates(next,"dress").length>0;
    const garment = choices.dress || (canDress && rng()<.5) ? ["dress"] : separates;
    for (const category of [...garment,...catalog.categories.map(entry => entry.id).filter(id =>
      !["body","dress",...separates].includes(id))]) {
      if (look.locks.includes(category)) continue;
      const pool = candidates(next,category);
      if (pool.length) next = choose(next,category,pick(pool).id);
    }
    return next;
  }

  function applyTheme(look, theme) {
    let next = changeBody({...look,choices:Object.fromEntries(Object.entries(look.choices)
      .filter(([slot]) => look.locks.includes(slot)))},theme.body);
    let omitted = 0;
    for (const id of theme.materials) {
      const item = byId.get(id);
      if (next.choices[item.category]===id) continue;
      if (next.locks.includes(item.category) || !candidates(next,item.category).some(entry => entry.id===id)) {
        omitted++;
      } else {
        next = choose(next,item.category,id);
      }
    }
    return {look:next,omitted};
  }

  function encode(look) {
    return {format,version,body:look.body,choices:{...look.choices},locks:[...look.locks]};
  }

  function decode(data) {
    if (data?.format!==format || data.version!==version || !bodies.includes(data.body) ||
      !data.choices || typeof data.choices!=="object" || Array.isArray(data.choices) || !Array.isArray(data.locks)) {
      throw new Error("請選擇本工坊匯出的造型 JSON。");
    }
    const picked = [];
    for (const [slot,id] of Object.entries(data.choices)) {
      const item = options(slot,data.body).find(candidate => candidate.id===id);
      if (slot==="body" || !item || picked.some(previous => conflicts(previous,item))) {
        throw new Error("造型 JSON 包含未知或不相容的素材。");
      }
      picked.push(item);
    }
    if (new Set(data.locks).size!==data.locks.length || data.locks.some(slot =>
      !categories.has(slot) || (slot!=="body" && !Object.hasOwn(data.choices,slot)))) {
      throw new Error("造型 JSON 的鎖定項目無效。");
    }
    return {body:data.body,choices:{...data.choices},locks:[...data.locks]};
  }

  function selected(look) {
    return catalog.categories.map(category => ({
      category, item:byId.get(category.id==="body"?"body-"+look.body:look.choices[category.id])
    })).filter(entry => entry.item);
  }
  return {byId,options,choose,toggleLock,randomOne,randomAll,applyTheme,encode,decode,selected};
}

export function createLookHistory(initial, onChange) {
  const states = [initial];
  let index = 0;
  const update = () => onChange(states[index]);
  return {
    get current(){return states[index];},
    get canUndo(){return index>0;},
    get canRedo(){return index+1<states.length;},
    commit(next){
      if (JSON.stringify(next)===JSON.stringify(states[index])) return false;
      states.splice(index+1,states.length,next);
      if (states.length>51) states.shift();
      index=states.length-1;
      update();
      return true;
    },
    undo(){if(index>0){index--;update();}},
    redo(){if(index+1<states.length){index++;update();}}
  };
}
