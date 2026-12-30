// Drives the playful extras in a browser. Run it like app.test.js.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { open } from './harness.js';

const { page, shot, tab, settings, sees, step, finish, url } = await open(5062);
const job = (name) => page.locator('.job', { hasText: name });
const blooms = (n) => page.waitForFunction((want) => document.querySelectorAll('.bloom').length === want, n);
await step('Daisy says something and nothing moves', async () => {
  await page.goto(url);
  await page.fill('[name=email]', `daisy${Date.now()}@example.com`); await page.fill('[name=password]', 'correct-horse'); await page.click('[value=new]'); await sees('set up DOAP');
  await settings();
  writeFileSync('/tmp/starter-daisy.json', JSON.stringify({ hali: 1, settings: { name: 'Ada' }, habits: [{ name: 'Morning prayer', every: 'day', goal: 1 }, { name: 'Drink water', every: 'day', goal: 2, unit: 'glasses' }] }));
  await page.setInputFiles('#starter', '/tmp/starter-daisy.json'); await sees('Loaded');
  await tab('today'); await page.locator('.hello .bud').nth(1).waitFor({ state: 'attached' });
  await page.click('.daisy'); await page.locator('#toast.on .flower').waitFor();
  assert.equal(await page.locator('.hello').evaluate((el) => el.scrollLeft), 0);
});
await step('finishing things opens flowers and throws petals', async () => {
  for (const name of ['Call Mum', 'Buy thread']) { await page.locator('[data-act=taskEdit]').first().click(); await page.fill('[name=text]', name); await page.click('dialog .wide'); await job(name).waitFor(); }
  assert.equal(await page.locator('.bud').count(), 4);
  await job('Call Mum').locator('.tick').click(); await page.locator('.petals').first().waitFor({ state: 'attached' }); await blooms(1);
  const water = page.locator('.tile', { hasText: 'Drink water' }).locator('.tick');
  await water.click(); await sees('1 of 2 glasses'); await blooms(1);
  await water.click(); await blooms(2);
  await job('Buy thread').locator('.tick').click(); await blooms(3);
  await page.waitForFunction(() => document.querySelectorAll('.petals i').length >= 26);
  await shot('w1-garden');
  await page.waitForFunction(() => !document.querySelector('.petals'));
});
await step('taking a tick back closes the flower, without petals', async () => {
  const prayer = page.locator('.tile', { hasText: 'Morning prayer' }).locator('.tick');
  await prayer.click(); await blooms(4);
  await page.waitForFunction(() => !document.querySelector('.petals'));
  await prayer.click(); await blooms(3);
  assert.equal(await page.locator('.petals').count(), 0);
});
await step('the garden sits on the greeting, small on a phone and roomy on a computer', async () => {
  const height = () => page.locator('.hello').evaluate((el) => el.offsetHeight);
  assert.equal(await page.locator('main .garden').count(), 1);
  assert.ok(await height() < 150, 'the phone greeting is tall again');
  assert.equal(await page.getByText('3 flowers open.').isVisible(), false);
  await page.setViewportSize({ width: 660, height: 700 }); assert.ok(await height() < 150, 'the greeting is tall in a half-width window');
  await page.setViewportSize({ width: 1440, height: 900 }); await sees('3 flowers open.');
  assert.ok(await height() < 241, 'the computer greeting is too tall'); await shot('w2-wide');
  await page.setViewportSize({ width: 360, height: 780 });
});
await step('no petals when the phone asks for less movement', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.tile', { hasText: 'Morning prayer' }).locator('.tick').click(); await blooms(4);
  assert.equal(await page.locator('.petals').count(), 0);
});
await finish();
