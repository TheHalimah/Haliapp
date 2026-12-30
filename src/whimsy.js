// The playful extras: Daisy (the flower with a face), today's garden, and petals when
// something gets ticked. They only add to a page, and use the colours already in style.css.
import { h, $, flower } from './ui.js';
import { state } from './store.js';
import * as L from './logic.js';
import { habitOn } from './reminders.js';
import { today } from './shared.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const isNight = (hour) => hour >= 19 || hour < 5;
const isBedtime = (hour) => hour >= 21 || hour < 5;
// The screen is redrawn often. Starting each loop where it would be by now stops it jumping.
const inStep = () => `--t:${-Math.round(performance.now())}ms`;

// ---------- Daisy ----------
const LINES = {
  bedtime: ['Zzz. Oh, it\u2019s you. Go to bed.', 'Tomorrow is a whole new flower bed.', 'Even daisies close their petals at night.'],
  late: ['No rush. Well, a little rush.', 'That red one is looking at us.', 'Shall we do the smallest late one first?'],
  finished: ['Everything done? Look at you, blooming.', 'I\u2019m telling the other flowers about you.', 'Rest. You\u2019ve earned some sunshine.'],
  any: ['Slow is still moving.', 'Drink some water. It works for me.', 'I\u2019m a flower. I believe in small growth.', 'One thing. Then we can sit down again.', 'You came back. I like that about you.', 'Soft life, but with a list.'],
};
let said = 0;
export function daisyLine({ late, finished }, hour = new Date().getHours()) {
  const lines = isBedtime(hour) ? LINES.bedtime : late ? LINES.late : finished ? LINES.finished : LINES.any;
  return lines[said++ % lines.length];
}
export const daisy = (hour) => h`<button class="daisy" data-act="daisy" aria-label="Say hello to Daisy" style="${inStep()}">${flower('', isBedtime(hour) ? 'sleepy' : 'happy')}${isBedtime(hour) && h`<i class="zz" aria-hidden="true"><b>z</b><b>z</b></i>`}</button>`;

// ---------- The sky in the greeting ----------
const star = (n) => h`<svg class="star star${n}" viewBox="-10 -10 20 20" aria-hidden="true"><path d="M0-9Q1.500-1.500 9 0 1.500 1.500 0 9-1.500 1.500-9 0-1.500-1.500 0-9z"/></svg>`;
const butterfly = h`<svg class="butterfly" viewBox="-20 -16 40 32" aria-hidden="true"><g class="wing"><ellipse cx="-8" cy="-5" rx="8" ry="7"/><ellipse cx="-6" cy="6" rx="5.500" ry="5"/></g><g class="wing"><ellipse cx="8" cy="-5" rx="8" ry="7"/><ellipse cx="6" cy="6" rx="5.500" ry="5"/></g><path d="M0-7V9M0-7l-3-5M0-7l3-5"/></svg>`;
export const sky = (hour) => h`<div class="sky" style="${inStep()}">${isNight(hour) ? [1, 2, 3].map(star) : butterfly}</div>`;

