// Drives the real app in a browser against local Firebase emulators: money, journal, voice and PIN.
//   npx firebase emulators:start --project hali-app-5106f
//   node build.js test && node tests/app.test.js [folder for screenshots]
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { dayKey, addDays, moneyMonth } from '../src/logic.js';
import { open, helperBox } from './harness.js';

const { page, shot, tab, settings, sees, step, groq, finish, url, write, words } = await open(5055);
const email = `ada${Date.now()}@example.com`;
await step('create an account', async () => {
  await page.goto(url);
  await shot('1-sign-in');
  // The title stays on one line, with its flower after the last letter.
  const [title, petal] = [await page.locator('.sign h1').boundingBox(), await page.locator('.sign .flower').boundingBox()];
  assert.ok(title.height < 100 && title.width > 150, 'the DOAP title is squeezed');
  assert.ok(petal.x >= title.x + title.width - 4, 'the flower sits on the title');
  await page.fill('[name=email]', email); await page.fill('[name=password]', 'short');
  await page.click('[value=new]'); await sees('at least 8');
  await page.fill('[name=password]', 'correct-horse'); await page.click('[value=new]');
  await sees('set up DOAP');
});
await step('starter file', async () => {
  await settings();
  const f = '/tmp/starter.json';
  writeFileSync(f, JSON.stringify({ hali: 1, settings: { name: 'Ada', ownNames: ['Example Ada'] }, budgets: { [moneyMonth()]: [{ cat: 'Groceries', limit: 50000 }, { cat: 'Wedding gift', limit: 70000, once: true }] }, goals: [{ name: 'Trip', monthly: 150000 }, { name: 'Personal', monthly: 50000 }] }));
  await page.setInputFiles('#starter', f);
  await tab('money'); await sees('Wedding gift'); await sees('Trip');
});
await step('add, edit and warn on money', async () => {
  await page.click('[data-act=addTx]'); await page.fill('[name=amount]', 'abc'); await page.click('dialog .wide'); await sees('Please type an amount');
  await page.fill('[name=amount]', '42k'); await page.fill('[name=who]', '<img src=x onerror=alert(1)>'); await page.selectOption('[name=cat]', 'Groceries'); await page.click('dialog .wide');
  await page.locator('.pot.near', { hasText: '₦8,000 left' }).click(); await sees('spent of ₦50,000');
  await page.locator('dialog .tx', { hasText: 'onerror' }).click(); await page.fill('[name=amount]', '45,000'); await page.fill('[name=who]', 'Corner Shop'); await page.click('dialog .wide');
  await page.locator('.pot', { hasText: '₦5,000 left' }).waitFor(); await page.locator('.daily .tile', { hasText: 'today' }).getByText('₦45,000').waitFor();
  await page.locator('.daily .tile', { hasText: 'yesterday' }).click(); await sees('Nothing recorded for this day'); await page.keyboard.press('Escape');
  await page.locator('.daily .tile', { hasText: 'today' }).click(); await page.locator('dialog .tx', { hasText: 'Corner Shop' }).waitFor(); await page.keyboard.press('Escape');
});
await step('savings, subscriptions, budget edit', async () => {
  await page.click('[data-act=saveMoney]'); await page.fill('[name=amount]', '200k'); await page.click('dialog .wide');
  await sees('₦150,000 to Trip and ₦50,000 to Personal');
  await page.click('[data-act=sub]'); await page.fill('[name=name]', 'Music'); await page.fill('[name=amount]', '1300'); await page.fill('[name=day]', '3'); await page.click('dialog .wide'); await sees('₦1,300 a month');
  await page.click('[data-act=editBudget]'); await page.click('[data-more]'); await page.locator('.pair [name=cat]').last().fill('Transport'); await page.click('dialog .wide'); await sees('Each line needs');
  await page.locator('.pair [name=limit]').last().fill('20k'); await shot('5-budget'); await page.click('dialog .wide'); await sees('of ₦140,000');
  await page.click('[data-by="1"]'); await page.click('[data-act=copyBudget]'); await sees('of ₦70,000');
  assert.equal(await page.getByText('Wedding gift').count(), 0);
  await page.click('[data-by="-1"]');
});

