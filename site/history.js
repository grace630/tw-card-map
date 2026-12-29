// 搜尋紀錄只存在使用者的瀏覽器，不會上傳
const KEY = 'searchHistory';
const MAX = 20;

const valid = (e) => e && typeof e.text === 'string' && typeof e.name === 'string'
  && Number.isFinite(e.lat) && Number.isFinite(e.lng) && Number.isFinite(e.at);

export function readHistory(storage) {
  try {
    const list = JSON.parse(storage().getItem(KEY));
    return Array.isArray(list) ? list.filter(valid).slice(0, MAX) : [];
  } catch { return []; } // 無痕模式或停用儲存時當作沒有紀錄
}

export function writeHistory(storage, list) {
  try {
    if (list.length) storage().setItem(KEY, JSON.stringify(list));
    else storage().removeItem(KEY);
  } catch { /* 無法儲存就略過 */ }
}

export const addEntry = (list, entry) => [entry, ...list.filter((e) => e.text !== entry.text)].slice(0, MAX);
export const removeEntry = (list, text) => list.filter((e) => e.text !== text);
