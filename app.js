'use strict';

const TZ = 'Asia/Qatar';
const KEY = 'gbd.v1';
const PER_DAY_DEFAULT = 5;

const state = {
  bank: null,
  daily: null,
  flat: [],
  byId: new Map(),
  answers: {},
  history: {},
  revealed: new Set(),
  tab: 'today',
  filter: 'all',
  limit: 20,
  day: null
};

/* ---------- dates ---------- */
function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}
function parseISO(iso) { return new Date(iso + 'T00:00:00Z'); }
function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
function longDate(iso) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
  }).format(parseISO(iso));
}
function shortDate(iso) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(parseISO(iso));
}
function minutesToMidnight() {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false
  }).format(new Date()).split(':');
  return 24 * 60 - (Number(p[0]) * 60 + Number(p[1]));
}

/* ---------- storage ---------- */
function loadAnswers() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    state.answers = raw && typeof raw.answers === 'object' && raw.answers ? raw.answers : {};
    state.history = raw && typeof raw.history === 'object' && raw.history ? raw.history : {};
    // older saves kept only the latest answer per question; rebuild the day log from it
    if (!Object.keys(state.history).length) {
      for (const id of Object.keys(state.answers)) {
        const a = state.answers[id];
        if (!a || !a.at) continue;
        state.history[a.at] = state.history[a.at] || {};
        state.history[a.at][id] = { pick: a.pick, correct: a.correct };
      }
    }
  } catch (e) { state.answers = {}; state.history = {}; }
}
function saveAnswers() {
  try { localStorage.setItem(KEY, JSON.stringify({ answers: state.answers, history: state.history })); } catch (e) {}
}

/* ---------- bank ---------- */
function buildIndex() {
  state.flat = [];
  state.byId.clear();
  for (const phase of state.bank.phases) {
    for (const topic of phase.topics) {
      for (const q of topic.items) {
        const item = { ...q, phase: phase.slug, phaseNav: phase.nav, topic: topic.label };
        state.flat.push(item);
        state.byId.set(q.id, item);
      }
    }
  }
}

function setFor(date) {
  if (state.daily && Array.isArray(state.daily.entries)) {
    const hit = state.daily.entries.find((e) => e.date === date);
    if (hit && Array.isArray(hit.ids) && hit.ids.length) return hit.ids.slice();
  }
  const order = (state.daily && Array.isArray(state.daily.order) && state.daily.order.length)
    ? state.daily.order : state.flat.map((q) => q.id);
  const perDay = (state.daily && state.daily.perDay) || PER_DAY_DEFAULT;
  const start = (state.daily && state.daily.start) || '2026-12-28';
  const n = order.length;
  const daysPerRound = Math.max(1, Math.floor(n / perDay));
  const idx = daysBetween(start, date);
  const pos = ((idx % daysPerRound) + daysPerRound) % daysPerRound;
  const begin = (pos * perDay) % n;
  const ids = [];
  for (let k = 0; k < perDay; k++) ids.push(order[(begin + k) % n]);
  return ids;
}

function questionsFor(date) {
  return setFor(date).map((id) => state.byId.get(id)).filter(Boolean);
}