// ---------- Today's garden ----------
const seen = new Map(); // when each flower opened, so it only opens once
let seenDay = '';
const sum = (id) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
export function plants(tasks, habits, log, day) {
  const jobs = tasks.filter((t) => (t.open ? t.due && t.due <= day : t.done === day)).map((t) => ({ id: t.id, done: !t.open }));
  const kept = habits.map((x) => ({ x, s: habitOn(x, log, day) })).filter(({ x, s }) => !s.paused && !s.skip && (x.every === 'day' || s.today > 0))
    .map(({ x, s }) => ({ id: x.id, done: x.every === 'week' ? s.today > 0 : s.done }));
  // Finished ones first, so a long day never hides a flower behind the buds.
  return [...jobs, ...kept].sort((a, b) => b.done - a.done);
}
function plant({ id, done }, i, all) {
  const n = sum(id);
  // Every other place, then the gaps, so flowers and buds are mixed along the hill.
  const half = Math.ceil(all.length / 2);
  const place = i < half ? i * 2 : (i - half) * 2 + 1;
  const x = 24 + ((place + 0.5) * 272) / all.length;
  const tall = done ? 44 + (n % 26) : 20 + (n % 10);
  if (done && !seen.has(id)) seen.set(id, performance.now());
  if (!done) seen.delete(id);
  const open = done ? `--open:${-Math.round(performance.now() - seen.get(id))}ms` : '';
  return h`<g transform="translate(${x.toFixed(1)} ${(96 - 12 * Math.sin((Math.PI * x) / 320)).toFixed(1)})"><g class="stem" style="${open};--lag:${-(n % 5) * 700}ms"><path d="M0 4Q${n % 2 ? 5 : -5} ${-tall / 2} 0 ${-tall}M0 ${-tall / 3}q${n % 2 ? 9 : -9}-2 ${n % 2 ? 11 : -11}-10"/>
    <g transform="translate(0 ${-tall})">${done ? h`<g class="bloom kind${n % 3}">${[0, 72, 144, 216, 288].map((a) => h`<ellipse cy="-8" rx="5.200" ry="6.500" transform="rotate(${a})"/>`)}<circle r="4"/></g>` : h`<ellipse class="bud" cy="-3" rx="4" ry="6"/>`}</g></g></g>`;
}
export function garden() {
  if (seenDay !== today()) { seen.clear(); seenDay = today(); }
  const all = plants(state.tasks, state.habits, state.habitlog, today());
  const n = all.filter((p) => p.done).length;
  const words = !n ? 'Finish something and a flower opens here' : n === all.length ? 'Everything is in bloom today' : `${n} ${n === 1 ? 'flower' : 'flowers'} open so far today`;
  const shown = all.slice(0, 14);
  return h`<section><h2>Today\u2019s garden</h2><div class="garden" style="${inStep()}"><svg viewBox="0 0 320 120" aria-hidden="true"><path class="hill" d="M0 98Q160 70 320 98V120H0z"/>${shown.map(plant)}</svg><p>${words}</p></div></section>`;
}

// ---------- Petals ----------
function petals(count, place) {
  if (calm.matches) return;
  const box = document.createElement('div');
  box.className = 'petals';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = Array.from({ length: count }, (_, i) => `<i style="${place(i)}"></i>`).join('');
  document.body.append(box);
  setTimeout(() => box.remove(), 3600);
}
export function burst({ left, top, width, height }) {
  petals(9, (i) => {
    const angle = (i / 9) * 2 * Math.PI + Math.random() * 0.5;
    const far = 38 + Math.random() * 34;
    return `left:${left + width / 2}px;top:${top + height / 2}px;--x:${Math.cos(angle) * far}px;--y:${Math.sin(angle) * far}px;--r:${Math.random() * 360}deg`;
  });
}
const rain = () => petals(26, () => `left:${Math.random() * 100}vw;top:-20px;--x:${Math.random() * 90 - 45}px;--y:105vh;--r:${360 + Math.random() * 360}deg;animation-duration:${2.2 + Math.random()}s;animation-delay:${Math.random() * 0.4}s`);

// Runs `act`, then throws petals if it really ticked something. The last task of the day gets a shower.
const TICKS = ['habitTick', 'taskTick', 'itemTick', 'contentPosted'];
export function celebrate(el, act) {
  const joy = TICKS.includes(el.dataset.act) && el.getAttribute('aria-pressed') !== 'true';
  const from = joy && el.getBoundingClientRect();
  act();
  if (!joy || $('dialog[open]')) return; // a sheet is asking for a number first
  burst(from);
  if (el.dataset.act !== 'taskTick') return;
  const left = L.groupTasks(state.tasks.filter((t) => t.id !== el.dataset.id));
  if (!left.late.length && !left.today.length) rain();
}
