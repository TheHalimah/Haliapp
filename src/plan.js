// The Plan pages (tasks, habits, notes and lists) and the task and habit cards on Home.
import * as db from './store.js';
import { state } from './store.js';
import { h, $, icon, toast, sheet, field, select, chips, need } from './ui.js';
import * as L from './logic.js';
import * as R from './reminders.js';
import * as voice from './voice.js';
import { today, nice, soon, fail } from './shared.js';
import { writerBar, mountWriter, addWords, tidyNote } from './writer.js';

let go;
let render;
export const init = (tools) => { ({ go, render } = tools); };

let part = 'tasks';
let habitDay = today();
let open = null; // the note on screen: { id, kind, title, body, ... }
export const resetPlan = () => { part = 'tasks'; open = null; draft = null; };
export const nowPart = () => part;
export const showPart = (name) => { part = name; habitDay = today(); };

// ---------- Habits ----------
const HABIT_ICONS = [[/pray|salah|dua/i, 'moon'], [/read|quran|book|study/i, 'book'], [/water|drink/i, 'drop'], [/content|write|post|create/i, 'pen'], [/walk|steps|run|gym/i, 'walk'], [/people|message|call/i, 'people']];
const habitIcon = (name) => icon(HABIT_ICONS.find(([words]) => words.test(name))?.[1] || 'star');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function progress(x, day) {
  const s = R.habitOn(x, state.habitlog, day);
  if (s.paused) return 'Paused';
  if (s.skip) return `Not done: ${s.skip.toLowerCase()}`;
  if (x.every === 'week') return `${s.count} of ${s.goal} this week${s.log.v ? ` · ${s.log.v.toLocaleString('en-NG')} steps` : ''}`;
  if (x.goal > 1) return `${s.count} of ${x.goal} ${x.unit || 'times'}`;
  const run = L.streak(x, state.habitlog, day);
  return run > 1 ? `${run} days in a row` : s.done ? 'Done' : 'Not ticked yet';
}
export function habitRow(x, day) {
  const s = R.habitOn(x, state.habitlog, day);
  const ticked = x.goal > 1 && x.every === 'day' ? s.done : s.today > 0;
  const counting = x.goal > 1 && x.every === 'day';
  const data = h`data-id="${x.id}" data-day="${day}"`;
  return h`<li class="habit ${ticked ? 'ticked' : ''}"><i class="dot">${habitIcon(x.name)}</i><button class="name" data-act="habitOpen" ${data}><b>${x.name}</b><small>${progress(x, day)}</small></button>
    ${s.paused ? h`<button class="link" data-act="habitResume" ${data}>Resume</button>`
    : h`${x.every === 'day' && !counting && !ticked && !s.skip && h`<button class="tick no" data-act="habitSkip" ${data} aria-label="${x.name}: not done">${icon('close')}</button>`}<button class="tick" data-act="habitTick" ${data} aria-pressed="${ticked}" aria-label="${x.name}: ${counting && !ticked ? 'add one' : 'done'}">${icon(counting && !ticked ? 'plus' : 'check')}</button>`}</li>`;
}

// A habit as a small coloured card on Home.
export function habitCard(x, day) {
  const s = R.habitOn(x, state.habitlog, day);
  const counting = x.goal > 1 && x.every === 'day';
  const ticked = counting ? s.done : s.today > 0;
  const data = h`data-id="${x.id}" data-day="${day}"`;
  return h`<li class="habit tile ${ticked ? 'ticked' : ''}"><div class="between">${habitIcon(x.name)}${s.paused ? '' : h`<button class="tick" data-act="habitTick" ${data} aria-pressed="${ticked}" aria-label="${x.name}: ${counting && !ticked ? 'add one' : 'done'}">${icon(counting && !ticked ? 'plus' : 'check')}</button>`}</div>
    <button class="name" data-act="habitOpen" ${data}><b>${x.name}</b><small>${progress(x, day)}</small></button>
    ${counting && !s.paused && h`<div class="meter"><i style="width:${Math.min(100, (s.today / x.goal) * 100)}%"></i></div>`}
    ${s.paused ? h`<button class="link" data-act="habitResume" ${data}>Resume</button>` : x.every === 'day' && !counting && !ticked && !s.skip && h`<button class="link" data-act="habitSkip" ${data}>Not today</button>`}</li>`;
}

