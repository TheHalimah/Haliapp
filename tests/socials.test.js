// Drives the content bank and the growth page in a browser. Run it like app.test.js.
import assert from 'node:assert/strict';
import { dayKey, addDays } from '../src/logic.js';
import { open } from './harness.js';

const { page, shot, tab, settings, sees, step, groq, finish, url } = await open(5057);
const menu = async (part) => { await page.click('.bar .round'); await page.click(`#menu [data-act=social][data-part=${part}]`); await page.locator('#menu').waitFor({ state: 'hidden' }); };
const closed = () => page.locator('dialog').waitFor({ state: 'detached' });
const card = (title) => page.locator('.job', { hasText: title }).first();
const pick = (name) => page.locator('dialog .chips label', { hasText: new RegExp(`^${name}$`) }).click();
const save = async () => { await page.click('dialog .wide'); await closed(); };
const add = async (title, type, date, details = '') => {
  await page.locator('[data-act=contentEdit]:not([data-id])').first().click(); await page.fill('[name=title]', title); await pick(type); await page.fill('[name=date]', date); if (details) await page.fill('[name=details]', details); await save();
};
await step('an empty content bank on Home', async () => {
  await page.goto(url); await page.fill('[name=email]', `soc${Date.now()}@example.com`); await page.fill('[name=password]', 'correct-horse'); await page.click('[value=new]'); await sees('set up DOAP');
  await sees('What do you want to create?'); await shot('s1-home-empty');
  await menu('bank'); await sees('Your content bank is empty'); await tab('today');
});
await step('add content and see what is next', async () => {
  await page.locator('.addcard[data-act=contentEdit]').click(); await shot('s2-add'); await page.fill('[name=title]', 'Moving to Lagos alone'); await page.fill('[name=details]', 'Hook: I packed one bag.'); await save();
  await card('Moving to Lagos alone').getByText('Storytelling · Today').waitFor();
  await add('Morning light and tea', 'B-roll', addDays(dayKey(), -1)); await add('Things quiet people say', 'Text overlay video', addDays(dayKey(), 2)); await add('<b>When the group chat wakes</b>', 'Meme', '');
  await sees('See all 4 in your content bank');
  assert.match(await page.locator('.job').first().innerText(), /Morning light/); await page.locator('.job.overdue', { hasText: 'Morning light' }).waitFor();
  await shot('s3-home');
});
await step('the bank: groups, types, changing and posting', async () => {
  await menu('bank'); for (const t of ['Late', 'Today', 'Coming up', 'Ideas for later']) await page.getByRole('heading', { name: t, exact: true }).waitFor();
  await shot('s4-bank');
  await page.click('.filter [data-type=Meme]'); assert.equal(await page.locator('.job').count(), 1); await page.click('.filter [data-type=""]');
  await card('Moving to Lagos').locator('.name').click(); assert.equal(await page.inputValue('[name=details]'), 'Hook: I packed one bag.'); await pick('Filming'); await save(); await card('Moving to Lagos').getByText('Filming').waitFor();
  await card('Moving to Lagos').locator('.tick').click(); await page.getByRole('heading', { name: 'Posted', exact: true }).waitFor();
  await page.locator('.tx', { hasText: 'Moving to Lagos' }).click(); await page.fill('[name=r-Views]', 'many'); await page.click('dialog .wide'); await sees('numbers only'); await page.fill('[name=r-Views]', '1.2k'); await shot('s5-results'); await save(); await sees('1,200 views');
  await card('Morning light').locator('.name').click(); await pick('Posted'); await page.fill('[name=r-Views]', '450'); await save(); await sees('450 views');
  await card('group chat').locator('.name').click(); await page.click('dialog [value=delete]'); await closed(); await card('group chat').waitFor({ state: 'detached' });
});
await step('growth', async () => {
  await page.click('main [data-part=growth]'); await sees('Add your social page'); await page.click('.addcard'); await page.fill('[name=name]', 'Quiet Kitchen'); await page.fill('[name=goal]', '5k');
  await page.fill('[name=followers]', '1,250'); await page.click('dialog .wide'); await sees('choose where the page is'); await pick('Instagram'); await page.fill('[name=handle]', '@example.page'); await save();
  await sees('3,750 to go until 5,000'); await sees('growth line starts here'); await shot('s6-growth-new');
  assert.equal(await page.getAttribute('.grow a', 'href'), 'https://www.instagram.com/example.page');
  for (const [d, f, v] of [[-35, '900', ''], [-21, '980', '5k'], [-14, '1,010', '6,200'], [-7, '1,130', '9k']]) { await page.click('.grow [data-act=stat]'); await page.fill('[name=followers]', f); await page.fill('[name=views]', v); await page.fill('[name=date]', addDays(dayKey(), d)); await save(); }
  await page.locator('.trio', { hasText: '+120' }).waitFor(); await sees('+350'); await sees('At this pace'); await sees('Storytelling');
  await page.locator('#chart').focus(); await page.keyboard.press('ArrowLeft'); assert.match(await page.locator('#tip').innerText(), /^1,130 on/);
  await page.locator('.plot').hover({ position: { x: 1, y: 40 } }); assert.match(await page.locator('#tip').innerText(), /^900 on/);
  await shot('s7-growth');
  await page.locator('.tx', { hasText: '900' }).click(); await page.click('dialog [value=delete]'); await closed(); await page.locator('.tx', { hasText: '900' }).waitFor({ state: 'detached' });
  await page.reload(); await sees('Good'); await menu('growth'); await sees('3,750 to go');
});
await step('add content by voice', async () => {
  await settings(); await page.fill('[name=key]', 'gsk_' + 'a'.repeat(40)); await page.locator('[data-form=key] button').click(); await sees('Your Groq key is saved');
  groq.answer = { items: [{ type: 'content', title: 'My first job', kind: 'talking head', when: addDays(dayKey(), 1), details: 'Shoot by the window' }] };
  await page.click('#tell'); await page.fill('[name=words]', 'x'); await page.click('dialog [value=sort]'); await sees('My first job · Talking head · Tomorrow'); await save();
  await tab('today'); await card('My first job').waitFor();
});
await step('dark mode and laptop size', async () => {
  await settings(); await page.click('[data-name=mode][data-value=dark]'); await tab('today'); await shot('s8-home-dark'); await menu('growth'); await shot('s9-growth-dark');
  await settings(); await page.click('[data-name=mode][data-value=light]'); await page.setViewportSize({ width: 1280, height: 800 }); await page.click('#menu [data-part=growth]'); await shot('s10-laptop');
});
await finish();
