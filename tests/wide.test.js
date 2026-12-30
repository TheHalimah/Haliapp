// Drives the computer layout in a browser: the floating panel and the dashboard. Run it like app.test.js.
import assert from 'node:assert/strict';
import { open } from './harness.js';

const { page, shot, sees, step, finish, url } = await open(5063);
const panel = (sel) => page.locator(`#menu ${sel}`);
await page.setViewportSize({ width: 1440, height: 760 });
await step('the panel waits for sign-in, then stays open', async () => {
  await page.goto(url); await sees('Create account'); assert.equal(await page.locator('#menu').isVisible(), false);
  await page.fill('[name=email]', `wide${Date.now()}@example.com`); await page.fill('[name=password]', 'correct-horse'); await page.click('[value=new]'); await sees('set up DOAP');
  await panel('.say').waitFor(); assert.equal(await page.locator('nav.tabs').isVisible(), false);
  assert.ok(await page.locator('#menu').evaluate((el) => el.scrollHeight <= el.clientHeight), 'the menus do not fit in the panel');
  await shot('p1-home');
});
await step('every menu opens its page and is marked', async () => {
  for (const [sel, title] of [['[data-act=calendar]', 'Calendar'], ['[data-part=tasks]', 'Tasks'], ['[data-part=habits]', 'Habits'], ['[data-part=notes]', 'Notes'], ['[data-part=bank]', 'Socials'], ['[data-part=growth]', 'Socials'], ['[data-go=money]', 'Money'], ['[data-act=recapNow]', 'Weekly recap']]) {
    await panel(sel).click(); await page.locator('main h1', { hasText: title }).waitFor();
    assert.equal(await page.locator('#menu [aria-current]').count(), 1); assert.equal(await panel(sel).getAttribute('aria-current'), 'page');
    await shot(`p2-${title}`);
  }
  await panel('[data-go=mind]').click(); await page.locator('#journal').waitFor(); await panel('[data-go=me]').click(); await sees('How DOAP looks');
  for (const [sel, title] of [['[data-tell]', 'Tell DOAP'], ['[data-act=goCheckin]', 'How are you, really?'], ['[data-act=hardDay]', 'glad you']]) { await panel(sel).click(); await page.locator('dialog h2', { hasText: title }).waitFor(); await page.click('dialog [data-close]'); }
});
await step('folders and the week open their pages', async () => {
  await panel('[data-go=today]').click(); assert.equal(await page.locator('.folders .folder').count(), 4);
  await page.locator('.folders .folder', { hasText: 'Content bank' }).click(); await page.locator('main h1', { hasText: 'Socials' }).waitFor();
  await panel('[data-go=today]').click(); await page.locator('.days button').first().click(); await page.locator('[data-mode=day][aria-pressed=true]').waitFor();
});
await step('a phone keeps the bottom bar and the closed menu', async () => {
  await page.setViewportSize({ width: 360, height: 780 }); await page.click('nav.tabs [data-go=today]');
  assert.equal(await page.locator('#menu').isVisible(), false); assert.equal(await page.locator('.folders').isVisible(), false);
  await page.click('.bar .round'); await panel('[data-act=calendar]').waitFor(); assert.equal(await panel('.pc').first().isVisible(), false);
});
await finish();
