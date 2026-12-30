// The Calendar page: everything with a date, by month, week or day.
import { state } from './store.js';
import { h, $, icon } from './ui.js';
import * as L from './logic.js';
import { today, nice, soon } from './shared.js';
import { habitRow, isLate } from './plan.js';
import { typeIcon } from './socials.js';

let go;
let render;
export const init = (tools) => { ({ go, render } = tools); };

let mode = 'month';
let day = today();
export const resetCalendar = () => { mode = 'month'; day = today(); };

const late = (p) => !p.done && (p.kind === 'task' ? isLate(p.item) : p.kind === 'content' && p.item.date < today());
const KINDS = { task: 'task', content: 'content', pay: 'payment' };
const short = (k) => nice(k, { day: 'numeric', month: 'short' });
const plans = (from, to) => L.planBetween(state, from, to, today());

function row(p) {
  const x = p.item;
  const cls = `habit plan ${p.kind} ${p.done ? 'done ticked' : ''}`;
  const flag = late(p) && h`<span class="late">Late</span>`;
  if (p.kind === 'task') return h`<li class="${cls}"><button class="tick" data-act="taskTick" data-id="${x.id}" aria-pressed="${p.done}" aria-label="${x.text}: done">${icon('check')}</button><button class="name" data-act="taskEdit" data-id="${x.id}"><b>${x.text}</b><small>${p.time ? h`<span class="at">${p.time}</span> · ` : ''}Task${flag && h` · ${flag}`}</small></button></li>`;
  if (p.kind === 'content') return h`<li class="${cls}"><i class="dot">${typeIcon(x.type)}</i><button class="name" data-act="contentEdit" data-id="${x.id}"><b>${x.title}</b><small>${x.type}${x.stage !== 'Idea' ? ` · ${x.stage}` : ''}${flag && h` · ${flag}`}</small></button>${!p.done && h`<button class="tick" data-act="contentPosted" data-id="${x.id}" aria-label="${x.title}: posted">${icon('check')}</button>`}</li>`;
  return h`<li class="${cls}"><i class="dot">${icon('coin')}</i><button class="name" data-act="sub" data-id="${x.id}"><b>${x.name}</b><small>Subscription renews · ${L.naira(x.amount)}</small></button></li>`;
}

const adders = (d) => h`<div class="actions"><button class="btn small" data-act="taskEdit" data-day="${d}">${icon('plus')}Task</button><button class="btn small quiet" data-act="contentEdit" data-day="${d}">${icon('plus')}Content</button></div>`;
const dayCard = (list, d) => h`<section class="card"><h2>${soon(d) === nice(d) ? nice(d, { weekday: 'long', day: 'numeric', month: 'long' }) : `${soon(d)}, ${short(d)}`}</h2>${list.length ? h`<ul class="list habits">${list.map(row)}</ul>` : h`<p>${d < today() ? 'Nothing was planned.' : 'Nothing planned. A free day!'}</p>`}${adders(d)}</section>`;

function monthPart() {
  const month = day.slice(0, 7);
  const days = L.monthGrid(month);
  const all = plans(days[0], days[days.length - 1]);
  const cell = (d) => {
    const list = all[d] || [];
    const counts = Object.entries(KINDS).map(([k, word]) => [list.filter((p) => p.kind === k).length, word]).filter(([n]) => n).map(([n, word]) => (word === 'content' ? `${n} content` : `${n} ${word}${n === 1 ? '' : 's'}`));
    return h`<button data-act="calDay" data-day="${d}" class="${d.startsWith(month) ? '' : 'other'}" aria-pressed="${d === day}" ${d === today() ? h`aria-current="date"` : ''} aria-label="${nice(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${counts.join(', ') || 'nothing planned'}">${L.fromKey(d).getDate()}<span class="marks">${list.slice(0, 3).map((p) => h`<i class="mark ${p.kind} ${late(p) ? 'late' : ''} ${p.done ? 'done' : ''}"></i>`)}${list.length > 3 && '+'}</span></button>`;
  };
  return h`<section class="month"><div class="names" aria-hidden="true">${days.slice(0, 7).map((d) => h`<small>${nice(d, { weekday: 'short' })}</small>`)}</div><div>${days.map(cell)}</div>
    <p class="marks-key"><span><i class="mark"></i>Task</span><span><i class="mark content"></i>Content</span><span><i class="mark pay"></i>Payment</span></p></section>
    ${dayCard(all[day] || [], day)}`;
}