const log = (day, id, data) => {
  // Counted here straight away, so a second quick tap adds to the first one.
  const old = state.habitlog[day] || {};
  state.habitlog = { ...state.habitlog, [day]: { ...old, [id]: { ...old[id], ...data } } };
  db.save('habitlog', day, { [id]: data });
};
export function tick(id, day) {
  const x = state.habits.find((y) => y.id === id);
  if (!x) return;
  const s = R.habitOn(x, state.habitlog, day);
  if (x.goal > 1 && x.every === 'day') {
    if (s.done) return void countSheet(x, day);
    log(day, id, { n: s.today + 1, skip: '' });
    if (s.today + 1 === x.goal) toast(`${x.name}: done for today.`);
    return;
  }
  if (s.today) { log(day, id, { n: 0, v: 0, skip: '' }); return; }
  if (x.min) return void stepsSheet(x, day);
  log(day, id, { n: 1, skip: '' });
  toast(['Well done. That one mattered.', 'Look at you, keeping your word.', 'Done. I\u2019m proud of you.'][new Date().getSeconds() % 3]);
}
const stepsSheet = (x, day) => sheet(x.name, h`${field(`How many ${x.unit || 'steps'}?`, 'v', R.habitOn(x, state.habitlog, day).log.v || '', 'inputmode="numeric" required')}<p class="muted">Your goal is at least ${x.min.toLocaleString('en-NG')}.</p><button class="btn wide">Save</button>`, (f) => {
  const v = L.parseAmount(f.get('v'));
  need(v, 'Please type a number, like 6,500.');
  log(day, x.id, { n: v >= x.min ? 1 : 0, v, skip: '' });
  toast(v >= x.min ? 'Goal reached. Well done.' : `Saved. ${(x.min - v).toLocaleString('en-NG')} more and it counts.`);
});
const countSheet = (x, day) => sheet(x.name, h`${field(`How many ${x.unit || 'times'}?`, 'n', R.habitOn(x, state.habitlog, day).today, 'type="number" min="0" max="99" inputmode="numeric" required')}<button class="btn wide">Save</button>`, (f) => log(day, x.id, { n: Number(f.get('n')), skip: '' }));

export function skipSheet(id, day) {
  const x = state.habits.find((y) => y.id === id);
  if (!x) return;
  const pauses = state.habits.filter((y) => y.pause);
  sheet('What got in the way?', h`<p>${x.name}, ${soon(day).toLowerCase()}. No judgement, just be honest.</p>${chips('reason', R.REASONS, [], 'radio')}
    <div data-days hidden>${field('Pause for how many days?', 'days', 5, 'type="number" min="1" max="10" inputmode="numeric"')}<p class="muted">Paused days never break your streak, and reminders for ${pauses.map((y) => y.name).join(' and ')} stop until then.</p></div><button class="btn wide">Save</button>`,
  (f) => {
    const reason = f.get('reason');
    need(reason, 'Please choose a reason.');
    if (reason === R.PAUSE_REASON && x.pause) {
      const days = Math.min(10, Math.max(1, Number(f.get('days')) || 1));
      const rest = Object.fromEntries(pauses.map((y) => [y.id, { n: 0, skip: reason }]));
      db.saveMany(Array.from({ length: days }, (_, i) => ({ name: 'habitlog', id: L.addDays(day, i), data: rest })));
      toast('Paused. Rest well, your streak is safe.');
    } else {
      log(day, id, { n: 0, skip: reason });
      toast(day === today() ? 'Thank you for being honest. Tomorrow is a new chance.' : 'Saved. Today is a new chance.');
    }
  }, (d) => d.addEventListener('change', () => { $('[data-days]', d).hidden = !(x.pause && $('[name=reason]:checked', d)?.value === R.PAUSE_REASON); }));
}
function resume(day) {
  const writes = Object.keys(state.habitlog).filter((d) => d >= day).flatMap((d) => {
    const paused = state.habits.filter((x) => R.habitOn(x, state.habitlog, d).paused);
    return paused.length ? [{ name: 'habitlog', id: d, data: Object.fromEntries(paused.map((x) => [x.id, { skip: '' }])) }] : [];
  });
  db.saveMany(writes);
  toast('Welcome back. Your streak is still here.');
}

