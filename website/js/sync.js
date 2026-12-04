// 雲端同步：登入後把設定、簿仔紙與單字作答紀錄存到 Firestore users/{uid}
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup,
         signInWithRedirect, signOut } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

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
const PROGRESS_LOG_MAX = 8;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const readLS = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

// 簿仔紙逐題合併：同一題保留 lastAt 較新的那份
function mergeMistakes(a, b) {
  const items = Object.assign({}, a?.items);
  for (const [key, it] of Object.entries(b?.items || {})) {
    const mine = items[key];
    if (!mine || (it.lastAt || 0) > (mine.lastAt || 0)) items[key] = it;
  }
  return { version: 1, items };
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

let user = null;
let timer = null;

async function pull() {
  const snap = await getDoc(doc(db, 'users', user.uid));
  const cloud = snap.exists() ? snap.data() : {};
  const snapshot = () => [MISTAKES_KEY, SETTINGS_KEY, PROGRESS_KEY].map((k) => localStorage.getItem(k)).join('\n');
  const before = snapshot();
  writeLS(MISTAKES_KEY, mergeMistakes(readLS(MISTAKES_KEY), cloud.mistakes));
  writeLS(PROGRESS_KEY, mergeProgress(readLS(PROGRESS_KEY), cloud.progress));
  if (cloud.settings && (cloud.settingsAt || 0) > (readLS(SETTINGS_KEY + ':at') || 0)) {
    writeLS(SETTINGS_KEY, cloud.settings);
    writeLS(SETTINGS_KEY + ':at', cloud.settingsAt);
  }
  const after = snapshot();
  await push();
  return before !== after;
}

async function push() {
  if (!user) return;
  await setDoc(doc(db, 'users', user.uid), {
    settings: readLS(SETTINGS_KEY) || {},
    settingsAt: readLS(SETTINGS_KEY + ':at') || 0,
    mistakes: readLS(MISTAKES_KEY) || { version: 1, items: {} },
    progress: readLS(PROGRESS_KEY) || { version: 1, items: {} },
    updatedAt: Date.now(),
  });
}

function flush() {
  clearTimeout(timer);
  timer = null;
  push().catch(console.error);
}

// 離開頁面（換頁、切到背景）前，把還沒上傳的變更送出
addEventListener('pagehide', () => { if (timer) flush(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && timer) flush();
});

// 給 common.js 呼叫：存檔後 2 秒內合併成一次上傳
window.LianSync = {
  changed(key) {
    if (key === SETTINGS_KEY) writeLS(SETTINGS_KEY + ':at', Date.now());
    clearTimeout(timer);
    timer = setTimeout(flush, 2000);
  },
  login() {
    const p = new GoogleAuthProvider();
    // 加到主畫面的 PWA 用 popup 容易失敗，改用 redirect
    const standalone = matchMedia('(display-mode: standalone)').matches;
    return standalone ? signInWithRedirect(auth, p) : signInWithPopup(auth, p);
  },
  logout: () => signOut(auth),
  get user() { return user; },
};

onAuthStateChanged(auth, async (u) => {
  user = u;
  document.dispatchEvent(new CustomEvent('lian-sync:auth', { detail: u }));
  if (u) {
    const changed = await pull().catch((e) => { console.error(e); return false; });
    // changed 為 true 表示雲端資料改到本機資料，頁面可據此重新整理畫面
    document.dispatchEvent(new CustomEvent('lian-sync:pulled', { detail: { changed } }));
  }
});