function weekPart() {
  const { from, to } = L.weekRange(day);
  const all = plans(from, to);
  return h`<ul class="agenda">${Array.from({ length: 7 }, (_, i) => L.addDays(from, i)).map((d) => h`<li class="${d === today() ? 'now' : ''}"><button class="date" data-act="calOpen" data-day="${d}" aria-label="Open ${nice(d, { weekday: 'long', day: 'numeric', month: 'long' })}"><small>${nice(d, { weekday: 'short' })}</small><b>${L.fromKey(d).getDate()}</b></button>
    ${all[d] ? h`<ul class="list habits">${all[d].map(row)}</ul>` : h`<p class="none muted">Nothing planned</p>`}<button class="round" data-act="taskEdit" data-day="${d}" aria-label="Add a task on ${nice(d)}">${icon('plus')}</button></li>`)}</ul>`;
}

// This week in one row, for Home on a computer.
export function weekStrip() {
  const { from, to } = L.weekRange(today());
  const all = plans(from, to);
  return h`<section class="card pc"><div class="between"><h2>This week</h2><button class="link" data-act="calendar">Open calendar</button></div><div class="days">${Array.from({ length: 7 }, (_, i) => L.addDays(from, i)).map((d) => h`<button data-act="calOpen" data-day="${d}" ${d === today() ? h`aria-current="date"` : ''} aria-label="${nice(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${(all[d] || []).length || 'nothing'} planned"><small>${nice(d, { weekday: 'short' })}</small><b>${L.fromKey(d).getDate()}</b><span class="marks">${(all[d] || []).slice(0, 3).map((p) => h`<i class="mark ${p.kind} ${late(p) ? 'late' : ''} ${p.done ? 'done' : ''}"></i>`)}</span></button>`)}</div></section>`;
}

function dayPart() {
  // Habits can only be ticked once their day has come.
  const habits = day > today() ? [] : state.habits.filter((x) => !x.start || x.start <= day);
  return h`${dayCard(plans(day, day)[day] || [], day)}${habits.length > 0 && h`<section class="card"><h2>Habits</h2><ul class="list habits">${habits.map((x) => habitRow(x, day))}</ul></section>`}`;
}

const MODES = { month: ['Month', monthPart], week: ['Week', weekPart], day: ['Day', dayPart] };
function title() {
  if (mode === 'month') return nice(day, { month: 'long', year: 'numeric' });
  if (mode === 'day') return nice(day, { weekday: 'short', day: 'numeric', month: 'long' });
  const { from, to } = L.weekRange(day);
  return `${short(from)} to ${short(to)}`;
}
const away = () => (mode === 'month' ? day.slice(0, 7) !== today().slice(0, 7) : mode === 'week' ? L.weekRange(day).from !== L.weekRange(today()).from : day !== today());
export function calendarView() {
  return h`<header class="top"><h1>Calendar</h1>${away() && h`<button class="btn small quiet" data-act="calDay" data-day="${today()}">Today</button>`}</header>
    <nav class="parts" aria-label="Calendar view">${Object.entries(MODES).map(([k, [name]]) => h`<button data-act="calMode" data-mode="${k}" aria-pressed="${k === mode}">${name}</button>`)}</nav>
    <div class="cal" id="cal"><nav class="step"><button class="round" data-act="calStep" data-by="-1" aria-label="${MODES[mode][0]} before">${icon('back')}</button><b>${title()}</b><button class="round" data-act="calStep" data-by="1" aria-label="Next ${mode}">${icon('next')}</button></nav>${MODES[mode][1]()}</div>`;
}

function step(by) {
  if (mode === 'month') { const m = L.addMonths(day.slice(0, 7), by); day = today().startsWith(m) ? today() : `${m}-01`; } else day = L.addDays(day, by * (mode === 'week' ? 7 : 1));
  render(true);
}
// Swiping sideways moves to the next or previous month, week or day.
export function wireCalendar() {
  const box = $('#cal');
  if (!box) return;
  let from = null;
  box.addEventListener('pointerdown', (e) => { from = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }; });
  box.addEventListener('pointerup', (e) => {
    if (!from) return;
    const x = e.clientX - from.x;
    if (Math.abs(x) < 60 || Math.abs(x) < 2 * Math.abs(e.clientY - from.y)) return;
    // The swipe may end on a button, which should not count as a tap on it.
    const stop = (c) => { c.stopPropagation(); c.preventDefault(); };
    window.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', stop, true), 50);
    step(x < 0 ? 1 : -1);
  });
}

export const calendarActions = {
  calendar: () => { day = today(); go('calendar'); },
  calMode: (e) => { mode = e.mode; render(true); }, calStep: (e) => step(Number(e.by)),
  calDay: (e) => { day = e.day; render(true); }, calOpen: (e) => { day = e.day; mode = 'day'; go('calendar'); },
};
