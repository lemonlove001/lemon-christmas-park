const draftKey = "lemon-park.magic-workshop.draft.v1";
const store = "looks";
const dbName = "lemon-park.magic-workshop";

export function loadDraft(rules) {
  try {
    const data = localStorage.getItem(draftKey);
    if(!data)return null;
    const draft=JSON.parse(data);
    return {look:rules.decode(draft),fromRandom:draft.storyOrigin==="random"};
  } catch {
    return null;
  }
}

export function saveDraft(data) {
  try {
    localStorage.setItem(draftKey,JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

let pending;
function openCollection() {
  if (!pending) {
    pending = new Promise((resolve,reject) => {
      const request = indexedDB.open(dbName,1);
      request.onupgradeneeded = () => request.result.createObjectStore(store,{keyPath:"id"});
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {db.close();pending=undefined;};
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {pending=undefined;throw error;});
  }
  return pending;
}

async function access(mode, action) {
  const db = await openCollection();
  return new Promise((resolve,reject) => {
    const tx = db.transaction(store,mode);
    const result = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(result.result);
    tx.onerror = tx.onabort = () => reject(tx.error??result.error);
  });
}

export const listLooks = () => access("readonly",items => items.getAll());
export const putLook = record => access("readwrite",items => items.put(record));

export async function importPhoto(file) {
  if (!file || !file.size || file.size>20*1024*1024) throw new Error("請選擇 20 MB 以下的成品圖片。");
  const head = new Uint8Array(await file.slice(0,12).arrayBuffer());
  const isPNG = [137,80,78,71,13,10,26,10].every((byte,i) => head[i]===byte);
  const isJPEG = head[0]===255 && head[1]===216 && head[2]===255;
  const isWebP = String.fromCharCode(...head.slice(0,4))==="RIFF" &&
    String.fromCharCode(...head.slice(8,12))==="WEBP";
  if (!isPNG && !isJPEG && !isWebP) throw new Error("請選擇 PNG、JPEG 或 WebP 圖片。");
  const ext = isPNG?"png":isJPEG?"jpg":"webp";
  const photo = file.slice(0,file.size,"image/"+(isJPEG?"jpeg":ext));
  let image;
  try {
    image = await createImageBitmap(photo);
  } catch {
    throw new Error("這張成品圖片無法讀取。");
  }
  const tooLarge = image.width*image.height>40_000_000;
  image.close();
  if (tooLarge) throw new Error("請將成品圖片縮小至 4,000 萬像素以內。");
  return {photo,ext};
}
