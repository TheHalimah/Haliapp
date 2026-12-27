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

export const partyKey = (tx) => `${tx.dir}-${String(tx.who || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().slice(0, 40)}`.replace(/ /g, '_');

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

// Tidies what the model made of a meeting.
export function cleanMeeting(raw, today = dayKey()) {
  const text = (s, n) => String(s ?? '').trim().slice(0, n);
  const rows = (x) => (Array.isArray(x) ? x : []);
  return {
    summary: text(raw?.summary, 3000), points: rows(raw?.points).map((p) => text(p, 400)).filter(Boolean).slice(0, 20),
    actions: rows(raw?.actions).map((a) => ({ text: text(a?.text, 200), ...cleanWhen(a?.due, '', today) })).filter((a) => a.text).slice(0, 20),
  };
}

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
