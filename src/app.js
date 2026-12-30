import './style.css';
import './whimsy.css';
import './wide.css';
import * as db from './store.js';
import { state } from './store.js';
import { h, $, icon, flower, toast, sheet, field, select, scale, chips, need } from './ui.js';
import * as L from './logic.js';
import { naira } from './logic.js';
import * as voice from './voice.js';
import { makePin, checkPin } from './pin.js';
import helperSource from './helper.gs';
import { today, nice, soon, fail } from './shared.js';
import * as P from './plan.js';
import * as S from './socials.js';
import * as W from './whimsy.js';
import * as C from './calendar.js';
import { applyLook, changeLook, lookPicker } from './look.js';
import { writerBar, mountWriter, addWords, isPicking, usesEditor } from './writer.js';
import * as push from './push.js';
import { friendsStatus, friendsBody, friendActions, friendForms, acceptInvite } from './friends.js';
import { habitOn, slotsFrom } from './reminders.js';

const view = $('#view');
const menu = $('#menu');
let page = 'today';
let picked = ''; // the money month being looked at, or '' for the current one
let allDays = false; // every day of the month is listed, not only the latest few
let week = L.dayKey();
let mindDay = L.dayKey();
let promptShift = 0;
let unlocked = false;
let hiddenAt = 0;
let pending = false;
let pressing = false; // a finger is down: redrawing now would lose the tap

const monthName = (m) => nice(m, { month: 'long', year: 'numeric' });
const txs = () => L.classify(state.tx, state.rules, state.settings.ownNames);
const payday = () => state.settings.payday || 25;
const thisMonth = () => L.moneyMonth(today(), payday());
const shown = () => picked || thisMonth();
const rangeText = (m) => { const { from, to } = L.moneyRange(m, payday()); return `${nice(from, { day: 'numeric', month: 'short' })} to ${nice(to, { day: 'numeric', month: 'short' })}`; };
const budgetItems = (m = thisMonth()) => state.budgets[m]?.items || [];
const spendCats = () => [...new Set([...budgetItems(), ...budgetItems(shown())].map((b) => b.cat).concat(L.SPEND_CATEGORIES))];
const catsFor = (dir) => [...(dir === 'in' ? L.INCOME_CATEGORIES : spendCats()), L.TRANSFER];
const savedIn = (m) => state.savings.filter((s) => L.moneyMonth(s.date, payday()) === m).reduce((o, s) => ({ ...o, [s.goal]: (o[s.goal] || 0) + s.amount }), {});
const monthTotals = (m) => { const { from, to } = L.moneyRange(m, payday()); return L.totals(txs(), from, to); };
const mindLocked = () => Boolean(state.settings.pin) && !unlocked;
const round = (n) => naira(Math.round(n));

// A picture for each budget line, chosen from the words in its name.
const CAT_ICONS = [[/grocer|market/i, 'cart'], [/subscri/i, 'play'], [/internet|data|airtime/i, 'wifi'], [/transport|fuel|car\b/i, 'car'], [/bill|dues|rent|estate|light/i, 'home'],
  [/eat|food|lunch/i, 'cup'], [/gift|wedding/i, 'gift'], [/health|care/i, 'heart'], [/work|bag/i, 'bag'], [/saving/i, 'coin']];
const catIcon = (cat) => icon(CAT_ICONS.find(([words]) => words.test(cat))?.[1] || 'money');

// The big circle. `share` is how much of the budget is used; nothing is drawn without a budget.
const RING = 2 * Math.PI * 116;
const ring = (share, state, top, amount, bottom) => h`<section class="ring ${state}"><svg viewBox="0 0 260 260" aria-hidden="true"><circle cx="130" cy="130" r="116"/>${share > 0 && h`<circle class="used" cx="130" cy="130" r="116" stroke-dasharray="${Math.min(1, share) * RING} ${RING}"/>`}</svg>
  <div><span>${top}</span><strong style="font-size:${Math.min(44, Math.floor(330 / amount.length))}px">${amount}</strong><span>${bottom}</span></div></section>`;

// ---------- Home ----------
function homeView() {
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const day = state.days[today()] || {};
  const tasks = L.groupTasks(state.tasks);
  const due = [...tasks.late, ...tasks.today].sort((a, b) => P.isLate(b) - P.isLate(a));
  const late = due.filter(P.isLate).length;
  const finished = state.tasks.filter((t) => !t.open && t.done === today()).length;
  const before = L.addDays(today(), -1);
  // Ask once about yesterday, so a missed day always has a reason.
  const told = (x) => { const at = habitOn(x, state.habitlog, before); return at.done || at.skip; };
  const missed = state.habits.find((x) => x.every === 'day' && x.goal === 1 && x.start <= before && !told(x));
  const first = !state.tx.length && !state.habits.length && !budgetItems().length;
  const things = (n) => `${n} ${n === 1 ? 'thing' : 'things'}`;
  const summary = due.length ? `${things(due.length)} to do today${late ? `, ${late === due.length ? (late === 1 ? 'and it\u2019s late' : 'all late') : `${late} late`}` : ''}` : finished ? 'Everything is done. Rest a little' : 'Nothing on your list yet';
  const garden = W.garden();
  return h`<header class="hello"><div class="greet"><p>${nice(today(), { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1>${hello}${state.settings.name ? `, ${state.settings.name}` : ''}</h1><p>${summary}${garden.words && h`<span class="roomy">. ${garden.words}</span>`}</p></div>${garden.picture}${W.sky(hour)}${W.daisy(hour)}</header>
  <div class="col"><section><div class="between"><h2>Today\u2019s tasks</h2>${due.length > 0 && h`<button class="link" data-act="taskEdit">${icon('plus')}Add</button>`}</div>
    ${due.length ? h`<ul class="jobs">${due.slice(0, 6).map(P.taskCard)}</ul>${due.length > 6 && h`<button class="link" data-act="part" data-part="tasks">See all ${due.length}</button>`}`
    : h`<button class="addcard" data-act="taskEdit"><i>${icon('plus')}</i><span><b>${finished ? 'All done for today' : 'What needs doing today?'}</b><small>${finished ? 'Add another task if you have the energy' : 'Add your first task'}</small></span></button>`}</section>
  ${S.homeContent()}
  ${first && h`<section class="card"><h2>Let\u2019s set up DOAP</h2><p>Add your budget, goals and habits, connect your bank emails, and turn on voice. All of it is on your page.</p><button class="btn" data-go="me">Open my page</button></section>`}${P.folders()}</div>
  <div class="col">${C.weekStrip()}${missed && h`<section class="card alert ask"><h2>${missed.name}, yesterday?</h2><p>You didn\u2019t tell me how it went.</p><div class="actions"><button class="btn small" data-act="habitTick" data-id="${missed.id}" data-day="${before}">I did it</button><button class="btn small quiet" data-act="habitSkip" data-id="${missed.id}" data-day="${before}">I didn\u2019t</button></div></section>`}
  <section><div class="between"><h2>Habits</h2>${state.habits.length > 0 && h`<button class="link" data-act="part" data-part="habits">See all</button>`}</div>
    ${state.habits.length ? h`<ul class="tiles">${state.habits.map((x) => P.habitCard(x, today()))}</ul>` : h`<button class="addcard" data-act="habitEdit"><i>${icon('plus')}</i><span><b>Start one small habit</b><small>DOAP will remind you gently</small></span></button>`}</section>
  <section><h2>A moment for you</h2><div class="tiles two"><button class="tile" data-act="${mindLocked() ? 'goMind' : 'checkin'}">${icon(day.checkin ? 'check' : 'heart')}<b>${day.checkin ? 'You checked in' : hour < 17 ? 'How are you today?' : 'How are you tonight?'}</b><small>${day.checkin ? 'Well done for showing up' : 'It takes one minute'}</small></button><button class="tile" data-go="mind">${icon('pen')}<b>${day.journal ? 'Back to your journal' : 'Write in your journal'}</b><small>${day.journal ? 'You wrote today' : 'A fresh page is waiting'}</small></button></div></section>
  ${tasks.soon.length > 0 && h`<section class="card"><div class="between"><h2>Coming up</h2><button class="link" data-act="part" data-part="tasks">See all</button></div><ul class="list habits">${tasks.soon.slice(0, 3).map(P.taskRow)}</ul></section>`}</div>`;
}

