// 單字：首頁「單字」分頁，依題庫把每個詞的學習狀況畫成格子，點一下看練習細節。
// 詞表選流行歌常用詞時分單音節、雙音節兩個題庫，依聲調或變調規則分組；選課本詞表時依冊、課分組
(function () {
  'use strict';

  const { UNITS, POOL_PER_GROUP, audioUrl, mistakes, progress, settings, wordLists, t } = window.LianTailo;
  const ALL_UNITS = Object.keys(UNITS);

  const DICT_URL = 'https://sutian.moe.edu.tw/zh-hant/su/';
  const MASTERED_MIN_OK = 3;

  // 題庫：單音節與雙音節各自一份資料檔，第一次打開分頁才載入
  const BANKS = [
    {
      id: 'single',
      subs: ['mono'],
      src: 'data/tone-syllables.js',
      global: 'TONE_SYLLABLES',
      units: ['spell-1', 'spell-2', 'spell-3', 'tone-1', 'pitch-1', 'type-1'],
      per: POOL_PER_GROUP.tone,
      keyOf: (d) => d.p[0][2],
      label: (key) => `${t('tone.nth', { n: key })}・${t('toneName.' + key)}`,
    },
    {
      id: 'double',
      subs: ['di', 'a'],
      src: 'data/sandhi-words.js',
      global: 'SANDHI_WORDS',
      units: ['tone-2', 'pitch-2', 'type-2'],
      per: POOL_PER_GROUP.sandhiRule,
      keyOf: (d) => d.rule,
      label: (key) => t('words.group.rule', { rule: key }),
    },
  ];

  const STATUSES = ['mastered', 'learning', 'weak', 'none'];

  const LEVEL_SHORT = {
    'spell-1': 'level.spell.part.short',
    'spell-2': 'level.spell.iv.short',
    'spell-3': 'level.spell.ivt.short',
  };

  const ICON_PLAY = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
  const ICON_OK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  const ICON_WRONG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M7 7l10 10M17 7 7 17"/></svg>';
  const ICON_EXTERNAL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>';

  const el = {
    bank: document.getElementById('wordsBank'),
    summary: document.getElementById('wordsSummary'),
    groups: document.getElementById('wordsGroups'),
    loading: document.getElementById('wordsLoading'),
    sheet: document.getElementById('wordSheet'),
    sheetBody: document.getElementById('wordSheetBody'),
  };

  const audio = new Audio();
  // textbook：目前顯示的課本詞表（wordLists.selected() 的結果），null 表示流行歌常用詞
  const state = { bank: 'single', filter: null, loaded: false, loading: null, model: null, textbook: null, listKey: null };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function unitLabel(unit) {
    const info = UNITS[unit];
    if (!info) return unit;
    const group = t('group.' + info.group);
    return LEVEL_SHORT[unit] ? `${group}・${t(LEVEL_SHORT[unit])}` : group;
  }

  function formatDate(ts, withTime) {
    const d = new Date(ts);
    const today = new Date();
    const time = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    let day;
    if (d.toDateString() === today.toDateString()) day = t('date.today');
    else day = `${d.getFullYear() === today.getFullYear() ? '' : `${d.getFullYear()}/`}${d.getMonth() + 1}/${d.getDate()}`;
    return withTime ? `${day} ${time}` : day;
  }

  // ---------- 資料 ----------

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  const listKey = () => JSON.stringify(settings.get().wordList);

  // 依目前的詞表載入資料；詞表換了就重新載入
  function ensureData() {
    const key = listKey();
    if (state.loaded && state.listKey === key) return Promise.resolve();
    if (!state.loading || state.loadingKey !== key) {
      state.loadingKey = key;
      state.loading = wordLists.selected().then((sel) => {
        if (sel) return sel;
        return Promise.all(BANKS.map((b) => (window[b.global] ? null : loadScript(b.src)))).then(() => null);
      }).then((sel) => {
        if (state.loadingKey !== key) return;
        if ((sel ? sel.list.id : null) !== (state.textbook ? state.textbook.list.id : null)) state.filter = null;
        state.textbook = sel;
        state.listKey = key;
        state.loaded = true;
      }).catch((e) => { state.loading = null; throw e; });
    }
    return state.loading;
  }

  // 本功能上線前沒有逐次紀錄，只有簿仔紙的錯題，拿來補成大概的統計
  function legacyStat(m) {
    const fixed = m.fixedAt > m.lastAt;
    return { n: m.count + (fixed ? 1 : 0), ok: fixed ? 1 : 0, last: fixed ? 1 : 0, at: Math.max(m.lastAt, m.fixedAt || 0), legacy: true };
  }

  function wordStats(d, unitList, prog, mistakeMap) {
    const p = prog[d.a];
    const units = {};
    unitList.forEach((unit) => {
      let s = p && p.u && p.u[unit];
      if (!s) {
        const m = mistakeMap.get(`${unit}|${d.a}`);
        if (m) s = legacyStat(m);
      }
      if (s) units[unit] = s;
    });
    const list = Object.values(units);
    const n = list.reduce((sum, s) => sum + s.n, 0);
    const ok = list.reduce((sum, s) => sum + s.ok, 0);
    let status = 'none';
    if (list.length) {
      if (list.some((s) => !s.last)) status = 'weak';
      else if (ok >= MASTERED_MIN_OK) status = 'mastered';
      else status = 'learning';
    }
    return { units, n, ok, status, log: (p && p.log) || [], legacy: list.some((s) => s.legacy) };
  }

  // 分組依聲調 1234578 排列；雙音節依前字本調排，同一調收 -h 的在前，仔前變調排在最後
  function groupOrder(key) {
    const k = String(key);
    const tone = Number((k.match(/\d/) || ['9'])[0]);
    return (k.startsWith('仔前') ? 100 : 0) + tone * 10 + (/ptk/.test(k) ? 1 : 0);
  }

  // 流行歌常用詞選了的子表
  const popSubs = () => {
    const wl = settings.get().wordList;
    return wl.id === 'pop' ? wl.lessons : [];
  };

  // 有選到子表的題庫才顯示
  const availableBanks = () => BANKS.filter((b) => b.subs.some((k) => popSubs().includes(k)));

  // 出題範圍跟練習頁相同：各組（聲調或變調規則）取詞頻前幾名；範圍外但練過的詞也列出來
  // 雙音節依子表篩選一般變調、仔前變調的詞
  function buildModel(bankId) {
    const bank = BANKS.find((b) => b.id === bankId);
    const subs = popSubs();
    const prog = progress.all();
    const mistakeMap = new Map(mistakes.list().map((m) => [`${m.unit}|${m.a}`, m]));
    const groups = new Map();
    (window[bank.global] || []).forEach((d) => {
      if (d.x) return;
      if (bank.id === 'double' && !subs.includes(d.ia ? 'a' : 'di')) return;
      const key = bank.keyOf(d);
      if (key == null) return;
      if (!groups.has(key)) groups.set(key, { key, label: bank.label(key), words: [], pool: 0 });
      const g = groups.get(key);
      const stats = wordStats(d, bank.units, prog, mistakeMap);
      const pooled = g.pool < bank.per;
      if (pooled) g.pool++;
      if (pooled || stats.status !== 'none') g.words.push({ d, stats });
    });
    const list = Array.from(groups.values()).filter((g) => g.words.length)
      .sort((x, y) => groupOrder(x.key) - groupOrder(y.key));
    return summarize(list, bank.id === 'double');
  }

  function summarize(list, wide) {
    const counts = { mastered: 0, learning: 0, weak: 0, none: 0 };
    list.forEach((g) => {
      g.counts = { mastered: 0, learning: 0, weak: 0, none: 0 };
      g.words.forEach((w) => { g.counts[w.stats.status]++; counts[w.stats.status]++; });
    });
    const total = list.reduce((sum, g) => sum + g.words.length, 0);
    return { groups: list, counts, total, wide };
  }

  // 課本詞表：依選取的冊、課分組，每個詞的狀態算所有練習（同一個音檔在流行歌題庫練過也算）
  function buildTextbookModel(sel) {
    const prog = progress.all();
    const mistakeMap = new Map(mistakes.list().map((m) => [`${m.unit}|${m.a}`, m]));
    const groups = new Map();
    sel.list.books.forEach((b) => b.lessons.forEach((l) => {
      if (sel.lessons.includes(l.k)) {
        // 700 字表等依編號分段的，組名本身就是編號範圍
        const label = b.name ? l.name : `${t('wordlist.book', { n: b.book })} ${l.name}`;
        groups.set(l.k, { key: l.k, label, sub: l.topic, words: [] });
      }
    }));
    const seen = new Set();
    sel.words.forEach((d) => {
      const g = groups.get(d.k);
      if (!g || seen.has(`${d.k}|${d.a}`)) return;
      seen.add(`${d.k}|${d.a}`);
      g.words.push({ d, stats: wordStats(d, ALL_UNITS, prog, mistakeMap) });
    });
    return summarize(Array.from(groups.values()).filter((g) => g.words.length), true);
  }

  // ---------- 畫面 ----------

  function renderBankSwitch() {
    el.bank.textContent = '';
    // 課本詞表不分單音節、雙音節
    el.bank.hidden = !!state.textbook;
    if (state.textbook) return;
    const banks = availableBanks();
    if (!banks.some((b) => b.id === state.bank)) state.bank = banks[0].id;
    // 只有一個題庫時不用切換
    el.bank.hidden = banks.length < 2;
    banks.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'radio');
      const on = b.id === state.bank;
      btn.setAttribute('aria-checked', String(on));
      btn.className = on ? 'is-active' : '';
      btn.textContent = t('words.bank.' + b.id);
      btn.addEventListener('click', () => {
        if (state.bank === b.id) return;
        state.bank = b.id;
        state.filter = null;
        render();
      });
      el.bank.appendChild(btn);
    });
  }

  function renderSummary(model) {
    const { counts, total } = model;
    const practiced = total - counts.none;
    const bar = STATUSES.map((s) => (counts[s]
      ? `<span class="words-bar-seg is-${s}" style="flex-grow:${counts[s]}"></span>` : '')).join('');
    const legend = STATUSES.map((s) => {
      const active = state.filter === s;
      return `<button type="button" class="words-legend-item${active ? ' is-active' : ''}" data-status="${s}" aria-pressed="${active}">
          <span class="words-swatch is-${s}" aria-hidden="true"></span>
          <span class="words-legend-name">${esc(t('words.status.' + s))}</span>
          <span class="words-legend-count">${counts[s]}</span>
        </button>`;
    }).join('');
    el.summary.innerHTML = `
      <p class="words-total">${t('words.practiced', { n: `<strong>${practiced}</strong>`, total })}</p>
      <div class="words-bar" role="img" aria-label="${esc(STATUSES.map((s) => `${t('words.status.' + s)} ${counts[s]}`).join('，'))}">${bar}</div>
      <div class="words-legend" role="group" aria-label="${esc(t('words.filter'))}">${legend}</div>
      <p class="words-hint">${esc(t('words.status.hint'))}</p>`;
    el.summary.querySelectorAll('[data-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filter = state.filter === btn.dataset.status ? null : btn.dataset.status;
        render();
      });
    });
  }

  function renderGroups(model) {
    el.groups.textContent = '';
    let shown = 0;
    model.groups.forEach((g) => {
      const words = state.filter ? g.words.filter((w) => w.stats.status === state.filter) : g.words;
      if (!words.length) return;
      shown += words.length;
      const section = document.createElement('section');
      section.className = 'words-group card';
      const done = g.words.length - g.counts.none;
      const segs = STATUSES.map((s) => (g.counts[s]
        ? `<span class="words-bar-seg is-${s}" style="flex-grow:${g.counts[s]}"></span>` : '')).join('');
      section.innerHTML = `
        <header class="words-group-head">
          <h2 class="words-group-name">${esc(g.label)}${g.sub ? `<small>${esc(g.sub)}</small>` : ''}</h2>
          <span class="words-group-count">${esc(t('words.group.count', { done, total: g.words.length }))}</span>
        </header>
        <div class="words-bar is-thin" aria-hidden="true">${segs}</div>
        <div class="word-grid${model.wide ? ' is-double' : ''}"></div>`;
      const grid = section.querySelector('.word-grid');
      words.forEach((w) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `word-tile is-${w.stats.status}`;
        const hanji = document.createElement('span');
        hanji.className = 'word-tile-hanji';
        hanji.textContent = w.d.h;
        const roman = document.createElement('span');
        roman.className = 'word-tile-roman';
        roman.textContent = w.d.s;
        btn.append(hanji, roman);
        btn.setAttribute('aria-label', t('words.tile.aria', { hanji: w.d.h, roman: w.d.s, status: t('words.status.' + w.stats.status) }));
        btn.addEventListener('click', () => openWord(w, g));
        grid.appendChild(btn);
      });
      el.groups.appendChild(section);
    });
    if (!shown) {
      const p = document.createElement('p');
      p.className = 'words-empty';
      p.textContent = t('words.filter.empty');
      el.groups.appendChild(p);
    }
  }

  function render() {
    // 詞表換了，先等資料載入
    if (state.loaded && state.listKey !== listKey()) {
      show();
      return;
    }
    renderBankSwitch();
    if (!state.loaded) return;
    const model = state.textbook ? buildTextbookModel(state.textbook) : buildModel(state.bank);
    state.model = model;
    el.loading.hidden = true;
    el.summary.hidden = false;
    renderSummary(model);
    renderGroups(model);
  }

  // ---------- 單字細節 ----------

  function openWord(w, g) {
    const { d, stats } = w;
    const rate = stats.n ? Math.round((stats.ok / stats.n) * 100) : null;
    // 自己補錄的音檔（custom/N）不是辭典編號，改用題庫另外記的詞目 id；沒有就不顯示辭典連結
    const dictId = d.d ? String(d.d) : (/^\d+\(\d+\)$/.test(d.a) ? String(d.a).replace(/\(.*$/, '') : '');
    const units = Object.keys(stats.units).sort((x, y) => stats.units[y].at - stats.units[x].at);

    const unitRows = units.map((unit) => {
      const s = stats.units[unit];
      return `<li class="word-unit-row">
          <div class="word-unit-text">
            <p class="word-unit-name">${esc(unitLabel(unit))}</p>
            <p class="word-unit-meta">${esc(t('words.unit.line', { n: s.n, ok: s.ok }))}・${esc(formatDate(s.at))}</p>
          </div>
          <span class="word-result ${s.last ? 'is-ok' : 'is-wrong'}">${esc(t(s.last ? 'words.last.ok' : 'words.last.wrong'))}</span>
        </li>`;
    }).join('');

    const logRows = stats.log.slice().reverse().map((e) => `
        <li class="word-log-row">
          <span class="word-log-icon ${e.ok ? 'is-ok' : 'is-wrong'}">${e.ok ? ICON_OK : ICON_WRONG}</span>
          <div class="word-log-text">
            <p class="word-log-name">${esc(unitLabel(e.u))}<span class="word-log-date">${esc(formatDate(e.t, true))}</span></p>
            ${!e.ok && e.ans ? `<p class="word-log-ans">${esc(t('quiz.yours', { answer: e.ans }))}</p>` : ''}
          </div>
        </li>`).join('');

    el.sheetBody.innerHTML = `
      <div class="word-head">
        <div class="word-head-text">
          <p class="word-hanji" id="wordSheetTitle">${esc(d.h)}</p>
          <p class="word-roman">${esc(d.s)}</p>
        </div>
        <button class="mini-play word-play" type="button" aria-label="${esc(t('action.play.short'))}">${ICON_PLAY}</button>
      </div>
      <div class="word-tags">
        <span class="words-status-tag is-${stats.status}">${esc(t('words.status.' + stats.status))}</span>
        <span class="word-group-label">${esc(g.label)}</span>
      </div>
      <div class="word-stats">
        <div class="word-stat"><strong>${stats.n}</strong><small>${esc(t('words.stat.total'))}</small></div>
        <div class="word-stat"><strong>${stats.ok}</strong><small>${esc(t('words.stat.ok'))}</small></div>
        <div class="word-stat"><strong>${rate == null ? '–' : `${rate}<em>%</em>`}</strong><small>${esc(t('words.stat.rate'))}</small></div>
      </div>
      ${units.length ? `
        <p class="review-title word-section-title">${esc(t('words.units'))}</p>
        <ul class="card word-list">${unitRows}</ul>` : ''}
      <p class="review-title word-section-title">${esc(t('words.log'))}</p>
      ${logRows ? `<ul class="card word-list">${logRows}</ul>` : `<p class="word-empty">${esc(t('words.log.empty'))}</p>`}
      ${stats.legacy ? `<p class="word-note">${esc(t('words.legacy'))}</p>` : ''}
      ${dictId ? `<a class="btn btn-outline btn-block word-dict" href="${DICT_URL}${encodeURIComponent(dictId)}/" target="_blank" rel="noopener noreferrer">${esc(t('words.dict'))}${ICON_EXTERNAL}</a>` : ''}`;

    el.sheetBody.querySelector('.word-play').addEventListener('click', () => {
      audio.src = audioUrl(d.a);
      audio.play().catch(() => {});
    });
    el.sheet.hidden = false;
  }

  function closeWord() {
    el.sheet.hidden = true;
    audio.pause();
  }

  el.sheet.addEventListener('click', (e) => {
    if (e.target === el.sheet) closeWord();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.sheet.hidden) closeWord();
  });

  // ---------- 分頁切換 ----------

  function show() {
    if (state.loaded && state.listKey === listKey()) {
      render();
      return;
    }
    el.loading.hidden = false;
    el.loading.textContent = t('words.loading');
    el.summary.hidden = true;
    el.groups.textContent = '';
    ensureData().then(render).catch(() => {
      el.loading.textContent = t('words.load.fail');
    });
  }

  let active = false;
  document.addEventListener('lian-tab:show', (e) => {
    active = e.detail.name === 'words';
    if (active) show();
  });
  // 從練習頁回來、或簿仔紙有刪改時，重新整理統計
  window.addEventListener('pageshow', () => { if (active && state.loaded) render(); });
  document.addEventListener('lian-mistakes:render', () => { if (active && state.loaded) render(); });
  document.addEventListener('lian-wordlist:change', () => { if (active) show(); });
})();
