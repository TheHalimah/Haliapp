// Shared by the browser tests: serves the test build, opens a phone-sized browser, and
// pretends to be Groq, Gmail and Google Apps Script. All names and amounts are made up.
import http from 'node:http';
import vm from 'node:vm';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

// The browser below runs on Lagos time, so the tests must agree with it on what day it is.
process.env.TZ = 'Africa/Lagos';

export async function open(port) {
  const shots = process.argv[2];
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2' };
  const server = http.createServer((q, r) => {
    const f = 'test-build/' + (q.url.split('?')[0].slice(1) || 'index.html');
    if (!existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200, { 'Content-Type': types[f.split('.').pop()] || 'application/json' }).end(readFileSync(f));
  }).listen(port);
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
  const groq = { answer: {}, words: 'I spent 5k on fuel and today was stressful' };
  await page.route('https://api.groq.com/**', (r) => r.fulfill({ json: r.request().url().includes('transcriptions') ? { text: groq.words } : { choices: [{ message: { content: JSON.stringify(groq.answer) } }] } }));
  const write = async (box, text) => { await page.click(`${box} .ProseMirror`); await page.keyboard.press('Control+A'); await page.keyboard.type(text); };
  const words = (box) => page.locator(`${box} .ProseMirror`).evaluate((el) => [...el.children].map((p) => p.textContent).join('\n'));
  const settings = async () => { await tab('me'); await page.evaluate(() => document.querySelectorAll('.fold').forEach((d) => { d.open = true; })); };
  const finish = async () => { console.log(errors.length ? 'Browser errors: ' + [...new Set(errors)].join(' | ') : 'No browser errors'); await browser.close(); server.close(); };
  return { page, shot, tab, settings, sees, step, groq, finish, write, words, url: `http://localhost:${port}/` };
}

// Runs the copied helper the way Google Apps Script would. `clock.now` can be moved.
export function helperBox(source, mail, clock = { now: null }, groq = null) {
  const props = {};
  const cache = {};
  const calls = [];
  const pushes = [];
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(FakeDate.now()); } static now() { return clock.now ?? RealDate.now(); } }
  const box = { Date: FakeDate, console: { log() {}, error() {} }, ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) }, LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v; } }) },
    Utilities: { base64Decode: (s) => [...Buffer.from(s, 'base64')], newBlob: (bytes, type, name) => ({ bytes, type, name }), DigestAlgorithm: { SHA_256: 1 }, getUuid: () => crypto.randomUUID(), computeDigest: (_, s) => [...crypto.createHash('sha256').update(s).digest()].map((b) => (b > 127 ? b - 256 : b)),
      formatDate: (d, tz) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(d) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteAllProperties: () => Object.keys(props).forEach((k) => delete props[k]) }) },
    GmailApp: { search: () => [1], getMessagesForThreads: () => [mail] },
    UrlFetchApp: { fetch: (url, o) => {
      if (groq && url.startsWith('https://api.groq.com/')) { const [code, json] = groq(url, o); return { getResponseCode: () => code, getContentText: () => JSON.stringify(json) }; }
      if (url.startsWith('https://push.example/')) { pushes.push({ url, headers: o.headers, body: Buffer.from(o.payload) }); return { getResponseCode: () => (url.endsWith('gone') ? 410 : 201), getContentText: () => '' }; }
      const to = url.replace('https://securetoken.googleapis.com', 'http://127.0.0.1:9099/securetoken.googleapis.com').replace('https://firestore.googleapis.com', 'http://127.0.0.1:8080');
      const body = typeof o.payload === 'string' ? o.payload : o.payload && new URLSearchParams(o.payload).toString();
      const text = execFileSync('curl', ['-s', '-g', '--noproxy', '*', '-X', o.method.toUpperCase(), '-w', '\n%{http_code}', '-H', `Content-Type: ${o.contentType || 'application/x-www-form-urlencoded'}`, ...Object.entries(o.headers || {}).flatMap(([k, v]) => ['-H', `${k}: ${v}`]), ...(body ? ['--data', body] : []), to]).toString();
      const at = text.lastIndexOf('\n'); calls.push(Number(text.slice(at + 1)));
      return { getResponseCode: () => Number(text.slice(at + 1)), getContentText: () => text.slice(0, at) };
    } } };
  vm.createContext(box);
  vm.runInContext(source, box);
  return { run: (code) => vm.runInContext(code, box), calls, pushes, props };
}