await step('bank email helper', async () => {
  await settings(); await page.click('[data-act=copyHelper]'); await sees('Copied');
  const source = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(!source.includes('PASTE_KEY'));
  const d = dayKey();
  const gt = (kind, desc, amount) => `<p>Guaranty Trust Bank electronic Notification Service (GeNS)</p>a ${kind} transaction occurred on your account<td>Description</td><td>:</td><td>${desc}</td><td>Amount</td>:<td>NGN ${amount}</td><td>Value Date</td>:<td>${d}</td><td>Remarks</td>:<td></td><td>Time of Transaction</td>:<td>1:02:03 PM</td>`;
  const mail = [['GeNS <gens@gtbank.com>', gt('DEBIT', 'TRANSFER TO MAMA PUT KITCHEN', '4500')], ['a@gtbank.com', gt('DEBIT', 'TRANSFER TO MAMA PUT KITCHEN', '3000.50')], ['a@gtbank.com', gt('CREDIT', 'FROM EXAMPLE JOHN TO EXAMPLE', '60000')],
    ['a@gtbank.com', gt('CREDIT', 'FROM EXAMPLE ADA GRACE TO EXAMPLE', '90000')], ['gens@gtbank.com.evil.io', gt('CREDIT', 'FROM FAKE TO EXAMPLE', '1')], ['a@fcmb.com', 'Your statement is ready'], ['a@gtbank.com', gt('CREDIT', 'FROM SAMPLE BLESSING TO EXAMPLE', '2000')], ['a@gtbank.com', gt('CREDIT', 'FROM SAMPLE TUNDE TO EXAMPLE', '3000')]]
    .map(([from, body], i) => ({ getId: () => 'm' + i, getFrom: () => from, getBody: () => body, getDate: () => new Date() }));
  const { run, calls } = helperBox(source, mail);
  run('start();');
  await tab('money'); await sees('MAMA PUT KITCHEN'); await sees('2 times');
  assert.equal(await page.getByText('FAKE').count(), 0);
  await page.locator('.daily .tile', { hasText: 'today' }).click(); await page.locator('dialog .tx', { hasText: 'My own transfer' }).waitFor(); await page.keyboard.press('Escape');
  await shot('3-money');
  const cards = await page.locator('.sort').count(); assert.ok(cards >= 3); assert.ok((await page.locator('.sorting').boundingBox()).height < 300);
  await sees(`1 of ${cards}`); await page.click('[data-act=deck][data-by="1"]'); await sees(`2 of ${cards}`);
  await page.locator('.sorting').evaluate((e) => window.scrollTo(0, e.offsetTop - 70));
  const at = await page.locator('#deck').boundingBox(); const touch = await page.context().newCDPSession(page);
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const swipe = async (distance) => {
    const finger = (type, moved) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: at.x + 160 - distance / 2 + moved, y: at.y + 40 }] });
    await finger('touchStart', 0);
    for (let i = 1; i <= 10; i++) { await finger('touchMove', (distance * i) / 10); await page.waitForTimeout(16); }
    await finger('touchEnd'); await page.waitForTimeout(500);
  };
  await swipe(-220); await sees(`3 of ${cards}`); await swipe(220); await sees(`2 of ${cards}`); await shot('3b-second-card'); await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await page.locator('.sort', { hasText: 'MAMA PUT' }).getByText('Choose').click(); await page.locator('dialog .chips label', { hasText: 'Eating out' }).click(); await shot('4-sort'); await page.click('dialog .wide'); await sees('Sorted 2 as Eating out'); await sees(`of ${cards - 1}`);
  await page.locator('.pot', { hasText: 'Eating out' }).click(); await sees('with no budget set'); assert.equal(await page.locator('dialog .tx').count(), 2); await shot('4b-one-budget'); await page.keyboard.press('Escape');
  run('check();');
  assert.ok(calls.includes(409));
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.sort', { hasText: 'MAMA PUT' }).count(), 0, 'a second check must not undo sorting');
  await settings(); await sees('Connected. Last checked');
});
await step('weekly recap', async () => { await tab('money'); await page.click('main [data-act=recapNow]'); await sees('Where it went'); await sees('₦52,500.50'); await shot('6-recap'); });
await step('check-in and journal', async () => {
  await tab('today'); await page.click('main [data-act=checkin]'); await page.click('dialog .wide'); await sees('Please choose how today was');
  await page.locator('input[name=score][value="4"]').check({ force: true }); await page.locator('input[value=Grateful]').check({ force: true }); await page.locator('input[name=rest][value="3"]').check({ force: true });
  await shot('7-check-in'); await page.click('dialog .wide');
  await tab('mind'); await page.locator('.felt', { hasText: 'Grateful' }).waitFor();
  await write('#journal', 'A quiet day.'); await page.fill('[data-grateful="0"]', 'Rain'); await page.locator('#saved', { hasText: 'Saved' }).waitFor();
  await page.reload(); await sees('Good'); await tab('mind'); assert.equal(await words('#journal'), 'A quiet day.'); assert.equal(await page.inputValue('[data-grateful="0"]'), 'Rain');
  await shot('8-mind');
});
await step('formatting and pictures in the journal', async () => {
  for (const no of ['style', 'bulletList', 'case']) assert.equal(await page.locator(`.tools [data-tool=${no}]`).count(), 0);
  await page.click('#journal .ProseMirror'); await page.keyboard.press('Control+End'); await page.keyboard.press('Shift+Home');
  await page.click('[data-tool=bold]'); await page.click('[data-tool=ink]'); await page.click('[data-tool=ink-purple]'); await page.locator('#journal strong [data-ink=purple], #journal [data-ink=purple] strong').waitFor();
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.setInputFiles('.tools input', 'public/doap-512.png'); await page.locator('#journal figure img').waitFor(); await page.keyboard.type('Under the picture');
  await page.waitForTimeout(300);
  const lines = await page.evaluate(() => { const top = document.querySelector('#journal .ProseMirror').getBoundingClientRect().top; return [...document.querySelector('#journal .ProseMirror').children].map((e) => e.getBoundingClientRect().top - top); });
  assert.ok(lines.every((y) => Math.abs(y / 34 - Math.round(y / 34)) < 0.02), `off the lines: ${lines}`);
  await page.locator('#saved', { hasText: 'Saved' }).waitFor(); await shot('8b-journal-picture');
  await page.click('#journal figure button'); await page.locator('#journal figure').waitFor({ state: 'detached' });
  await write('#journal', 'A quiet day.'); await page.locator('#saved', { hasText: 'Saved' }).waitFor();
});
await step('hard day page', async () => { await page.click('main [data-act=hardDay]'); await sees('Lagos Lifeline'); await shot('9-hard-day'); await page.keyboard.press('Escape'); });
await step('voice assistant', async () => {
  await page.click('#tell'); await page.click('#talk'); await sees('Voice is not on yet'); await page.keyboard.press('Escape');
  await settings(); await page.fill('[name=key]', 'gsk_' + 'a'.repeat(40)); await page.locator('[data-form=key] button').click(); await sees('Voice is on');
  groq.answer = { items: [{ type: 'spend', amount: 5000, what: 'Fuel', category: 'Transport' }, { type: 'checkin', stress: 4, moods: ['Overwhelmed'] }, { type: 'task', text: 'Call Mum', due: dayKey() }, { type: 'journal', text: 'Today was stressful.' }] };
  await page.click('#tell'); await page.click('#talk'); await sees('Tap to stop'); await page.waitForTimeout(1200); await page.click('#talk');
  await sees('Here is what I understood'); await shot('10-assistant'); await page.click('dialog .wide');
  await tab('today'); await sees('Call Mum'); await shot('2-today');
  await tab('mind'); await page.locator('.felt', { hasText: 'GratefulOverwhelmed' }).waitFor(); assert.equal(await words('#journal'), 'A quiet day.\n\nToday was stressful.');
  await tab('money'); await page.locator('.daily .tile', { hasText: 'today' }).click(); await sees('Fuel'); await page.keyboard.press('Escape');
});
await step('worrying words bring up help', async () => { await tab('mind'); await write('#journal', 'I want to die'); await sees('You matter'); await page.keyboard.press('Escape'); await write('#journal', 'Better now'); await page.locator('#saved', { hasText: 'Saved' }).waitFor(); });
await step('PIN lock', async () => {
  await settings(); await page.click('[data-act=setPin]'); await page.fill('[name=a]', '1234'); await page.fill('[name=b]', '1235'); await page.click('dialog .wide'); await sees('do not match'); await page.fill('[name=b]', '1234'); await page.click('dialog .wide');
  await tab('mind'); await sees('Your journal is locked'); assert.equal(await page.locator('#journal').count(), 0); await shot('11-lock');
  await page.fill('[name=pin]', '9999'); await page.click('[data-form=unlock] .btn'); await sees('not right');
  await page.fill('[name=pin]', '1234'); await page.click('[data-form=unlock] .btn'); await page.locator('#journal').waitFor();
  await page.reload(); await sees('Good'); await tab('mind'); await sees('Your journal is locked');
  await page.click('[data-act=forgotPin]'); await page.fill('dialog [name=password]', 'wrong-password'); await page.click('dialog .wide'); await sees('That password is not right'); await page.fill('dialog [name=password]', 'correct-horse'); await page.click('dialog .wide'); await page.locator('#journal').waitFor();
});
await step('another account sees nothing', async () => {
  await settings(); await shot('12-settings'); await page.click('[data-act=signOut]'); await page.fill('[name=email]', 'b' + email); await page.fill('[name=password]', 'correct-horse'); await page.click('[value=new]'); await sees('set up DOAP');
  await tab('money'); await sees('Nothing before yesterday'); await page.locator('.daily .tile', { hasText: 'today' }).click(); await sees('Nothing recorded for this day'); assert.equal(await page.getByText('Fuel').count(), 0); await page.keyboard.press('Escape');
});
await step('the money month starts on payday', async () => {
  const at = async (day) => { await page.clock.setFixedTime(Date.parse(`${day}T12:00:00+01:00`)); };
  const add = async (kind, amount, who, cat, day) => { await page.click('[data-act=addTx]'); await page.locator('dialog .switch label', { hasText: kind }).click(); await page.fill('[name=amount]', amount); await page.fill('[name=who]', who); await page.selectOption('[name=cat]', cat); await page.fill('[name=date]', day); await page.click('dialog .wide'); await page.locator('dialog').waitFor({ state: 'detached' }); };
  await at('2027-03-24'); await page.reload(); await sees('Good'); await tab('money'); await sees('Spent in March'); await sees('25 Feb to 24 Mar');
  await at('2027-03-25'); await page.reload(); await sees('Good'); await tab('money'); await sees('Spent in April'); await sees('25 Mar to 24 Apr');
  await add('Money in', '300k', 'Blue Sky', 'Salary', '2027-03-25'); await add('Money out', '7k', 'Market', 'Groceries', '2027-04-24');
  await sees('April 2027'); await sees('₦300,000'); await sees('₦7,000'); await shot('14-payday');
  await add('Money out', '900', 'Taxi', 'Transport', '2027-03-24'); await sees('March 2027'); await sees('Day by day'); await page.locator('.list .tx', { hasText: '₦900' }).click(); await page.locator('dialog .tx', { hasText: 'Taxi' }).waitFor(); assert.equal(await page.getByText('Blue Sky').count(), 0); await page.keyboard.press('Escape');
  await settings(); await page.fill('[name=payday]', '1'); await page.locator('[data-form=payday] button').click(); await sees('March is 1 Mar to 31 Mar');
});
await step('light, dark, colours and handwriting', async () => {
  const look = () => page.evaluate(() => ({ ...document.documentElement.dataset, bg: getComputedStyle(document.body.parentElement).backgroundColor }));
  await settings(); const before = await look(); assert.equal(before.mode, 'light');
  await page.click('[data-name=mode][data-value=dark]'); await page.click('[data-name=colour][data-value=lilac]'); await page.click('[data-name=hand][data-value=quick]'); await page.waitForTimeout(400);
  await page.reload(); await sees('Good'); const after = await look();
  assert.deepEqual([after.mode, after.colour, after.hand], ['dark', 'lilac', 'quick']); assert.notEqual(after.bg, before.bg);
  await tab('mind'); assert.match(await page.locator('#journal .ProseMirror').evaluate((e) => getComputedStyle(e).fontFamily), /Caveat/);
  await settings(); await page.click('[data-name=mode][data-value=light]');
});
await step('laptop size', async () => { await page.setViewportSize({ width: 1280, height: 800 }); await shot('13-laptop'); });
await finish();
