// 雲端同步：登入後把設定、簿仔紙與單字作答紀錄存到 Firestore users/{uid}
// 每次同步都在 transaction 裡「讀雲端 → 與本機合併 → 寫回雲端與本機」，兩台裝置交錯使用也不會互相蓋掉
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup,
         signOut } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { getFirestore, doc, getDoc, runTransaction } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

const firebaseConfig = {
  apiKey: "AIzaSyBlySg2L_zefDMWYW-GVcVG_oTyL9htRws",
  authDomain: "tailo-practice-e007c.firebaseapp.com",
  projectId: "tailo-practice-e007c",
  storageBucket: "tailo-practice-e007c.firebasestorage.app",
  messagingSenderId: "460838380520",
  appId: "1:460838380520:web:90447843ee9bf24dd9fa5d"
};

const SETTINGS_KEY = 'lian-tailo:settings';
const MISTAKES_KEY = 'lian-tailo:mistakes';
const PROGRESS_KEY = 'lian-tailo:progress';
// 這台裝置的本機紀錄最後同步到哪個帳號；換帳號登入時用來判斷要不要問使用者保留哪一份
const OWNER_KEY = 'lian-tailo:sync-uid';
const PROGRESS_LOG_MAX = 8;
const TOMBSTONE_TTL = 180 * 24 * 60 * 60 * 1000;
const REFRESH_GAP = 15 * 1000;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const readLS = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const t = (key, vars) => (window.LianTailo && window.LianTailo.t ? window.LianTailo.t(key, vars) : key);

// 簿仔紙逐題合併：同一題保留較新的那份（答錯或之後答對都算更新）；
// deleted 記下刪除時間，刪除時間比題目新就把題目拿掉，刪除才能同步到別台
const mistakeStamp = (it) => Math.max(it.lastAt || 0, it.fixedAt || 0);

function mergeMistakes(a, b) {
  const deleted = {};
  for (const src of [a?.deleted, b?.deleted]) {
    for (const [key, at] of Object.entries(src || {})) {
      if (!(deleted[key] >= at)) deleted[key] = at;
    }
  }
  const items = {};
  for (const src of [a?.items, b?.items]) {
    for (const [key, it] of Object.entries(src || {})) {
      if (!items[key] || mistakeStamp(it) > mistakeStamp(items[key])) items[key] = it;
    }
  }
  for (const key of Object.keys(items)) {
    if ((deleted[key] || 0) >= mistakeStamp(items[key])) delete items[key];
    else delete deleted[key];
  }
  const cutoff = Date.now() - TOMBSTONE_TTL;
  for (const key of Object.keys(deleted)) if (deleted[key] < cutoff) delete deleted[key];
  return { version: 1, items, deleted };
}

