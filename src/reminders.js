// Habit progress and reminder wording. This file is also copied into the Google helper
// at build time, so it must stay plain JavaScript with no imports.

export const REASONS = ['Period', 'Not well', 'Travelling', 'Forgot', 'Too tired', 'Overslept', 'Too busy', 'Other'];
export const PAUSE_REASON = 'Period';
export const QUIET_FROM = 23 * 60; // 11 p.m.
const EVERY = 4 * 60;

const dayNumber = (key) => { const p = key.split('-').map(Number); return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 864e5); };
const dayFrom = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
export const shiftDay = (key, n) => dayFrom(dayNumber(key) + n);
const sinceMonday = (key) => (dayNumber(key) + 3) % 7;
export const weekDays = (key) => [0, 1, 2, 3, 4, 5, 6].map((i) => shiftDay(key, i - sinceMonday(key)));
export const minutesOf = (time) => { const p = String(time).split(':').map(Number); return p[0] * 60 + p[1]; };

// Where one habit stands on one day. `logs` is { day: { habitId: { n, v, skip } } }.
export function habitOn(habit, logs, day) {
  const log = (logs[day] || {})[habit.id] || {};
  const today = log.n || 0;
  const weekly = habit.every === 'week';
  const count = weekly ? weekDays(day).reduce((sum, d) => sum + (((logs[d] || {})[habit.id] || {}).n || 0), 0) : today;
  return { log: log, today: today, count: count, goal: habit.goal, done: count >= habit.goal, skip: log.skip || '', paused: Boolean(habit.pause && log.skip === PAUSE_REASON) };
}

export const slotsFrom = (first) => {
  const out = [];
  for (let m = minutesOf(first || '06:00'); m < QUIET_FROM; m += EVERY) out.push(m);
  return out;
};

function needsNudge(habit, logs, day, index, total) {
  const s = habitOn(habit, logs, day);
  if (habit.remind === false || s.done || s.skip || (habit.start && habit.start > day)) return false;
  // Weekly habits stay quiet until the week is running out.
  if (habit.every === 'week') return !s.today && s.goal - s.count >= 6 - sinceMonday(day);
  // Habits done many times a day, like water, are measured against the time of day.
  if (s.goal > 1) return s.count < Math.ceil((s.goal * index) / total);
  return true;
}

const LINES = [
  'You told me this one matters to you. Start with it.',
  'It\u2019s still waiting for you. It only takes a few minutes.',
  'You promised yourself this one, and I haven\u2019t forgotten.',
  'It\u2019s still open. What got in the way?',
  'The day is almost over. Do it now, or tell me why and rest easy.',
];
const names = (list) => (list.length > 3 ? list.slice(0, 2).join(', ') + ' and ' + (list.length - 2) + ' more' : list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0]);

// The one message for a reminder time, or null when there is nothing left to do.
export function nudge(data) {
  const slots = slotsFrom(data.first);
  if (data.minutes >= QUIET_FROM) return null;
  const index = slots.filter((m) => m <= data.minutes).length - 1;
  if (index < 0) return null;
  const slot = data.day + ' ' + slots[index];
  if (data.last === slot) return null;
  const habits = data.habits.filter((x) => needsNudge(x, data.logs, data.day, index, slots.length));
  const tasks = data.tasks.filter((t) => t.due && (t.due < data.day || (t.due === data.day && (!t.time || minutesOf(t.time) <= data.minutes))));
  const line = LINES[Math.min(index, LINES.length - 1)];
  const night = slots[index] >= 19 * 60 && !data.checkedIn;
  const rest = habits.slice(1).map((x) => x.name).concat((habits.length ? tasks : tasks.slice(1)).map((t) => t.text));
  if (night && (habits.length || tasks.length)) rest.push('your check-in');
  const also = rest.length ? ' Also open: ' + names(rest) + '.' : '';
  let message = null;
  if (habits.length) {
    const first = habits[0];
    message = { title: first.ask || 'Did you do this today? ' + first.name, body: line + also, go: 'today' };
    if (first.goal === 1 && !first.min) { message.habit = first.id; message.day = data.day; }
  } else if (tasks.length) message = { title: tasks[0].text, body: line + also, go: 'plan' };
  else if (night) message = { title: 'How was your day, really?', body: 'Your journal is open. One minute is enough.', go: 'mind' };
  return { slot: slot, message: message };
}

// Tasks with their own time, due since the last look.
export const timedTasks = (tasks, day, from, to) => tasks.filter((t) => t.due === day && t.time && minutesOf(t.time) > from && minutesOf(t.time) <= to)
  .map((t) => ({ title: t.text, body: 'You asked me to remind you at ' + t.time + '.', go: 'plan', tag: 'task-' + t.id }));
