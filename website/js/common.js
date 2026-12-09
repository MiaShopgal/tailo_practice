(function () {
  'use strict';

  const AUDIO_BASE = 'https://static.kiantiong.com/sutiau/';
  const MISTAKES_KEY = 'lian-tailo:mistakes';
  const MISTAKE_DEVICE_KEY = 'lian-tailo:mistakes:device';
  const MISTAKE_CHANGE_EVENT = 'lian-tailo:mistakes-change';
  const COMMON_SCRIPT_URL = document.currentScript && document.currentScript.src;
  const syncCore = window.LianTailoSyncCore;

  if (!syncCore) throw new Error('mistake-sync-core.js must load before common.js');

  function newId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }

  function readDeviceId() {
    try {
      let id = localStorage.getItem(MISTAKE_DEVICE_KEY);
      if (!id) {
        id = newId();
        localStorage.setItem(MISTAKE_DEVICE_KEY, id);
      }
      return id;
    } catch (e) {
      return newId();
    }
  }

  const DEVICE_ID = readDeviceId();

  // 簿仔紙的收納跟首頁標題同一套：先分練習，再分難度。新增單元時兩邊一起登記
  const GROUPS = [
    { id: 'spell', name: '練拼寫', units: ['spell-1', 'spell-2', 'spell-3'] },
    { id: 'tone', name: '標聲調', units: ['tone-1', 'tone-2'] },
    { id: 'pitch', name: '選音值', units: ['pitch-1', 'pitch-2'] },
    { id: 'type', name: '練打字', units: ['type-1', 'type-2'] },
  ];

  const UNITS = {
    'tone-1': { group: 'tone', level: '本調（單音節）', href: 'tone-draw/' },
    'tone-2': { group: 'tone', level: '本調＋變調（雙音節）', href: 'tone-draw-2/' },
    'pitch-1': { group: 'pitch', level: '本調（單音節）', href: 'pitch-choice/' },
    'pitch-2': { group: 'pitch', level: '本調＋變調（雙音節）', href: 'pitch-choice-2/' },
    'spell-1': { group: 'spell', level: '聲母／韻母', href: 'spell-part/' },
    'spell-2': { group: 'spell', level: '聲母＋韻母', href: 'spell-iv/' },
    'spell-3': { group: 'spell', level: '聲＋韻＋聲調', href: 'spell-ivt/' },
    'type-1': { group: 'type', level: '本調（單音節）', href: 'type/' },
    'type-2': { group: 'type', level: '本調＋變調（雙音節）', href: 'type-2/' },
  };

  // 分組平均出題時，每組（聲調或變調規則）取詞頻最高的幾個當題庫；題庫檢查頁的「出題範圍」也依此計算
  const POOL_PER_GROUP = { tone: 50, sandhiRule: 40 };

  // 辭典音檔是「4496(1)」；自己補錄的放在子資料夾，例如「custom/1」
  function audioUrl(fileName) {
    return AUDIO_BASE + String(fileName).split('/').map(encodeURIComponent).join('/') + '.mp3';
  }

  function shuffle(list) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ---------- 練習設定（各單元通用） ----------

  const SETTINGS_KEY = 'lian-tailo:settings';
  const LEVEL_DEFAULT = { tone: '1', pitch: '1', spell: 'part', type: '1' };
  const LEVEL_OPTIONS = {
    tone: ['1', '2'],
    pitch: ['1', '2'],
    spell: ['part', 'iv', 'ivt'],
    type: ['1', '2'],
  };
  const LANG_OPTIONS = ['zh', 'tai'];
  const THEME_OPTIONS = ['system', 'light', 'dark'];
  // 流行歌常用詞的子表：mono 單音節詞彙、di 雙音節詞彙（一般變調）、a 仔前變調
  const POP_SUBS = ['mono', 'di', 'a'];
  const POP_DEFAULT = ['mono', 'di'];
  // 詞表：id 為 'pop'（流行歌常用詞）或課本詞表的 id；lessons 為選取的子表或「冊-課」
  const WORD_LIST_DEFAULT = { id: 'pop', lessons: POP_DEFAULT };
  const SETTINGS_DEFAULT = { count: 10, showHanji: true, lang: 'zh', theme: 'system', level: LEVEL_DEFAULT, wordList: WORD_LIST_DEFAULT };
  const COUNT_OPTIONS = [5, 10, 20, 30];

  const popDefault = () => ({ id: 'pop', lessons: POP_DEFAULT.slice() });

  function normalizeWordList(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return popDefault();
    const lessons = Array.isArray(raw.lessons) ? raw.lessons.filter((k) => typeof k === 'string') : [];
    if (raw.id === 'pop') {
      const subs = POP_SUBS.filter((k) => lessons.includes(k));
      return subs.length ? { id: 'pop', lessons: subs } : popDefault();
    }
    return lessons.length ? { id: raw.id, lessons } : popDefault();
  }

  // 舊版的「仔前變調」設定（關、開、特訓）轉成流行歌常用詞的子表
  function migrateASandhi(saved) {
    if (!('aSandhi' in saved)) return;
    const wl = saved.wordList;
    if (!wl || (wl.id === 'pop' && !(wl.lessons || []).length)) {
      const lessons = { on: ['mono', 'di', 'a'], drill: ['mono', 'a'] }[saved.aSandhi];
      if (lessons) saved.wordList = { id: 'pop', lessons };
    }
    delete saved.aSandhi;
  }

  function normalizeLevel(raw) {
    const level = Object.assign({}, LEVEL_DEFAULT, raw && typeof raw === 'object' ? raw : {});
    Object.keys(LEVEL_DEFAULT).forEach((key) => {
      if (!LEVEL_OPTIONS[key].includes(level[key])) level[key] = LEVEL_DEFAULT[key];
    });
    return level;
  }

  const settings = {
    COUNT_OPTIONS,
    LANG_OPTIONS,
    THEME_OPTIONS,
    get() {
      try {
        const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
        migrateASandhi(saved);
        const s = Object.assign({}, SETTINGS_DEFAULT, saved);
        if (!COUNT_OPTIONS.includes(s.count)) s.count = SETTINGS_DEFAULT.count;
        if (!LANG_OPTIONS.includes(s.lang)) s.lang = SETTINGS_DEFAULT.lang;
        if (!THEME_OPTIONS.includes(s.theme)) s.theme = SETTINGS_DEFAULT.theme;
        s.showHanji = !!s.showHanji;
        s.level = normalizeLevel(s.level);
        s.wordList = normalizeWordList(s.wordList);
        return s;
      } catch (e) {
        return Object.assign({}, SETTINGS_DEFAULT, { level: Object.assign({}, LEVEL_DEFAULT), wordList: normalizeWordList(null) });
      }
    },
    set(patch) {
      const prev = settings.get();
      const next = Object.assign({}, prev, patch);
      if (patch && patch.level) next.level = normalizeLevel(Object.assign({}, prev.level, patch.level));
      if (patch && patch.wordList) next.wordList = normalizeWordList(patch.wordList);
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch (e) { /* 私密瀏覽模式可能無法寫入 */ }
      return next;
    },
  };

  // 目前選的流行歌常用詞子表；選課本詞表時為 null
  function popSubs() {
    const wl = settings.get().wordList;
    return wl.id === 'pop' ? wl.lessons : null;
  }

  // 雙音節變調題庫，依流行歌常用詞的子表（雙音節詞彙、仔前變調）篩選
  function sandhiData() {
    const subs = popSubs() || POP_DEFAULT;
    const di = subs.includes('di');
    const a = subs.includes('a');
    return (window.SANDHI_WORDS || []).filter((d) => !d.x && (d.ia ? a : di));
  }

  const THEME_COLOR = { light: '#efefef', dark: '#171c1a' };

  function resolvedTheme(theme) {
    if (theme === 'dark' || theme === 'light') return theme;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme(theme) {
    const mode = resolvedTheme(theme == null ? settings.get().theme : theme);
    document.documentElement.setAttribute('data-theme', mode);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLOR[mode]);
  }

  applyTheme();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (settings.get().theme === 'system') applyTheme('system');
  });

  // ---------- 錯題本 ----------
  // 格式：{ version: 2, items, tombstones, deviceId }
  // countsByDevice 以裝置計數，合併時取各裝置較大的值，避免重複合併造成計數膨脹。
  // answer 為文字版的作答；音值題另存 answerPitch、expectPitch（各音節的音值陣列）以畫出音值圖
  // deleted: { "<單元>|<音檔檔名>": 刪除時間 }：記下刪掉的題目，雲端同步時才不會被別台裝置的舊資料加回來

  function readMistakes() {
    try {
      const db = JSON.parse(localStorage.getItem(MISTAKES_KEY));
      if (db && db.items && typeof db.items === 'object') return syncCore.normalizeState(db, DEVICE_ID);
    } catch (e) { /* 資料損毀就重來 */ }
    return syncCore.normalizeState({ version: 2, items: {}, tombstones: {} }, DEVICE_ID);
  }

  function writeMistakes(db) {
    try {
      localStorage.setItem(MISTAKES_KEY, JSON.stringify(syncCore.normalizeState(db, DEVICE_ID)));
    } catch (e) { /* 私密瀏覽模式可能無法寫入 */ }
    window.dispatchEvent(new CustomEvent(MISTAKE_CHANGE_EVENT));
  }

  function nextActivityTime(record, tombstone) {
    return Math.max(
      Date.now(),
      (record ? record.activityAt : 0) + 1,
      (tombstone ? tombstone.deletedAt : 0) + 1
    );
  }

  function deleteMistake(db, key) {
    const item = db.items[key];
    if (!syncCore.isVisible(item, db.tombstones[key])) return;
    const deletedAt = nextActivityTime(item, db.tombstones[key]);
    db.tombstones[key] = { unit: item.unit, a: item.a, deletedAt, activityId: newId() };
    delete db.items[key];
  }

  const mistakes = {
    record(unit, item, detail) {
      const db = readMistakes();
      const key = `${unit}|${item.a}`;
      const current = db.items[key];
      const prev = syncCore.isVisible(current, db.tombstones[key]) ? current : null;
      const now = nextActivityTime(prev, db.tombstones[key]);
      const countsByDevice = Object.assign({}, prev ? prev.countsByDevice : {});
      countsByDevice[DEVICE_ID] = (countsByDevice[DEVICE_ID] || 0) + 1;
      db.items[key] = {
        unit,
        a: item.a,
        s: item.s,
        h: item.h,
        answer: detail.answer,
        answerPitch: detail.answerPitch || null,
        expectPitch: detail.expectPitch || null,
        countsByDevice,
        count: Object.values(countsByDevice).reduce((sum, count) => sum + count, 0),
        firstAt: prev ? prev.firstAt : now,
        lastAt: now,
        fixedAt: 0,
        activityAt: now,
        activityId: newId(),
        activityType: 'wrong',
      };
      writeMistakes(db);
    },

    // 錯過的題目之後答對，記下時間，錯題本會標示「已答對」
    markCorrect(unit, item) {
      const db = readMistakes();
      const key = `${unit}|${item.a}`;
      const entry = db.items[key];
      if (!syncCore.isVisible(entry, db.tombstones[key])) return;
      entry.activityAt = nextActivityTime(entry, db.tombstones[key]);
      entry.activityId = newId();
      entry.activityType = 'correct';
      entry.fixedAt = entry.activityAt;
      writeMistakes(db);
    },

    list() {
      const db = readMistakes();
      return Object.keys(db.items)
        .filter((key) => syncCore.isVisible(db.items[key], db.tombstones[key]))
        .map((key) => Object.assign({ key }, db.items[key]))
        .sort((x, y) => y.lastAt - x.lastAt);
    },

    remove(key) {
      const db = readMistakes();
      deleteMistake(db, key);
      writeMistakes(db);
    },

    clear(unit) {
      const db = readMistakes();
      const units = unit == null ? null : (Array.isArray(unit) ? unit : [unit]);
      Object.keys(db.items).forEach((key) => {
        if (!units || units.includes(db.items[key].unit)) deleteMistake(db, key);
      });
      writeMistakes(db);
    },

    syncSnapshot() {
      return readMistakes();
    },

    mergeCloudState(remote) {
      const local = readMistakes();
      const merged = syncCore.mergeStates(local, remote, DEVICE_ID);
      if (!syncCore.statesEqual(local, merged)) writeMistakes(merged);
      return merged;
    },

    hasSyncHistory() {
      const db = readMistakes();
      return Object.keys(db.tombstones).length > 0
        || Object.keys(db.items).some((key) => syncCore.isVisible(db.items[key], db.tombstones[key]));
    },
  };

  // ---------- 單字作答紀錄 ----------
  // 每次作答（對錯都記）依音檔檔名歸到同一個詞，首頁「單字」分頁用來畫學習狀況
  // 格式：{ version: 1, items: { "<音檔檔名>": { s, h, u: { "<單元>": { n, ok, last, at } }, log: [{ u, ok, t, ans }] } } }
  // n 作答次數 ok 答對次數 last 最近一次是否答對（1／0）at 最近作答時間；log 只留最近幾筆，ans 為答錯時的作答

  const PROGRESS_KEY = 'lian-tailo:progress';
  const PROGRESS_LOG_MAX = 8;

  function readProgress() {
    try {
      const db = JSON.parse(localStorage.getItem(PROGRESS_KEY));
      if (db && db.items && typeof db.items === 'object') return db;
    } catch (e) { /* 資料損毀就重來 */ }
    return { version: 1, items: {} };
  }

  const progress = {
    record(unit, item, ok, answer) {
      const db = readProgress();
      const now = Date.now();
      const word = db.items[item.a] || { u: {}, log: [] };
      word.s = item.s;
      word.h = item.h;
      word.u = word.u || {};
      const stat = word.u[unit] || { n: 0, ok: 0, last: 0, at: 0 };
      stat.n += 1;
      if (ok) stat.ok += 1;
      stat.last = ok ? 1 : 0;
      stat.at = now;
      word.u[unit] = stat;
      const entry = { u: unit, ok: ok ? 1 : 0, t: now, ans: ok ? '' : String(answer == null ? '' : answer).slice(0, 40) };
      word.log = (word.log || []).concat([entry]).slice(-PROGRESS_LOG_MAX);
      db.items[item.a] = word;
      try {
        localStorage.setItem(PROGRESS_KEY, JSON.stringify(db));
      } catch (e) { /* 私密瀏覽模式可能無法寫入 */ }
    },

    all() {
      return readProgress().items;
    },
  };

  // ---------- 詞表 ----------
  // 課本詞表放在 data/lists/（index.js 列出各詞表的冊、課與題數，每個詞表一個檔），第一次用到才載入。
  // 沒有 index.js 時（例如詞表還沒公開）只有流行歌常用詞可選。

  // 各練習用哪一種詞：single 單音節、word 2～4 音節的詞、phrase 2～6 音節（可含空白）、pair 可算前字變調的雙音節
  const UNIT_KIND = {
    'tone-1': 'single', 'type-1': 'single', 'pitch-1': 'single', 'spell-1': 'single', 'spell-2': 'single', 'spell-3': 'single',
    'tone-2': 'word', 'type-2': 'phrase', 'pitch-2': 'pair',
  };
  const TONED = [1, 2, 3, 4, 5, 7, 8];
  const NEEDS_TONE = new Set(['pitch-1', 'spell-1', 'spell-2', 'spell-3']);

  function siteRoot() {
    const css = document.querySelector('link[rel="stylesheet"][href*="style.css"]');
    return css ? css.getAttribute('href').replace(/css\/style\.css(?:\?.*)?$/, '') : './';
  }

  const scriptCache = {};
  function loadScript(path) {
    if (!scriptCache[path]) {
      scriptCache[path] = new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = siteRoot() + path;
        el.onload = resolve;
        el.onerror = () => { delete scriptCache[path]; reject(new Error('load failed: ' + path)); };
        document.head.appendChild(el);
      });
    }
    return scriptCache[path];
  }

  function fitsUnit(item, unit) {
    const n = item.p.length;
    switch (UNIT_KIND[unit]) {
      case 'single': return n === 1 && (!NEEDS_TONE.has(unit) || TONED.includes(item.p[0][2]));
      case 'word': return n >= 2 && n <= 4 && !/\s/.test(item.s);
      case 'phrase': return n >= 2 && n <= 6;
      case 'pair': return !!item.sd;
      default: return false;
    }
  }

  const wordLists = {
    UNIT_KIND,
    loadIndex() {
      return loadScript('data/lists/index.js').then(() => window.WORD_LIST_INDEX || null).catch(() => null);
    },
    find(index, id) {
      return index && index.lists.find((l) => l.id === id);
    },
    POP_SUBS,
    POP_DEFAULT,
    // 流行歌常用詞的子表在某項練習有沒有題目：單音節練習要選「單音節詞彙」，雙音節練習要選另外兩個其中一個
    popHas(lessons, unit) {
      return UNIT_KIND[unit] === 'single' ? lessons.includes('mono') : lessons.includes('di') || lessons.includes('a');
    },
    // 目前選的課本詞表在某項練習有幾題（用 index 的統計，不用載入整份詞表）；流行歌常用詞不計數，沒有題目時回傳 0
    count(index, wordList, unit) {
      if (wordList.id === 'pop') return wordLists.popHas(wordList.lessons, unit) ? null : 0;
      const list = wordLists.find(index, wordList.id);
      if (!list) return null;
      const picked = new Set(wordList.lessons);
      let n = 0;
      list.books.forEach((b) => b.lessons.forEach((l) => { if (picked.has(l.k)) n += l.n[UNIT_KIND[unit]] || 0; }));
      return n;
    },
    // 目前選的課本詞表：{ index, list, lessons, words }；用流行歌常用詞或詞表載入失敗時為 null
    selected() {
      const wl = settings.get().wordList;
      if (wl.id === 'pop') return Promise.resolve(null);
      return wordLists.loadIndex().then((index) => {
        const list = wordLists.find(index, wl.id);
        if (!list) return null;
        return loadScript(`data/lists/${list.id}.js`).then(() => {
          const picked = new Set(wl.lessons);
          const words = ((window.WORD_LISTS || {})[list.id] || []).filter((d) => picked.has(d.k));
          return { index, list, lessons: wl.lessons, words };
        });
      }).catch(() => null);
    },
    // 練習頁用：依目前的詞表換掉題庫。流行歌常用詞照原本設定；課本詞表不分組、全部都可出題
    prepare(unit, cfg) {
      return wordLists.selected().then((sel) => {
        if (!sel) {
          const subs = popSubs() || POP_DEFAULT;
          if (wordLists.popHas(subs, unit)) return cfg;
          return Object.assign({}, cfg, { data: [], wordListName: window.LianTailo.t('wordlist.pop') });
        }
        const next = Object.assign({}, cfg, { data: sel.words.filter((d) => fitsUnit(d, unit)), wordListName: sel.list.name });
        delete next.groupBy;
        next.poolSize = Infinity;
        return next;
      });
    },
  };

  window.LianTailo = Object.assign(window.LianTailo || {}, {
    GROUPS,
    UNITS,
    POOL_PER_GROUP,
    audioUrl,
    shuffle,
    mistakes,
    progress,
    settings,
    applyTheme,
    sandhiData,
    wordLists,
  });

  if (COMMON_SCRIPT_URL && !window.location.pathname.split('/').includes('review')) {
    const syncScript = document.createElement('script');
    syncScript.type = 'module';
    syncScript.src = new URL('./mistake-sync.js', COMMON_SCRIPT_URL).href;
    syncScript.onerror = () => {
      document.querySelectorAll('[data-sync-button]').forEach((button) => { button.disabled = true; });
      document.querySelectorAll('[data-sync-status]').forEach((status) => {
        status.textContent = window.LianTailo.t('sync.status.error');
      });
      console.error('Unable to load the mistake-history sync module.');
    };
    document.head.appendChild(syncScript);
  }
})();
