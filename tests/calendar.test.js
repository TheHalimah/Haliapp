// Drives the calendar in a browser. Run it like app.test.js.
import assert from 'node:assert/strict';
import { dayKey, addDays, addMonths, fromKey, weekRange } from '../src/logic.js';
import { open } from './harness.js';

const { page, shot, tab, settings, sees, step, finish, url } = await open(5059);
const today = dayKey();
const closed = () => page.locator('dialog').waitFor({ state: 'detached' });
const menu = async () => { await page.click('.bar .round'); await page.click('#menu [data-act=calendar]'); await page.locator('#menu').waitFor({ state: 'hidden' }); };
const mode = (m) => page.click(`[data-mode=${m}][data-act=calMode]`);
const cell = (d) => page.locator(`.month [data-day="${d}"]`);
const plan = (t) => page.locator('.plan', { hasText: t }).first();
const show = async (d) => { while (!(await cell(d).count())) await page.click('[data-act=calStep][data-by="1"]'); await cell(d).click(); };
const monthOf = (d) => fromKey(d).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const swipe = (x, y = 0, on = '.cal .step b') => page.evaluate(([dx, dy, sel]) => { const el = document.querySelector(sel); const r = el.getBoundingClientRect(); const at = (type, a, b) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', clientX: r.x + a, clientY: r.y + b })); at('pointerdown', 0, 0); at('pointerup', dx, dy); el.click(); }, [x, y, on]);
await step('an empty calendar', async () => {
  await page.goto(url); await page.fill('[name=email]', `cal${Date.now()}@example.com`); await page.fill('[name=password]', 'correct-horse'); await page.click('[value=new]'); await sees('set up DOAP');
  await menu(); await sees('Nothing planned. A free day!'); await sees(monthOf(today)); assert.equal(await cell(today).getAttribute('aria-pressed'), 'true'); await shot('c1-empty');
});
const task = async (text, day, time) => { await show(day); await page.click('.cal [data-act=taskEdit]:not([data-id])'); assert.equal(await page.inputValue('[name=due]'), day); await page.fill('[name=text]', text); if (time) await page.fill('[name=time]', time); await page.click('dialog .wide'); await closed(); await plan(text).waitFor(); };
await step('add from a day', async () => {
  await task('Send mood board', today, '23:59'); await task('<b>Buy candles</b>', today); await task('Dentist', addDays(today, 2), '10:30');
  await menu(); await page.click('.cal [data-act=contentEdit]:not([data-id])'); assert.equal(await page.inputValue('dialog [name=date]'), today); await page.fill('[name=title]', 'Morning light and tea'); await page.click('dialog .wide'); await closed(); await plan('Morning light').waitFor();
  assert.match(await cell(today).getAttribute('aria-label'), /2 tasks, 1 content/);
  await tab('money'); await page.click('[data-act=sub]'); await page.fill('[name=name]', 'Example Music'); await page.fill('[name=amount]', '1,500'); await page.fill('[name=day]', String(fromKey(addDays(today, 1)).getDate())); await page.click('dialog .wide'); await closed();
  await menu(); await show(addDays(today, 1)); await plan('Example Music').getByText('₦1,500').waitFor();
  await menu(); await shot('c2-month');
});
await step('tick, move and post from the calendar', async () => {
  await plan('Buy candles').locator('.tick').click(); await page.locator('.plan.done', { hasText: 'Buy candles' }).waitFor();
  await plan('Morning light').locator('.tick').click(); await page.locator('.plan.done', { hasText: 'Morning light' }).waitFor();
  await plan('Send mood board').locator('.name').click(); await page.fill('[name=due]', addDays(today, -1)); await page.click('dialog .wide'); await closed(); await page.locator('.plan', { hasText: 'Send mood board' }).waitFor({ state: 'detached' });
  await mode('day'); await page.click('[data-act=calStep][data-by="-1"]'); await plan('Send mood board').getByText('Late').waitFor();
});
await step('week and day', async () => {
  await page.getByRole('button', { name: 'Today', exact: true }).click(); await mode('week'); assert.equal(await page.locator('.agenda > li').count(), 7); await page.locator('.agenda .now').getByText('Buy candles').waitFor(); await shot('c3-week');
  const free = addDays(weekRange().from, 7); await page.click('[data-act=calStep][data-by="1"]'); await page.click(`.agenda .round[data-day="${free}"]`); assert.equal(await page.inputValue('[name=due]'), free); await page.keyboard.press('Escape'); await closed();
  await page.click(`.date[data-day="${free}"]`); assert.equal(await page.getAttribute('[data-mode=day]', 'aria-pressed'), 'true');
  await page.getByRole('button', { name: 'Today', exact: true }).click(); await shot('c4-day');
});
await step('arrows and swipes', async () => {
  await mode('month'); const next = monthOf(addMonths(today.slice(0, 7), 1));
  await page.click('[data-act=calStep][data-by="1"]'); await sees(next); await page.click('[data-act=calStep][data-by="-1"]'); await sees(monthOf(today));
  const head = () => page.locator('.cal .step b').innerText();
  await swipe(-120, 10); assert.equal(await head(), next); await swipe(120, 10); assert.equal(await head(), monthOf(today)); await swipe(-80, 200); assert.equal(await head(), monthOf(today)); await swipe(-20, 0); assert.equal(await head(), monthOf(today));
  await swipe(-120, 0, '.month [data-act=calDay]'); assert.equal(await head(), next); // no tap on the day under the finger
  await page.waitForTimeout(80); await page.getByRole('button', { name: 'Today', exact: true }).click(); assert.equal(await head(), monthOf(today));
});
await step('dark and laptop', async () => {
  await settings(); await page.click('[data-name=mode][data-value=dark]'); await menu(); await shot('c5-dark'); await settings(); await page.click('[data-name=mode][data-value=light]');
  await page.setViewportSize({ width: 1280, height: 900 }); await page.click('#menu [data-act=calendar]'); await shot('c6-laptop');
});
await finish();
