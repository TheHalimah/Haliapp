// Drives habits, tasks, notes and reminders in a browser. Run it like app.test.js.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as ece from 'http_ece';
import { writeFileSync } from 'node:fs';
import { dayKey, addDays } from '../src/logic.js';
import { open, helperBox } from './harness.js';

const { page, shot, tab, settings, sees, step, groq, finish, url, write, words } = await open(5056);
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
const menu = async (what) => { await page.click('.bar .round'); await page.click(`#menu ${what}`); await page.locator('#menu').waitFor({ state: 'hidden' }); };
const part = (name) => menu(`[data-part=${name}]`);
await step('habits from the starter file', async () => {
  await page.goto(url);
  await page.fill('[name=email]', `plan${Date.now()}@example.com`); await page.fill('[name=password]', 'correct-horse'); await page.click('[value=new]'); await sees('set up DOAP');
  await settings();
  writeFileSync('/tmp/starter2.json', JSON.stringify({ hali: 1, settings: { name: 'Ada' }, habits: [{ name: 'Morning prayer', every: 'day', goal: 1, pause: true, remind: true, ask: 'Did you pray this morning?' }, { name: 'Drink water', every: 'day', goal: 8, unit: 'glasses', remind: true }, { name: 'Read', every: 'week', goal: 1, remind: true }, { name: 'Morning walk', every: 'week', goal: 4, min: 6000, unit: 'steps', remind: true }] }));
  await page.setInputFiles('#starter', '/tmp/starter2.json'); await sees('Loaded');
  await tab('today'); await row('Morning prayer').waitFor(); await sees('0 of 8 glasses');
});
await step('tick, count, steps and reasons', async () => {
  await row('Drink water').locator('.tick').click(); await row('Drink water').locator('.tick').click(); await sees('2 of 8 glasses');
  await row('Morning walk').locator('.tick').click(); await page.fill('[name=v]', '4,000'); await page.click('dialog .wide'); await sees('2,000 more and it counts'); await sees('0 of 4 this week');
  await row('Morning walk').locator('.tick').click(); await page.fill('[name=v]', '7200'); await page.click('dialog .wide'); await sees('1 of 4 this week');
  await row('Morning prayer').locator('.tick').click(); await page.locator('.ticked', { hasText: 'Morning prayer' }).waitFor();
  await row('Morning prayer').locator('.tick').click(); await sees('Not ticked yet');
  await row('Morning prayer').getByText('Not today').click(); await page.click('dialog .wide'); await sees('Please choose a reason');
  await page.locator('dialog .chips label', { hasText: 'Period' }).click(); await sees('Pause for how many days?'); await shot('p1-reason');
  await page.click('dialog .wide'); await row('Morning prayer').getByText('Paused').waitFor(); await shot('p2-today');
  await row('Morning prayer').getByText('Resume').click(); await sees('Not ticked yet');
});
await step('habit page, past days and editing', async () => {
  await page.click('main [data-act=part][data-part=habits]'); await sees('How it');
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
  await tab('today'); await page.locator('.job.overdue', { hasText: 'Send invoice' }).getByText('Late').waitFor(); await page.locator('.job', { hasText: 'Design moodboard' }).waitFor(); assert.equal(await page.locator('.job', { hasText: 'Pay for studio' }).count(), 0);
  await row('Send invoice').locator('.tick').click(); await page.locator('.job.overdue', { hasText: 'Send invoice' }).waitFor({ state: 'detached' });
  await part('tasks'); await row('Send invoice').locator('.tick').click(); await page.getByRole('heading', { name: 'Late' }).waitFor();
});
await step('notes and lists', async () => {
  await part('notes'); await page.click('[data-kind=list]'); await page.fill('#noteTitle', 'Market list');
  for (const i of ['Rice', 'Tomatoes', '<b>Yam</b>']) { await page.fill('.addline input', i); await page.keyboard.press('Enter'); await page.locator('.page .habit', { hasText: i }).waitFor(); }
  assert.equal(await page.inputValue('#noteTitle'), 'Market list');
  await row('Rice').locator('.tick').first().click(); await page.locator('.ticked', { hasText: 'Rice' }).waitFor(); await shot('p5-list');
  await page.click('[data-act=itemsClear]'); await page.getByText('Rice').waitFor({ state: 'detached' });
  await page.click('.page [data-act=part]'); await sees('2 left of 2');
  await page.click('[data-kind=note]'); await page.fill('#noteTitle', 'Offer idea'); await write('#noteBody', 'Brand audit in a week.'); await tab('today'); await page.waitForTimeout(400); await page.reload(); await sees('Good'); await part('notes'); await sees('Brand audit in a week');
  await page.locator('.tx', { hasText: 'Offer idea' }).click(); assert.equal(await words('#noteBody'), 'Brand audit in a week.');
  await page.click('[data-act=noteDelete]'); await page.click('dialog .wide'); await page.getByText('Offer idea').waitFor({ state: 'detached' });
});
await step('formatting and pictures in a note', async () => {
  const tool = (n) => page.click(`.tools [data-tool="${n}"]`);
  const html = () => page.locator('#noteBody .ProseMirror').evaluate((e) => e.innerHTML);
  const has = (part) => page.waitForFunction((p) => document.querySelector('#noteBody .ProseMirror').innerHTML.includes(p), part);
  const chooseLine = async () => { await page.keyboard.press('Home'); await page.keyboard.press('Shift+End'); };
  await page.click('[data-kind=note]'); await page.fill('#noteTitle', 'Shoot plan'); await page.click('#noteBody .ProseMirror');
  await page.keyboard.type('Launch week'); await tool('style'); await tool('h1'); await has('<h1>Launch week</h1>');
  await page.keyboard.press('Enter'); await page.keyboard.type('big idea'); await chooseLine();
  for (const t of ['bold', 'italic', 'underline', 'strike']) await tool(t);
  await has('<s>'); await has('<strong>'); await has('<em>'); await has('<u>');
  await tool('case'); await tool('case-upper'); await has('BIG IDEA'); await tool('case-first'); await has('Big idea'); await tool('case-lower'); await has('big idea');
  await tool('ink'); await tool('ink-rose'); await has('data-ink="rose"');
  await tool('undo'); await page.waitForFunction(() => !document.querySelector('#noteBody [data-ink]')); await tool('redo'); await has('data-ink="rose"');
  await page.keyboard.press('End'); await page.keyboard.press('Enter'); for (const t of ['bold', 'italic', 'underline', 'strike']) await tool(t);
  await tool('ink'); await tool('ink-');
  await tool('bulletList'); await page.keyboard.type('Props'); await page.keyboard.press('Enter'); await page.keyboard.type('Lights'); await has('<li><p>Lights</p></li>');
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await tool('orderedList'); await page.keyboard.type('Film'); await has('<ol>');
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await tool('blockquote'); await page.keyboard.type('Keep it soft'); await has('<blockquote>');
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  await page.setInputFiles('.tools input', 'public/doap-512.png'); await page.locator('#noteBody figure img').waitFor();
  await page.keyboard.type('After the picture'); await page.locator('#noteSaved', { hasText: 'Saved' }).waitFor(); await shot('p9-writing');
  const before = await html();
  await page.click('.page [data-act=part]'); await sees('Launch week'); await page.reload(); await sees('Good'); await part('notes'); await page.locator('.tx', { hasText: 'Shoot plan' }).click(); await page.locator('#noteBody figure img').waitFor();
  assert.ok(before.includes('After the picture')); for (const p of ['<h1>', '<ul>', '<ol', '<blockquote>', 'data-ink="rose"', 'After the picture']) assert.ok((await html()).includes(p), `${p} was not kept`);
  // Pasted pages can't bring in code or outside pictures.
  await page.click('#noteBody .ProseMirror'); await page.keyboard.press('Control+End');
  await page.evaluate(() => { const d = new DataTransfer(); d.setData('text/html', '<h2 onclick="x()" style="color:red">Pasted</h2><img src="https://example.com/x.png" onerror="alert(1)"><script>alert(1)<\/script>'); d.setData('text/plain', 'Pasted'); document.querySelector('#noteBody .ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); });
  await sees('Pasted'); assert.doesNotMatch(await html(), /onerror|onclick|example\.com|script|color:/);
  await page.click('#noteBody figure button'); await page.locator('#noteBody figure').waitFor({ state: 'detached' });
  await page.click('[data-act=noteDelete]'); await page.click('dialog .wide'); await page.getByText('Shoot plan').waitFor({ state: 'detached' });
});
await step('leaving a recording is stopped', async () => {
  await settings(); await page.fill('[name=key]', 'gsk_' + 'a'.repeat(40)); await page.locator('[data-form=key] button').click(); await sees('Voice is on');
  await part('notes'); await page.click('[data-kind=note]'); await page.fill('#noteTitle', 'Shoot ideas'); groq.words = 'Yellow flowers by the window.';
  await page.click('#noteMic'); await sees('Tap to stop'); await tab('money'); await sees('Stop the recording first');
  await page.waitForTimeout(1200); await page.click('#noteMic'); await page.waitForFunction(() => document.querySelector('#noteBody').innerText.includes('Yellow flowers'));
  await page.click('.page [data-act=part]'); await sees('Shoot ideas'); assert.equal(await page.getByText('Meeting').count(), 0);
});
await step('voice adds to the right places', async () => {
  groq.answer = { items: [{ type: 'task', text: 'Call Mum', due: dayKey(), time: '16:00' }, { type: 'habit', habit: 'Drink water', done: true, count: 3 }, { type: 'list', title: 'market list', items: ['Onions'] }, { type: 'habit', habit: 'Morning prayer', done: true }] };
  await page.click('#tell'); await page.fill('[name=words]', 'something'); await page.click('dialog [value=sort]'); await sees('Here is what I understood'); await shot('p7-voice'); await page.click('dialog .wide');
  await tab('today'); await sees('5 of 8 glasses'); await sees('Call Mum');
  await part('notes'); await sees('3 left of 3');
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
  await part('habits'); await page.click('[data-by="-1"]'); await page.click('[data-by="-1"]');
  await page.waitForFunction(() => document.querySelector('[data-act=habitDay]') && !location.hash);
  await page.locator('.ticked', { hasText: 'Morning prayer' }).waitFor();
  await settings(); await page.click('[data-act=pushOff]'); await sees('Off for this device');
  at('10:02', next); run('check();'); assert.deepEqual(got(), []);
});
await step('a missed day is asked about the next morning', async () => {
  await page.clock.setFixedTime(Date.parse(`${addDays(dayKey(), 2)}T07:00:00+01:00`)); await page.reload();
  await sees('Morning prayer, yesterday?'); await page.click('.ask [data-act=habitSkip]'); await page.locator('dialog .chips label', { hasText: 'Overslept' }).click(); await page.click('dialog .wide');
  await page.locator('.ask').waitFor({ state: 'detached' });
});
await finish();
