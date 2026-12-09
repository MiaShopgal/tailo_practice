// 詞表切換：首頁練習分頁上方的按鈕與選單。流行歌常用詞分單音節詞彙、雙音節詞彙、仔前變調三個子表；，課本詞表依學習階段（國小、國中）分組，再選冊、課
(function () {
  'use strict';

  const { settings, wordLists, t } = window.LianTailo;

  const UNIT_OF = {
    spell: { part: 'spell-1', iv: 'spell-2', ivt: 'spell-3' },
    tone: { 1: 'tone-1', 2: 'tone-2' },
    pitch: { 1: 'pitch-1', 2: 'pitch-2' },
    type: { 1: 'type-1', 2: 'type-2' },
  };

  const ICON_CHEVRON = '<svg class="unit-chevron" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

  // 詞表按鈕可以有好幾個（練習分頁、語詞分頁），都標 data-wordlist-btn，裡面的 .wordlist-value 顯示目前的詞表
  const buttons = Array.from(document.querySelectorAll('[data-wordlist-btn]'));
  let opener = null;

  const el = {
    sheet: document.getElementById('wordListSheet'),
    body: document.getElementById('wordListBody'),
    summary: document.getElementById('wordListSummary'),
    done: document.getElementById('wordListDone'),
    share: document.getElementById('wordListShare'),
  };

  let index = null;
  let draft = null; // 選單開著時的暫存：{ id, lessons: Set }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  // 冊的名稱：課本是「第 N 冊」，700 字表等依編號分段的用資料裡的名稱（例如「1～100」）
  const bookLabel = (b) => b.name || t('wordlist.book', { n: b.book });
  // 選單裡的單位：課本是「課」，700 字表是「組」（字串 key 加 .group）
  const unitKey = (key, list) => (list && list.unit === 'group' ? key + '.group' : key);

  // 每課可出題的詞數：單音節＋多音節（同一個詞不會兩邊都算）
  const lessonWords = (lesson) => lesson.n.single + lesson.n.phrase;

  function stageName(id) {
    const key = 'wordlist.stage.' + id;
    const text = t(key);
    if (text !== key) return text;
    const stage = index.stages.find((s) => s.id === id);
    return stage ? stage.name : id;
  }

  // 目前設定的詞表；課本詞表已不存在（例如資料被移除）時當作流行歌常用詞
  function current() {
    const wl = settings.get().wordList;
    return wl.id === 'pop' || wordLists.find(index, wl.id) ? wl : { id: 'pop', lessons: wordLists.POP_DEFAULT.slice() };
  }

  const popSubName = (k) => t('wordlist.pop.' + k);

  function lessonLookup(list) {
    const map = {};
    list.books.forEach((b) => b.lessons.forEach((l) => { map[l.k] = { book: b.book, lesson: l }; }));
    return map;
  }

  // 詞表按鈕的兩行字：name 詞表名稱、detail 選的子表或課
  function describe(wl) {
    if (wl.id === 'pop') return { name: t('wordlist.pop'), detail: wl.lessons.map(popSubName).join('、') };
    const list = wordLists.find(index, wl.id);
    const map = lessonLookup(list);
    const picked = wl.lessons.map((k) => map[k]).filter(Boolean);
    const books = Array.from(new Set(picked.map((p) => p.book)));
    const named = list.books.find((b) => b.book === books[0]);
    let detail;
    if (picked.length === 1) {
      detail = named && named.name ? picked[0].lesson.name : t('wordlist.value.one', { book: picked[0].book, lesson: picked[0].lesson.name });
    } else if (books.length === 1 && named && named.name) {
      detail = t('wordlist.value.named', { book: named.name, n: picked.length });
    } else if (books.length === 1) {
      detail = t('wordlist.value.book', { book: books[0], n: picked.length });
    } else {
      detail = t(unitKey('wordlist.value.many', list), { n: picked.length });
    }
    return { name: `${stageName(list.stage)} ${list.name}`, detail };
  }

  // ---------- 練習卡片：目前詞表在這項練習沒有題目時標示出來 ----------

  function updateCards() {
    const wl = current();
    document.querySelectorAll('.practice-card').forEach((card) => {
      const type = card.dataset.type;
      const unit = UNIT_OF[type][settings.get().level[type]];
      const n = wordLists.count(index, wl, unit);
      let note = card.querySelector('.unit-note');
      if (n !== 0) {
        card.classList.remove('is-empty');
        if (note) note.remove();
        return;
      }
      if (!note) {
        note = document.createElement('p');
        note.className = 'unit-note';
        card.querySelector('.unit-body').appendChild(note);
      }
      note.textContent = t('wordlist.card.empty');
      card.classList.add('is-empty');
    });
  }

  // 沒有題目的練習不能點進去
  document.querySelectorAll('.practice-link').forEach((link) => {
    link.addEventListener('click', (e) => {
      if (link.closest('.practice-card').classList.contains('is-empty')) e.preventDefault();
    });
  });

  // ---------- 選單 ----------

  function optionRow(id, name, desc, unverified) {
    const on = draft.id === id;
    return `<button type="button" class="setting-row wordlist-option" role="radio" aria-checked="${on}" data-list="${esc(id)}">
        <span class="wordlist-radio" aria-hidden="true"></span>
        <span class="setting-text">
          <span class="setting-name">${esc(name)}${unverified ? `<span class="wordlist-unverified">${esc(t('wordlist.unverified'))}</span>` : ''}</span>
          <span class="setting-desc">${esc(desc)}</span>
        </span>
      </button>`;
  }

  // 流行歌常用詞的子表，選了流行歌常用詞才顯示
  function popSubsMarkup() {
    const chips = wordLists.POP_SUBS.map((k) => {
      const on = draft.lessons.has(k);
      return `<button type="button" class="lesson-chip${on ? ' is-active' : ''}" aria-pressed="${on}" data-lesson="${esc(k)}">
          <span class="lesson-chip-name">${esc(popSubName(k))}</span>
          <span class="lesson-chip-topic">${esc(t('wordlist.pop.' + k + '.desc'))}</span>
        </button>`;
    }).join('');
    return `<div class="lesson-grid wordlist-pop-subs">${chips}</div>`;
  }

  function lessonsMarkup(list) {
    const books = list.books.map((b) => {
      const keys = b.lessons.map((l) => l.k);
      const pickedHere = keys.filter((k) => draft.lessons.has(k)).length;
      const all = pickedHere === keys.length;
      const chips = b.lessons.map((l) => {
        const on = draft.lessons.has(l.k);
        return `<button type="button" class="lesson-chip${on ? ' is-active' : ''}" aria-pressed="${on}" data-lesson="${esc(l.k)}">
            <span class="lesson-chip-name">${esc(l.name)}<small>${lessonWords(l)}</small></span>
            <span class="lesson-chip-topic">${esc(l.topic)}</span>
          </button>`;
      }).join('');
      return `<details class="wordlist-book"${pickedHere ? ' open' : ''}>
          <summary>
            <span class="wordlist-book-name">${esc(bookLabel(b))}</span>
            ${pickedHere ? `<span class="wordlist-book-count">${esc(t(unitKey('wordlist.book.picked', list), { n: pickedHere }))}</span>` : ''}
            ${ICON_CHEVRON}
          </summary>
          <div class="wordlist-book-body">
            <button type="button" class="wordlist-book-all" data-book="${b.book}" data-all="${all ? 0 : 1}">${esc(t(all ? 'wordlist.book.clear' : 'wordlist.book.all'))}</button>
            <div class="lesson-grid">${chips}</div>
          </div>
        </details>`;
    }).join('');
    return `<p class="review-title wordlist-section">${esc(t(unitKey('wordlist.lessons', list)))}</p>${books}`;
  }

  function renderSheet() {
    const openBooks = new Set(Array.from(el.body.querySelectorAll('details[open] [data-book]')).map((b) => b.dataset.book));
    let html = `<div class="settings card wordlist-options" role="radiogroup" aria-label="${esc(t('wordlist.title'))}">
        ${optionRow('pop', t('wordlist.pop'), t('wordlist.pop.desc'))}
      </div>`;
    if (draft.id === 'pop') html += popSubsMarkup();
    index.stages.forEach((stage) => {
      const lists = index.lists.filter((l) => l.stage === stage.id);
      if (!lists.length) return;
      html += `<p class="review-title wordlist-section">${esc(stageName(stage.id))}</p>
        <div class="settings card wordlist-options" role="radiogroup" aria-label="${esc(stageName(stage.id))}">
          ${lists.map((l) => optionRow(l.id, l.name, t(unitKey('wordlist.list.desc', l), {
            books: l.books.length, n: l.total, groups: l.books.reduce((sum, b) => sum + b.lessons.length, 0),
          }), l.unverified)).join('')}
        </div>`;
    });
    const list = wordLists.find(index, draft.id);
    if (list) html += lessonsMarkup(list);
    el.body.innerHTML = html;
    // 重畫後保留使用者手動展開的冊
    openBooks.forEach((b) => {
      const btn = el.body.querySelector(`[data-book="${b}"]`);
      if (btn) btn.closest('details').open = true;
    });
    renderSummary(list);
  }

  function renderSummary(list) {
    if (!list) {
      const none = draft.lessons.size === 0;
      el.summary.textContent = t(none ? 'wordlist.summary.none.pop' : 'wordlist.summary.pop');
      el.done.disabled = none;
      el.share.disabled = none;
      return;
    }
    const map = lessonLookup(list);
    const picked = Array.from(draft.lessons).map((k) => map[k]).filter(Boolean);
    const words = picked.reduce((sum, p) => sum + lessonWords(p.lesson), 0);
    el.summary.textContent = picked.length
      ? t(unitKey('wordlist.summary', list), { lessons: picked.length, n: words })
      : t(unitKey('wordlist.summary.none', list));
    el.done.disabled = picked.length === 0;
    el.share.disabled = picked.length === 0;
  }

  el.body.addEventListener('click', (e) => {
    const option = e.target.closest('[data-list]');
    const chip = e.target.closest('[data-lesson]');
    const all = e.target.closest('.wordlist-book-all');
    if (option) {
      const id = option.dataset.list;
      if (id === draft.id) return;
      // 換回原本設定的詞表時，沿用原本選的課
      const saved = settings.get().wordList;
      const fallback = id === 'pop' ? wordLists.POP_DEFAULT : [];
      draft = { id, lessons: new Set(saved.id === id ? saved.lessons : fallback) };
      renderSheet();
    } else if (chip) {
      const k = chip.dataset.lesson;
      if (draft.lessons.has(k)) draft.lessons.delete(k);
      else draft.lessons.add(k);
      renderSheet();
    } else if (all) {
      const list = wordLists.find(index, draft.id);
      const book = list.books.find((b) => String(b.book) === all.dataset.book);
      book.lessons.forEach((l) => {
        if (all.dataset.all === '1') draft.lessons.add(l.k);
        else draft.lessons.delete(l.k);
      });
      renderSheet();
    }
  });

  function open(btn) {
    opener = btn || null;
    const wl = current();
    draft = { id: wl.id, lessons: new Set(wl.lessons) };
    el.body.textContent = '';
    renderSheet();
    el.sheet.hidden = false;
    if (opener) opener.setAttribute('aria-expanded', 'true');
  }

  function close() {
    el.sheet.hidden = true;
    if (opener) opener.setAttribute('aria-expanded', 'false');
  }

  // 詞表所有的課（或子表），照題庫順序
  const allLessons = (list) => (list ? list.books.flatMap((b) => b.lessons.map((l) => l.k)) : wordLists.POP_SUBS);

  function apply(wl) {
    settings.set({ wordList: wl });
    render();
    document.dispatchEvent(new CustomEvent('lian-wordlist:change'));
  }

  el.done.addEventListener('click', () => {
    // 照題庫順序存，顯示時才會依冊、課排列
    const list = wordLists.find(index, draft.id);
    const lessons = allLessons(list).filter((k) => draft.lessons.has(k));
    apply({ id: list ? draft.id : 'pop', lessons });
    close();
  });
  buttons.forEach((btn) => btn.addEventListener('click', () => (el.sheet.hidden ? open(btn) : close())));
  el.sheet.addEventListener('click', (e) => { if (e.target === el.sheet) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.sheet.hidden) close(); });

  function render() {
    if (!index) return;
    const { name, detail } = describe(current());
    buttons.forEach((btn) => {
      btn.querySelector('.wordlist-value').textContent = name;
      btn.querySelector('.wordlist-detail').textContent = detail;
    });
    updateCards();
  }

  // 難度切換、從練習頁返回時重新計算卡片
  document.addEventListener('lian-levels:apply', render);
  window.addEventListener('pageshow', render);

  // ---------- 網址參數：?list=詞表&lessons=課,課 ----------
  // lessons 可以只寫冊號代表整冊，例如 ?list=kangxuan&lessons=1,2-3；流行歌常用詞寫子表，例如 ?list=pop&lessons=di,a

  function parseUrl() {
    const params = new URLSearchParams(location.search);
    const id = params.get('list');
    if (!id) return null;
    const list = wordLists.find(index, id);
    if (id !== 'pop' && !list) return null;
    const all = allLessons(list);
    const wanted = new Set();
    (params.get('lessons') || '').split(',').map((x) => x.trim()).filter(Boolean).forEach((part) => {
      if (all.includes(part)) wanted.add(part);
      else if (list) {
        const book = list.books.find((b) => String(b.book) === part);
        if (book) book.lessons.forEach((l) => wanted.add(l.k));
      }
    });
    const lessons = all.filter((k) => wanted.has(k));
    return lessons.length ? { id, lessons } : null;
  }

  // 套用後把參數拿掉，重新整理才不會蓋掉之後在選單裡的選擇
  function clearUrlParams() {
    const params = new URLSearchParams(location.search);
    if (!params.has('list') && !params.has('lessons')) return;
    params.delete('list');
    params.delete('lessons');
    const search = params.toString();
    history.replaceState(history.state, '', location.pathname + (search ? '?' + search : '') + location.hash);
  }

  // 分享用的網址：整冊都選的只寫冊號
  function shareUrl() {
    const list = wordLists.find(index, draft.id);
    let parts;
    if (list) {
      parts = [];
      list.books.forEach((b) => {
        const keys = b.lessons.map((l) => l.k);
        const picked = keys.filter((k) => draft.lessons.has(k));
        if (picked.length && picked.length === keys.length) parts.push(String(b.book));
        else parts.push(...picked);
      });
    } else {
      parts = wordLists.POP_SUBS.filter((k) => draft.lessons.has(k));
    }
    const params = new URLSearchParams({ list: list ? list.id : 'pop', lessons: parts.join(',') });
    return `${location.origin}${location.pathname}?${params.toString().replace(/%2C/g, ',')}`;
  }

  let shareTimer = null;
  el.share.title = t('wordlist.share');
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise((resolve, reject) => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) resolve(); else reject(new Error('copy failed'));
    });
  }

  el.share.addEventListener('click', () => {
    const url = shareUrl();
    copyText(url).then(() => {
      // 圖示換成打勾，2 秒後換回
      el.share.classList.add('is-copied');
      el.share.setAttribute('aria-label', t('wordlist.share.done'));
      clearTimeout(shareTimer);
      shareTimer = setTimeout(() => {
        el.share.classList.remove('is-copied');
        el.share.setAttribute('aria-label', t('wordlist.share'));
      }, 2000);
    }).catch(() => {
      // 無法寫入剪貼簿時讓使用者自己複製
      window.prompt(t('wordlist.share'), url);
    });
  });

  // 沒有課本詞表資料時不顯示按鈕，只用流行歌常用詞
  wordLists.loadIndex().then((data) => {
    if (!data || !data.lists || !data.lists.length) return;
    index = data;
    buttons.forEach((btn) => { btn.hidden = false; });
    const fromUrl = parseUrl();
    clearUrlParams();
    if (fromUrl) apply(fromUrl);
    else render();
  });
})();
