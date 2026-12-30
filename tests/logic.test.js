import crypto from 'node:crypto';
import * as ece from 'http_ece';
import * as R from '../src/reminders.js';
import { seal } from '../src/webpush.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAlert } from '../src/alerts.js';
import * as L from '../src/logic.js';

// Every name and number below is made up.
const gt = (kind, desc, amount, remarks = '', time = '4:14:02 PM') => `<style>p{a:b}</style><p>Dear <b>EXAMPLE, ADA GRACE</b></p><u>Guaranty Trust Bank electronic Notification Service (GeNS)</u>
<p>We wish to inform you that a ${kind} transaction occurred on your account with us.</p><table>
<tr><td>Account Number</td><td>:</td><td>******0000</td></tr><tr><td>Transaction Location</td><td>:</td><td>205</td></tr>
<tr><td>Description</td><td>:</td><td>${desc}</td></tr><tr><td>Amount</td><td>:</td><td>NGN&nbsp;${amount}</td></tr>
<tr><td>Value Date</td><td>:</td><td>2026-12-21</td></tr><tr><td>Remarks</td><td>:</td><td>${remarks}</td></tr>
<tr><td>Time of Transaction</td><td>:</td><td>${time}</td></tr><tr><td>Document Number</td><td>:</td><td></td></tr></table>
<p>The balances on this account as at ${time} are as follows;</p><td>Current Balance</td><td>:</td><td>NGN 999.99</td>`;
const fcmb = (kind, desc, amount) => `<p>Dear Example Ada Grace,</p><p>This is a summary of a transaction that has occurred on your account.</p>
<tr><td>Date/time:</td><td>03-Dec-2026 15:36:27</td></tr><tr><td>Account Number:</td><td>XXXXXX0000</td></tr><tr><td>Description:</td><td>${desc}</td></tr>
<tr><td>Amount:</td><td>${amount} (NGN)</td></tr><tr><td>Credit/Debit:</td><td>${kind}</td></tr><tr><td>Current Balance:</td><td>888,888.88 (NGN)</td></tr>`;