// ---------- Money ----------
const meter = (b) => h`<div class="meter ${b.state}" role="img" aria-label="${Math.round(b.share * 100)}% used"><i style="width:${Math.min(100, b.share * 100)}%"></i></div>`;
const txRow = (t, withDate = true, withCat = true) => h`<li><button class="tx" data-act="editTx" data-id="${t.id}"><span><b>${L.payee(t.who) || t.category}</b><small>${[withDate && nice(t.date), t.bank, withCat && (t.category || 'Not sorted yet')].filter(Boolean).join(' · ')}</small></span><em class="${t.category === L.TRANSFER ? '' : t.dir}">${t.dir === 'in' ? '+' : '-'}${naira(t.amount)}</em></button></li>`;
const payments = (n) => `${n} ${n === 1 ? 'payment' : 'payments'}`;

// One budget: a small circle that fills up, its name, and a single number.
const RIM = 2 * Math.PI * 27;
const pot = (cat, amount, word, b) => h`<li><button class="pot ${b?.state || ''}" data-act="budgetOpen" data-cat="${cat}"><i><svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="27"/>${b?.share > 0 && h`<circle class="used" cx="30" cy="30" r="27" stroke-dasharray="${Math.min(1, b.share) * RIM} ${RIM}"/>`}</svg>${catIcon(cat)}</i><b>${cat}</b><span><em>${round(amount)}</em> ${word}</span></button></li>`;

// The payments nobody has explained yet, one card at a time. `deckAt` remembers which card is
// showing, because the page is redrawn whenever something is saved.
const deckAt = { key: '', n: 0 };
function deck(open) {
  const groups = Object.values(open.reduce((by, x) => { (by[L.partyKey(x)] ||= []).push(x); return by; }, {}));
  if (!groups.length) return '';
  return h`<section class="card butter sorting"><div class="between"><h2>What were these for?</h2>${groups.length > 1 && h`<nav><button class="round" data-act="deck" data-by="-1" aria-label="Card before">${icon('back')}</button><small role="status" id="deckCount"></small><button class="round" data-act="deck" data-by="1" aria-label="Next card">${icon('next')}</button></nav>`}</div>
    <ul class="deck" id="deck" tabindex="0" aria-label="Payments to sort">${groups.map(([x, ...more]) => h`<li class="sort" data-key="${L.partyKey(x)}"><em class="${x.dir}">${x.dir === 'in' ? '+' : '-'}${naira(x.amount)}</em><b>${L.payee(x.who)}</b><small>${nice(x.date)} · ${x.bank || 'Added by you'}${more.length > 0 ? ` · ${more.length + 1} times` : ''}</small>
      ${x.suggest && h`<p class="muted">Did you move this between your own banks?</p>`}<div class="actions">${x.suggest && h`<button class="btn small" data-act="sortTransfer" data-id="${x.id}">Yes, my own transfer</button>`}<button class="btn small ${x.suggest ? 'quiet' : ''}" data-act="sort" data-id="${x.id}">Choose</button></div></li>`)}</ul></section>`;
}
const deckStep = (box) => (box.children[1] ? box.children[1].offsetLeft - box.children[0].offsetLeft : box.clientWidth);
function wireDeck() {
  const box = $('#deck');
  if (!box) return;
  const cards = [...box.children];
  const same = cards.findIndex((c) => c.dataset.key === deckAt.key);
  const show = (n) => { deckAt.n = Math.max(0, Math.min(n, cards.length - 1)); deckAt.key = cards[deckAt.n].dataset.key; const count = $('#deckCount'); if (count) count.textContent = `${deckAt.n + 1} of ${cards.length}`; };
  show(same < 0 ? deckAt.n : same);
  box.scrollTo({ left: deckAt.n * deckStep(box), behavior: 'instant' });
  // The last card stops short of a full step, so the end of the row counts as the last card.
  box.addEventListener('scroll', () => show(box.scrollLeft + box.clientWidth >= box.scrollWidth - 4 ? cards.length - 1 : Math.round(box.scrollLeft / deckStep(box))), { passive: true });
}

function moneyView() {
  const all = txs();
  const month = shown();
  const t = monthTotals(month);
  const budget = L.budgetStatus(budgetItems(month), t.byCategory).sort((a, b) => (b.state === 'over') - (a.state === 'over') || b.share - a.share);
  const limit = budget.reduce((s, b) => s + b.limit, 0);
  const planned = new Set(budget.map((b) => b.cat));
  const unplanned = Object.entries(t.byCategory).filter(([c]) => !planned.has(c) && c !== 'Savings').sort((a, b) => b[1] - a[1]);
  const { from, to } = L.moneyRange(month, payday());
  const now = month === thisMonth();
  const recent = now ? [today(), L.addDays(today(), -1)] : [];
  const days = L.byDay(all, from, to).filter((d) => !recent.includes(d.day));
  const saved = savedIn(month);
  const last = L.addMonths(month, -1);
  const left = limit - budget.reduce((s, b) => s + b.spent, 0);
  const name = nice(month, { month: 'long' });
  return h`<header class="top"><h1>Money</h1><button class="btn small quiet" data-act="addTx">${icon('plus')}Add</button></header>
  <nav class="step"><button class="round" data-act="month" data-by="-1" aria-label="Month before">${icon('back')}</button><b>${monthName(month)}<small>${rangeText(month)}</small></b><button class="round" data-act="month" data-by="1" aria-label="Next month">${icon('next')}</button></nav>
  <div class="col">${ring(limit ? (limit - left) / limit : 0, left < 0 ? 'over' : '', !limit ? `Spent in ${name}` : left < 0 ? `Over budget in ${name} by` : `Left for ${name}`, naira(limit ? Math.abs(left) : t.spent), limit ? `of ${naira(limit)}` : 'so far')}
  <section class="trio"><div><small>Money in</small><b>${round(t.income)}</b></div><div><small>Spent</small><b>${round(t.spent)}</b></div><div><small>Saved</small><b>${round(Object.values(saved).reduce((a, b) => a + b, 0))}</b></div></section>
  ${now && h`<section class="tiles two daily">${recent.map((day, i) => h`<button class="tile" data-act="dayOpen" data-day="${day}"><small>Spent ${i ? 'yesterday' : 'today'}</small><b>${round(L.totals(all, day, day).spent)}</b></button>`)}</section>`}
  ${deck(all.filter((x) => !x.category))}</div>
  <div class="col"><section class="card"><div class="between"><h2>Budget</h2><button class="link" data-act="editBudget">${budget.length ? 'Edit' : 'Set up'}</button></div>
    ${budget.length ? h`<ul class="pots">${budget.map((b) => pot(b.cat, Math.abs(b.left), b.state === 'over' ? 'over' : 'left', b))}</ul>`
    : h`<p>No budget for ${monthName(month)} yet.</p>${budgetItems(last).length > 0 && h`<button class="btn quiet" data-act="copyBudget">Copy from ${nice(last, { month: 'long' })}</button>`}`}
    ${unplanned.length > 0 && h`<h3>Not in your budget</h3><ul class="pots">${unplanned.map(([c, n]) => pot(c, n, 'spent'))}</ul>`}</section>
  <section class="card"><h2>${now ? 'Earlier days' : 'Day by day'}</h2>${days.length ? h`<ul class="list">${(allDays ? days : days.slice(0, 5)).map((d) => h`<li><button class="tx" data-act="dayOpen" data-day="${d.day}"><span><b>${nice(d.day)}</b><small>${d.list.length} ${d.list.length === 1 ? 'entry' : 'entries'}${d.income ? ` · ${naira(d.income)} in` : ''}</small></span><em>${naira(d.spent)}</em></button></li>`)}</ul>${days.length > 5 && h`<button class="link" data-act="allDays">${allDays ? 'Show fewer' : `See all ${days.length} days`}</button>`}` : h`<p>${now ? 'Nothing before yesterday this month.' : 'Nothing recorded this month.'}</p>`}</section>
  </div><div class="col three"><section class="card"><div class="between"><h2>Savings</h2><button class="link" data-act="goal">Add goal</button></div>
    ${state.goals.length ? h`<ul class="list">${state.goals.map((g) => { const total = state.savings.filter((s) => s.goal === g.id).reduce((a, s) => a + s.amount, 0); const now = saved[g.id] || 0; return h`<li><button class="between plain" data-act="goal" data-id="${g.id}"><b class="title">${g.name}</b><span class="gold">${naira(total)}${g.target ? ` of ${naira(g.target)}` : ''}</span></button>${g.monthly > 0 && h`${meter({ share: now / g.monthly, state: 'ok' })}<small>${naira(now)} of ${naira(g.monthly)} for ${nice(month, { month: 'long' })}</small>`}</li>`; })}</ul><button class="btn" data-act="saveMoney">I saved money</button>` : h`<p>Add your first goal, like a trip.</p>`}</section>
  <section class="card"><div class="between"><h2>Subscriptions</h2><button class="link" data-act="sub">Add</button></div>
    ${state.subs.length ? h`<ul class="list">${[...state.subs].sort((a, b) => L.nextDue(a.day).localeCompare(L.nextDue(b.day))).map((s) => h`<li><button class="between plain" data-act="sub" data-id="${s.id}"><span><b>${s.name}</b><small>Next: ${nice(L.nextDue(s.day))}</small></span><em>${naira(s.amount)}</em></button></li>`)}</ul><p class="muted">${naira(state.subs.reduce((a, s) => a + s.amount, 0))} a month in total</p>` : h`<p>List what you pay for each month, so nothing surprises you.</p>`}</section>
  <button class="card row" data-act="recapNow"><span><b>Weekly recap</b><small>Where this week\u2019s money went</small></span>${icon('next')}</button></div>`;
}

