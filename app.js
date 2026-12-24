(() => {
  'use strict';
  const ALL = window.QUESTIONS;
  const BY_ID = new Map(ALL.map(q => [q.id, q]));
  const L = 'ABCD';
  const app = document.getElementById('app');
  const live = document.getElementById('live');

  // ---- Lưu trong trình duyệt (không cần DB) ----
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem('iotquiz.' + k)) ?? d; } catch { return d; } };
  const save = (k, v) => { try { v == null ? localStorage.removeItem('iotquiz.' + k) : localStorage.setItem('iotquiz.' + k, JSON.stringify(v)); } catch { /* trình duyệt chặn lưu: vẫn làm bài được */ } };
  const wrongIds = () => load('wrong', []).filter(id => BY_ID.has(id));
  const markWrong = (id, isWrong) => {
    const s = new Set(wrongIds());
    isWrong ? s.add(id) : s.delete(id);
    save('wrong', [...s]);
  };

  // ---- Tiện ích ----
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'checked' || k === 'disabled') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...kids.flat().filter(x => x != null && x !== false));
    return el;
  }
  const show = el => { app.replaceChildren(el); window.scrollTo(0, 0); };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const clock = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; };
  const source = q => q.src === 'pdf' ? `PDF · Câu ${q.n} · CLO ${q.clo}` : `Word · Câu ${q.n}`;

  // ---- Phiên làm bài ----
  // S = { mode, limit (giây, 0 = không giới hạn), items: [{ id, perm }], ans: [vị trí gốc | null], i, elapsed, streak, best }
  let S = null, lastTick = 0, screen = 'home', asking = false;

  const isRight = i => S.ans[i] === BY_ID.get(S.items[i].id).a;
  const countRight = () => S.items.filter((_, i) => isRight(i)).length;
  const countDone = () => S.ans.filter(a => a != null).length;
  const persist = () => save('session', S);

  function start(questions, cfg) {
    const qs = cfg.mixQ ? shuffle([...questions]) : [...questions];
    const items = qs.slice(0, cfg.count || qs.length).map(q => ({ id: q.id, perm: cfg.mixA ? shuffle([0, 1, 2, 3]) : [0, 1, 2, 3] }));
    S = { mode: cfg.mode, limit: cfg.mode === 'exam' ? cfg.minutes * 60 : 0, items, ans: items.map(() => null), i: 0, elapsed: 0, streak: 0, best: 0 };
    openPlay();
  }
  function openPlay() { screen = 'play'; asking = false; lastTick = Date.now(); persist(); renderPlay(true); }

  setInterval(() => {
    if (screen !== 'play') return;
    const now = Date.now();
    S.elapsed += (now - lastTick) / 1000; lastTick = now;
    persist();
    if (S.limit && S.elapsed >= S.limit) { S.elapsed = S.limit; return finish(); }
    const t = document.getElementById('time');
    if (t) t.textContent = timeText();
  }, 1000);
  const timeText = () => S.limit ? `Còn ${clock(S.limit - S.elapsed)}` : clock(S.elapsed);

  function choose(pos) {
    const it = S.items[S.i], orig = it.perm[pos];
    if (S.mode === 'practice') {
      if (S.ans[S.i] != null) return;
      S.ans[S.i] = orig;
      const ok = isRight(S.i);
      S.streak = ok ? S.streak + 1 : 0;
      S.best = Math.max(S.best, S.streak);
      markWrong(it.id, !ok);
      live.textContent = ok ? 'Đúng' : 'Sai';
    } else S.ans[S.i] = orig;
    persist();
    renderPlay();
    if (S.mode === 'practice') document.getElementById('next').focus();
    else app.querySelectorAll('.tile')[pos].focus();
  }
  function go(i) { if (i < 0 || i >= S.items.length) return; S.i = i; asking = false; persist(); renderPlay(true); }
  function next() {
    if (S.mode === 'practice' && S.ans[S.i] == null) return;
    if (S.i < S.items.length - 1) go(S.i + 1);
    else if (S.mode === 'practice') finish();
    else ask();
  }
  function ask() { asking = true; renderPlay(); document.getElementById('submit').focus(); }
  function finish() {
    if (S.mode === 'exam') S.items.forEach((it, i) => { if (S.ans[i] != null) markWrong(it.id, !isRight(i)); });
    screen = 'result';
    save('session', null);
    renderResult();
  }

  // ---- Trang chủ ----
  function renderHome() {
    screen = 'home';
    const cfg = { set: 'all', clo: '', count: 0, mode: 'practice', minutes: 60, mixQ: true, mixA: true, ...load('cfg', {}) };
    const wrong = wrongIds();
    if (cfg.set === 'wrong' && !wrong.length) cfg.set = 'all';
    const pool = () => cfg.set === 'wrong' ? wrong.map(id => BY_ID.get(id))
      : cfg.set === 'all' ? ALL
      : ALL.filter(q => q.src === cfg.set && (cfg.set !== 'pdf' || !cfg.clo || q.clo[0] === cfg.clo));
    const n = f => ALL.filter(f).length;

    const radio = (name, value, title, sub, disabled) => h('label', { class: 'opt' },
      h('input', { type: 'radio', name, value, checked: String(cfg[name]) === String(value), disabled, onchange: () => { cfg[name] = value; sync(); } }),
      h('span', null, h('b', null, title), sub && h('small', null, sub)));
    const check = (name, text) => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: cfg[name], onchange: e => { cfg[name] = e.target.checked; sync(); } }), text);

    const cloBox = h('fieldset', null, h('legend', null, 'Phần trong PDF'),
      h('div', { class: 'opts small' }, radio('clo', '', 'Tất cả', '240 câu'),
        ['1', '2', '3', '4', '5'].map(c => radio('clo', c, `CLO ${c}`, `${n(q => q.src === 'pdf' && q.clo[0] === c)} câu`))));
    const timeBox = h('fieldset', null, h('legend', null, 'Thời gian thi'),
      h('div', { class: 'opts small' }, [15, 30, 45, 60, 90].map(m => radio('minutes', m, `${m} phút`)), radio('minutes', 0, 'Không giới hạn')));
    const go = h('button', { class: 'btn main', type: 'submit' });
    function sync() {
      cloBox.hidden = cfg.set !== 'pdf';
      timeBox.hidden = cfg.mode !== 'exam';
      const total = pool().length;
      go.textContent = `Bắt đầu ${cfg.count ? Math.min(cfg.count, total) : total} câu`;
      save('cfg', cfg);
    }

    const old = load('session', null);
    const canResume = old && old.items?.length && old.items.every(it => BY_ID.has(it.id));
    show(h('form', { class: 'wrap home', onsubmit: e => { e.preventDefault(); start(pool(), cfg); } },
      h('h1', null, 'Ôn trắc nghiệm IoT'),
      h('p', { class: 'sub' }, `${ALL.length} câu: ${n(q => q.src === 'pdf')} câu từ PDF và ${n(q => q.src === 'docx')} câu từ Word.`),
      canResume && h('div', { class: 'resume' },
        h('p', null, `Bạn còn bài đang làm dở: ${old.ans.filter(a => a != null).length}/${old.items.length} câu.`),
        h('button', { class: 'btn', type: 'button', onclick: () => { S = old; openPlay(); } }, 'Làm tiếp')),
      h('fieldset', null, h('legend', null, 'Bộ câu hỏi'), h('div', { class: 'opts' },
        radio('set', 'all', 'Tất cả', `${ALL.length} câu`),
        radio('set', 'pdf', 'PDF ôn tập', `${n(q => q.src === 'pdf')} câu`),
        radio('set', 'docx', 'Bài kiểm tra Word', `${n(q => q.src === 'docx')} câu`),
        radio('set', 'wrong', 'Câu từng làm sai', wrong.length ? `${wrong.length} câu` : 'Chưa có câu nào', !wrong.length))),
      cloBox,
      h('fieldset', null, h('legend', null, 'Chế độ'), h('div', { class: 'opts' },
        radio('mode', 'practice', 'Luyện tập', 'Biết đúng sai và xem giải thích ngay sau mỗi câu'),
        radio('mode', 'exam', 'Thi thử', 'Nộp bài xong mới biết điểm và xem giải thích'))),
      timeBox,
      h('fieldset', null, h('legend', null, 'Số câu'), h('div', { class: 'opts small' },
        [10, 20, 40, 60, 100].map(c => radio('count', c, `${c}`)), radio('count', 0, 'Tất cả'))),
      h('fieldset', null, h('legend', null, 'Xáo trộn'), check('mixQ', 'Xáo thứ tự câu hỏi'), check('mixA', 'Xáo vị trí đáp án')),
      go));
    sync();
  }

  // ---- Làm bài ----
  function renderPlay(focusQuestion) {
    const it = S.items[S.i], q = BY_ID.get(it.id), ans = S.ans[S.i], total = S.items.length;
    const practice = S.mode === 'practice', locked = practice && ans != null, last = S.i === total - 1;
    const right = practice ? countRight() : 0, done = countDone();

    const tiles = it.perm.map((orig, pos) => {
      let cls = 'tile', mark = L[pos], state = '';
      if (locked) {
        if (orig === q.a) { cls += ' right'; mark = '✓'; state = 'Đáp án đúng: '; }
        else if (orig === ans) { cls += ' wrong'; mark = '✕'; state = 'Bạn chọn sai: '; }
        else cls += ' dim';
      } else if (orig === ans) cls += ' pick';
      return h('button', { class: cls, type: 'button', disabled: locked, 'aria-pressed': practice ? null : String(orig === ans), onclick: () => choose(pos) },
        h('span', { class: 'k', 'aria-hidden': 'true' }, mark), h('span', null, state && h('span', { class: 'sr' }, state), q.o[orig]));
    });

    const title = h('h1', { tabindex: '-1' }, q.q);
    const grid = !practice && h('nav', { class: 'nums', 'aria-label': 'Danh sách câu' }, S.items.map((_, i) =>
      h('button', { type: 'button', class: S.ans[i] != null && 'done', 'aria-current': i === S.i && 'true', 'aria-label': `Câu ${i + 1}${S.ans[i] != null ? ', đã chọn' : ''}`, onclick: () => go(i) }, String(i + 1))));
    const scroll = app.querySelector('.nums')?.scrollTop || 0;

    const view = h('div', { class: 'play' },
      h('div', { class: practice ? 'top two' : 'top' },
        h('button', { class: 'btn', type: 'button', onclick: () => { persist(); renderHome(); } }, 'Thoát'),
        h('span', { class: 'stat' }, `Câu ${S.i + 1}/${total}`),
        h('span', { class: 'stat', id: 'time' }, timeText()),
        practice ? [h('span', { class: 'stat ok push' }, `Đúng ${right}`), h('span', { class: 'stat bad' }, `Sai ${done - right}`), S.streak > 1 && h('span', { class: 'stat fire' }, `🔥 ${S.streak} câu liên tiếp`),
             h('button', { class: 'btn end', type: 'button', onclick: finish, disabled: !done }, 'Kết thúc')]
          : h('span', { class: 'stat push' }, `Đã chọn ${done}/${total}`)),
      h('div', { class: 'bar' }, h('i', { style: `width:${done / total * 100}%` })),
      h('section', { class: 'card' }, h('p', { class: 'src' }, source(q)), title),
      h('div', { class: 'tiles' }, tiles),
      locked && h('details', { class: 'why', open: true }, h('summary', null, 'Giải thích'), h('p', null, q.e), q.note && h('p', { class: 'note' }, `⚠ ${q.note}`)),
      asking && h('div', { class: 'ask' },
        h('p', null, done < total ? `Còn ${total - done} câu chưa chọn. Nộp bài luôn?` : 'Bạn đã chọn hết các câu. Nộp bài?'),
        h('button', { class: 'btn main', id: 'submit', type: 'button', onclick: finish }, 'Nộp bài'),
        h('button', { class: 'btn', type: 'button', onclick: () => { asking = false; renderPlay(true); } }, 'Làm tiếp')),
      h('div', { class: 'foot' },
        practice
          ? [locked && h('p', { class: 'verdict ' + (isRight(S.i) ? 'ok' : 'bad') }, isRight(S.i) ? 'Chính xác!' : 'Chưa đúng'),
             h('button', { class: 'btn main push', id: 'next', type: 'button', disabled: !locked, onclick: next }, last ? 'Xem kết quả' : 'Câu tiếp')]
          : [h('button', { class: 'btn', type: 'button', disabled: S.i === 0, onclick: () => go(S.i - 1) }, 'Câu trước'),
             h('button', { class: 'btn', type: 'button', disabled: last, onclick: () => go(S.i + 1) }, 'Câu tiếp'),
             !asking && h('button', { class: 'btn main push', type: 'button', onclick: ask }, 'Nộp bài')]),
      grid);

    if (focusQuestion) { show(view); title.focus({ preventScroll: true }); } else app.replaceChildren(view);
    if (grid) {
      grid.scrollTop = scroll;
      const c = grid.querySelector('[aria-current]');
      if (c.offsetTop < grid.scrollTop + grid.offsetTop || c.offsetTop + c.offsetHeight > grid.scrollTop + grid.offsetTop + grid.clientHeight) grid.scrollTop = c.offsetTop - grid.offsetTop - 60;
    }
  }

  // ---- Kết quả: giải thích gập sẵn, bấm mới mở ----
  function renderResult() {
    // Luyện tập kết thúc sớm: chỉ chấm các câu đã làm.
    const idx = S.items.map((_, i) => i).filter(i => S.mode === 'exam' || S.ans[i] != null);
    const right = idx.filter(isRight).length, wrongIdx = idx.filter(i => !isRight(i));
    const point = idx.length ? Math.round(right / idx.length * 100) / 10 : 0;
    const skipped = idx.filter(i => S.ans[i] == null).length;
    const list = h('div');
    const cards = new Map(idx.map(i => [i, reviewCard(i)]));
    let filter = 'all';
    const tabs = [['all', `Tất cả (${idx.length})`], ['wrong', `Sai hoặc bỏ trống (${wrongIdx.length})`]].map(([k, t]) =>
      h('button', { class: 'btn', type: 'button', 'data-k': k, onclick: () => { filter = k; draw(); } }, t));
    function draw() {
      tabs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === filter)));
      const ids = filter === 'all' ? idx : wrongIdx;
      list.replaceChildren(...(ids.length ? ids.map(i => cards.get(i)) : [h('p', null, 'Không có câu nào sai.')]));
    }
    const title = h('h1', { tabindex: '-1' }, 'Kết quả');
    show(h('div', { class: 'wrap' }, title,
      h('div', { class: 'score' }, h('strong', null, String(point).replace('.', ',')),
        h('p', null, `trên thang 10. Đúng ${right}/${idx.length} câu trong ${clock(S.elapsed)}.`,
          skipped > 0 && ` Bỏ trống ${skipped} câu.`, S.best > 1 && ` Đúng liên tiếp nhiều nhất ${S.best} câu.`)),
      h('div', { class: 'row' },
        wrongIdx.length > 0 && h('button', { class: 'btn main', type: 'button', onclick: () => start(wrongIdx.map(i => BY_ID.get(S.items[i].id)), { mode: 'practice', mixQ: true, mixA: true }) }, `Làm lại ${wrongIdx.length} câu sai`),
        h('button', { class: 'btn' + (wrongIdx.length ? '' : ' main'), type: 'button', onclick: renderHome }, 'Về trang chủ')),
      h('div', { class: 'row filters' }, tabs), list));
    draw();
    title.focus({ preventScroll: true });
  }
  function reviewCard(i) {
    const { id, perm } = S.items[i], q = BY_ID.get(id), ans = S.ans[i], ok = isRight(i);
    return h('article', { class: 'item' + (ok ? '' : ' no') },
      h('p', { class: 'src' }, `${i + 1}. `, h('b', null, ok ? 'Đúng' : ans == null ? 'Bỏ trống' : 'Sai'), ` · ${source(q)}`),
      h('h2', null, q.q),
      h('ul', null, perm.map((orig, pos) => h('li', { class: orig === q.a ? 'right' : orig === ans ? 'wrong' : null },
        `${L[pos]}. ${q.o[orig]}`, orig === q.a && h('em', null, '✓ Đáp án đúng'), orig === ans && orig !== q.a && h('em', null, '✕ Bạn chọn')))),
      q.note && h('p', { class: 'note' }, `⚠ ${q.note}`),
      h('details', null, h('summary', null, 'Xem giải thích'), h('p', null, q.e)));
  }

  // ---- Phím tắt: 1-4 hoặc A-D để chọn, Enter hoặc → để qua câu ----
  document.addEventListener('keydown', e => {
    if (screen !== 'play' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toUpperCase();
    const pos = '1234'.includes(k) ? '1234'.indexOf(k) : L.indexOf(k);
    if (k.length === 1 && pos >= 0) { e.preventDefault(); choose(pos); }
    else if (k === 'ARROWRIGHT' || (k === 'ENTER' && !e.target.closest('button,summary'))) { e.preventDefault(); next(); }
    else if (k === 'ARROWLEFT' && S.mode === 'exam') { e.preventDefault(); go(S.i - 1); }
  });

  renderHome();
})();