function habitSheet(id) {
  const x = state.habits.find((y) => y.id === id) || { every: 'day', goal: 1 };
  sheet(id ? 'Change habit' : 'New habit', h`${field('What is the habit?', 'name', x.name || '', 'required maxlength="60"')}
    <fieldset><legend>Counted</legend>${chips('every', ['Each day', 'Each week'], [x.every === 'week' ? 'Each week' : 'Each day'], 'radio')}</fieldset>
    ${field('How many times?', 'goal', x.goal, 'type="number" min="1" max="50" inputmode="numeric" required')}
    ${field('Smallest amount that counts, like 6000 steps (optional)', 'min', x.min || '', 'inputmode="numeric"')}
    ${field('What should I ask you?', 'ask', x.ask || '', 'maxlength="90" placeholder="Did you read today?"')}
    <label class="check"><input type="checkbox" name="remind" ${x.remind === false ? '' : h`checked`}>Remind me until it\u2019s done</label>
    <label class="check"><input type="checkbox" name="pause" ${x.pause ? h`checked` : ''}>Pause it during my period</label>
    <button class="btn wide">Save</button>${id && h`<button class="link danger" value="delete" formnovalidate>${icon('trash')}Delete habit</button>`}`, (f, button) => {
    if (button?.value === 'delete') { db.remove('habits', id); toast('Deleted.'); return; }
    const data = { name: f.get('name').trim(), every: f.get('every') === 'Each week' ? 'week' : 'day', goal: Number(f.get('goal')), min: L.parseAmount(f.get('min')), ask: f.get('ask').trim(), remind: Boolean(f.get('remind')), pause: Boolean(f.get('pause')) };
    need(data.name && data.goal >= 1, 'Please give it a name and a number.');
    if (id) db.save('habits', id, data); else db.add('habits', { ...data, start: today(), order: state.habits.length });
    toast('Saved.');
  });
}

function habitsPart() {
  const isToday = habitDay === today();
  const month = habitDay.slice(0, 7);
  const last7 = Array.from({ length: 7 }, (_, i) => L.addDays(today(), i - 6));
  const reasons = {};
  const cards = state.habits.map((x) => {
    const m = L.habitMonth(x, state.habitlog, month);
    Object.entries(m.reasons).forEach(([r, n]) => { reasons[r] = (reasons[r] || 0) + n; });
    const run = L.streak(x, state.habitlog);
    return h`<li><div class="between"><b class="title">${x.name}</b><button class="link" data-act="habitEdit" data-id="${x.id}">Edit</button></div>
      <div class="week" role="img" aria-label="Last 7 days">${last7.map((d) => { const s = R.habitOn(x, state.habitlog, d); const full = x.every === 'week' ? s.today > 0 : s.done; return h`<i class="${full ? 'full' : s.paused ? 'rest' : s.today ? 'some' : ''}"><small>${nice(d, { weekday: 'narrow' })}</small></i>`; })}</div>
      <small>${run ? plural(run, x.every === 'week' ? 'week' : 'day') + ' in a row' : 'No streak yet'}${x.every === 'week' ? ` · ${plural(m.done, 'time')} in ${nice(month, { month: 'long' })}` : m.days ? ` · ${Math.round((m.done / m.days) * 100)}% of ${nice(month, { month: 'long' })}` : ''}</small></li>`;
  });
  const why = Object.entries(reasons).sort((a, b) => b[1] - a[1]);
  return h`<nav class="step"><button class="round" data-act="habitDay" data-by="-1" aria-label="Day before">${icon('back')}</button><b>${soon(habitDay)}</b><button class="round" data-act="habitDay" data-by="1" aria-label="Next day" ${isToday ? h`disabled` : ''}>${icon('next')}</button></nav>
    <section class="card">${state.habits.length ? h`<ul class="list habits">${state.habits.filter((x) => !x.start || x.start <= habitDay || R.habitOn(x, state.habitlog, habitDay).today).map((x) => habitRow(x, habitDay))}</ul>` : h`<p>Start small. One habit is enough.</p>`}<button class="btn small quiet" data-act="habitEdit">${icon('plus')}Add a habit</button></section>
    ${cards.length > 0 && h`<section class="card"><h2>How it\u2019s going</h2><ul class="list">${cards}</ul></section>`}
    ${why.length > 0 && h`<section class="card"><h2>What got in the way in ${nice(month, { month: 'long' })}</h2><ul class="list">${why.map(([r, n]) => h`<li class="between"><span>${r}</span><b>${plural(n, 'time')}</b></li>`)}</ul></section>`}`;
}