// Tapping a payment in these two lists opens it, so a wrong category can be put right.
const openPayments = (d, close) => d.addEventListener('click', (e) => { const row = e.target.closest('[data-act=editTx]'); if (row) { e.preventDefault(); close(); txSheet(row.dataset.id); } });
function budgetOpen(cat) {
  const month = shown();
  const { from, to } = L.moneyRange(month, payday());
  const list = L.paymentsFor(txs(), cat, from, to);
  const spent = list.reduce((sum, t) => sum + t.amount, 0);
  const b = L.budgetStatus(budgetItems(month), { [cat]: spent }).find((x) => x.cat === cat);
  sheet(cat, h`<strong class="big">${naira(spent)}</strong><p class="muted">${b ? `spent of ${naira(b.limit)}. ${naira(Math.abs(b.left))} ${b.state === 'over' ? 'over' : 'left'}${b.once ? '. This month only' : ''}` : `spent in ${nice(month, { month: 'long' })}, with no budget set`}</p>${b && meter(b)}
    ${list.length ? h`<h3>${payments(list.length)}, biggest first</h3><ul class="list">${list.map((t) => txRow(t, true, false))}</ul><p class="muted">In the wrong place? Tap it to change it.</p>` : h`<p>Nothing spent here yet.</p>`}`, null, openPayments);
}
function dayOpen(day) {
  const list = txs().filter((t) => t.date === day);
  const { spent, income } = L.totals(list, day, day);
  sheet(['Today', 'Yesterday'].includes(soon(day)) ? soon(day) : nice(day, { weekday: 'long', day: 'numeric', month: 'long' }), h`<strong class="big">${naira(spent)}</strong><p class="muted">spent${income ? `, and ${naira(income)} came in` : ''}</p>${list.length ? h`<ul class="list">${list.map((t) => txRow(t, false))}</ul>` : h`<p>Nothing recorded for this day.</p>`}`, null, openPayments);
}

