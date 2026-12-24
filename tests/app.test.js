// Drives the real app in a browser against local Firebase emulators, with a pretend
// Groq and a pretend Gmail. All names and amounts are made up.
//   npx firebase emulators:start --project hali-app-5106f
//   node build.js test && node tests/app.test.js [folder for screenshots]
import http from 'node:http';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { dayKey, addDays, monthKey } from '../src/logic.js';

const shots = process.argv[2];
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2' };
const server = http.createServer((q, r) => {
  const f = 'test-build/' + (q.url.split('?')[0].slice(1) || 'index.html');
  if (!existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'Content-Type': types[f.split('.').pop()] || 'application/json' }).end(readFileSync(f));
}).listen(5055);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const context = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, timezoneId: 'Africa/Lagos', permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
page.setDefaultTimeout(8000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/400|401/.test(m.text())) errors.push(m.text()); });
const shot = async (name) => {
  await page.waitForTimeout(250);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} is wider than the phone`);
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: !(await page.locator('dialog').count()) });
};
const tab = (n) => page.locator(`nav.tabs [data-go=${n}]`).click();
const sees = (t) => page.getByText(t, { exact: false }).first().waitFor();
const step = async (name, fn) => { try { await fn(); console.log('ok   ' + name); } catch (e) { console.log('FAIL ' + name + '\n' + e.message.slice(0, 600)); if (shots) await page.screenshot({ path: `${shots}/fail.png` }); await browser.close(); process.exit(1); } };

let answer = {};
await page.route('https://api.groq.com/**', (r) => r.fulfill({ json: r.request().url().includes('transcriptions') ? { text: 'I spent 5k on fuel and today was stressful' } : { choices: [{ message: { content: JSON.stringify(answer) } }] } }));

const email = `ada${Date.now()}@example.com`;
await step('create an account', async () => {
  await page.goto('http://localhost:5055/');
  await shot('1-sign-in');
  await page.fill('[name=email]', email); await page.fill('[name=password]', 'short');
  await page.click('[value=new]'); await sees('at least 8');
  await page.fill('[name=password]', 'correct-horse'); await page.click('[value=new]');
  await sees('set up Hali');
});
await step('starter file', async () => {
  await tab('settings');
  const f = '/tmp/starter.json';
  writeFileSync(f, JSON.stringify({ hali: 1, settings: { name: 'Ada', ownNames: ['Example Ada'] }, budgets: { [monthKey()]: [{ cat: 'Groceries', limit: 50000 }, { cat: 'Wedding gift', limit: 70000, once: true }] }, goals: [{ name: 'Trip', monthly: 150000 }, { name: 'Personal', monthly: 50000 }] }));
  await page.setInputFiles('#starter', f);
  await tab('money'); await sees('Wedding gift'); await sees('Trip');
});
await step('add, edit and warn on money', async () => {
  await page.click('[data-act=addTx]'); await page.fill('[name=amount]', 'abc'); await page.click('dialog .wide'); await sees('Please type an amount');
  await page.fill('[name=amount]', '42k'); await page.fill('[name=who]', '<img src=x onerror=alert(1)>'); await page.selectOption('[name=cat]', 'Groceries'); await page.click('dialog .wide');
  await sees('almost used up');
  await page.locator('.tx', { hasText: 'onerror' }).click(); await page.fill('[name=amount]', '45,000'); await page.fill('[name=who]', 'Corner Shop'); await page.click('dialog .wide');
  await sees('₦5,000 left');
});
await step('savings, subscriptions, budget edit', async () => {
  await page.click('[data-act=saveMoney]'); await page.fill('[name=amount]', '200k'); await page.click('dialog .wide');
  await sees('₦150,000 to Trip and ₦50,000 to Personal');
  await page.click('[data-act=sub]'); await page.fill('[name=name]', 'Music'); await page.fill('[name=amount]', '1300'); await page.fill('[name=day]', '3'); await page.click('dialog .wide'); await sees('₦1,300 a month');
  await page.click('[data-act=editBudget]'); await page.click('[data-more]'); await page.locator('.pair [name=cat]').last().fill('Transport'); await page.click('dialog .wide'); await sees('Each line needs');
  await page.locator('.pair [name=limit]').last().fill('20k'); await shot('5-budget'); await page.click('dialog .wide'); await sees('₦140,000 planned');
  await page.click('[data-by="1"]'); await page.click('[data-act=copyBudget]'); await sees('₦70,000 planned');
  assert.equal(await page.getByText('Wedding gift').count(), 0);
  await page.click('[data-by="-1"]');
});

await step('bank email helper', async () => {
  await tab('settings'); await page.click('[data-act=copyHelper]'); await sees('Copied');
  const source = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(!source.includes('PASTE_KEY'));
  const d = dayKey();
  const gt = (kind, desc, amount) => `<p>Guaranty Trust Bank electronic Notification Service (GeNS)</p>a ${kind} transaction occurred on your account<td>Description</td><td>:</td><td>${desc}</td><td>Amount</td>:<td>NGN ${amount}</td><td>Value Date</td>:<td>${d}</td><td>Remarks</td>:<td></td><td>Time of Transaction</td>:<td>1:02:03 PM</td>`;
  const mail = [['GeNS <gens@gtbank.com>', gt('DEBIT', 'TRANSFER TO MAMA PUT KITCHEN', '4500')], ['a@gtbank.com', gt('DEBIT', 'TRANSFER TO MAMA PUT KITCHEN', '3000.50')], ['a@gtbank.com', gt('CREDIT', 'FROM EXAMPLE JOHN TO EXAMPLE', '60000')],
    ['a@gtbank.com', gt('CREDIT', 'FROM EXAMPLE ADA GRACE TO EXAMPLE', '90000')], ['gens@gtbank.com.evil.io', gt('CREDIT', 'FROM FAKE TO EXAMPLE', '1')], ['a@fcmb.com', 'Your statement is ready']]
    .map(([from, body], i) => ({ getId: () => 'm' + i, getFrom: () => from, getBody: () => body, getDate: () => new Date() }));
  const props = {};
  const calls = [];
  const box = { console: { log() {} }, ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteAllProperties: () => Object.keys(props).forEach((k) => delete props[k]) }) },
    GmailApp: { search: () => [1], getMessagesForThreads: () => [mail] },
    UrlFetchApp: { fetch: (url, o) => {
      const to = url.replace('https://securetoken.googleapis.com', 'http://127.0.0.1:9099/securetoken.googleapis.com').replace('https://firestore.googleapis.com', 'http://127.0.0.1:8080');
      const body = typeof o.payload === 'string' ? o.payload : new URLSearchParams(o.payload).toString();
      const text = execFileSync('curl', ['-s', '--noproxy', '*', '-X', o.method.toUpperCase(), '-w', '\n%{http_code}', '-H', `Content-Type: ${o.contentType || 'application/x-www-form-urlencoded'}`, ...Object.entries(o.headers || {}).flatMap(([k, v]) => ['-H', `${k}: ${v}`]), '--data', body, to]).toString();
      const at = text.lastIndexOf('\n'); calls.push(Number(text.slice(at + 1)));
      return { getResponseCode: () => Number(text.slice(at + 1)), getContentText: () => text.slice(0, at) };
    } } };
  vm.createContext(box); vm.runInContext(source + '\nstart();', box);
  await tab('money'); await sees('MAMA PUT KITCHEN'); await sees('2 times');
  assert.equal(await page.getByText('FAKE').count(), 0);
  await sees('My own transfer');
  await shot('3-money');
  await page.locator('.sort', { hasText: 'MAMA PUT' }).getByText('Choose').click(); await page.locator('dialog .chips label', { hasText: 'Eating out' }).click(); await shot('4-sort'); await page.click('dialog .wide'); await sees('Sorted 2 as Eating out');
  vm.runInContext('check();', box);
  assert.ok(calls.includes(409));
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.sort', { hasText: 'MAMA PUT' }).count(), 0, 'a second check must not undo sorting');
  await tab('settings'); await sees('Connected. Last checked');
});
await step('weekly recap', async () => { await tab('money'); await page.click('[data-act=recapNow]'); await sees('Where it went'); await sees('₦52,500.50'); await shot('6-recap'); });
await step('check-in and journal', async () => {
  await tab('today'); await page.click('[data-act=checkin]'); await page.click('dialog .wide'); await sees('Please choose how today was');
  await page.locator('input[name=score][value="4"]').check({ force: true }); await page.locator('input[value=Grateful]').check({ force: true }); await page.locator('input[name=rest][value="3"]').check({ force: true });
  await shot('7-check-in'); await page.click('dialog .wide');
  await tab('mind'); await page.locator('.felt', { hasText: 'Grateful' }).waitFor();
  await page.fill('#journal', 'A quiet day.'); await page.fill('[data-grateful="0"]', 'Rain'); await page.locator('#saved', { hasText: 'Saved' }).waitFor();
  await page.reload(); await sees('Good'); await tab('mind'); assert.equal(await page.inputValue('#journal'), 'A quiet day.'); assert.equal(await page.inputValue('[data-grateful="0"]'), 'Rain');
  await shot('8-mind');
});
await step('hard day page', async () => { await page.click('[data-act=hardDay]'); await sees('Lagos Lifeline'); await shot('9-hard-day'); await page.keyboard.press('Escape'); });
await step('voice assistant', async () => {
  await page.click('#tell'); await page.click('#talk'); await sees('Groq key in Settings'); await page.keyboard.press('Escape');
  await tab('settings'); await page.fill('[name=key]', 'gsk_' + 'a'.repeat(40)); await page.locator('[data-form=key] button').click(); await sees('Voice is on');
  answer = { items: [{ type: 'spend', amount: 5000, what: 'Fuel', category: 'Transport' }, { type: 'checkin', stress: 4, moods: ['Overwhelmed'] }, { type: 'later', text: 'Call Mum' }, { type: 'journal', text: 'Today was stressful.' }] };
  await page.click('#tell'); await page.click('#talk'); await sees('Tap to stop'); await page.waitForTimeout(1200); await page.click('#talk');
  await sees('Here is what I understood'); await shot('10-assistant'); await page.click('dialog .wide');
  await tab('today'); await sees('Call Mum'); await shot('2-today');
  await tab('mind'); await page.locator('.felt', { hasText: 'GratefulOverwhelmed' }).waitFor(); assert.equal(await page.inputValue('#journal'), 'A quiet day.\n\nToday was stressful.');
  await tab('money'); await sees('Fuel');
});
await step('worrying words bring up help', async () => { await tab('mind'); await page.fill('#journal', 'I want to die'); await sees('You matter'); await page.keyboard.press('Escape'); await page.fill('#journal', 'Better now'); await page.locator('#saved', { hasText: 'Saved' }).waitFor(); });
await step('PIN lock', async () => {
  await tab('settings'); await page.click('[data-act=setPin]'); await page.fill('[name=a]', '1234'); await page.fill('[name=b]', '1235'); await page.click('dialog .wide'); await sees('do not match'); await page.fill('[name=b]', '1234'); await page.click('dialog .wide');
  await tab('mind'); await sees('Your journal is locked'); assert.equal(await page.locator('#journal').count(), 0); await shot('11-lock');
  await page.fill('[name=pin]', '9999'); await page.click('[data-form=unlock] .btn'); await sees('not right');
  await page.fill('[name=pin]', '1234'); await page.click('[data-form=unlock] .btn'); await page.locator('#journal').waitFor();
  await page.reload(); await sees('Good'); await tab('mind'); await sees('Your journal is locked');
  await page.click('[data-act=forgotPin]'); await page.fill('dialog [name=password]', 'wrong-password'); await page.click('dialog .wide'); await sees('That password is not right'); await page.fill('dialog [name=password]', 'correct-horse'); await page.click('dialog .wide'); await page.locator('#journal').waitFor();
});
await step('another account sees nothing', async () => {
  await tab('settings'); await shot('12-settings'); await page.click('[data-act=signOut]'); await page.fill('[name=email]', 'b' + email); await page.fill('[name=password]', 'correct-horse'); await page.click('[value=new]'); await sees('set up Hali');
  await tab('money'); await sees('Nothing recorded this month'); assert.equal(await page.getByText('Fuel').count(), 0);
});
await step('laptop size', async () => { await page.setViewportSize({ width: 1280, height: 800 }); await shot('13-laptop'); });
console.log(errors.length ? 'Browser errors: ' + [...new Set(errors)].join(' | ') : 'No browser errors');
await browser.close(); server.close();