test('GTBank charge', () => {
  const t = parseAlert(gt('DEBIT', 'VAT', '1.88', 'CHARGES'));
  assert.deepEqual([t.bank, t.dir, t.amount, t.date, t.time, t.charge, t.who], ['GTBank', 'out', 1.88, '2026-12-21', '16:14', true, 'Bank charges']);
});
test('GTBank money in names the sender and keeps no balance', () => {
  const t = parseAlert(gt('CREDIT', 'VIA GTW LUNCH MONEY FROM EXAMPLE JOHN MARK TO EXAMPLE', '60000', '', '12:04:11 AM'));
  assert.deepEqual([t.dir, t.amount, t.who, t.time, t.charge], ['in', 60000, 'EXAMPLE JOHN MARK', '00:04', false]);
  assert.ok(!JSON.stringify(t).includes('999.99'));
});
test('GTBank as plain text email', () => {
  const t = parseAlert('Guaranty Trust Bank electronic Notification Service (GeNS)\nWe wish to inform you that a DEBIT transaction occurred\nDescription\t:\tTRANSFER TO CORNER SHOP\nAmount\t:\tNGN 12,500.50\nValue Date\t:\t2026-12-01\n');
  assert.deepEqual([t.amount, t.who], [12500.5, 'CORNER SHOP']);
});
test('FCMB debit, charge and salary', () => {
  const spend = parseAlert(fcmb('Debit', 'TRANSFER (App: To Mama Put Kitchen)', '4,500.00'));
  assert.deepEqual([spend.bank, spend.dir, spend.amount, spend.date, spend.time, spend.who], ['FCMB', 'out', 4500, '2026-12-03', '15:36', 'Mama Put Kitchen']);
  assert.equal(parseAlert(fcmb('Debit', 'TRANSFER (TRANSACTION CHARGE-App: To Shop L)', '26.88')).charge, true);
  const pay = parseAlert(fcmb('Credit', 'TRANSFER (TRF From AppDec To FCMB EXAMP/BLUE SKY CLINI)', '150,000.00'));
  assert.deepEqual([pay.dir, pay.amount, pay.who], ['in', 150000, 'BLUE SKY CLINI']);
});
test('other emails are ignored', () => {
  assert.equal(parseAlert('Your GTBank statement is ready'), null);
  assert.equal(parseAlert(fcmb('Debit', 'x', '')), null);
});
test('amounts', () => {
  assert.deepEqual(['5k', '₦12,500', '1.5m', 'N200', 'abc', '', '-5'].map(L.parseAmount), [5000, 12500, 1500000, 200, 0, 0, 0]);
  assert.equal(L.naira(1500000), '₦1,500,000'); assert.equal(L.naira(1.5), '₦1.50'); assert.equal(L.naira(-20), '-₦20');
});
test('a relative with the same surname is not me', () => {
  const [mine, relative] = L.classify([{ dir: 'in', who: 'EXAMPLE ADA GRACE' }, { dir: 'in', who: 'EXAMPLE JOHN MARK' }], {}, ['Example Ada']);
  assert.equal(mine.category, L.TRANSFER); assert.equal(relative.category, '');
});
test('matching amounts across banks are only suggested as a transfer', () => {
  const list = L.classify([
    { dir: 'out', bank: 'FCMB', amount: 100, date: '2026-12-31', who: 'a' }, { dir: 'in', bank: 'GTBank', amount: 100, date: '2027-01-01', who: 'b' },
    { dir: 'in', bank: 'FCMB', amount: 100, date: '2026-12-31', who: 'c' }]);
  assert.deepEqual(list.map((t) => [t.category, t.suggest]), [['', L.TRANSFER], ['', L.TRANSFER], ['', '']]);
});
test('remembered categories, transfers and savings in totals', () => {
  const shop = { dir: 'out', who: 'Corner  Shop!', amount: 900, date: '2026-12-02' };
  const list = L.classify([shop, { dir: 'out', amount: 500, date: '2026-12-02', who: 'x', cat: L.TRANSFER }, { dir: 'out', amount: 50, date: '2026-12-03', cat: 'Savings' },
    { dir: 'in', amount: 2000, date: '2026-12-03', cat: 'Salary' }, { dir: 'out', amount: 7, date: '2027-01-01', cat: 'Other' }], { [L.partyKey({ dir: 'out', who: 'CORNER SHOP' })]: 'Groceries' });
  const t = L.totals(list, '2026-12-01', '2026-12-31');
  assert.deepEqual([t.income, t.spent, t.saved, t.byCategory.Groceries], [2000, 900, 50, 900]);
});
test('budget warning starts at 80%', () => {
  assert.deepEqual(L.budgetStatus([{ cat: 'a', limit: 100 }, { cat: 'b', limit: 100 }, { cat: 'c', limit: 100 }], { a: 79, b: 80, c: 101 }).map((b) => b.state), ['ok', 'near', 'over']);
});
test('savings fill the first goal first', () => {
  const goals = [{ id: 'trip', monthly: 150 }, { id: 'me', monthly: 50 }];
  assert.deepEqual(L.splitSaving(120, goals), [{ goal: 'trip', amount: 120 }]);
  assert.deepEqual(L.splitSaving(200, goals), [{ goal: 'trip', amount: 150 }, { goal: 'me', amount: 50 }]);
  assert.deepEqual(L.splitSaving(60, goals, { trip: 120 }), [{ goal: 'trip', amount: 30 }, { goal: 'me', amount: 30 }]);
});
test('dates', () => {
  assert.equal(L.nextDue(31, '2027-02-10'), '2027-02-28'); assert.equal(L.nextDue(5, '2026-12-24'), '2027-01-05'); assert.equal(L.nextDue(24, '2026-12-24'), '2026-12-24');
  assert.deepEqual(L.weekRange('2026-12-27'), { from: '2026-12-21', to: '2026-12-27' });
  assert.equal(L.addMonths('2026-12', 1), '2027-01'); assert.equal(L.isDay('2026-02-30'), false);
  assert.notEqual(L.promptFor('2026-12-24'), L.promptFor('2026-12-25'));
});
test('card payments show the shop, and a new reference is still the same shop', () => {
  const a = 'WPUR @1ABC0002/12345678901 Example Store', b = 'WPUR @1ABC0002/99999999999 Example Store';
  assert.equal(L.payee(a), 'Example Store'); assert.equal(L.payee('WPUR @1ABC0002/isc-aB3xY-extwww.korapay.'), 'Korapay'); assert.equal(L.payee('CORNER SHOP'), 'CORNER SHOP');
  assert.equal(L.payee('WPUR @1ABC0002/12345678901'), 'WPUR @1ABC0002/12345678901'); assert.equal(L.payee(), '');
  assert.equal(L.partyKey({ dir: 'out', who: a }), L.partyKey({ dir: 'out', who: b }));
  assert.notEqual(L.partyKey({ dir: 'out', who: 'WPUR @1ABC0002/isc-aB3xY-extwww.korapay.' }), L.partyKey({ dir: 'out', who: 'WPUR @1ABC0002/isc-zZ9qQ-extwww.korapay.' }));
});
test('spending by day and by budget add up to the month', () => {
  const list = [['2026-12-28', 300, 'Subscriptions'], ['2026-12-28', 900, 'Subscriptions'], ['2026-12-29', 50, ''], ['2026-12-29', 700, L.TRANSFER], ['2026-12-29', 80, 'Savings'], ['2026-11-01', 9, 'Subscriptions']].map(([date, amount, category]) => ({ dir: 'out', date, amount, category }));
  const { byCategory } = L.totals(list, '2026-12-25', '2027-01-24');
  assert.deepEqual(L.paymentsFor(list, 'Subscriptions', '2026-12-25', '2027-01-24').map((t) => t.amount), [900, 300]); assert.equal(byCategory.Subscriptions, 1200);
  assert.deepEqual(L.paymentsFor(list, 'Not sorted yet', '2026-12-25', '2027-01-24').map((t) => t.amount), [50]);
  assert.deepEqual(L.byDay(list, '2026-12-25', '2027-01-24').map((d) => [d.day, d.spent, d.list.length]), [['2026-12-29', 50, 3], ['2026-12-28', 1200, 2]]);
});
test('support nudge', () => {
  const day = (score, moods = []) => ({ checkin: { score, moods } });
  assert.equal(L.needsSupport({ '2026-12-24': day(2), '2026-12-23': day(1), '2026-12-20': day(2) }, '2026-12-24'), true);
  assert.equal(L.needsSupport({ '2026-12-24': day(2), '2026-12-23': day(4), '2026-12-10': day(1) }, '2026-12-24'), false);
  assert.equal(L.soundsUnsafe('I don\u2019t want to be here'), true); assert.equal(L.soundsUnsafe('traffic was killing me'), false);
});
test('assistant output is cleaned', () => {
  const items = L.cleanItems({ items: [{ type: 'spend', amount: '5k', what: 'fuel', category: 'transport', date: '2030-01-01' }, { type: 'spend', amount: -3 }, { type: 'hack' },
    { type: 'checkin', score: 9, stress: 5, moods: ['sad', 'nope'] }, { type: 'journal', text: ' hi ' }, null] }, L.SPEND_CATEGORIES, '2026-12-24');
  assert.deepEqual(items, [{ type: 'spend', amount: 5000, date: '2026-12-24', who: 'fuel', cat: 'Transport' },
    { type: 'checkin', date: '2026-12-24', score: null, rest: null, stress: 5, energy: null, moods: ['Sad'] }, { type: 'journal', date: '2026-12-24', text: 'hi' }]);
  assert.deepEqual(L.cleanItems(null, []), []);
});