// 單字作答紀錄逐詞合併：各單元的統計取作答時間較新的那份，最近作答清單取聯集
function mergeProgress(a, b) {
  const items = Object.assign({}, a?.items);
  for (const [key, w] of Object.entries(b?.items || {})) {
    const mine = items[key];
    if (!mine) { items[key] = w; continue; }
    const u = Object.assign({}, mine.u);
    for (const [unit, s] of Object.entries(w.u || {})) {
      if (!u[unit] || (s.at || 0) > (u[unit].at || 0)) u[unit] = s;
    }
    const seen = new Set();
    const log = (mine.log || []).concat(w.log || [])
      .sort((x, y) => x.t - y.t)
      .filter((e) => { const k = `${e.u}|${e.t}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(-PROGRESS_LOG_MAX);
    items[key] = { s: mine.s || w.s || '', h: mine.h || w.h || '', u, log };
  }
  return { version: 1, items };
}

// ---------- 本機與雲端資料的轉換 ----------

function readLocal() {
  return {
    settings: readLS(SETTINGS_KEY),
    settingsAt: readLS(SETTINGS_KEY + ':at') || 0,
    mistakes: readLS(MISTAKES_KEY) || { version: 1, items: {} },
    progress: readLS(PROGRESS_KEY) || { version: 1, items: {} },
  };
}

function fromCloud(data) {
  return {
    settings: data.settings && Object.keys(data.settings).length ? data.settings : null,
    settingsAt: data.settingsAt || 0,
    mistakes: data.mistakes || { version: 1, items: {} },
    progress: data.progress || { version: 1, items: {} },
  };
}

function mergeAll(local, cloud) {
  const useCloud = cloud.settings && cloud.settingsAt > local.settingsAt;
  return {
    settings: useCloud ? cloud.settings : local.settings,
    settingsAt: useCloud ? cloud.settingsAt : local.settingsAt,
    mistakes: mergeMistakes(local.mistakes, cloud.mistakes),
    progress: mergeProgress(local.progress, cloud.progress),
  };
}

function writeLocal(d) {
  if (d.settings) {
    writeLS(SETTINGS_KEY, d.settings);
    writeLS(SETTINGS_KEY + ':at', d.settingsAt);
  }
  writeLS(MISTAKES_KEY, d.mistakes);
  writeLS(PROGRESS_KEY, d.progress);
}

function toDoc(d) {
  return {
    settings: d.settings || {},
    settingsAt: d.settingsAt || 0,
    mistakes: d.mistakes,
    progress: d.progress,
    updatedAt: Date.now(),
  };
}

const countOf = (d) => ({
  m: Object.keys(d.mistakes?.items || {}).length,
  w: Object.keys(d.progress?.items || {}).length,
});
const hasRecords = (d) => { const c = countOf(d); return c.m + c.w > 0; };
const snapshot = () => [MISTAKES_KEY, SETTINGS_KEY, PROGRESS_KEY].map((k) => localStorage.getItem(k)).join('\n');

// ---------- 同步 ----------

let user = null;
let timer = null;
let lastSync = 0;
let queue = Promise.resolve();

// mode：merge 合併兩邊；cloud 只留雲端的；local 只留本機的。回傳本機資料有沒有被改到
async function run(mode) {
  if (!user) return false;
  const ref = doc(db, 'users', user.uid);
  const before = snapshot();
  const result = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const cloud = fromCloud(snap.exists() ? snap.data() : {});
    const local = readLocal();
    const next = mode === 'cloud' ? cloud : mode === 'local' ? local : mergeAll(local, cloud);
    tx.set(ref, toDoc(next));
    return next;
  });
  // 等雲端回應的期間本機可能又有新作答，再跟目前的本機合併一次，以免蓋掉
  writeLocal(mode === 'merge' ? mergeAll(readLocal(), result) : result);
  lastSync = Date.now();
  return before !== snapshot();
}

// 同一時間只跑一次同步，後來的排在後面
function sync(mode = 'merge') {
  const job = queue.then(() => run(mode));
  queue = job.catch(() => {});
  return job;
}

function flush() {
  clearTimeout(timer);
  timer = null;
  sync().catch(console.error);
}

// 離開頁面（換頁、切到背景）前，把還沒上傳的變更送出
addEventListener('pagehide', () => { if (timer) flush(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (timer) flush();
  } else if (user && Date.now() - lastSync > REFRESH_GAP) {
    // 切回來時抓一次雲端，拿到別台裝置在這段期間的紀錄
    sync()
      .then((changed) => document.dispatchEvent(new CustomEvent('lian-sync:pulled', { detail: { changed } })))
      .catch(console.error);
  }
});

// ---------- 本機與帳號各有一份紀錄時，問要保留哪一份 ----------

function ask(local, cloud) {
  return new Promise((resolve) => {
    const sheet = document.createElement('div');
    sheet.className = 'sheet sync-conflict';
    const panel = document.createElement('div');
    panel.className = 'sheet-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'syncConflictTitle');
    const add = (parent, tag, cls, text) => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text != null) el.textContent = text;
      parent.appendChild(el);
      return el;
    };
    add(panel, 'div', 'sheet-handle');
    add(panel, 'h2', 'sheet-title', t('sync.conflict.title')).id = 'syncConflictTitle';
    add(panel, 'p', 'sheet-text is-first', t('sync.conflict.lead'));
    const list = add(panel, 'ul', 'sync-conflict-list');
    add(list, 'li', null, t('sync.conflict.local', countOf(local)));
    add(list, 'li', null, t('sync.conflict.cloud', countOf(cloud)));
    const actions = add(panel, 'div', 'sync-conflict-actions');
    [['merge', 'btn-primary', 'sync.conflict.merge'],
     ['cloud', 'btn-outline', 'sync.conflict.useCloud'],
     ['local', 'btn-outline', 'sync.conflict.useLocal']].forEach(([mode, cls, key]) => {
      const btn = add(actions, 'button', `btn ${cls} btn-block`, t(key));
      btn.type = 'button';
      btn.addEventListener('click', () => { sheet.remove(); resolve(mode); });
    });
    add(panel, 'p', 'sheet-text', t('sync.conflict.note'));
    sheet.appendChild(panel);
    document.body.appendChild(sheet);
    actions.querySelector('button').focus();
  });
}

let loggingIn = false;

// 給 common.js 呼叫：存檔後 2 秒內合併成一次上傳
window.LianSync = {
  changed(key) {
    if (key === SETTINGS_KEY) writeLS(SETTINGS_KEY + ':at', Date.now());
    clearTimeout(timer);
    timer = setTimeout(flush, 2000);
  },
  login() {
    // 一律用 popup：網站（github.io）與 authDomain（firebaseapp.com）不同網域，
    // redirect 在會分隔儲存空間的瀏覽器（Safari、新版 Chrome）回來後會找不到登入狀態而失敗
    loggingIn = true;
    return signInWithPopup(auth, new GoogleAuthProvider())
      .catch((e) => { loggingIn = false; throw e; });
  },
  logout: () => signOut(auth),
  get user() { return user; },
};

onAuthStateChanged(auth, async (u) => {
  user = u;
  document.dispatchEvent(new CustomEvent('lian-sync:auth', { detail: u }));
  if (!u) return;
  const fresh = loggingIn;
  loggingIn = false;
  let changed = false;
  try {
    // 剛登入、或本機紀錄屬於別的帳號時，兩邊都有紀錄就先問使用者
    // （更新前就已登入的裝置沒有 OWNER_KEY，直接合併）
    const owner = readLS(OWNER_KEY);
    let mode = 'merge';
    if (owner !== u.uid && (owner || fresh)) {
      const snap = await getDoc(doc(db, 'users', u.uid));
      const cloud = fromCloud(snap.exists() ? snap.data() : {});
      const local = readLocal();
      if (hasRecords(local) && hasRecords(cloud)) mode = await ask(local, cloud);
    }
    changed = await sync(mode);
    writeLS(OWNER_KEY, u.uid);
  } catch (e) {
    console.error(e);
  }
  // changed 為 true 表示雲端資料改到本機資料，頁面可據此重新整理畫面
  document.dispatchEvent(new CustomEvent('lian-sync:pulled', { detail: { changed } }));
});
