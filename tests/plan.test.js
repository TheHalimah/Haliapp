// Drives habits, tasks, notes, meetings and reminders in a browser. Run it like app.test.js.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as ece from 'http_ece';
import { writeFileSync } from 'node:fs';
import { dayKey, addDays } from '../src/logic.js';
import { open, helperBox } from './harness.js';

const { page, shot, tab, settings, sees, step, groq, finish, url } = await open(5056);
const phone = crypto.createECDH('prime256v1');
phone.generateKeys();
const auth = crypto.randomBytes(16).toString('base64url');
// A pretend phone that can receive reminders.
await page.addInitScript(({ p256dh, auth: secret }) => {
  if (!navigator.serviceWorker) return;
  let sub = null;
  const reg = { showNotification: (title) => { window.shown = title; }, pushManager: { getSubscription: async () => sub, subscribe: async (o) => { sub = { options: o, unsubscribe: async () => { sub = null; }, toJSON: () => ({ endpoint: 'https://push.example/phone', keys: { p256dh, auth: secret } }) }; return sub; } } };
  Object.defineProperty(navigator.serviceWorker, 'ready', { get: async () => reg });
  Notification.requestPermission = async () => 'granted';
  Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
}, { p256dh: phone.getPublicKey('base64url'), auth });

const row = (name) => page.locator('.habit', { hasText: name }).first();
const part = (name) => page.locator(`.parts [data-part=${name}]`).click();
await step('habits from the starter file', async () => {
  await page.goto(url);
  await page.fill('[name=email]', `plan${Date.now()}@example.com`); await page.fill('[name=password]', 'correct-horse'); await page.click('[value=new]'); await sees('set up Hali');
  await settings();
  writeFileSync('/tmp/starter2.json', JSON.stringify({ hali: 1, settings: { name: 'Ada' }, habits: [{ name: 'Morning prayer', every: 'day', goal: 1, pause: true, remind: true, ask: 'Did you pray this morning?' }, { name: 'Drink water', every: 'day', goal: 8, unit: 'glasses', remind: true }, { name: 'Read', every: 'week', goal: 1, remind: true }, { name: 'Morning walk', every: 'week', goal: 4, min: 6000, unit: 'steps', remind: true }] }));
  await page.setInputFiles('#starter', '/tmp/starter2.json'); await sees('Loaded');
  await tab('today'); await row('Morning prayer').waitFor(); await sees('0 of 8 glasses');
});
await step('tick, count, steps and reasons', async () => {
  await row('Drink water').locator('.tick').click(); await row('Drink water').locator('.tick').click(); await sees('2 of 8 glasses');
  await row('Morning walk').locator('.tick').click(); await page.fill('[name=v]', '4,000'); await page.click('dialog .wide'); await sees('2,000 more and it counts'); await sees('0 of 4 this week');
  await row('Morning walk').locator('.tick').click(); await page.fill('[name=v]', '7200'); await page.click('dialog .wide'); await sees('1 of 4 this week');
  await row('Morning prayer').locator('.tick').last().click(); await page.locator('.ticked', { hasText: 'Morning prayer' }).waitFor();
  await row('Morning prayer').locator('.tick').click(); await sees('Not ticked yet');
  await row('Morning prayer').locator('.tick.no').click(); await page.click('dialog .wide'); await sees('Please choose a reason');
  await page.locator('dialog .chips label', { hasText: 'Period' }).click(); await sees('Pause for how many days?'); await shot('p1-reason');
  await page.click('dialog .wide'); await row('Morning prayer').getByText('Paused').waitFor(); await shot('p2-today');
  await row('Morning prayer').getByText('Resume').click(); await sees('Not ticked yet');
});
await step('habit page, past days and editing', async () => {
  await page.click('[data-act=part][data-part=habits]'); await sees('How it');
  await page.click('[data-act=habitEdit]:not([data-id])'); await page.fill('[name=name]', 'Message five people'); await page.locator('dialog .chips label', { hasText: 'Each week' }).click(); await page.click('dialog .wide'); await row('Message five people').waitFor();
  await page.locator('[data-act=habitEdit][data-id]').first().click(); await page.fill('[name=ask]', 'Have you prayed?'); await page.click('dialog .wide'); await sees('Saved');
  await shot('p3-habits');
});
await step('tasks', async () => {
  await part('tasks'); await sees('Nothing waiting');
  const add = async (text, due, time) => { await page.click('[data-act=taskEdit]:not([data-id])'); await page.fill('[name=text]', text); await page.fill('[name=due]', due); if (time) await page.fill('[name=time]', time); await page.click('dialog .wide'); await page.locator('dialog').waitFor({ state: 'detached' }); };
  await add('Send invoice', addDays(dayKey(), -1)); await add('Design moodboard', dayKey(), '15:00'); await add('Pay for studio', addDays(dayKey(), 3)); await add('Clean wardrobe', '');
  for (const t of ['Late', 'Today', 'Coming up', 'No rush']) await page.getByRole('heading', { name: t }).waitFor();
  await shot('p4-tasks');
  await row('Pay for studio').locator('.tick').click(); await page.getByRole('heading', { name: 'Done this week' }).waitFor();
  await row('Clean wardrobe').locator('.name').click(); await page.click('dialog [value=delete]'); await page.getByText('Clean wardrobe').waitFor({ state: 'detached' });
  await tab('today'); await sees('To do today'); await sees('Send invoice');
});
await step('notes and lists', async () => {
  await tab('plan'); await part('notes'); await page.click('[data-kind=list]'); await page.fill('#noteTitle', 'Market list');
  for (const i of ['Rice', 'Tomatoes', '<b>Yam</b>']) { await page.fill('.addline input', i); await page.keyboard.press('Enter'); await page.locator('.page .habit', { hasText: i }).waitFor(); }
  assert.equal(await page.inputValue('#noteTitle'), 'Market list');
  await row('Rice').locator('.tick').first().click(); await page.locator('.ticked', { hasText: 'Rice' }).waitFor(); await shot('p5-list');
  await page.click('[data-act=itemsClear]'); await page.getByText('Rice').waitFor({ state: 'detached' });
  await page.click('.page [data-act=part]'); await sees('2 left of 2');
  await page.click('[data-kind=note]'); await page.fill('#noteTitle', 'Offer idea'); await page.fill('#noteBody', 'Brand audit in a week.'); await tab('today'); await tab('plan'); await page.reload(); await sees('Good'); await tab('plan'); await part('notes'); await sees('Brand audit in a week');
  await page.locator('.tx', { hasText: 'Offer idea' }).click(); assert.equal(await page.inputValue('#noteBody'), 'Brand audit in a week.');
  await page.click('[data-act=noteDelete]'); await page.click('dialog .wide'); await page.getByText('Offer idea').waitFor({ state: 'detached' });
});
await step('meeting to summary to tasks', async () => {
  await settings(); await page.fill('[name=key]', 'gsk_' + 'a'.repeat(40)); await page.locator('[data-form=key] button').click(); await sees('Voice is on');
  await tab('plan'); await part('meetings'); await page.click('[data-kind=meeting]'); await page.fill('#noteTitle', 'Blue Sky launch');
  groq.words = 'We agreed on the yellow logo. Ada will send the deck on Monday.';
  await page.click('#noteMic'); await sees('Tap to stop');
  await tab('money'); await sees('Stop the recording first');
  await page.waitForTimeout(1200); await page.click('#noteMic'); await page.waitForFunction(() => document.querySelector('#noteBody').value.includes('yellow logo'));
  groq.answer = { summary: 'The yellow logo was chosen.', points: ['Yellow logo agreed'], actions: [{ text: 'Send the deck', due: addDays(dayKey(), 4) }, { text: 'Book the studio', due: null }] };
  await page.click('#summarise'); await sees('The yellow logo was chosen'); await shot('p6-meeting');
  await page.locator('.item', { hasText: 'Book the studio' }).click(); await page.click('[data-form=actions] .btn'); await sees('in your tasks');
  await page.click('.page [data-act=part]'); await sees('Blue Sky launch'); await part('tasks'); await sees('Send the deck'); await sees('Blue Sky launch');
  assert.equal(await page.getByText('Book the studio').count(), 0);
});
await step('voice adds to the right places', async () => {
  groq.answer = { items: [{ type: 'task', text: 'Call Mum', due: dayKey(), time: '16:00' }, { type: 'habit', habit: 'Drink water', done: true, count: 3 }, { type: 'list', title: 'market list', items: ['Onions'] }, { type: 'habit', habit: 'Morning prayer', done: true }] };
  await page.click('#tell'); await page.fill('[name=words]', 'something'); await page.click('dialog [value=sort]'); await sees('Here is what I understood'); await shot('p7-voice'); await page.click('dialog .wide');
  await tab('today'); await sees('5 of 8 glasses'); await sees('Call Mum');
  await tab('plan'); await part('notes'); await sees('3 left of 3');
});
await step('reminders reach the phone', async () => {
  await settings(); await page.click('[data-act=pushOn]'); await sees('On for this device'); await sees('06:00, 10:00, 14:00, 18:00, 22:00'); await sees('One more step');
  assert.match(await page.evaluate(() => window.shown), /remind you/);
  await shot('p8-reminders');
  await page.click('[data-act=copyHelper]'); await sees('Copied');
  const clock = { now: null };
  const at = (time, day = dayKey()) => { clock.now = Date.parse(`${day}T${time}:00+01:00`); };
  const { run, pushes, props } = helperBox(await page.evaluate(() => navigator.clipboard.readText()), [], clock);
  const got = () => pushes.splice(0).map((p) => JSON.parse(ece.decrypt(p.body, { version: 'aes128gcm', privateKey: phone, authSecret: auth }).toString()));
  at('10:03'); run('start();');
  const [first] = got();
  assert.match(first.title + first.body, /Send invoice|more\./); // weekly habits come first at the end of a week
  at('10:08'); run('check();'); assert.deepEqual(got(), []);
  at('15:01'); run('check();'); assert.deepEqual(got().map((m) => m.title).filter((t) => t === 'Design moodboard').length, 1);
  at('15:06'); run('check();'); assert.deepEqual(got(), []);
  at('23:10'); run('check();'); assert.deepEqual(got(), []);
  const next = addDays(dayKey(), 1);
  at('06:02', next); run('check();');
  const [morning] = got();
  assert.equal(morning.title, 'Have you prayed?'); assert.ok(morning.habit);
  assert.equal(props.slot, `${next} 360`);
  await settings(); assert.equal(await page.getByText('One more step').count(), 0);
  // Tapping "Done" or "Not today" on a reminder.
  await page.evaluate(({ id, day }) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { link: `#skip=${id}=${day}` } })), { id: morning.habit, day: addDays(dayKey(), -1) });
  await sees('What got in the way?'); await page.locator('dialog .chips label', { hasText: 'Forgot' }).click(); await page.click('dialog .wide');
  await page.goto('about:blank'); await page.goto(`${url}#done=${morning.habit}=${addDays(dayKey(), -2)}`); await sees('Good');
  await tab('plan'); await part('habits'); await page.click('[data-by="-1"]'); await page.click('[data-by="-1"]');
  await page.waitForFunction(() => document.querySelector('[data-act=habitDay]') && !location.hash);
  await page.locator('.ticked', { hasText: 'Morning prayer' }).waitFor();
  await settings(); await page.click('[data-act=pushOff]'); await sees('Off for this device');
  at('10:02', next); run('check();'); assert.deepEqual(got(), []);
});
await step('a missed day is asked about the next morning', async () => {
  await page.clock.setFixedTime(Date.parse(`${addDays(dayKey(), 2)}T07:00:00+01:00`)); await page.reload();
  await sees('Morning prayer, yesterday?'); await page.click('.butter [data-act=habitSkip]'); await page.locator('dialog .chips label', { hasText: 'Overslept' }).click(); await page.click('dialog .wide');
  await page.locator('.butter').waitFor({ state: 'detached' });
});
await finish();
