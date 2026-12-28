// Extends data/daily.json so every day has its own set of questions.
// Runs in GitHub Actions once a day (see .github/workflows/daily.yml) and can be run by hand:
//   node scripts/build-daily.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const TZ = 'Asia/Qatar';
const QUIZ = 'questions.json';
const DAILY = 'daily.json';

const bank = JSON.parse(readFileSync(QUIZ, 'utf8'));
const all = bank.phases.flatMap((p) => p.topics.flatMap((t) => t.items.map((q) => q.id)));
const cfg = JSON.parse(readFileSync(DAILY, 'utf8'));

cfg.timezone = cfg.timezone || TZ;
cfg.perDay = cfg.perDay || 5;
cfg.round = cfg.round || 1;
cfg.start = cfg.start || todayISO();
cfg.entries = Array.isArray(cfg.entries) ? cfg.entries : [];

if (!Array.isArray(cfg.order) || cfg.order.length !== all.length) {
  cfg.order = shuffle(all, 1000 + cfg.round);
}

const daysPerRound = Math.max(1, Math.floor(all.length / cfg.perDay));

function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: cfg.timezone || TZ }).format(new Date());
}
function parseISO(iso) { return new Date(iso + 'T00:00:00Z'); }
function addDays(iso, n) {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(list, seed) {
  const rnd = mulberry32(seed);
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Fill every day up to tomorrow, so a missed run never leaves a gap.
const last = cfg.entries.length ? cfg.entries[cfg.entries.length - 1].date : addDays(cfg.start, -1);
let date = addDays(last, 1);
const target = addDays(todayISO(), 1);
let added = 0;

while (date <= target) {
  const idx = daysBetween(cfg.start, date);
  const round = Math.floor(idx / daysPerRound);
  if (round !== cfg.round) {
    cfg.round = round;
    cfg.order = shuffle(all, 1000 + round); // new shuffle each time the bank is used up
  }
  const pos = idx % daysPerRound;
  const begin = (pos * cfg.perDay) % all.length;
  const ids = Array.from({ length: cfg.perDay }, (_, k) => cfg.order[(begin + k) % all.length]);
  cfg.entries.push({ date, ids });
  added++;
  date = addDays(date, 1);
}

cfg.updated = new Date().toISOString();
writeFileSync(DAILY, JSON.stringify(cfg, null, 2) + '\n');
console.log('days added:', added, '| entries:', cfg.entries.length, '| round:', cfg.round, '| last:', cfg.entries[cfg.entries.length - 1].date);