// ---------- Tasks ----------
export const taskRow = (t) => h`<li class="habit ${t.open ? '' : 'ticked'}"><button class="tick" data-act="taskTick" data-id="${t.id}" aria-pressed="${!t.open}" aria-label="${t.text}: done">${icon('check')}</button><button class="name" data-act="taskEdit" data-id="${t.id}"><b>${t.text}</b>${(t.due || t.from) && h`<small class="${isLate(t) ? 'late' : ''}">${[t.due && soon(t.due), t.time, t.from].filter(Boolean).join(' · ')}</small>`}</button></li>`;
const clock = () => new Date().toTimeString().slice(0, 5);
export const isLate = (t) => Boolean(t.open && t.due && (t.due < today() || (t.due === today() && t.time && t.time < clock())));
// A task as its own card on Home. Late ones are red.
export const taskCard = (t) => h`<li class="habit job ${isLate(t) ? 'overdue' : ''}"><button class="tick" data-act="taskTick" data-id="${t.id}" aria-pressed="false" aria-label="${t.text}: done">${icon('check')}</button><button class="name" data-act="taskEdit" data-id="${t.id}"><b>${t.text}</b><small>${[t.due === today() ? (t.time ? `Today, ${t.time}` : 'Today') : `Was due ${soon(t.due).replace('Yesterday', 'yesterday')}`, t.from].filter(Boolean).join(' · ')}</small></button>${isLate(t) && h`<span class="flag">Late</span>`}</li>`;
export function taskSheet(id, day = today()) {
  const t = state.tasks.find((x) => x.id === id) || { due: day };
  sheet(id ? 'Change task' : 'New task', h`${field('What needs doing?', 'text', t.text || '', 'required maxlength="200"')}
    <div class="duo">${field('Day', 'due', t.due || '', 'type="date"')}${field('Time', 'time', t.time || '', 'type="time"')}</div><p class="muted">Leave the day empty if there\u2019s no rush. Add a time if you want a reminder right then.</p>
    <button class="btn wide">Save</button>${id && h`<button class="link danger" value="delete" formnovalidate>${icon('trash')}Delete</button>`}`, (f, button) => {
    if (button?.value === 'delete') { db.remove('tasks', id); toast('Deleted.'); return; }
    const data = { text: f.get('text').trim(), ...L.cleanWhen(f.get('due'), f.get('time')) };
    need(data.text, 'Please type what needs doing.');
    if (id) db.save('tasks', id, data); else addTask(data);
    toast('Saved.');
  });
}
export const addTask = (data) => db.add('tasks', { due: '', time: '', ...data, open: true, done: '' });
function tasksPart() {
  const g = L.groupTasks(state.tasks);
  const block = (title, list) => list.length > 0 && h`<section class="card ${title === 'Late' ? 'alert' : ''}"><h2>${title}</h2><ul class="list habits">${list.map(taskRow)}</ul></section>`;
  const none = !g.late.length && !g.today.length && !g.soon.length && !g.someday.length;
  return h`<button class="btn" data-act="taskEdit">${icon('plus')}Add a task</button><div class="col board">
    ${none && h`<section class="card"><h2>Nothing waiting</h2><p>Add a task here, or tap the microphone and say \u201cRemind me to call Mum tomorrow at 4\u201d.</p></section>`}
    ${block('Late', g.late)}${block('Today', g.today)}${block('Coming up', g.soon)}${block('No rush', g.someday)}${block('Done this week', g.done)}</div>`;
}

// ---------- Notes and lists ----------
let timer;
let draft = null;
export const hasDraft = () => Boolean(draft);
export function flushNote() {
  clearTimeout(timer);
  if (!draft || !state.user) return;
  const { id, data } = draft;
  draft = null;
  const changed = Date.now();
  if (open?.id === id) open.changed = changed;
  db.save('notes', id, { ...data, changed });
  const mark = $('#noteSaved');
  if (mark) mark.textContent = 'Saved';
}
function edit(data, now = false) {
  const { id, ...rest } = open;
  Object.assign(open, data);
  // A new note is written whole the first time, so nothing is missing from it.
  draft = { id, data: { ...(state.notes.some((n) => n.id === id) ? draft?.data : rest), ...data } };
  clearTimeout(timer);
  if (now) flushNote(); else timer = setTimeout(flushNote, 800);
}
const blank = { note: { title: '', body: '' }, list: { title: '', items: [] } };
const kindName = (n) => (n.kind === 'list' ? 'List' : 'Note'); // meeting notes from the first version are shown as notes
export function openNote(id, kind) {
  const found = state.notes.find((n) => n.id === id);
  open = found ? { ...found } : { id: db.newId(), kind, date: today(), ...structuredClone(blank[kind]) };
  go('note');
}

