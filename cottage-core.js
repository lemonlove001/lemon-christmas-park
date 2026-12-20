const EPSILON = 1e-7;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const edges = (vertices) => vertices.map((point, i) => [point, vertices[(i + 1) % vertices.length]]);
const inside = (vertices, p) => vertices.length >= 3 && edges(vertices).every(([a, b]) => cross(a, b, p) >= -EPSILON);
const point = (value) => Array.isArray(value) && value.length === 2 && value.every((n) => Number.isFinite(n) && n >= 0 && n <= 1);
const validDate = (value) => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const valid = (condition, field) => {
  if (!condition) throw new Error(`小屋存檔無效：${field}`);
};
const midpoint = (polygon) => [0, 1].map((axis) => polygon.reduce((sum, p) => sum + p[axis], 0) / polygon.length);

function clip(polygon, signed) {
  return edges(polygon).flatMap(([a, b]) => {
    const da = signed(a);
    const db = signed(b);
    const result = da >= -EPSILON ? [a] : [];
    if ((da >= -EPSILON) !== (db >= -EPSILON)) {
      const t = da / (da - db);
      result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    return result;
  });
}

function nearest(polygon, target) {
  if (!polygon.length) return null;
  if (inside(polygon, target)) return target;
  let best;
  for (const [a, b] of edges(polygon)) {
    const x = b[0] - a[0], y = b[1] - a[1];
    const weight = clamp(((target[0] - a[0]) * x + (target[1] - a[1]) * y) / (x * x + y * y || 1), 0, 1);
    const candidate = [a[0] + x * weight, a[1] + y * weight];
    if (!best || distance(target, candidate) < distance(target, best)) best = candidate;
  }
  return best;
}

export function emptyCottage(at = new Date()) {
  return { version:1, name:null, items:[], placed:{}, tutorial:false, started:false, updatedAt:at.toISOString() };
}

export function createCottage(layout, catalog) {
  const definitions = new Map();
  for (const entry of catalog) {
    const source = entry.type === "card" ? layout.frame : layout.entries[entry.id];
    if (!source) continue;
    const def = { ...layout.defaults, ...source, entry, frame:entry.type === "card", surfaces:source.surfaces ?? [] };
    if (def.bounds) {
      const [left, top, right, bottom] = def.bounds;
      const [w, h] = def.imageSize;
      def.crop = [left / w, top / h, (right - left) / w, (bottom - top) / h];
      def.aspect = (right - left) / (bottom - top);
    }
    definitions.set(entry.id, def);
  }
  const roomAspect = layout.room.width / layout.room.height;
  const defOf = (item) => definitions.get(item.collectionId);

  function size(def, scale) {
    const width = def.width * scale;
    return [width, width * roomAspect / def.aspect];
  }

  function extents(def, scale, flipped) {
    const [width, height] = size(def, scale);
    const ax = flipped ? 1 - def.anchor[0] : def.anchor[0];
    return { width, height, left:width * ax, top:height * def.anchor[1] };
  }

  function rootRegion(zone, def, scale, flipped) {
    const { width, height, left, top } = extents(def, scale, flipped);
    let polygon = layout.regions[zone];
    const corners = [[-left,-top],[width-left,-top],[width-left,height-top],[-left,height-top]];
    if (zone === "wall") {
      for (const [a, b] of edges(layout.regions.wall)) {
        const inset = Math.min(...corners.map((p) => cross(a, b, [a[0]+p[0], a[1]+p[1]])));
        polygon = clip(polygon, (p) => cross(a, b, p) + inset);
      }
      return polygon;
    }
    // The footprint is the contact anchor, with the visible silhouette kept within the image.
    for (const limit of [p=>p[0]-left-.003, p=>1-.003-(width-left)-p[0], p=>p[1]-top-.003, p=>1-.003-(height-top)-p[1]]) {
      polygon = clip(polygon, limit);
    }
    return polygon;
  }

  function rootBox(item) {
    const { width, height, left, top } = extents(defOf(item), item.scale, item.flipped);
    return { x:item.x-left, y:item.y-top, width, height, anchor:[item.x,item.y], flipped:item.flipped };
  }

  function localToRoom(parent, local) {
    const box = rootBox(parent);
    return [box.x + (parent.flipped ? 1-local[0] : local[0]) * box.width, box.y + local[1] * box.height];
  }

  function roomToLocal(parent, global) {
    const box = rootBox(parent);
    const x = (global[0]-box.x) / box.width;
    return [parent.flipped ? 1-x : x, (global[1]-box.y) / box.height];
  }

  function geometry(room, item) {
    if (!item.parentId) return rootBox(item);
    const parent = room.items.find((entry) => entry.id === item.parentId);
    const surface = defOf(parent).surfaces.find((entry) => entry.id === item.surfaceId);
    const def = defOf(item);
    const [x, y] = localToRoom(parent, item.local);
    const flipped = item.flipped !== Boolean(def.mirrorWithParent && parent.flipped);
    const { width,height,left,top } = extents(def, item.scale * parent.scale * surface.scale, flipped);
    return { x:x-left, y:y-top, width, height, anchor:[x,y], flipped };
  }

  function validSurfaces(room, def) {
    if (!def.zones.includes("surface")) return [];
    return room.items.filter((item) => !item.parentId).flatMap((parent) => defOf(parent).surfaces
      .filter((surface) => surface.accepts.includes(def.tag))
      .map((surface) => ({ parent, surface })));
  }

  function placed(items) {
    const result = {};
    for (const item of items) if (!item.cardId) result[item.collectionId] = (result[item.collectionId] ?? 0) + 1;
    return result;
  }

  function recount(room, at = new Date()) {
    room.placed = placed(room.items);
    room.updatedAt = at.toISOString();
    return room;
  }

  function totals(save, id) {
    const owned = save.acquired.includes(id);
    const total = owned ? save.inventory[id] ?? 0 : 0;
    const frame = definitions.get(id)?.frame;
    const used = frame
      ? save.cottage.items.filter((item) => item.cardId === id).length : save.cottage.placed[id] ?? 0;
    const limit = frame ? Math.min(1,total) : total;
    return { total, used, remaining:Math.max(0,limit-used) };
  }

  function choosePlacement(room, item, target) {
    const def = defOf(item);
    const surfaces = validSurfaces(room, def);
    if (target) {
      const candidates = [];
      for (const {parent,surface} of surfaces) {
        const local = nearest(surface.polygon, roomToLocal(parent, target));
        const delta = distance(localToRoom(parent, local), target);
        if (delta <= .044) candidates.push({ delta, parentId:parent.id, surfaceId:surface.id, local, x:null, y:null, zone:"surface" });
      }
      if (candidates.length) return candidates.sort((a,b)=>a.delta-b.delta)[0];
    }
    const zone = def.zones.find((region) => region !== "surface");
    if (!zone) {
      if (target || !surfaces.length) throw new Error("請先擺放圓桌或展示櫃，再把收藏放到可承載的位置。");
      surfaces.sort((a,b) => occupancy(a) - occupancy(b));
      const link = surfaces[0];
      const center = midpoint(link.surface.polygon);
      function occupancy({parent,surface}) {
        return room.items.filter((entry)=>entry.id!==item.id && entry.parentId===parent.id && entry.surfaceId===surface.id).length;
      }
      const variation = [0,-.14,.14,-.22,.22][occupancy(link)%5];
      const local = nearest(link.surface.polygon, [center[0]+variation,center[1]]);
      return { parentId:link.parent.id, surfaceId:link.surface.id, local, x:null, y:null, zone:"surface" };
    }
    const position = target ?? def.start;
    const actual = nearest(rootRegion(zone, def, item.scale, item.flipped), position);
    if (!actual || (target && distance(target, actual) > .065)) {
      throw new Error(zone === "wall" ? "請在牆面範圍放置這件收藏。" : "請在木地板範圍放置這件收藏。");
    }
    return { x:actual[0],y:actual[1], parentId:null,surfaceId:null,local:null,zone };
  }

  function add(save, id, target, instanceId = crypto.randomUUID()) {
    const room = save.cottage;
    const def = definitions.get(id);
    if (!def || totals(save, id).remaining < 1) throw new Error("這件物品沒有可擺放的份數。");
    const used = totals(save, id).used;
    const stagger = [0,.075,-.075,.14,-.14][used%5];
    const desired = target ?? (used && def.start ? [def.start[0]+stagger, def.start[1]] : undefined);
    const item = { id:instanceId, collectionId:id, cardId:def.frame ? id : null, scale:1,flipped:false,order:0 };
    Object.assign(item, choosePlacement(room, item, desired));
    room.items.push(item);
    room.started = true;
    recount(room);
    return item;
  }

  function move(room, item, target) {
    Object.assign(item, choosePlacement(room,item,target));
  }

  function adjust(room, item, { scale = item.scale, flipped = item.flipped }) {
    const def = defOf(item);
    item.scale = clamp(scale, ...def.scale);
    item.flipped = def.flip && flipped;
    if (item.parentId) return;
    const here = nearest(rootRegion(item.zone,def,item.scale,item.flipped), [item.x,item.y]);
    if (!here) throw new Error("此區域沒有足夠空間放大。");
    [item.x,item.y] = here;
  }

  const score = (item) => (item.local?.[1] ?? item.y) + item.order;
  const byScore = (a, b) => score(a) - score(b);
  function ordered(room) {
    return room.items.filter((item) => !item.parentId)
      .sort((a,b) => defOf(a).band - defOf(b).band || byScore(a,b))
      .flatMap((root) => [root, ...room.items.filter((item) => item.parentId === root.id).sort(byScore)]);
  }

  function layer(room, item, direction) {
    const peers = room.items.filter((entry) => entry.parentId === item.parentId &&
      (item.parentId ? entry.surfaceId === item.surfaceId : defOf(entry).band === defOf(item).band)).sort(byScore);
    const i = peers.indexOf(item);
    const next = i + direction;
    if (next < 0 || next >= peers.length) return false;
    [peers[i],peers[next]] = [peers[next],peers[i]];
    peers.forEach((peer,index) => { peer.order = (0.25 + 0.5 * index / peers.length) - (peer.local?.[1] ?? peer.y); });
    return true;
  }

  function remove(room, id) {
    room.items = room.items.filter((item) => item.id !== id && item.parentId !== id);
    recount(room);
  }

  function validate(save) {
    const room = save.cottage;
    valid(object(room) && room.version === layout.version && Array.isArray(room.items) && object(room.placed), "格式或版本");
    valid(room.name === null || (typeof room.name === "string" && room.name.trim() === room.name && room.name.length >= 1 && room.name.length <= 30), "小屋名稱");
    valid(typeof room.tutorial === "boolean" && typeof room.started === "boolean" && validDate(room.updatedAt), "小屋設定");
    const ids = new Map();
    const requested = new Map();
    for (const item of room.items) {
      valid(object(item) && typeof item.id === "string" && /^[\w-]{8,80}$/.test(item.id) && !ids.has(item.id), "物件實例 ID");
      const def = defOf(item);
      valid(def && save.acquired.includes(item.collectionId), "未取得或無法擺放");
      const count = (requested.get(item.collectionId) ?? 0) + 1;
      requested.set(item.collectionId,count);
      valid(count <= save.inventory[item.collectionId] && (!def.frame || count === 1), "已擺放超過持有");
      valid(item.cardId === (def.frame ? item.collectionId : null), "角色相框");
      valid(Number.isFinite(item.scale) && item.scale >= def.scale[0] && item.scale <= def.scale[1] &&
        typeof item.flipped === "boolean" && (!item.flipped || def.flip) && Number.isFinite(item.order) && Math.abs(item.order) <= 1, "縮放、翻轉或圖層");
      valid(def.zones.includes(item.zone), "物件區域");
      ids.set(item.id,item);
    }
    for (const item of room.items) {
      const def = defOf(item);
      if (item.zone === "surface") {
        const parent = ids.get(item.parentId);
        valid(parent && parent !== item && parent.parentId === null && parent.zone === "floor", "父家具");
        const surface = defOf(parent).surfaces.find((entry) => entry.id === item.surfaceId);
        valid(surface?.accepts.includes(def.tag) && point(item.local) && inside(surface.polygon,item.local) &&
          item.x === null && item.y === null, "展示區或局部座標");
      } else {
        valid(item.parentId === null && item.local === null && item.surfaceId === null && point([item.x,item.y]) &&
          inside(rootRegion(item.zone,def,item.scale,item.flipped),[item.x,item.y]), "牆面或地板座標");
      }
      const box = geometry(room,item);
      valid(box.x >= -EPSILON && box.y >= -EPSILON && box.x+box.width <= 1+EPSILON && box.y+box.height <= 1+EPSILON, "超出房間");
    }
    const expected = placed(room.items);
    valid(Object.keys(room.placed).length === Object.keys(expected).length &&
      Object.entries(expected).every(([id,qty]) => Object.hasOwn(room.placed,id) && room.placed[id] === qty), "小屋與背包數量");
    return room;
  }

  return { layout, definitions, add, move, adjust, layer, remove, recount, totals, geometry, ordered, validSurfaces, localToRoom, validate };
}
