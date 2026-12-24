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