function ansFor(id, date) {
  const day = state.history[date];
  return day && day[id] ? day[id] : null;
}
function doneOn(date) {
  const qs = questionsFor(date);
  if (!qs.length) return { done: 0, total: 0, complete: false };
  const done = qs.filter((q) => ansFor(q.id, date)).length;
  return { done, total: qs.length, complete: done === qs.length };
}
function streak() {
  let day = todayISO();
  if (!doneOn(day).complete) day = addDays(day, -1);
  let n = 0;
  while (doneOn(day).complete) { n++; day = addDays(day, -1); }
  return n;
}
function addDays(iso, n) {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/* ---------- html ---------- */
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function cardHTML(q, num, date) {
  const a = ansFor(q.id, date);
  const revealed = state.revealed.has(q.id);
  const showWhy = !!a || revealed;
  const opts = q.options.map((o, i) => {
    let cls = 'opt';
    if (a) {
      if (i === q.answer) cls += ' correct';
      else if (i === a.pick) cls += ' wrong';
    } else if (revealed && i === q.answer) {
      cls += ' correct';
    }
    const dis = a ? ' disabled' : '';
    return '<button class="' + cls + '" data-q="' + esc(q.id) + '" data-pick="' + i + '" data-date="' + esc(date) + '"' + dis + '>' +
      '<span class="key">' + 'ABCD'[i] + '</span><span class="txt">' + esc(o) + '</span></button>';
  }).join('');

  let verdict = '';
  if (a) {
    verdict = a.correct
      ? '<p class="verdict ok">Correct</p>'
      : '<p class="verdict no">Not quite. The answer is ' + 'ABCD'[q.answer] + '.</p>';
  }
  const why = showWhy
    ? (verdict + '<p class="why">' + esc(q.why) + '</p>')
    : '<button class="reveal" data-reveal="' + esc(q.id) + '">Show answer</button>';

  return '<article class="q" id="q-' + esc(q.id) + '" data-num="' + (num || 0) + '">' +
    '<div class="q-top"><span class="tag">' + esc(q.phaseNav) + ' &middot; ' + esc(q.topic) + '</span>' +
    (num ? '<span class="qnum">' + num + '</span>' : '') + '</div>' +
    '<p class="stem">' + esc(q.stem) + '</p>' +
    '<div class="opts">' + opts + '</div>' + why + '</article>';
}

function heroHTML(date) {
  const qs = questionsFor(date);
  const st = doneOn(date);
  const mins = minutesToMidnight();
  const h = Math.floor(mins / 60), m = mins % 60;
  const nextIn = (h > 0 ? h + 'h ' : '') + m + 'm';
  const s = streak();
  const isToday = date === todayISO();
  const head = st.complete ? (isToday ? 'Today is done' : 'That day is done') : "Today's " + qs.length + ' questions';
  return '<section class="hero" id="hero"><h2>' + head + '</h2>' +
    '<p>' + longDate(date) + ' &middot; Doha</p><div class="pills">' +
    '<span class="pill"><strong>' + st.done + '/' + st.total + '</strong> answered</span>' +
    '<span class="pill"><strong>' + s + '</strong> day streak</span>' +
    (isToday ? '<span class="pill">next set in <strong>' + nextIn + '</strong></span>' : '') +
    '</div></section>';
}

function todayView() {
  const date = todayISO();
  const qs = questionsFor(date);
  const st = doneOn(date);
  const total = state.flat.length;
  const dayNo = daysBetween((state.daily && state.daily.start) || date, date) + 1;

  let hero = heroHTML(date);

  let body = qs.map((q, i) => cardHTML(q, i + 1, date)).join('');

  if (st.complete) {
    body += '<button class="more" data-tab="practice">Keep going in Practice &rarr;</button>';
  }

  // earlier days
  const start = (state.daily && state.daily.start) || date;
  const past = [];
  for (let d = addDays(date, -1); d >= start && past.length < 14; d = addDays(d, -1)) past.push(d);
  let history = '';
  if (past.length) {
    history = '<div class="section-title">Earlier days</div>' + past.map((d) => {
      const dd = doneOn(d);
      const label = dd.complete ? dd.total + '/' + dd.total + ' done' : dd.done + '/' + dd.total;
      return '<button class="dayrow" data-day="' + d + '"><span>' + shortDate(d) + '</span>' +
        '<span class="state' + (dd.complete ? ' done' : '') + '">' + label + '</span></button>';
    }).join('');
  }

  return hero + body + history +
    '<p class="empty">Day ' + dayNo + ' of the rotation &middot; ' + total + ' questions in the bank.</p>';
}

function practiceList() {
  const f = state.filter;
  if (f === 'missed') {
    return state.flat.filter((q) => { const a = state.answers[q.id]; return a && !a.correct; });
  }
  if (f === 'all') return state.flat;
  return state.flat.filter((q) => q.phase === f);
}

function practiceView() {
  const chips = [['all', 'All'], ['missed', 'Missed']]
    .concat(state.bank.phases.map((p) => [p.slug, p.nav]));
  const chipHTML = chips.map(([k, label]) =>
    '<button class="chip" data-chip="' + k + '" aria-pressed="' + (state.filter === k) + '">' + esc(label) + '</button>').join('');
  const list = practiceList();
  const date = todayISO();
  const shown = list.slice(0, state.limit);
  let html = '<div class="chips">' + chipHTML + '</div>';
  if (!list.length) {
    html += '<p class="empty">' + (state.filter === 'missed' ? 'No missed questions yet.' : 'Nothing here yet.') + '</p>';
  } else {
    html += shown.map((q, i) => cardHTML(q, i + 1, date)).join('');
    if (list.length > shown.length) {
      html += '<button class="more" data-more="1">Show ' + Math.min(20, list.length - shown.length) + ' more of ' + list.length + '</button>';
    }
  }
  return html;
}

function statsView() {
  const answeredIds = Object.keys(state.answers);
  const answered = answeredIds.length;
  const correct = answeredIds.filter((id) => state.answers[id].correct).length;
  const rate = answered ? Math.round((correct / answered) * 100) : 0;
  const days = Object.keys(state.history).length;
  const missed = answered - correct;

  let bars = '';
  for (const p of state.bank.phases) {
    const qs = state.flat.filter((q) => q.phase === p.slug);
    const a = qs.filter((q) => state.answers[q.id]);
    const c = a.filter((q) => state.answers[q.id].correct).length;
    const pct = a.length ? Math.round((c / a.length) * 100) : 0;
    bars += '<div class="bar-row"><div class="bar-head"><span>' + esc(p.nav) + '</span>' +
      '<span>' + c + '/' + a.length + ' right &middot; ' + a.length + '/' + qs.length + ' seen</span></div>' +
      '<div class="bar"><i style="width:' + pct + '%"></i></div></div>';
  }

  return '<div class="statgrid">' +
    '<div class="stat"><div class="n">' + answered + '/' + state.flat.length + '</div><div class="l">answered</div></div>' +
    '<div class="stat"><div class="n">' + rate + '%</div><div class="l">correct rate</div></div>' +
    '<div class="stat"><div class="n">' + streak() + '</div><div class="l">day streak</div></div>' +
    '<div class="stat"><div class="n">' + days + '</div><div class="l">study days</div></div>' +
    '</div>' +
    '<div class="section-title">By phase</div><div class="bars">' + bars + '</div>' +
    (missed ? '<button class="ghost" data-chip="missed" data-tab="practice">Review ' + missed + ' missed question' + (missed === 1 ? '' : 's') + '</button>' : '') +
    '<button class="ghost" data-reset="1">Reset all progress on this device</button>';
}

function dayView() {
  const date = state.day;
  const qs = questionsFor(date);
  return '<button class="ghost" data-tab="today" style="margin:0 0 14px">&larr; Back to today</button>' +
    heroHTML(date) + qs.map((q, i) => cardHTML(q, i + 1, date)).join('');
}

/* ---------- in-place updates ---------- */
function refreshCard(id, date) {
  const q = state.byId.get(id);
  const node = document.getElementById('q-' + id);
  if (!q || !node) { render(); return; }
  const num = Number(node.dataset.num || 0);
  node.outerHTML = cardHTML(q, num, date);
}
function refreshHero(date) {
  const node = document.getElementById('hero');
  if (!node) return;
  node.outerHTML = heroHTML(date);
}

/* ---------- render ---------- */
function render() {
  if (!state.bank) return;
  const view = document.getElementById('view');
  document.getElementById('dateline').textContent =
    new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ }).format(new Date()) +
    ' \u00b7 Doha';

  if (state.day) view.innerHTML = dayView();
  else if (state.tab === 'practice') view.innerHTML = practiceView();
  else if (state.tab === 'stats') view.innerHTML = statsView();
  else view.innerHTML = todayView();

  document.querySelectorAll('.tab').forEach((t) => {
    t.setAttribute('aria-selected', String(!state.day && t.dataset.tab === state.tab));
  });
  window.scrollTo({ top: 0 });
}

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('button');
  if (!el) return;

  if (el.dataset.pick !== undefined && el.dataset.q) {
    const q = state.byId.get(el.dataset.q);
    if (!q) return;
    const date = el.dataset.date || todayISO();
    if (ansFor(q.id, date)) return;
    const pick = Number(el.dataset.pick);
    const rec = { pick, correct: pick === q.answer };
    state.answers[q.id] = { pick, correct: rec.correct, at: date };
    state.history[date] = state.history[date] || {};
    state.history[date][q.id] = rec;
    saveAnswers();
    refreshCard(q.id, date);
    refreshHero(state.day || date);
    return;
  }

  if (el.dataset.reveal) {
    state.revealed.add(el.dataset.reveal);
    const card = el.closest('.q');
    const opt = card ? card.querySelector('.opt') : null;
    refreshCard(el.dataset.reveal, (opt && opt.dataset.date) || state.day || todayISO());
    return;
  }

  if (el.dataset.chip) {
    state.filter = el.dataset.chip;
    state.limit = 20;
    if (el.dataset.tab) state.tab = el.dataset.tab;
    state.day = null;
    render();
    return;
  }

  if (el.dataset.tab) {
    state.tab = el.dataset.tab;
    state.day = null;
    state.limit = 20;
    syncURL();
    render();
    return;
  }

  if (el.dataset.day) {
    state.day = el.dataset.day;
    syncURL();
    render();
    return;
  }

  if (el.dataset.more) {
    state.limit += 20;
    render();
    return;
  }

  if (el.dataset.reset) {
    if (window.confirm('Clear all answers saved on this device?')) {
      state.answers = {};
      state.history = {};
      saveAnswers();
      render();
    }
  }
});

function syncURL() {
  const p = new URLSearchParams();
  if (state.day) p.set('day', state.day);
  else if (state.tab !== 'today') p.set('tab', state.tab);
  const qs = p.toString();
  try { history.replaceState(null, '', qs ? '?' + qs : location.pathname); } catch (e) {}
}

function readURL() {
  const p = new URLSearchParams(location.search);
  const tab = p.get('tab');
  if (tab === 'practice' || tab === 'stats' || tab === 'today') state.tab = tab;
  const day = p.get('day');
  if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) state.day = day;
}

/* ---------- boot ---------- */
async function boot() {
  loadAnswers();
  readURL();
  try {
    const res = await fetch('questions.json', { cache: 'no-store' });
    state.bank = await res.json();
  } catch (e) {
    document.getElementById('view').innerHTML = '<p class="empty">Could not load the question bank. Check the connection and reload.</p>';
    return;
  }
  buildIndex();
  try {
    const dres = await fetch('daily.json', { cache: 'no-store' });
    state.daily = await dres.json();
  } catch (e) { state.daily = null; }
  render();
}

boot();