function recapView() {
  const { from, to } = L.weekRange(week);
  const now = L.totals(txs(), from, to);
  const before = L.totals(txs(), L.addDays(from, -7), L.addDays(to, -7));
  const cats = Object.entries(now.byCategory).filter(([c]) => c !== 'Savings').sort((a, b) => b[1] - a[1]);
  const saved = state.savings.filter((s) => s.date >= from && s.date <= to).reduce((a, s) => a + s.amount, 0);
  const diff = now.spent - before.spent;
  const biggest = txs().filter((t) => t.dir === 'out' && t.date >= from && t.date <= to && t.category !== L.TRANSFER && t.category !== 'Savings').sort((a, b) => b.amount - a.amount)[0];
  return h`<header class="top"><button class="round" data-go="money" aria-label="Back to money">${icon('back')}</button><h1>Weekly recap</h1></header>
  <nav class="step"><button class="round" data-act="week" data-by="-7" aria-label="Week before">${icon('back')}</button><b>${nice(from, { day: 'numeric', month: 'short' })} to ${nice(to, { day: 'numeric', month: 'short' })}</b><button class="round" data-act="week" data-by="7" aria-label="Next week">${icon('next')}</button></nav>
  <section class="hero"><p>You spent</p><strong class="big">${naira(now.spent)}</strong><p>${!before.spent ? 'Nothing recorded the week before' : diff === 0 ? 'The same as the week before' : `${naira(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than the week before`}</p></section>
  <section class="trio two"><div><small>Money in</small><b>${naira(now.income)}</b></div><div><small>Saved</small><b>${naira(saved)}</b></div></section>
  <section class="card"><h2>Where it went</h2>${cats.length ? h`<ul class="list">${cats.map(([c, n]) => h`<li class="budget"><i class="dot">${catIcon(c)}</i><div><div class="between"><b>${c}</b><span>${naira(n)}</span></div><div class="meter"><i style="width:${(n / now.spent) * 100}%"></i></div></div></li>`)}</ul>` : h`<p>No spending recorded this week.</p>`}${biggest && h`<p class="muted">Biggest single one: ${L.payee(biggest.who) || biggest.category}, ${naira(biggest.amount)}.</p>`}</section>`;
}

// ---------- Mind ----------
const FACES = ['', 'Very hard', 'Hard', 'Okay', 'Good', 'Great'];
function lockView() {
  return h`<section class="lock">${icon('lock')}<h1>Your journal is locked</h1><form data-form="unlock"><label class="field"><span>Enter your PIN</span><input name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" required></label><p class="error" role="alert"></p><button class="btn">Unlock</button></form><button class="link" data-act="forgotPin">I forgot my PIN</button></section>`;
}
function mindView() {
  if (mindLocked()) return lockView();
  const d = state.days[mindDay] || {};
  const c = d.checkin;
  const isToday = mindDay === today();
  const strip = Array.from({ length: 14 }, (_, i) => L.addDays(today(), i - 13));
  const past = Object.keys(state.days).filter((k) => k !== mindDay && (state.days[k].journal || state.days[k].checkin)).sort().reverse().slice(0, 20);
  const prompt = d.prompt || L.promptFor(mindDay, promptShift);
  return h`<div class="page lined">
  <nav class="step"><button class="round" data-act="day" data-by="-1" aria-label="Day before">${icon('back')}</button><b>${isToday ? nice(mindDay, { weekday: 'long', day: 'numeric', month: 'long' }) : nice(mindDay)}</b><button class="round" data-act="day" data-by="1" aria-label="Next day" ${isToday ? h`disabled` : ''}>${icon('next')}</button></nav>
  ${L.needsSupport(state.days) && h`<section class="card"><h2>It has been a heavy few days</h2><p>You don\u2019t have to carry it alone. Talking to someone you trust, or a professional, can help.</p><button class="btn" data-act="hardDay">See who I can talk to</button></section>`}
  <h1>${prompt}</h1>
  ${writerBar(false)}<div id="journal" class="writing"></div>
  <div class="actions"><button class="btn mic" id="speak">${icon('mic')}<span>Speak</span></button>${!d.prompt && h`<button class="btn quiet" data-act="newPrompt">Another question</button>`}<small id="saved" role="status"></small></div></div>
  <div class="below">
  <section><div class="between"><h2>${isToday ? 'Today you feel' : 'You felt'}</h2>${c && h`<button class="link" data-act="checkin">Change</button>`}</div>
    ${c ? h`<div class="felt">${[FACES[c.score], ...(c.moods || [])].filter(Boolean).map((m) => h`<span>${m}</span>`)}</div><p class="muted">${['rest', 'stress', 'energy'].filter((k) => c[k]).map((k) => `${k[0].toUpperCase()}${k.slice(1)} ${c[k]}/5`).join(' · ')}</p>${c.causes?.length > 0 && h`<p class="muted">Because of: ${c.causes.join(', ').toLowerCase()}</p>`}` : h`<p class="muted">How are you, really?</p><button class="btn" data-act="checkin">Check in</button>`}</section>
  <button class="card row" data-act="hardDay"><span><b>I\u2019m having a hard day</b><small>Breathe, or talk to someone</small></span>${icon('next')}</button>
  <section class="card written"><h2>Three good things</h2>${[0, 1, 2].map((i) => h`<input class="line" data-grateful="${i}" aria-label="Good thing ${i + 1}" placeholder="${['Something small', 'Someone', 'Something about you'][i]}" value="${d.gratitude?.[i] || ''}">`)}</section>
  <section class="card"><h2>Your last 14 days</h2><div class="strip">${strip.map((k) => { const s = state.days[k]?.checkin?.score; return h`<button class="s${s || 0}" data-act="pickDay" data-day="${k}" aria-label="${nice(k)}: ${FACES[s] || 'no check-in'}">${L.fromKey(k).getDate()}</button>`; })}</div><p class="key"><span>Hard day</span><i class="s1"></i><i class="s2"></i><i class="s3"></i><i class="s4"></i><i class="s5"></i><span>Great day</span></p></section>
  ${past.length > 0 && h`<section class="card"><h2>Looking back</h2><ul class="list">${past.map((k) => h`<li><button class="tx" data-act="pickDay" data-day="${k}"><span><b>${nice(k)}</b><small>${(state.days[k].journal || FACES[state.days[k].checkin?.score] || '').slice(0, 70)}</small></span>${icon('next')}</button></li>`)}</ul></section>`}</div>`;
}

let journalTimer;
let journalDraft = null;
function flushJournal() {
  clearTimeout(journalTimer);
  if (!journalDraft || !state.user) return;
  const { day, data } = journalDraft;
  journalDraft = null;
  db.save('days', day, data);
  const note = $('#saved');
  if (note) note.textContent = 'Saved';
  if (L.soundsUnsafe(data.journal)) hardDay(true);
}
function editJournal(data) {
  if (journalDraft && journalDraft.day !== mindDay) flushJournal();
  journalDraft = { day: mindDay, data: { ...journalDraft?.data, prompt: state.days[mindDay]?.prompt || L.promptFor(mindDay, promptShift), ...data } };
  clearTimeout(journalTimer);
  journalTimer = setTimeout(flushJournal, 800);
}

function checkinSheet() {
  const day = mindLocked() || page !== 'mind' ? today() : mindDay;
  const c = state.days[day]?.checkin || {};
  sheet('How are you, really?', h`${scale('score', 'How was today overall?', 'Very hard', 'Great', c.score)}
    <fieldset><legend>What are you feeling?</legend>${chips('moods', L.MOODS, c.moods)}</fieldset>
    ${scale('rest', 'Did you get enough rest?', 'Not at all', 'Plenty', c.rest)}${scale('stress', 'How stressed are you?', 'Relaxed', 'Very', c.stress)}${scale('energy', 'How is your energy?', 'Empty', 'Full', c.energy)}
    <fieldset><legend>What played a part?</legend>${chips('causes', ['Work', 'Money', 'Family', 'Friends', 'Relationship', 'Health', 'Period', 'Sleep', 'Faith', 'Social media', 'Nothing special'], c.causes)}</fieldset><button class="btn wide">Save check-in</button>`,
  (f) => {
    need(f.get('score'), 'Please choose how today was overall.');
    const num = (k) => Number(f.get(k)) || null;
    db.save('days', day, { checkin: { score: num('score'), rest: num('rest'), stress: num('stress'), energy: num('energy'), moods: f.getAll('moods'), causes: f.getAll('causes') } });
    toast(num('score') <= 2 ? 'Saved. Thank you for being honest. Be gentle with yourself tonight.' : 'Saved. Well done for checking in.');
  });
}

// Numbers checked against mytherapist.ng/helplines, which verified them on 29 September 2026.
const HELP = [['Lagos Lifeline', '07000006463', 'Free, 24 hours'], ['SURPIN', '08000787746', 'Free, 24 hours'], ['Emergency', '112', 'If you are in danger now']];
function hardDay(urgent = false) {
  if ($('dialog.help')) return;
  const people = state.settings.people || [];
  const call = (name, phone, note) => h`<li><a class="call" href="tel:${phone.replace(/[^\d+]/g, '')}"><span><b>${name}</b><small>${note || phone}</small></span><em>Call</em></a></li>`;
  sheet(urgent ? 'You matter. Please talk to someone now' : 'I\u2019m glad you\u2019re here', h`<p>${urgent ? 'What you wrote sounds really painful. You don\u2019t have to face it alone. Please call one of these people now. If you might hurt yourself, call 112 or go to the nearest hospital.' : 'Hard days pass. Start with one small thing.'}</p>
    ${!urgent && h`<div class="breath"><i></i><p>Breathe in as it grows, and out as it shrinks. Do this five times.</p></div><details><summary>Come back to the room</summary><p>Name 5 things you can see, 4 you can touch, 3 you can hear, 2 you can smell and 1 you can taste.</p></details><details><summary>Be kind to your body</summary><p>Drink a glass of water, wash your face, and step outside for two minutes.</p></details>`}
    <h3>Talk to someone</h3><ul class="list">${people.map((p) => call(p.name, p.phone))}${HELP.map((x) => call(...x))}</ul><button type="button" class="link" data-people>Add someone I trust</button>
    <p class="muted">DOAP supports you, but it does not replace a doctor or therapist.</p>`, null, (d, close) => {
    d.classList.add('help');
    $('[data-people]', d).onclick = () => { close(); peopleSheet(); };
  });
}
const peopleSheet = () => sheet('Someone I trust', h`${field('Name', 'name', '', 'required')}${field('Phone number', 'phone', '', 'type="tel" required')}<button class="btn wide">Save</button>`, (f) => {
  need(f.get('phone').replace(/\D/g, '').length >= 3, 'Please check the phone number.');
  db.save('settings', 'main', { people: db.append({ name: f.get('name').trim(), phone: f.get('phone').trim() }) });
  toast('Saved to your hard day page.');
});

// ---------- Money sheets ----------
function txSheet(id) {
  const t = txs().find((x) => x.id === id) || { dir: 'out', date: today() };
  sheet(id ? 'Change this' : 'Add money', h`<fieldset class="switch">${chips('dir', ['Money out', 'Money in'], [t.dir === 'in' ? 'Money in' : 'Money out'], 'radio')}</fieldset>
    ${field('Amount in naira', 'amount', t.amount || '', 'inputmode="decimal" placeholder="5k or 5,000" required')}${field('Who or what for', 'who', t.who || '', 'maxlength="80"')}
    <div data-cats>${select('Category', 'cat', catsFor(t.dir), t.category || t.suggest || 'Other')}</div>${field('Date', 'date', t.date, 'type="date" required')}
    ${id && t.desc ? h`<p class="muted">From your bank: ${t.desc}</p>` : ''}<button class="btn wide">Save</button>${id && h`<button class="link danger" value="delete" formnovalidate>${icon('trash')}Delete</button>`}`,
  (f, button) => {
    if (button?.value === 'delete') { db.remove('tx', id); toast('Deleted.'); return true; }
    const amount = L.parseAmount(f.get('amount'));
    need(amount, 'Please type an amount, like 5,000 or 5k.');
    const dir = f.get('dir') === 'Money in' ? 'in' : 'out';
    const data = { dir, amount, who: f.get('who').trim() || f.get('cat'), cat: f.get('cat'), date: f.get('date') };
    if (id) db.save('tx', id, data); else db.add('tx', { ...data, time: '', source: 'typed' });
    picked = L.moneyMonth(data.date, payday());
    toast('Saved.');
  }, (d) => d.addEventListener('change', (e) => {
    if (e.target.name === 'dir') $('[data-cats]', d).innerHTML = select('Category', 'cat', catsFor(e.target.value === 'Money in' ? 'in' : 'out'), '').toString();
  }));
}
function sortAs(t, cat, remember) {
  const same = remember ? txs().filter((x) => !x.category && L.partyKey(x) === L.partyKey(t)) : [t];
  db.saveMany([...same.map((x) => ({ name: 'tx', id: x.id, data: { cat } })), ...(remember ? [{ name: 'rules', id: L.partyKey(t), data: { cat } }] : [])]);
  toast(same.length > 1 ? `Sorted ${same.length} as ${cat}.` : `Sorted as ${cat}.`);
}
function sortSheet(id) {
  const t = txs().find((x) => x.id === id);
  sheet('What was this for?', h`<p>${naira(t.amount)}, ${L.payee(t.who)}</p>${chips('cat', catsFor(t.dir), [], 'radio')}<label class="check"><input type="checkbox" name="remember" checked>Remember this for ${L.payee(t.who)}</label><button class="btn wide">Save</button>`, (f) => {
    need(f.get('cat'), 'Please choose one.');
    sortAs(t, f.get('cat'), Boolean(f.get('remember')));
  });
}
function budgetSheet() {
  const line = (b = {}) => h`<div class="pair"><input name="cat" list="cats" aria-label="Category" placeholder="Category" value="${b.cat || ''}"><input name="limit" aria-label="Amount" inputmode="decimal" placeholder="Amount" value="${b.limit || ''}"><label class="check"><input type="checkbox" name="once" ${b.once ? h`checked` : ''}>Only this month</label></div>`;
  const month = shown();
  const items = budgetItems(month);
  sheet(`Budget for ${monthName(month)}`, h`<datalist id="cats">${L.SPEND_CATEGORIES.map((c) => h`<option value="${c}"></option>`)}</datalist><div data-lines>${(items.length ? items : [{ cat: 'Groceries' }, { cat: 'Subscriptions' }, {}]).map(line)}</div><button type="button" class="link" data-more>${icon('plus')}Add a line</button><button class="btn wide">Save budget</button>`, (f, b, d) => {
    const rows = [...d.querySelectorAll('.pair')].map((p) => ({ cat: $('[name=cat]', p).value.trim(), limit: L.parseAmount($('[name=limit]', p).value), once: $('[name=once]', p).checked })).filter((r) => r.cat || r.limit);
    need(rows.every((r) => r.cat && r.limit), 'Each line needs a category and an amount.');
    need(new Set(rows.map((r) => r.cat.toLowerCase())).size === rows.length, 'A category is listed twice.');
    db.replace('budgets', month, { items: rows });
    toast('Budget saved.');
  }, (d) => { $('[data-more]', d).onclick = () => $('[data-lines]', d).insertAdjacentHTML('beforeend', line().toString()); });
}
function goalSheet(id) {
  const g = state.goals.find((x) => x.id === id) || {};
  sheet(id ? g.name : 'New savings goal', h`${field('What are you saving for?', 'name', g.name || '', 'required maxlength="60"')}${field('How much each month?', 'monthly', g.monthly || '', 'inputmode="decimal" required')}${field('Total you want, if you know it', 'target', g.target || '', 'inputmode="decimal"')}<button class="btn wide">Save</button>${id && h`<button class="link danger" value="delete" formnovalidate>${icon('trash')}Delete goal</button>`}`, (f, b) => {
    if (b?.value === 'delete') { state.savings.filter((s) => s.goal === id).forEach((s) => db.remove('savings', s.id)); db.remove('goals', id); return true; }
    const data = { name: f.get('name').trim(), monthly: L.parseAmount(f.get('monthly')), target: L.parseAmount(f.get('target')) };
    need(data.monthly, 'Please type a monthly amount.');
    if (id) db.save('goals', id, data); else db.add('goals', { ...data, order: state.goals.length });
  });
}
const recordSaving = (amount, date) => {
  const parts = L.splitSaving(amount, state.goals, savedIn(L.moneyMonth(date, payday())));
  db.saveMany(parts.map((p) => ({ name: 'savings', data: { ...p, date } })));
  return parts.map((p) => `${naira(p.amount)} to ${state.goals.find((g) => g.id === p.goal).name}`).join(' and ');
};
const saveSheet = () => sheet('I saved money', h`${field('How much?', 'amount', '', 'inputmode="decimal" required')}${field('Date', 'date', today(), 'type="date" required')}<p class="muted">DOAP fills your goals in order, starting with ${state.goals[0].name}.</p><button class="btn wide">Save</button>`, (f) => {
  const amount = L.parseAmount(f.get('amount'));
  need(amount, 'Please type an amount.');
  toast(`Well done. ${recordSaving(amount, f.get('date'))}.`);
});
function subSheet(id) {
  const s = state.subs.find((x) => x.id === id) || {};
  sheet(id ? s.name : 'New subscription', h`${field('Name', 'name', s.name || '', 'required maxlength="60"')}${field('Amount each month', 'amount', s.amount || '', 'inputmode="decimal" required')}${field('Day of the month it renews', 'day', s.day || '', 'type="number" min="1" max="31" required')}<button class="btn wide">Save</button>${id && h`<button class="link danger" value="delete" formnovalidate>${icon('trash')}Delete</button>`}`, (f, b) => {
    if (b?.value === 'delete') { db.remove('subs', id); return true; }
    const data = { name: f.get('name').trim(), amount: L.parseAmount(f.get('amount')), day: Number(f.get('day')) };
    need(data.amount, 'Please type an amount.');
    if (id) db.save('subs', id, data); else db.add('subs', data);
  });
}

// ---------- Assistant ----------
const LABEL = { spend: 'Money out', income: 'Money in', saving: 'Savings', checkin: 'Check-in', journal: 'Journal', gratitude: 'Good thing', task: 'Task', habit: 'Habit', list: 'List', note: 'Note', content: 'Content bank' };
function describe(i) {
  if (i.type === 'spend' || i.type === 'income') return `${naira(i.amount)}, ${i.who} (${i.cat})${i.date === today() ? '' : `, ${nice(i.date)}`}`;
  if (i.type === 'saving') return `${naira(i.amount)}${state.goals.length ? '' : '. Add a savings goal first'}`;
  if (i.type === 'checkin') return [i.score && FACES[i.score], i.moods.join(', '), i.rest && `rest ${i.rest}/5`, i.stress && `stress ${i.stress}/5`, i.energy && `energy ${i.energy}/5`].filter(Boolean).join(' · ');
  if (i.type === 'task') return [i.text, i.due && soon(i.due), i.time].filter(Boolean).join(' · ');
  if (i.type === 'content') return [i.title, i.kind, i.when && soon(i.when)].filter(Boolean).join(' · ');
  if (i.type === 'habit') return `${i.name}: ${i.done ? (i.count ? i.count.toLocaleString('en-NG') : 'done') : `not done (${i.reason.toLowerCase()})`}${i.date === today() ? '' : `, ${nice(i.date)}`}`;
  if (i.type === 'list') return `${i.title}: ${i.items.join(', ')}`;
  if (i.type === 'note') return i.title ? `${i.title}. ${i.text}` : i.text;
  return i.text;
}
function saveItems(items) {
  const dayData = {};
  const day = (k) => (dayData[k] ||= {});
  for (const i of items) {
    const old = state.days[i.date] || {};
    if (i.type === 'spend' || i.type === 'income') db.add('tx', { dir: i.type === 'spend' ? 'out' : 'in', amount: i.amount, date: i.date, who: i.who, cat: i.cat, time: '', source: 'voice' });
    if (i.type === 'saving' && state.goals.length) recordSaving(i.amount, i.date);
    P.saveSpoken(i);
    if (i.type === 'content') S.addContent({ title: i.title, type: i.kind, date: i.when, details: i.details });
    if (i.type === 'journal') {
      const before = { text: day(i.date).journal ?? old.journal, html: day(i.date).journalHtml ?? old.journalHtml };
      day(i.date).journal = [before.text, i.text].filter(Boolean).join('\n\n');
      day(i.date).journalHtml = before.text ? `${before.html || L.textToHtml(before.text)}<p></p>${L.textToHtml(i.text)}` : L.textToHtml(i.text);
    }
    if (i.type === 'gratitude') day(i.date).gratitude = [...(day(i.date).gratitude ?? old.gratitude ?? []).filter(Boolean), i.text];
    if (i.type === 'checkin') {
      const c = Object.fromEntries(Object.entries(i).filter(([k, v]) => v && k !== 'type' && k !== 'date'));
      day(i.date).checkin = { ...old.checkin, ...c, moods: [...new Set([...(old.checkin?.moods || []), ...i.moods])] };
    }
  }
  Object.entries(dayData).forEach(([k, data]) => db.save('days', k, data));
}
function assistant() {
  flushJournal();
  sheet('Tell DOAP', h`<div data-step><p>Say or type anything. For example: \u201cI spent 5k on fuel, I\u2019ve prayed, and remind me to call Mum tomorrow at 4.\u201d</p>
    <button type="button" class="talk" id="talk">${icon('mic')}<span>Tap and speak</span></button>
    <textarea name="words" rows="3" aria-label="Or type it" placeholder="Or type it here"></textarea><button class="btn wide" value="sort">Sort it</button></div>`,
  async (f, button, d) => {
    if (d.items) {
      const items = d.items.filter((_, n) => $(`[data-item="${n}"]`, d).checked);
      need(items.length, 'Nothing is ticked.');
      saveItems(items);
      toast('Saved.');
      return true;
    }
    const words = f.get('words').trim();
    need(words, 'Say or type something first.');
    need(!voice.recording(), 'Tap the microphone to stop first.');
    const go = $('[value=sort]', d);
    go.disabled = true;
    go.textContent = 'Sorting it';
    try {
      if (L.soundsUnsafe(words)) hardDay(true);
      const items = await voice.understand(words, spendCats());
      need(items.length, 'I could not find anything to save in that. Try saying it another way.');
      d.items = items;
      $('[data-step]', d).innerHTML = h`<p>Here is what I understood. Untick anything that is wrong.</p><ul class="list">${items.map((i, n) => h`<li><label class="check item"><input type="checkbox" data-item="${n}" checked><span><small>${LABEL[i.type]}</small>${describe(i)}</span></label></li>`)}</ul><button class="btn wide">Save</button>`.toString();
    } finally { go.disabled = false; go.textContent = 'Sort it'; }
    return false;
  }, (d) => {
    const box = $('textarea', d);
    voice.micButton($('#talk', d), (words) => { box.value = [box.value.trim(), words].filter(Boolean).join(' '); $('form', d).requestSubmit($('[value=sort]', d)); }, (m) => { $('.error', d).textContent = m; });
    d.addEventListener('close', () => { if (voice.recording()) voice.stopRecording(); });
  });
}

// ---------- Settings ----------
const openParts = new Set();
function settingsView() {
  const s = state.settings;
  const last = state.helper?.last && new Date(state.helper.last);
  const old = state.helper && !(state.helper.version >= 2);
  const part = (name, status, body) => h`<details class="card fold" data-fold="${name}" ${openParts.has(name) ? h`open` : ''}><summary><span><b>${name}</b><small>${status}</small></span>${icon('next')}</summary><div>${body}</div></details>`;
  return h`<header class="who"><i class="face">${(s.name || state.user.email)[0].toUpperCase()}</i><div><h1>${s.name || 'Hello'}</h1><small>${state.user.email}</small></div></header>
  ${lookPicker()}
  ${part('About you', s.name || 'Add your name', h`<form data-form="name">${field('What should DOAP call you?', 'name', s.name || '', 'maxlength="40"')}${field('Your full name, as your banks write it', 'own', (s.ownNames || []).join(', '), 'maxlength="120"')}<p class="muted">Your full name helps DOAP spot transfers between your own accounts.</p><button class="btn small">Save</button></form>`)}
  ${part('Reminders', push.isOn() ? 'On for this device' : 'Off for this device', h`<p>${push.isOn() ? 'DOAP will nudge you on this device.' : 'Turn them on for each phone that should remind you.'}</p>
    ${push.isOn() && (!last || old) && h`<p class="error">${old ? 'One more step: copy the new helper below and paste it over the old one.' : 'One more step: set up the helper below. It sends the reminders.'}</p>`}
    ${push.isOn() && h`<form data-form="first">${field('First reminder of the day', 'first', state.push?.first || '06:00', 'type="time" required')}<p class="muted">Then every 4 hours until you\u2019re done: ${slotsFrom(state.push?.first).map((m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`).join(', ')}. Silent from 11 p.m.</p><button class="btn small">Save</button></form>`}
    <button class="btn small ${push.isOn() ? 'quiet' : ''}" data-act="${push.isOn() ? 'pushOff' : 'pushOn'}">${push.isOn() ? 'Turn off on this device' : 'Turn on reminders'}</button>`)}
  ${part('Bank emails and helper', state.helper?.problem ? 'Needs your attention' : last ? `Connected. Last checked ${last.toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Not connected yet', h`<p>The helper reads your bank alert emails and sends your reminders. It runs in your own Google account.</p>${state.helper?.problem && h`<p class="error">${state.helper.problem}</p>`}<button class="btn small ${last ? 'quiet' : ''}" data-act="copyHelper">Copy the helper</button><p class="muted">The copied text contains a private key to your DOAP. Paste it only into your own Google Apps Script. Never send it to anyone.</p>`)}
  ${part('Money month', `Starts on day ${payday()}`, h`<form data-form="payday">${field('My month starts on day', 'payday', payday(), 'type="number" min="1" max="31" inputmode="numeric" required')}<p class="muted">Now: ${nice(thisMonth(), { month: 'long' })} is ${rangeText(thisMonth())}, for salary, spending and savings.</p><button class="btn small">Save</button></form>`)}
  ${part('Voice', s.groqKey ? 'Your Groq key is saved' : s.shared ? 'On, through a friend' : 'Not on yet', h`<p>${s.groqKey ? 'Paste a new key here if you ever change it.' : s.shared ? 'What you record goes through your friend\u2019s voice helper. You can use your own Groq key instead.' : 'If a friend shared DOAP with you, open their invite link. Or paste your own Groq key.'}</p>${!s.groqKey && s.shared && h`<button class="link" data-act="voiceOff">Turn off voice</button>`}<form data-form="key">${field('Groq key', 'key', '', 'type="password" autocomplete="off" placeholder="gsk_"')}<button class="btn small">Save</button></form>`)}
  ${s.groqKey && part('Voice for friends', friendsStatus(), friendsBody())}
  ${part('Journal PIN', s.pin ? 'Your journal is locked' : 'No PIN yet', h`<p>${s.pin ? 'Only you can open your journal and check-ins.' : 'Add a PIN so only you can open your journal and check-ins.'}</p><button class="btn small ${s.pin ? 'quiet' : ''}" data-act="setPin">${s.pin ? 'Change PIN' : 'Add a PIN'}</button>`)}
  ${part('People I trust', s.people?.length ? s.people.map((p) => p.name).join(', ') : 'Nobody added yet', h`${s.people?.length ? h`<ul class="list">${s.people.map((p, i) => h`<li class="between"><span><b>${p.name}</b><small>${p.phone}</small></span><button class="link" data-act="removePerson" data-i="${i}">Remove</button></li>`)}</ul>` : h`<p>They appear on your hard day page.</p>`}<button class="link" data-act="addPerson">Add someone</button>`)}
  ${part('Starter file', 'Budget, goals and habits from Claude', h`<p>Load the budget, savings goals and habits Claude prepared for you. Loading it again won\u2019t repeat anything.</p><label class="btn small quiet file">Choose file<input type="file" accept=".json,application/json" id="starter"></label>`)}
  <button class="btn quiet" data-act="signOut">Sign out</button>`;
}
function pinSheet() {
  need(!mindLocked(), 'Unlock your journal first, then change the PIN.');
  sheet(state.settings.pin ? 'Change PIN' : 'Add a PIN', h`${field('New PIN, 4 to 8 numbers', 'a', '', 'type="password" inputmode="numeric" autocomplete="off" required')}${field('Type it again', 'b', '', 'type="password" inputmode="numeric" autocomplete="off" required')}<button class="btn wide">Save PIN</button>`, async (f) => {
    need(/^\d{4,8}$/.test(f.get('a')), 'Use 4 to 8 numbers.');
    need(f.get('a') === f.get('b'), 'The two PINs do not match.');
    db.save('settings', 'main', { pin: await makePin(f.get('a')) });
    unlocked = false;
    toast('Your journal now has a PIN.');
  });
}
async function loadStarter(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { return fail('That is not a DOAP starter file.'); }
  if (data.hali !== 1) return fail('That is not a DOAP starter file.');
  const writes = [];
  if (data.settings) writes.push({ name: 'settings', id: 'main', data: { ...data.settings, ...(state.settings.name ? { name: state.settings.name } : {}) } });
  for (const [m, items] of Object.entries(data.budgets || {})) if (!budgetItems(m).length) writes.push({ name: 'budgets', id: m, data: { items } });
  (data.goals || []).forEach((g, order) => { if (!state.goals.some((x) => x.name === g.name)) writes.push({ name: 'goals', data: { ...g, order: state.goals.length + order } }); });
  (data.habits || []).forEach((x, order) => { if (!state.habits.some((y) => y.name === x.name)) writes.push({ name: 'habits', data: { ...x, start: today(), order: state.habits.length + order } }); });
  db.saveMany(writes);
  toast('Loaded. Your budget, goals and habits are in.');
}

const actions = {
  ...P.planActions, ...S.socialActions, ...C.calendarActions, ...friendActions,
  look: (e) => { db.save('settings', 'main', { look: changeLook(e.name, e.value) }); render(true); },
  pushOn: async () => { try { await push.turnOn(); render(true); toast('Reminders are on for this device.'); } catch (err) { fail(err.message); } },
  pushOff: async () => { await push.turnOff(); render(true); toast('Reminders are off for this device.'); },
  addTx: () => txSheet(), editTx: (e) => txSheet(e.id), sort: (e) => sortSheet(e.id), sortTransfer: (e) => {
    const t = txs().find((x) => x.id === e.id);
    const other = txs().find((x) => x.id !== t.id && x.suggest && x.dir !== t.dir && x.amount === t.amount && x.bank !== t.bank);
    db.saveMany([t, other].filter(Boolean).map((x) => ({ name: 'tx', id: x.id, data: { cat: L.TRANSFER } })));
    toast('Marked as your own transfer.');
  },
  budgetOpen: (e) => budgetOpen(e.cat), dayOpen: (e) => dayOpen(e.day), allDays: () => { allDays = !allDays; render(true); }, deck: (e) => { const box = $('#deck'); box.scrollBy({ left: Number(e.by) * deckStep(box) }); },
  month: (e) => { allDays = false; picked = L.addMonths(shown(), Number(e.by)); render(true); }, week: (e) => { week = L.addDays(week, Number(e.by)); render(true); },
  editBudget: budgetSheet, copyBudget: () => { db.replace('budgets', shown(), { items: budgetItems(L.addMonths(shown(), -1)).filter((b) => !b.once) }); toast('Copied, without the one-time items.'); },
  goal: (e) => goalSheet(e.id), saveMoney: saveSheet, sub: (e) => subSheet(e.id), recapNow: () => { week = today(); go('recap'); },
  daisy: () => { const { late, today: due } = L.groupTasks(state.tasks); toast(W.daisyLine({ late: due.concat(late).some(P.isLate), finished: !due.length && !late.length && state.tasks.some((t) => !t.open && t.done === today()) })); },
  checkin: checkinSheet, goCheckin: () => (mindLocked() ? go('mind') : checkinSheet()), goMind: () => go('mind'), hardDay: () => hardDay(), day: (e) => { flushJournal(); mindDay = L.addDays(mindDay, Number(e.by)); promptShift = 0; render(true); },
  pickDay: (e) => { flushJournal(); mindDay = e.day; promptShift = 0; render(true); window.scrollTo(0, 0); }, newPrompt: () => { flushJournal(); promptShift += 1; render(true); },
  setPin: () => { try { pinSheet(); } catch (err) { fail(err.message); } }, addPerson: peopleSheet,
  removePerson: (e) => db.save('settings', 'main', { people: state.settings.people.filter((_, i) => i !== Number(e.i)) }),
  forgotPin: () => sheet('Forgot your PIN?', h`<p>Type the password you use to sign in to DOAP. Your PIN will be removed and you can choose a new one on your page.</p>${field('Password', 'password', '', 'type="password" autocomplete="current-password" required')}<button class="btn wide">Remove PIN</button>`, async (f) => {
    try { await db.confirmPassword(f.get('password')); } catch { throw new Error('That password is not right, or there is no internet.'); }
    db.save('settings', 'main', { pin: null });
  }),
  copyHelper: async () => {
    const key = db.auth.currentUser.refreshToken;
    try { await navigator.clipboard.writeText(helperSource.replace('PASTE_KEY', key)); toast('Copied. Now paste it into Google Apps Script.'); } catch { fail('Your browser blocked copying. Please try in Chrome on your MacBook.'); }
  },
  signOut: async () => { flushJournal(); P.flushNote(); await push.turnOff(); db.leave(); },
};
const forms = {
  ...P.planForms, ...friendForms,
  payday: (f) => { const day = Number(f.get('payday')); need(Number.isInteger(day) && day >= 1 && day <= 31, 'Please type a day from 1 to 31.'); picked = ''; db.save('settings', 'main', { payday: day }); toast('Saved.'); },
  first: (f) => { db.save('settings', 'push', { first: f.get('first') }); toast('Saved.'); },
  name: (f) => { db.save('settings', 'main', { name: f.get('name').trim(), ownNames: f.get('own').split(',').map((x) => x.trim()).filter(Boolean) }); toast('Saved.'); },
  key: (f, form) => { const key = f.get('key').trim(); need(/^gsk_\w{20,}$/.test(key), 'A Groq key starts with gsk_. Please copy it again.'); db.save('settings', 'main', { groqKey: key }); form.reset(); toast('Voice is on.'); },
  unlock: async (f, form) => {
    const tries = JSON.parse(localStorage.getItem('pin-tries') || '{"n":0,"until":0}');
    need(Date.now() > tries.until, 'Too many tries. Please wait a few minutes.');
    if (await checkPin(f.get('pin'), state.settings.pin)) { localStorage.removeItem('pin-tries'); unlocked = true; document.activeElement?.blur(); render(true); return; }
    tries.n += 1;
    if (tries.n % 5 === 0) tries.until = Date.now() + 5 * 60e3;
    localStorage.setItem('pin-tries', JSON.stringify(tries));
    form.reset();
    throw new Error('That PIN is not right.');
  },
  sign: async (f, form, button) => {
    const email = f.get('email').trim();
    try {
      if (button.value === 'reset') { need(email, 'Type your email first.'); await db.resetPassword(email); $('.error', form).textContent = 'Check your email for a link to choose a new password.'; return; }
      need(f.get('password').length >= 8, 'Use a password with at least 8 characters.');
      await (button.value === 'new' ? db.signUp : db.signIn)(email, f.get('password'));
    } catch (err) {
      const say = { 'auth/invalid-credential': 'That email or password is not right.', 'auth/email-already-in-use': 'You already have an account. Tap Sign in.', 'auth/invalid-email': 'Please check your email address.', 'auth/network-request-failed': 'No internet right now.', 'auth/too-many-requests': 'Too many tries. Please wait a few minutes.', 'auth/weak-password': 'Please choose a longer password.' };
      throw err.code ? new Error(say[err.code] || 'That did not work. Please try again.') : err;
    }
  },
};
const signView = () => h`<section class="sign"><div class="logo"><h1>DOAP</h1>${flower()}</div><p class="full">Diary of a Phlegmatic</p><p>Your money, your mind and your days, in one private place.</p>
  <form data-form="sign">${field('Email', 'email', '', 'type="email" autocomplete="email" required')}${field('Password', 'password', '', 'type="password" autocomplete="current-password"')}<p class="error" role="alert"></p><button class="btn wide" value="in">Sign in</button><button class="btn wide quiet" value="new">First time? Create account</button><button class="link" value="reset">I forgot my password</button></form></section>`;

// ---------- Moving around ----------
const pages = { today: homeView, money: moneyView, recap: recapView, mind: mindView, me: settingsView, social: S.socialView, calendar: C.calendarView, plan: P.planView, note: P.noteView };
const TAB = { recap: 'money' };
function render(force = false) {
  // Don't redraw under someone who is typing or recording. It catches up afterwards.
  const typing = view.contains(document.activeElement) && (usesEditor(document.activeElement) || document.activeElement.matches('input:not([type=file]),textarea'));
  if (!force && (pressing || typing || voice.busy() || isPicking() || journalDraft || P.hasDraft())) { pending = true; return; }
  pending = false;
  const signedIn = Boolean(state.user);
  if (signedIn && state.settings.look) applyLook(state.settings.look);
  document.querySelectorAll('[data-face]').forEach((el) => { el.textContent = (state.settings.name || state.user?.email || 'D')[0].toUpperCase(); });
  $('[data-name]').textContent = state.settings.name || 'My page';
  document.body.dataset.page = page;
  document.body.classList.toggle('out', !signedIn);
  document.body.classList.toggle('journal', signedIn && state.loaded && (page === 'note' || (page === 'mind' && !mindLocked())));
  view.innerHTML = (!signedIn ? signView() : !state.loaded ? h`<p class="loading">${flower()}Opening DOAP</p>` : pages[page]()).toString();
  document.querySelectorAll('nav.tabs [data-go]').forEach((b) => { if (b.dataset.go === (TAB[page] || page)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  // The left panel on a computer also marks the page inside Plan or Socials.
  const here = { plan: P.nowPart(), note: 'notes', social: S.nowPart(), calendar: 'calendar', recap: 'recapNow' }[page] || page;
  menu.querySelectorAll('button').forEach((b) => { if ((b.dataset.part || b.dataset.go || b.dataset.act) === here) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  mountWriter(null);
  const speak = $('#speak');
  P.wireNote();
  S.wireSocials();
  wireDeck();
  C.wireCalendar();
  if (!speak) return;
  const { journalHtml, journal } = { ...state.days[mindDay], ...journalDraft?.data };
  mountWriter($('#journal'), { html: journalHtml, text: journal, full: false, label: 'Your journal', hint: 'Speak or write. Nobody is marking this.', onChange: ({ html, text }) => { $('#saved').textContent = ''; editJournal({ journal: text, journalHtml: html }); } });
  voice.micButton(speak, (words) => { addWords(words); flushJournal(); }, fail);
}
function go(to) {
  if (voice.busy()) return fail(voice.recording() ? 'Stop the recording first, so you don\u2019t lose it.' : 'One moment, DOAP is still writing that down.');
  flushJournal(); P.flushNote(); page = to; if (to === 'mind') mindDay = today(); render(true); window.scrollTo(0, 0);
}
P.init({ go, render });
S.init({ go, render });
C.init({ go, render });

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-go],[data-act]');
  if (!el || el.closest('dialog')) return;
  if (menu.matches(':popover-open')) menu.hidePopover();
  if (el.dataset.go) go(el.dataset.go); else W.celebrate(el, () => actions[el.dataset.act](el.dataset));
});
view.addEventListener('toggle', (e) => { const name = e.target.dataset.fold; if (name) openParts[e.target.open ? 'add' : 'delete'](name); }, true);
document.addEventListener('submit', async (e) => {
  const name = e.target.dataset.form;
  if (!name) return;
  e.preventDefault();
  const error = $('.error', e.target);
  if (error) error.textContent = '';
  try { await forms[name](new FormData(e.target), e.target, e.submitter); } catch (err) { if (error) error.textContent = err.message; else fail(err.message); }
});
view.addEventListener('input', (e) => {
  P.noteInput(e.target);
  if (e.target.dataset.grateful) editJournal({ gratitude: [...view.querySelectorAll('[data-grateful]')].map((i) => i.value.trim()) });
});
view.addEventListener('change', (e) => { if (e.target.id === 'starter' && e.target.files[0]) loadStarter(e.target.files[0]); });
view.addEventListener('focusout', () => setTimeout(() => { if (pending) render(); }, 200));
view.addEventListener('pointerdown', () => { pressing = true; });
for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => setTimeout(() => { pressing = false; if (pending) render(); }));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { flushJournal(); P.flushNote(); hiddenAt = Date.now(); } else if (!voice.busy() && !isPicking() && hiddenAt && Date.now() - hiddenAt > 60e3) { unlocked = false; if (page === 'mind' && state.settings.pin) document.querySelectorAll('dialog').forEach((d) => d.close()); render(true); }
});
document.querySelectorAll('[data-tell]').forEach((b) => b.addEventListener('click', assistant));