const noteRow = (n) => h`<li><button class="tx" data-act="noteOpen" data-id="${n.id}"><span><b>${n.title || kindName(n)}</b><small>${n.kind === 'list' ? `${n.items.filter((i) => !i.done).length} left of ${n.items.length}` : (n.body || nice(n.date)).slice(0, 60)}</small></span>${icon('next')}</button></li>`;
function notesPart() {
  const of = (kind) => state.notes.filter((n) => (n.kind === 'list') === (kind === 'list'));
  return h`<div class="actions"><button class="btn" data-act="noteNew" data-kind="note">${icon('plus')}New note</button><button class="btn quiet" data-act="noteNew" data-kind="list">${icon('plus')}New list</button></div>
    ${of('list').length > 0 && h`<section class="card folder"><h2>Lists</h2><ul class="list">${of('list').map(noteRow)}</ul></section>`}
    <section class="card folder"><h2>Notes</h2>${of('note').length ? h`<ul class="list">${of('note').map(noteRow)}</ul>` : h`<p>Ideas, plans, things you don\u2019t want to forget.</p>`}</section>`;
}

// Folders on Home, on a computer only. Each one opens the page it holds.
export function folders() {
  const lists = state.notes.filter((n) => n.kind === 'list').length;
  const ideas = state.content.filter((c) => c.stage !== 'Posted').length;
  const written = Object.values(state.days).filter((d) => d.journal).length;
  const all = [['Notes', plural(state.notes.length - lists, 'note'), 'pen', h`data-act="part" data-part="notes"`], ['Lists', plural(lists, 'list'), 'list', h`data-act="part" data-part="notes"`],
    ['Content bank', plural(ideas, 'idea'), 'film', h`data-act="social" data-part="bank"`], ['Journal', plural(written, 'page'), 'mind', h`data-go="mind"`]];
  return h`<section class="pc"><h2>Your folders</h2><div class="folders">${all.map(([name, count, pic, to]) => h`<button class="folder" ${to}>${icon(pic)}<b>${name}</b><small>${count}</small></button>`)}</div></section>`;
}

const listItem = (i, n) => h`<li class="habit ${i.done ? 'ticked' : ''}"><button class="tick" data-act="itemTick" data-n="${n}" aria-pressed="${Boolean(i.done)}" aria-label="${i.t}: done">${icon('check')}</button><span class="name"><b>${i.t}</b></span><button class="tick no" data-act="itemRemove" data-n="${n}" aria-label="Remove ${i.t}">${icon('close')}</button></li>`;
export function noteView() {
  // Pick up changes made elsewhere, such as an item added by voice.
  const saved = state.notes.find((n) => n.id === open?.id);
  if (!open) return planView();
  if (saved && !draft && saved.changed > (open.changed || 0)) open = { ...saved };
  const n = open;
  return h`<div class="page"><nav class="step"><button class="round" data-act="part" data-part="notes" aria-label="Back">${icon('back')}</button><b>${kindName(n)}, ${nice(n.date)}</b><button class="round" data-act="noteDelete" aria-label="Delete this ${kindName(n).toLowerCase()}">${icon('trash')}</button></nav>
    <input id="noteTitle" class="big-title" value="${n.title}" maxlength="80" aria-label="Title" placeholder="${n.kind === 'list' ? 'Market list' : 'Untitled note'}">
    ${n.kind === 'list' ? h`<ul class="list habits">${n.items.map((i, k) => [i, k]).sort((a, b) => Boolean(a[0].done) - Boolean(b[0].done)).map(([i, k]) => listItem(i, k))}</ul><form class="addline" data-form="item"><input name="t" aria-label="Add an item" placeholder="Add an item" autocomplete="off" maxlength="200"><button class="btn" aria-label="Add">${icon('plus')}</button></form>
      <div class="actions">${n.items.some((i) => i.done) && h`<button class="btn quiet" data-act="itemsClear">Remove ticked items</button>`}<small id="noteSaved" role="status"></small></div>`
    : h`${writerBar(true)}<div id="noteBody" class="writing"></div>
      <div class="actions"><button class="btn mic" id="noteMic">${icon('mic')}<span>Speak</span></button><small id="noteSaved" role="status"></small></div>
      ${n.summary && h`<h2>Summary</h2><p>${n.summary}</p>`}`}</div>`;
}

