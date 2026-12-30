// Pure calculations. No screen or database code here, so all of it can be tested.
import { habitOn, weekDays, REASONS } from './reminders.js';

export const SPEND_CATEGORIES = ['Groceries', 'Subscriptions', 'Internet and data', 'Bills and estate dues', 'Transport',
  'Eating out', 'Gifts', 'Personal care', 'Health', 'Work', 'Savings', 'Bank charges', 'Other'];
export const INCOME_CATEGORIES = ['Salary', 'Side gig', 'Gift or support', 'Refund', 'Other income'];
export const TRANSFER = 'My own transfer';

export const naira = (n) => {
  const v = Math.round(Number(n || 0) * 100) / 100;
  return (v < 0 ? '-' : '') + '₦' + Math.abs(v).toLocaleString('en-NG', { maximumFractionDigits: v % 1 ? 2 : 0, minimumFractionDigits: v % 1 ? 2 : 0 });
};

export function parseAmount(text) {
  const m = /^\s*(?:₦|NGN|N)?\s*([\d,]*\.?\d+)\s*(k|m)?\s*$/i.exec(String(text ?? ''));
  if (!m) return 0;
  const n = Number(m[1].replace(/,/g, '')) * ({ k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = (d = new Date()) => dayKey(d).slice(0, 7);
export const fromKey = (key) => { const [y, m, d = 1] = key.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (key, n) => { const d = fromKey(key); d.setDate(d.getDate() + n); return dayKey(d); };
export const addMonths = (month, n) => { const d = fromKey(month); d.setMonth(d.getMonth() + n); return monthKey(d); };

// The money month starts on payday. With payday on the 25th, "January" runs from
// 25 December to 24 January, so a salary pays for the month it is meant for.
export function moneyRange(month, payday = 25) {
  const start = (m) => { const d = fromKey(m); return `${m}-${pad(Math.min(payday, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))}`; };
  const first = payday > 15 ? addMonths(month, -1) : month;
  return { from: start(first), to: addDays(start(addMonths(first, 1)), -1) };
}
export function moneyMonth(day = dayKey(), payday = 25) {
  const near = [-1, 0, 1].map((n) => addMonths(day.slice(0, 7), n));
  return near.find((m) => { const r = moneyRange(m, payday); return day >= r.from && day <= r.to; });
}

export const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && dayKey(fromKey(s)) === s;

// Card payments arrive as "WPUR @TERMINAL/REFERENCE Shop". The reference is new every time, so
// only the shop's name is kept, for reading and for remembering what it was for.
export function payee(who) {
  const text = String(who || '').trim();
  const card = /^[A-Z]+\s+@\w+\/(\S*?www\.|[\w-]*\d[\w-]*\s+)(.+)$/i.exec(text);
  const name = card && card[2].replace(/[.\s]+$/, '');
  return name ? name[0].toUpperCase() + name.slice(1) : text;
}
// These companies collect money for many different shops, so one answer can't cover them all.
const COLLECTORS = /korapay|paystack|flutterwave|interswitch|monnify|remita|opay|moniepoint/i;
const keyName = (who) => (COLLECTORS.test(who) ? String(who) : payee(who));

export const partyKey = (tx) => `${tx.dir}-${keyName(tx.who).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().slice(0, 40)}`.replace(/ /g, '_');

// All the words of one of the person's own names must appear. A shared surname alone
// is not enough, because relatives send money too.
export const isOwnName = (who, ownNames = []) => {
  const words = String(who || '').toUpperCase().split(/[^A-Z]+/);
  return ownNames.some((name) => {
    const need = name.toUpperCase().split(/[^A-Z]+/).filter(Boolean);
    return need.length > 1 && need.every((w) => words.includes(w));
  });
};

// Adds `category` (what it counts as) and `suggest` (a guess that still needs a yes).
export function classify(txs, rules = {}, ownNames = []) {
  const list = txs.map((tx) => {
    let category = tx.cat || '';
    if (!category && tx.charge) category = 'Bank charges';
    if (!category && isOwnName(tx.who, ownNames)) category = TRANSFER;
    if (!category) category = rules[partyKey(tx)] || '';
    return { ...tx, category, suggest: '' };
  });
  const open = list.filter((t) => !t.category && t.bank);
  for (const out of open.filter((t) => t.dir === 'out')) {
    const match = open.find((t) => t.dir === 'in' && !t.suggest && t.bank !== out.bank && t.amount === out.amount
      && Math.abs(fromKey(t.date) - fromKey(out.date)) <= 864e5 * 1.1);
    if (match) { match.suggest = TRANSFER; out.suggest = TRANSFER; }
  }
  return list;
}

export function totals(list, from, to) {
  const inRange = list.filter((t) => t.date >= from && t.date <= to && t.category !== TRANSFER);
  const sum = (dir) => inRange.filter((t) => t.dir === dir).reduce((s, t) => s + t.amount, 0);
  const byCategory = {};
  for (const t of inRange) if (t.dir === 'out') byCategory[t.category || 'Not sorted yet'] = (byCategory[t.category || 'Not sorted yet'] || 0) + t.amount;
  // Money moved into savings has left the account, but it has not been spent.
  const saved = byCategory.Savings || 0;
  return { income: sum('in'), spent: sum('out') - saved, saved, byCategory };
}

// The payments behind one line of the budget, biggest first. They add up to its `byCategory` total.
export const paymentsFor = (list, cat, from, to) => list.filter((t) => t.dir === 'out' && t.date >= from && t.date <= to && t.category !== TRANSFER && (t.category || 'Not sorted yet') === cat)
  .sort((a, b) => b.amount - a.amount);

// Every day with something on it, newest first, with what was spent and received that day.
export function byDay(list, from, to) {
  const days = {};
  for (const t of list) if (t.date >= from && t.date <= to) (days[t.date] ||= []).push(t);
  return Object.keys(days).sort().reverse().map((day) => ({ day, list: days[day], ...totals(days[day], day, day) }));
}

export function budgetStatus(items = [], byCategory = {}) {
  return items.map((item) => {
    const spent = byCategory[item.cat] || 0;
    const share = item.limit ? spent / item.limit : 0;
    return { ...item, spent, left: item.limit - spent, share, state: share > 1 ? 'over' : share >= 0.8 ? 'near' : 'ok' };
  });
}

// Fills each goal's monthly amount in order, so the first goal is always covered first.
// Anything left after every goal is full goes to the last one.
export function splitSaving(amount, goals, savedThisMonth = {}) {
  let left = amount;
  const parts = [];
  goals.forEach((g, i) => {
    const room = Math.max(0, (g.monthly || 0) - (savedThisMonth[g.id] || 0));
    const give = i === goals.length - 1 ? left : Math.min(left, room);
    if (give > 0) parts.push({ goal: g.id, amount: give });
    left -= give;
  });
  return parts;
}

export function nextDue(day, today = dayKey()) {
  const at = (month) => { const d = fromKey(month); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); return `${month}-${pad(Math.min(day, last))}`; };
  const now = at(today.slice(0, 7));
  return now >= today ? now : at(addMonths(today.slice(0, 7), 1));
}

export function weekRange(today = dayKey()) {
  const back = (fromKey(today).getDay() + 6) % 7;
  const from = addDays(today, -back);
  return { from, to: addDays(from, 6) };
}

export function needsSupport(days, today = dayKey()) {
  const from = addDays(today, -6);
  const recent = Object.entries(days).filter(([k, d]) => k >= from && k <= today && d.checkin).map(([, d]) => d.checkin);
  return recent.filter((c) => c.score <= 2).length >= 3 || recent.some((c) => (c.moods || []).includes('Hopeless'));
}

const CRISIS = /\b(kill(ing)? myself|end(ing)? my life|suicid\w*|want to die|wanna die|don'?t want to (live|be alive|be here)|better off dead|hurt(ing)? myself|harm(ing)? myself|self[- ]harm)\b/i;
export const soundsUnsafe = (text) => CRISIS.test(String(text || '').replace(/\u2019/g, "'"));

export const MOODS = ['Happy', 'Calm', 'Grateful', 'Proud', 'Hopeful', 'Okay', 'Tired', 'Low', 'Sad', 'Depressed', 'Anxious',
  'Overwhelmed', 'Lonely', 'Irritated', 'Angry', 'Self-critical', 'Numb', 'Hopeless'];

// Days (or weeks) in a row. Paused days are skipped over. Today only counts once it is done.
export function streak(habit, logs, today = dayKey()) {
  const step = habit.every === 'week' ? 7 : 1;
  let day = habit.every === 'week' ? weekDays(today)[0] : today;
  const start = habit.start || '2026-01-01';
  const first = habit.every === 'week' ? weekDays(start)[0] : start;
  let count = 0;
  for (let i = 0; day >= first && i < 1000; i++, day = addDays(day, -step)) {
    const s = habitOn(habit, logs, day);
    if (s.done) count++;
    else if (s.paused || (i === 0 && !s.skip)) continue;
    else break;
  }
  return count;
}

// How a habit went in one month: days done, days that counted, and the reasons given.
export function habitMonth(habit, logs, month, today = dayKey()) {
  const out = { done: 0, days: 0, reasons: {} };
  for (let day = `${month}-01`; day.startsWith(month) && day <= today; day = addDays(day, 1)) {
    if (day < (habit.start || '')) continue;
    const s = habitOn(habit, logs, day);
    if (s.skip) out.reasons[s.skip] = (out.reasons[s.skip] || 0) + 1;
    const ok = habit.every === 'week' ? s.today > 0 : s.done;
    if (ok) out.done++;
    if (!s.paused && (ok || day < today || s.skip)) out.days++;
  }
  return out;
}

export function groupTasks(tasks, today = dayKey()) {
  const open = tasks.filter((t) => t.open).sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || (a.time || '99').localeCompare(b.time || '99'));
  return {
    late: open.filter((t) => t.due && t.due < today), today: open.filter((t) => t.due === today),
    soon: open.filter((t) => t.due > today), someday: open.filter((t) => !t.due),
    done: tasks.filter((t) => !t.open && t.done >= addDays(today, -7)).sort((a, b) => b.done.localeCompare(a.done)).slice(0, 10),
  };
}

// ---------- Calendar ----------
// Whole weeks, Monday to Sunday, that cover one month.
export function monthGrid(month) {
  const last = weekRange(addDays(`${addMonths(month, 1)}-01`, -1)).to;
  const days = [];
  for (let d = weekRange(`${month}-01`).from; d <= last; d = addDays(d, 1)) days.push(d);
  return days;
}
// Everything with a date between two days, as { day: [items] }. Things with a time come first.
// Subscriptions only look ahead, because DOAP doesn't know when each one began.
export function planBetween({ tasks = [], content = [], subs = [] }, from, to, today = dayKey()) {
  const out = {};
  const put = (day, item) => { if (day >= from && day <= to) (out[day] ||= []).push(item); };
  tasks.forEach((t) => put(t.due || (t.open ? '' : t.done), { kind: 'task', time: t.time || '', done: !t.open, item: t }));
  content.forEach((c) => { const done = c.stage === 'Posted'; put((done && c.posted) || c.date || '', { kind: 'content', time: '', done, item: c }); });
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addMonths(m, 1)) subs.forEach((s) => { const day = nextDue(s.day, `${m}-01`); if (day >= today) put(day, { kind: 'pay', time: '', done: false, item: s }); });
  const order = { task: 0, content: 1, pay: 2 };
  Object.values(out).forEach((list) => list.sort((a, b) => a.done - b.done || (a.time || '99').localeCompare(b.time || '99') || order[a.kind] - order[b.kind]));
  return out;
}

// ---------- Socials ----------
export const CONTENT_TYPES = ['Storytelling', 'B-roll', 'Talking head', 'Meme', 'Text overlay video', 'Carousel', 'Other'];
export const STAGES = ['Idea', 'Filming', 'Editing', 'Ready', 'Posted'];
export const RESULTS = ['Views', 'Likes', 'Comments', 'Saves'];
// "1,250" or "1.2k" as a whole number, null when empty, NaN when it isn't a number.
export function parseCount(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  const m = /^(\d[\d,]*(?:\.\d+)?)\s*(k|m)?$/i.exec(t);
  return m ? Math.round(Number(m[1].replace(/,/g, '')) * ({ k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1)) : NaN;
}
export function groupContent(list, today = dayKey()) {
  const open = list.filter((c) => c.stage !== 'Posted').sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || (a.made || 0) - (b.made || 0));
  return {
    late: open.filter((c) => c.date && c.date < today), today: open.filter((c) => c.date === today), soon: open.filter((c) => c.date > today), ideas: open.filter((c) => !c.date),
    posted: list.filter((c) => c.stage === 'Posted').sort((a, b) => (b.posted || '').localeCompare(a.posted || '')),
  };
}
// Where a page stands. `stats` is oldest first. A change over 7 or 30 days is measured from the
// last update at least that old, and is null when there isn't one.
export function growth(stats, goal, today = dayKey()) {
  const last = stats[stats.length - 1];
  if (!last) return null;
  const since = (days) => { const old = stats.filter((s) => s.date <= addDays(today, -days)).pop(); return old && old !== last ? last.followers - old.followers : null; };
  const out = { now: last.followers, left: Math.max(0, goal - last.followers), share: Math.min(1, last.followers / goal), week: since(7), month: since(30), reach: '' };
  // The pace comes from the last 60 days, and needs two weeks of numbers to mean anything.
  const base = stats.find((s) => s.date >= addDays(last.date, -60));
  const days = Math.round((fromKey(last.date) - fromKey(base.date)) / 864e5);
  const pace = days >= 14 ? (last.followers - base.followers) / days : 0;
  if (out.left && pace > 0 && out.left / pace < 1500) out.reach = addDays(last.date, Math.ceil(out.left / pace));
  return out;
}
export function bestTypes(list) {
  const by = {};
  list.forEach((c) => { if (c.stage === 'Posted' && c.results?.Views != null) (by[c.type] ||= []).push(c.results.Views); });
  return Object.entries(by).map(([type, v]) => ({ type, posts: v.length, average: Math.round(v.reduce((a, b) => a + b, 0) / v.length) })).sort((a, b) => b.average - a.average);
}
// Round numbers for the side of the chart, a little beyond the lowest and highest value.
export function niceAxis(min, max) {
  const raw = Math.max(1, (max - min) / 2 || max / 10);
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].find((n) => n * p >= raw) * p;
  const low = Math.max(0, Math.floor(min / step) * step);
  const high = Math.max(low + step, Math.ceil(max / step) * step);
  const ticks = [];
  for (let v = low; v <= high; v += step) ticks.push(v);
  return { low, high, ticks };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const cleanWhen = (due, time, today = dayKey()) => { const t = TIME.test(time || '') ? time : ''; return { due: isDay(due) ? due : t ? today : '', time: t }; };

// Turns whatever the assistant model returned into safe, complete items to show for approval.
export function cleanItems(raw, spendCats, today = dayKey(), habits = []) {
  const scale = (n) => (Number.isInteger(n) && n >= 1 && n <= 5 ? n : null);
  const text = (s) => String(s ?? '').trim().slice(0, 4000);
  const out = [];
  for (const it of Array.isArray(raw?.items) ? raw.items.slice(0, 20) : []) {
    const date = isDay(it?.date) && it.date <= today ? it.date : today;
    if (it?.type === 'spend' || it?.type === 'income' || it?.type === 'saving') {
      const amount = typeof it.amount === 'number' && it.amount > 0 ? Math.round(it.amount * 100) / 100 : parseAmount(it.amount);
      if (!amount) continue;
      const cats = it.type === 'income' ? INCOME_CATEGORIES : spendCats;
      const cat = cats.find((c) => c.toLowerCase() === text(it.category).toLowerCase()) || (it.type === 'income' ? 'Other income' : 'Other');
      out.push(it.type === 'saving' ? { type: 'saving', amount, date } : { type: it.type, amount, date, who: text(it.what).slice(0, 80) || cat, cat });
    } else if (it?.type === 'checkin') {
      const c = { type: 'checkin', date, score: scale(it.score), rest: scale(it.rest), stress: scale(it.stress), energy: scale(it.energy),
        moods: (Array.isArray(it.moods) ? it.moods : []).map((m) => MOODS.find((x) => x.toLowerCase() === text(m).toLowerCase())).filter(Boolean) };
      if (c.score || c.rest || c.stress || c.energy || c.moods.length) out.push(c);
    } else if (it?.type === 'task' && text(it.text)) {
      out.push({ type: 'task', text: text(it.text).slice(0, 200), ...cleanWhen(it.due, it.time, today) });
    } else if (it?.type === 'habit') {
      const habit = habits.find((x) => x.name.toLowerCase() === text(it.habit).toLowerCase());
      if (!habit) continue;
      const amount = Number.isInteger(it.count) && it.count > 0 ? it.count : 0;
      const reason = REASONS.find((r) => r.toLowerCase() === text(it.reason).toLowerCase()) || 'Other';
      out.push({ type: 'habit', date, id: habit.id, name: habit.name, done: it.done !== false, ...(it.done === false ? { reason } : { count: amount }) });
    } else if (it?.type === 'content' && text(it.title)) {
      out.push({ type: 'content', title: text(it.title).slice(0, 120), kind: CONTENT_TYPES.find((k) => k.toLowerCase() === text(it.kind).toLowerCase()) || 'Other', when: isDay(it.when) ? it.when : '', details: text(it.details) });
    } else if (it?.type === 'list') {
      const items = (Array.isArray(it.items) ? it.items : []).map((x) => text(x).slice(0, 200)).filter(Boolean).slice(0, 60);
      if (items.length) out.push({ type: 'list', title: text(it.title).slice(0, 80) || 'List', items });
    } else if (it?.type === 'note' && text(it.text)) {
      out.push({ type: 'note', title: text(it.title).slice(0, 80), text: text(it.text) });
    } else if (['journal', 'gratitude'].includes(it?.type) && text(it.text)) {
      out.push({ type: it.type, date, text: text(it.text) });
    }
  }
  return out;
}

// Plain words as simple HTML, one paragraph for each line.
export const textToHtml = (text) => String(text || '').split('\n').map((line) => `<p>${line.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</p>`).join('');

export const PROMPTS = [
  'What took most of your energy today, and was it worth it?', 'What made you smile today, even for a second?',
  'What are you carrying that isn\u2019t yours to carry?', 'What did you do today that your past self would be proud of?',
  'If today had a title, what would it be?', 'What is one thing you would do differently, without blaming yourself?',
  'Who made your day lighter, and how?', 'What did your body need today? Did you give it that?',
  'What are you avoiding, and what is the smallest first step?', 'What felt peaceful today?',
  'What did you say to yourself today that you would never say to a friend?', 'What do you want to remember about today?',
  'What are you looking forward to?', 'Where did you say yes when you meant no?',
  'What would make tomorrow a good day?', 'What is something you are slowly getting better at?',
  'What worried you today, and what part of it can you control?', 'Describe your best possible life one year from now.',
  'What did you create, start or finish today?', 'What do you need to forgive yourself for?',
  'What duas or hopes are on your heart tonight?',
];
export const promptFor = (key, shift = 0) => PROMPTS[(Math.floor(fromKey(key).getTime() / 864e5 + 0.5) + shift) % PROMPTS.length];