// A tap on a reminder opens DOAP with a link such as #done=habit=day or #plan.
let link = location.hash;
let checkedDevice = false;
function follow() {
  if (!state.loaded || voice.busy()) return;
  if (!checkedDevice) { checkedDevice = true; push.refresh(); }
  // Things saved for later in the first version are tasks now.
  if (state.later.length) { db.saveMany(state.later.map((l) => ({ name: 'tasks', id: l.id, data: { text: l.text, due: '', time: '', open: true, done: '' } }))); state.later.splice(0).forEach((l) => db.remove('later', l.id)); }
  if (!link) return;
  const [what, id, day] = link.slice(1).split('=');
  link = '';
  history.replaceState(null, '', location.pathname + location.search);
  if (what === 'voice') return acceptInvite(id, day);
  if (what in pages && what !== 'note') go(what);
  const habit = L.isDay(day) && state.habits.find((x) => x.id === id);
  if (!habit) return;
  go('today');
  if (what === 'done' && !habitOn(habit, state.habitlog, day).done) P.tick(id, day);
  if (what === 'skip') P.skipSheet(id, day);
}
navigator.serviceWorker?.addEventListener('message', (e) => { link = e.data?.link || ''; follow(); });

db.onChange((what) => { if (what === 'user') { unlocked = false; page = 'today'; journalDraft = null; checkedDevice = false; picked = ''; openParts.clear(); P.resetPlan(); S.resetSocials(); C.resetCalendar(); render(true); } else { render(); follow(); } }, (err) => {
  console.error(err);
  if (state.user) fail(err.code === 'permission-denied' ? 'Your database refused that. Please tell Claude.' : 'Something did not save. Please try again.');
});
applyLook();
render(true);
if ('serviceWorker' in navigator && !__EMULATOR__) navigator.serviceWorker.register('sw.js');