const daily = { id: 'a', name: 'Pray', ask: 'Did you pray?', every: 'day', goal: 1, pause: true, start: '2026-12-01' };
const weekly = { id: 'w', name: 'Write', every: 'week', goal: 3, start: '2026-12-01' };
const water = { id: 'g', name: 'Water', every: 'day', goal: 8, start: '2026-12-01' };
const did = { n: 1 }, paused = { n: 0, skip: 'Period' };
test('streaks skip paused days and stop at missed ones', () => {
  const logs = { '2026-12-24': {}, '2026-12-23': { a: did }, '2026-12-22': { a: paused }, '2026-12-21': { a: paused }, '2026-12-20': { a: did }, '2026-12-19': { a: { skip: 'Forgot' } }, '2026-12-18': { a: did } };
  assert.equal(L.streak(daily, logs, '2026-12-24'), 2);
  assert.equal(L.streak(daily, { ...logs, '2026-12-24': { a: did } }, '2026-12-24'), 3);
  assert.equal(L.streak(daily, { ...logs, '2026-12-24': { a: { skip: 'Forgot' } } }, '2026-12-24'), 0);
  assert.equal(L.streak({ ...daily, pause: false }, logs, '2026-12-24'), 1);
  const m = L.habitMonth(daily, logs, '2026-12', '2026-12-24');
  assert.deepEqual([m.done, m.days, m.reasons], [3, 21, { Period: 2, Forgot: 1 }]);
});
test('weekly habits count Monday to Sunday', () => {
  const logs = { '2026-12-21': { w: did }, '2026-12-23': { w: did }, '2026-12-27': { w: did }, '2026-12-14': { w: did }, '2026-12-20': { w: did } };
  assert.deepEqual(['count', 'done'].map((k) => R.habitOn(weekly, logs, '2026-12-24')[k]), [3, true]);
  assert.equal(L.streak(weekly, logs, '2026-12-24'), 1);
});
const ask = (extra) => R.nudge({ habits: [daily], logs: {}, tasks: [], day: '2026-12-24', minutes: 8 * 60, first: '06:00', last: '', checkedIn: false, ...extra });
test('reminders come every 4 hours until done, and never from 11 pm', () => {
  assert.deepEqual(R.slotsFrom('06:00').map((m) => m / 60), [6, 10, 14, 18, 22]);
  assert.deepEqual(R.slotsFrom('07:00').map((m) => m / 60), [7, 11, 15, 19]);
  const first = ask({}).message;
  assert.deepEqual([first.title, first.habit, first.day], ['Did you pray?', 'a', '2026-12-24']);
  assert.equal(ask({ last: '2026-12-24 360' }), null);
  assert.ok(ask({ last: '2026-12-24 360', minutes: 600 }).message);
  assert.equal(ask({ minutes: 23 * 60 }), null); assert.equal(ask({ minutes: 23 * 60 + 59 }), null); assert.equal(ask({ minutes: 5 * 60 }), null);
  assert.equal(ask({ logs: { '2026-12-24': { a: did } } }).message, null);
  assert.equal(ask({ logs: { '2026-12-24': { a: paused } } }).message, null);
  assert.equal(ask({ logs: { '2026-12-24': { a: { skip: 'Forgot' } } } }).message, null);
  assert.equal(new Set([6, 10, 14, 18, 22].map((x) => ask({ minutes: x * 60 }).message.body)).size, 5);
});
test('water follows the time of day and weekly habits wait for the end of the week', () => {
  const w = (minutes, n) => ask({ habits: [water], logs: { '2026-12-24': { g: { n } } }, minutes, checkedIn: true }).message;
  assert.equal(w(360, 0), null); assert.ok(w(600, 1)); assert.equal(w(600, 2), null); assert.ok(w(22 * 60, 6));
  const q = (day, goal, logs = {}) => Boolean(ask({ habits: [{ ...weekly, goal }], day, logs }).message);
  assert.deepEqual([q('2026-12-21', 1), q('2026-12-25', 1), q('2026-12-26', 1), q('2026-12-27', 1)], [false, false, true, true]);
  assert.deepEqual([q('2026-12-23', 3), q('2026-12-24', 3), q('2026-12-24', 3, { '2026-12-24': { w: did } })], [false, true, false]);
});
test('tasks and the night check-in join the reminder', () => {
  const tasks = [{ text: 'Call Mum', due: '2026-12-23' }, { text: 'Send invoice', due: '2026-12-24', time: '15:00' }, { text: 'Later', due: '2026-12-25' }, { text: 'Someday', due: '' }];
  assert.match(ask({ tasks }).message.body, /Also open: Call Mum\.$/);
  assert.match(ask({ tasks, minutes: 18 * 60 }).message.body, /Call Mum and Send invoice\.$/);
  assert.equal(ask({ habits: [], tasks }).message.title, 'Call Mum');
  assert.equal(ask({ habits: [], minutes: 22 * 60 }).message.go, 'mind');
  assert.equal(ask({ habits: [], minutes: 22 * 60, checkedIn: true }).message, null);
  assert.deepEqual(R.timedTasks([{ id: '1', ...tasks[1] }], '2026-12-24', 895, 900).map((m) => m.title), ['Send invoice']);
  assert.equal(R.timedTasks([{ id: '1', ...tasks[1] }], '2026-12-24', 900, 905).length, 0);
});
test('spoken tasks, habits and lists are cleaned', () => {
  const items = L.cleanItems({ items: [{ type: 'task', text: 'Call Mum', due: '2026-12-25', time: '16:00' }, { type: 'task', text: 'x', due: 'soon', time: '25:00' }, { type: 'habit', habit: 'pray', done: false, reason: 'forgot' }, { type: 'habit', habit: 'Fly' },
    { type: 'list', title: 'Market', items: ['Rice', '', 4] }, { type: 'list', items: [] }] }, [], '2026-12-24', [daily]);
  assert.deepEqual(items, [{ type: 'task', text: 'Call Mum', due: '2026-12-25', time: '16:00' }, { type: 'task', text: 'x', due: '', time: '' }, { type: 'habit', date: '2026-12-24', id: 'a', name: 'Pray', done: false, reason: 'Forgot' }, { type: 'list', title: 'Market', items: ['Rice', '4'] }]);
});
test('a sealed reminder opens only with the phone\u2019s own key', () => {
  const phone = crypto.createECDH('prime256v1'); phone.generateKeys();
  const mine = crypto.createECDH('prime256v1'); mine.generateKeys();
  const auth = crypto.randomBytes(16).toString('base64url');
  const out = seal({ endpoint: 'https://push.example/a/b', p256dh: phone.getPublicKey('base64url'), auth }, { pub: mine.getPublicKey('base64url'), priv: mine.getPrivateKey('base64url') }, '\u20A65k \u2019', new Uint8Array(crypto.randomBytes(64)), Date.now(), 'https://hali.example/');
  assert.equal(ece.decrypt(Buffer.from(out.body), { version: 'aes128gcm', privateKey: phone, authSecret: auth }).toString(), '\u20A65k \u2019');
  const [head, claims, sig] = /t=([^,]+)/.exec(out.headers.Authorization)[1].split('.');
  const pub = mine.getPublicKey();
  const key = crypto.createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') } });
  assert.ok(crypto.verify('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).aud, 'https://push.example');
});
test('the money month starts on payday', () => {
  assert.deepEqual(L.moneyRange('2027-01'), { from: '2026-12-25', to: '2027-01-24' });
  assert.deepEqual(['2026-12-24', '2026-12-25', '2026-12-31', '2027-01-24', '2027-01-25'].map((d) => L.moneyMonth(d)), ['2026-12', '2027-01', '2027-01', '2027-01', '2027-02']);
  assert.deepEqual(L.moneyRange('2027-03', 31), { from: '2027-02-28', to: '2027-03-30' });
  assert.deepEqual([L.moneyRange('2027-02', 1), L.moneyMonth('2027-01-04', 5)], [{ from: '2027-02-01', to: '2027-02-28' }, '2026-12']);
  for (const p of [1, 5, 15, 16, 25, 29, 30, 31]) for (let d = '2026-12-01'; d < '2028-03-05'; d = L.addDays(d, 1)) assert.ok(L.moneyMonth(d, p), `${d} with payday ${p}`);
});
test('counts typed for socials', () => {
  assert.deepEqual(['1,250', '1.2k', '0', ''].map(L.parseCount), [1250, 1200, 0, null]);
  assert.ok(Number.isNaN(L.parseCount('lots')));
});
test('content is grouped by day, and spoken content is cleaned', () => {
  const g = L.groupContent([{ id: 'a', date: '', stage: 'Idea' }, { id: 'b', date: '2026-12-28', stage: 'Filming' }, { id: 'c', date: '2026-12-29', stage: 'Idea' }, { id: 'd', date: '2026-12-30', stage: 'Ready' }, { id: 'e', date: '2026-12-01', stage: 'Posted', posted: '2026-12-02' }], '2026-12-29');
  assert.deepEqual(Object.values(g).map((x) => x.map((c) => c.id).join()), ['b', 'c', 'd', 'a', 'e']);
  assert.deepEqual(L.cleanItems({ items: [{ type: 'content', title: 'My first job', kind: 'talking HEAD', when: '2027-01-02' }, { type: 'content', title: 'x', kind: 'dance', when: 'soon' }, { type: 'content' }] }, [], '2026-12-29'),
    [{ type: 'content', title: 'My first job', kind: 'Talking head', when: '2027-01-02', details: '' }, { type: 'content', title: 'x', kind: 'Other', when: '', details: '' }]);
});
test('growth towards the goal', () => {
  const s = (date, followers) => ({ date, followers });
  assert.equal(L.growth([], 5000), null);
  assert.deepEqual(L.growth([s('2026-12-29', 1200)], 5000, '2026-12-29'), { now: 1200, left: 3800, share: 0.24, week: null, month: null, reach: '' });
  const g = L.growth([s('2026-11-29', 1000), s('2026-12-22', 1200), s('2026-12-29', 1300)], 1600, '2026-12-29');
  assert.deepEqual([g.week, g.month, g.reach], [100, 300, '2027-01-28']);
  assert.equal(L.growth([s('2026-12-01', 900), s('2026-12-29', 800)], 1600, '2026-12-29').reach, '');
  assert.equal(L.growth([s('2026-12-29', 5100)], 5000, '2026-12-29').left, 0);
  // An old page that hasn't been updated for a week has no change to show.
  assert.equal(L.growth([s('2026-12-01', 900)], 5000, '2026-12-29').week, null);
});
test('best types and the chart axis', () => {
  const c = (type, v) => ({ type, stage: 'Posted', results: { Views: v } });
  assert.deepEqual(L.bestTypes([c('Meme', 100), c('Meme', 300), c('B-roll', 900), c('Other', null), { type: 'Meme', stage: 'Idea' }]), [{ type: 'B-roll', posts: 1, average: 900 }, { type: 'Meme', posts: 2, average: 200 }]);
  for (const [a, b] of [[0, 0], [5, 5], [1200, 1300], [980, 4210], [0, 3]]) { const x = L.niceAxis(a, b); assert.ok(x.low <= a && x.high >= b && x.high > x.low && x.ticks.length >= 2 && x.ticks.length <= 5, `${a} ${b} ${JSON.stringify(x)}`); }
});
test('the calendar grid covers whole weeks', () => {
  for (let m = '2026-01'; m < '2029-01'; m = L.addMonths(m, 1)) {
    const g = L.monthGrid(m);
    assert.ok(g.length % 7 === 0 && g.length >= 28 && g.length <= 42 && L.fromKey(g[0]).getDay() === 1 && new Set(g).size === g.length, m);
    assert.equal(g.filter((d) => d.startsWith(m)).length, new Date(+m.slice(0, 4), +m.slice(5), 0).getDate());
  }
});
test('everything with a date lands on its day in the calendar', () => {
  const data = { tasks: [{ id: 'a', due: '2026-12-30', time: '', open: true }, { id: 'b', due: '2026-12-30', time: '09:00', open: true }, { id: 'c', due: '', open: true }, { id: 'd', due: '', open: false, done: '2026-12-28' }, { id: 'e', due: '2027-02-05', open: true }],
    content: [{ id: 'f', date: '2026-12-30', stage: 'Idea' }, { id: 'g', date: '2026-12-20', stage: 'Posted', posted: '2026-12-29' }, { id: 'h', date: '', stage: 'Idea' }], subs: [{ id: 's', day: 31 }, { id: 'p', day: 10 }] };
  const p = L.planBetween(data, '2026-11-30', '2027-02-28', '2026-12-29');
  const ids = Object.fromEntries(Object.entries(p).sort().map(([d, l]) => [d, l.map((x) => x.item.id).join()]));
  assert.deepEqual(ids, { '2026-12-28': 'd', '2026-12-29': 'g', '2026-12-30': 'b,a,f', '2026-12-31': 's', '2027-01-10': 'p', '2027-01-31': 's', '2027-02-05': 'e', '2027-02-10': 'p', '2027-02-28': 's' });
});
