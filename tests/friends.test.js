// Drives voice for friends: the owner sets up the relay and invites a friend, who uses voice
// without a key. Run it like app.test.js.
import assert from 'node:assert/strict';
import { open, helperBox } from './harness.js';

const { page, shot, settings, tab, sees, step, finish, url } = await open(5058);
const relayUrl = `https://script.google.com/macros/s/AKfy${'x'.repeat(40)}/exec`;
const key = 'gsk_' + 'k'.repeat(40);
const calls = [];
let groqCode = 200;
let box;
let sent = [];
const ask = (body) => JSON.parse(box.run(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(body))} } }).text`));
await page.route('https://script.google.com/**', (r) => { sent.push(r.request()); return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: box.run(`doPost({ postData: { contents: ${JSON.stringify(r.request().postData())} } }).text`) }); });
const run = Date.now();
const join = async (who) => { await page.fill('[name=email]', `${who}${run}@example.com`); await page.fill('[name=password]', 'correct-horse'); await page.click('[value=new]'); };
const record = async () => { await page.click('#tell'); await page.click('#talk'); await sees('Tap to stop'); await page.waitForTimeout(1200); await page.click('#talk'); };
let link;

await step('the owner sets up the voice helper', async () => {
  await page.goto(url); await join('owner'); await sees('set up DOAP');
  await settings(); assert.equal(await page.getByText('Voice for friends').count(), 0);
  await page.fill('[name=key]', key); await page.locator('[data-form=key] button').click(); await sees('Voice for friends');
  await settings(); await shot('f1-setup'); await page.click('[data-act=copyRelay]'); await sees('Now paste it');
  const source = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(!source.includes(key), 'the copied helper holds the Groq key'); assert.doesNotMatch(source, /__[A-Z_]+__|PASTE_KEY/);
  box = helperBox(source, [], undefined, (to, o) => {
    calls.push({ to, ...o }); if (groqCode !== 200) return [groqCode, {}];
    return [200, to.includes('transcriptions') ? { text: 'Remind me to call Mum' } : { choices: [{ message: { content: '{"items":[{"type":"task","text":"Call Mum","due":null}]}' } }] }];
  });
  box.run('start()');
  await page.fill('[name=relay]', 'https://example.com/exec'); await page.locator('[data-form=relay] button').click(); await sees('not the web app address');
  await page.fill('[name=relay]', relayUrl); await page.locator('[data-form=relay] button').click(); await sees('It works');
});
await step('the owner invites a friend', async () => {
  await tab('today'); await settings(); await page.fill('[name=friend]', 'Ada'); await page.locator('[data-form=friend] button').click(); await sees('Copy invite'); await shot('f2-friends');
  await page.click('[data-act=copyInvite]'); link = await page.evaluate(() => navigator.clipboard.readText()); assert.match(link, /#voice=AKfy[\w-]+=[0-9a-f]{32}$/);
  await page.click('[data-act=copyInvite]'); await page.goto('about:blank'); await page.goto(link); await sees('You already have voice');
});
await step('strangers get nothing', async () => {
  calls.length = 0;
  for (const code of [undefined, '', 'a'.repeat(32), ['x']]) assert.deepEqual(ask({ kind: 'sort', code, system: '', words: 'hi' }), { error: 'removed' });
  assert.deepEqual(JSON.parse(box.run("doPost({ postData: { contents: 'nonsense' } }).text")), { error: 'trouble' });
  assert.equal(calls.length, 0);
});
await step('the friend joins and uses voice', async () => {
  await settings(); await page.click('[data-act=signOut]'); await page.locator('[name=email]').waitFor();
  await page.goto('about:blank'); await page.goto(link); await join('friend'); await sees('Turn on voice?'); await shot('f3-invite'); await page.click('dialog .wide'); await sees('Voice is on');
  sent = []; await record(); await sees('Here is what I understood'); await sees('Call Mum'); await page.click('dialog .wide');
  assert.equal(calls.length, 2); assert.equal(calls[0].payload.file.name, 'note.webm'); assert.ok(calls[0].payload.file.bytes.length > 100); assert.equal(calls[0].headers.Authorization, `Bearer ${key}`);
  for (const r of sent) assert.ok(!/authorization/i.test(Object.keys(r.headers()).join()) && !r.postData().includes(key) && (r.headers()['content-type'] || '').startsWith('text/plain'));
  await page.reload(); await sees('Good'); await settings(); await sees('On, through a friend'); await shot('f4-friend');
  assert.equal(await page.getByText('Voice for friends').count(), 0);
});
await step('limits and problems are explained', async () => {
  const code = link.split('=').pop();
  groqCode = 429; assert.deepEqual(ask({ kind: 'sort', code, system: '', words: 'hi' }), { error: 'busy' }); groqCode = 200;
  assert.deepEqual(ask({ kind: 'hear', code, audio: 'a'.repeat(5.7e6) }), { error: 'long' });
  let n = 0; while (!ask({ kind: 'hear', code, audio: 'aaaa' }).error) n++; assert.equal(n, 19);
  await record(); await sees('used all your voice notes for today'); await page.keyboard.press('Escape');
});
await step('removing a friend stops voice', async () => {
  await settings(); await page.click('[data-act=voiceOff]'); await sees('Not on yet');
  const code = link.split('=').pop();
  assert.ok(ask({ kind: 'sort', code, system: '', words: 'hi' }).data);
  await page.click('[data-act=signOut]'); await page.fill('[name=email]', `owner${run}@example.com`); await page.fill('[name=password]', 'correct-horse'); await page.click('[value=in]'); await sees('Good');
  await settings(); await page.click('[data-act=removeFriend]'); await sees('keeps their DOAP'); await page.click('dialog .wide'); await sees('Nobody added yet'); await page.waitForTimeout(500);
  assert.deepEqual(ask({ kind: 'sort', code, system: '', words: 'hi' }), { error: 'removed' });
});
await finish();