const PARTS = { tasks: ['Tasks', tasksPart], habits: ['Habits', habitsPart], notes: ['Notes', notesPart] };
export function planView() {
  return h`<header class="top"><h1>${PARTS[part][0]}</h1></header><nav class="parts" aria-label="Plan">${Object.entries(PARTS).map(([k, [name]]) => h`<button data-act="part" data-part="${k}" aria-pressed="${k === part}">${name}</button>`)}</nav>${PARTS[part][1]()}`;
}

// Runs after each drawing of the screen.
export function wireNote() {
  const box = $('#noteBody');
  if (!box) return;
  const mark = $('#noteSaved');
  mountWriter(box, { html: open.html, text: open.body, full: true, label: 'Note', hint: 'Speak or write.', onChange: ({ html, text }) => { mark.textContent = ''; edit({ html, body: text }); } });
  voice.micButton($('#noteMic'), (words) => { addWords(words); flushNote(); }, fail);
}
export function noteInput(el) {
  const mark = $('#noteSaved');
  if (el.id === 'noteTitle') edit({ title: el.value.trim() });
  else return;
  if (mark) mark.textContent = '';
}

// Saves what the voice assistant understood. A list with the same name gets the new items.
export function saveSpoken(i) {
  if (i.type === 'task') addTask({ text: i.text, due: i.due, time: i.time });
  if (i.type === 'note') db.add('notes', { kind: 'note', title: i.title, body: i.text, date: today(), changed: Date.now() });
  if (i.type === 'list') {
    const same = state.notes.find((n) => n.kind === 'list' && n.title.toLowerCase() === i.title.toLowerCase());
    const items = [...(same?.items || []), ...i.items.map((t) => ({ t, done: false }))];
    if (same) db.save('notes', same.id, { items, changed: Date.now() }); else db.add('notes', { kind: 'list', title: i.title, items, date: today(), changed: Date.now() });
  }
  if (i.type === 'habit') {
    const x = state.habits.find((y) => y.id === i.id);
    const s = R.habitOn(x, state.habitlog, i.date);
    if (!i.done) log(i.date, x.id, { n: 0, skip: i.reason });
    else if (x.min) log(i.date, x.id, { n: !i.count || i.count >= x.min ? 1 : 0, v: i.count || 0, skip: '' });
    else log(i.date, x.id, { n: x.goal > 1 && x.every === 'day' ? s.today + (i.count || 1) : 1, skip: '' });
  }
}

export const planActions = {
  part: (e) => { flushNote(); part = e.part; habitDay = today(); go('plan'); },
  habitTick: (e) => tick(e.id, e.day), habitSkip: (e) => skipSheet(e.id, e.day), habitResume: (e) => resume(e.day),
  habitOpen: (e) => { const s = R.habitOn(state.habits.find((x) => x.id === e.id), state.habitlog, e.day); if (s.paused) resume(e.day); else if (s.done || s.today) { showPart('habits'); go('plan'); } else skipSheet(e.id, e.day); },
  habitEdit: (e) => habitSheet(e.id), habitDay: (e) => { habitDay = L.addDays(habitDay, Number(e.by)); render(true); },
  taskTick: (e) => { const t = state.tasks.find((x) => x.id === e.id); db.save('tasks', e.id, t.open ? { open: false, done: today() } : { open: true, done: '' }); if (t.open) toast('Done. One less thing to carry.'); },
  taskEdit: (e) => taskSheet(e.id, e.day), noteNew: (e) => openNote(null, e.kind), noteOpen: (e) => openNote(e.id),
  noteDelete: () => sheet(`Delete this ${kindName(open).toLowerCase()}?`, h`<p>You can\u2019t get it back.</p><button class="btn wide">Delete</button>`, () => { clearTimeout(timer); draft = null; db.remove('notes', open.id); state.notes = state.notes.filter((n) => n.id !== open.id); tidyNote(open); part = 'notes'; open = null; go('plan'); }),
  itemTick: (e) => { edit({ items: open.items.map((i, n) => (n === Number(e.n) ? { ...i, done: !i.done } : i)) }, true); render(true); },
  itemRemove: (e) => { edit({ items: open.items.filter((_, n) => n !== Number(e.n)) }, true); render(true); },
  itemsClear: () => { edit({ items: open.items.filter((i) => !i.done) }, true); render(true); },
};
export const planForms = {
  item: (f) => { const t = f.get('t').trim(); if (!t) return; edit({ items: [...open.items, { t, done: false }] }, true); render(true); $('.addline input')?.focus(); },
};
