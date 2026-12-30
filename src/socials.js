// The Socials pages: the content bank and the growth page, and the content cards on Home.
import * as db from './store.js';
import { state } from './store.js';
import { h, $, icon, toast, sheet, field, select, chips, need } from './ui.js';
import * as L from './logic.js';
import { today, nice, soon } from './shared.js';

let go;
let render;
export const init = (tools) => { ({ go, render } = tools); };

let part = 'bank';
let type = ''; // the kind of content being looked at, or '' for all
let picked = ''; // the page (account) being looked at
export const nowPart = () => part;
export const resetSocials = () => { part = 'bank'; type = ''; picked = ''; };

const num = (n) => Number(n).toLocaleString('en-NG');
const plural = (n, word) => `${num(n)} ${word}${n === 1 ? '' : 's'}`;
const TYPE_ICONS = { Storytelling: 'book', 'B-roll': 'film', 'Talking head': 'face', Meme: 'laugh', 'Text overlay video': 'text', Carousel: 'cards' };
export const typeIcon = (t) => icon(TYPE_ICONS[t] || 'star');

// ---------- Content bank ----------
const isLate = (c) => Boolean(c.date && c.date < today());
const when = (c) => (!c.date ? 'No date yet' : isLate(c) ? `Was for ${soon(c.date).replace('Yesterday', 'yesterday')}` : soon(c.date));
const find = (id) => state.content.find((c) => c.id === id);

// A piece of content as its own card, on Home and in the bank. The tick means posted.
const contentCard = (c) => h`<li class="habit job ${isLate(c) ? 'overdue' : ''}"><i class="dot">${typeIcon(c.type)}</i><button class="name" data-act="contentEdit" data-id="${c.id}"><b>${c.title}</b><small>${[c.type, when(c), c.stage !== 'Idea' && c.stage].filter(Boolean).join(' · ')}</small></button><button class="tick" data-act="contentPosted" data-id="${c.id}" aria-label="${c.title}: posted">${icon('check')}</button></li>`;

export function homeContent() {
  const g = L.groupContent(state.content);
  const next = [...g.late, ...g.today, ...g.soon, ...g.ideas];
  const posted = state.content.some((c) => c.stage === 'Posted' && c.posted === today());
  return h`<section><div class="between"><h2>Content to create</h2>${next.length > 0 && h`<button class="link" data-act="contentEdit">${icon('plus')}Add</button>`}</div>
    ${next.length ? h`<ul class="jobs">${next.slice(0, 3).map(contentCard)}</ul><button class="link" data-act="social" data-part="bank">${next.length > 3 ? `See all ${next.length} in your content bank` : 'Open your content bank'}</button>`
    : h`<button class="addcard" data-act="contentEdit"><i>${icon('plus')}</i><span><b>${posted ? 'Posted! What\u2019s next?' : 'What do you want to create?'}</b><small>${posted ? 'Add your next idea' : 'Add to your content bank'}</small></span></button>`}</section>`;
}

export function contentSheet(id, day = today()) {
  const c = find(id) || { type: 'Storytelling', stage: 'Idea', date: day };
  const r = c.results || {};
  sheet(id ? 'Change content' : 'Add content', h`${field('Title', 'title', c.title || '', 'required maxlength="120" placeholder="What is it about?"')}
    <fieldset><legend>What type is it?</legend>${chips('type', L.CONTENT_TYPES, [c.type], 'radio')}</fieldset>
    ${field('Day to create it', 'date', c.date || '', 'type="date"')}<p class="muted">Leave it empty if it\u2019s just an idea for later.</p>
    <label class="field"><span>Details</span><textarea name="details" rows="4" maxlength="4000" placeholder="Hook, script, shots, sound, caption">${c.details || ''}</textarea></label>
    <fieldset><legend>Where is it now?</legend>${chips('stage', L.STAGES, [c.stage], 'radio')}</fieldset>
    <div data-results ${c.stage === 'Posted' ? '' : h`hidden`}><h3>How did it do?</h3><p class="muted">Fill these in whenever you check. They show you which type works best.</p>${field('Day you posted it', 'posted', c.posted || today(), `type="date" max="${today()}"`)}<div class="duo">${L.RESULTS.map((k) => field(k, `r-${k}`, r[k] ?? '', 'inputmode="decimal" placeholder="1.2k"'))}</div></div>
    <button class="btn wide">Save</button>${id && h`<button class="link danger" value="delete" formnovalidate>${icon('trash')}Delete</button>`}`, (f, button) => {
    if (button?.value === 'delete') { db.remove('content', id); toast('Deleted.'); return; }
    const stage = f.get('stage');
    const data = { title: f.get('title').trim(), type: f.get('type'), date: f.get('date'), details: f.get('details').trim(), stage, posted: '' };
    need(data.title, 'Please give it a title.');
    if (stage === 'Posted') {
      data.posted = f.get('posted') || today();
      data.results = Object.fromEntries(L.RESULTS.map((k) => [k, L.parseCount(f.get(`r-${k}`))]));
      need(!Object.values(data.results).some(Number.isNaN), 'Please type numbers only, like 1,200 or 1.2k.');
    }
    if (id) db.save('content', id, data); else addContent(data);
    toast(stage === 'Posted' && c.stage !== 'Posted' ? 'Posted. Well done for showing up.' : 'Saved.');
  }, (d) => d.addEventListener('change', () => { $('[data-results]', d).hidden = $('[name=stage]:checked', d).value !== 'Posted'; }));
}
export const addContent = (data) => db.add('content', { type: 'Other', date: '', details: '', stage: 'Idea', posted: '', ...data, made: Date.now() });

const postedRow = (c) => h`<li><button class="tx" data-act="contentEdit" data-id="${c.id}"><span><b>${c.title}</b><small>${c.type} · ${soon(c.posted)}</small></span>${c.results?.Views != null ? h`<em>${plural(c.results.Views, 'view')}</em>` : h`<span class="linkish">Add results</span>`}</button></li>`;

function bankPart() {
  const kinds = L.CONTENT_TYPES.filter((t) => state.content.some((c) => c.type === t));
  if (type && !kinds.includes(type)) type = '';
  const g = L.groupContent(state.content.filter((c) => !type || c.type === type));
  const block = (title, list) => list.length > 0 && h`<section><h2>${title}</h2><ul class="jobs">${list.map(contentCard)}</ul></section>`;
  return h`${state.content.length ? h`<button class="btn" data-act="contentEdit">${icon('plus')}Add content</button>` : h`<button class="addcard" data-act="contentEdit"><i>${icon('plus')}</i><span><b>Your content bank is empty</b><small>Add the first thing you want to create</small></span></button>`}
    ${kinds.length > 1 && h`<nav class="filter" aria-label="Type of content">${['', ...kinds].map((t) => h`<button data-act="contentType" data-type="${t}" aria-pressed="${t === type}">${t || 'All'}</button>`)}</nav>`}
    ${block('Late', g.late)}${block('Today', g.today)}${block('Coming up', g.soon)}${block('Ideas for later', g.ideas)}
    ${g.posted.length > 0 && h`<section class="card"><h2>Posted</h2><ul class="list">${g.posted.slice(0, 30).map(postedRow)}</ul></section>`}`;
}

// ---------- Growth ----------
const PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'Facebook', 'X', 'Threads', 'Other'];
const statsOf = (a) => state.stats.filter((s) => s.account === a.id).sort((x, y) => x.date.localeCompare(y.date));

function accountSheet(id) {
  const a = state.accounts.find((x) => x.id === id) || { name: '', goal: '' };
  sheet(id ? 'Change page' : 'Add your page', h`${field('Page name', 'name', a.name, 'required maxlength="60" placeholder="The name people see"')}
    <fieldset><legend>Where is it?</legend>${chips('platform', PLATFORMS, [a.platform], 'radio')}</fieldset>
    ${field('Handle', 'handle', a.handle || '', 'maxlength="60" placeholder="@" autocapitalize="off"')}
    ${!id && field('Followers right now', 'followers', '', 'inputmode="decimal" required')}${field('Follower goal', 'goal', a.goal, 'inputmode="decimal" placeholder="For example 5,000" required')}
    <button class="btn wide">Save</button>${id && h`<button class="link danger" value="delete" formnovalidate>${icon('trash')}Delete page and its numbers</button>`}`, (f, button) => {
    if (button?.value === 'delete') { state.stats.filter((s) => s.account === id).forEach((s) => db.remove('stats', s.id)); db.remove('accounts', id); toast('Deleted.'); return; }
    const data = { name: f.get('name').trim(), platform: f.get('platform'), handle: f.get('handle').trim().replace(/^@/, ''), goal: L.parseCount(f.get('goal')) };
    need(data.name, 'Please type the page name.');
    need(data.platform, 'Please choose where the page is.');
    need(data.goal > 0, 'Please type a goal, like 5,000.');
    if (id) { db.save('accounts', id, data); toast('Saved.'); return; }
    const followers = L.parseCount(f.get('followers'));
    need(followers >= 0, 'Please type your followers, like 1,250.');
    const made = db.newId();
    db.saveMany([{ name: 'accounts', id: made, data: { ...data, order: state.accounts.length } }, { name: 'stats', id: `${made}-${today()}`, data: { account: made, date: today(), followers } }]);
    picked = made;
    toast('Your page is in. Let\u2019s grow it.');
  });
}

function statSheet(accountId, id) {
  const s = state.stats.find((x) => x.id === id) || { date: today() };
  sheet(id ? 'Change numbers' : 'Update your numbers', h`${field('Followers', 'followers', s.followers ?? '', 'inputmode="decimal" required placeholder="1,250"')}${field('Views in the last 7 days (optional)', 'views', s.views ?? '', 'inputmode="decimal"')}${field('Date', 'date', s.date, `type="date" required max="${today()}"`)}
    <p class="muted">Open your page, copy the numbers here. Once a week is enough.</p><button class="btn wide">Save</button>${id && h`<button class="link danger" value="delete" formnovalidate>${icon('trash')}Delete</button>`}`, (f, button) => {
    if (button?.value === 'delete') { db.remove('stats', id); toast('Deleted.'); return; }
    const followers = L.parseCount(f.get('followers'));
    const views = L.parseCount(f.get('views'));
    need(followers >= 0 && followers !== null, 'Please type your followers, like 1,250.');
    need(!Number.isNaN(views), 'Please type the views as a number.');
    const before = statsOf({ id: accountId }).filter((x) => x.date < f.get('date')).pop();
    const to = `${accountId}-${f.get('date')}`;
    if (id && id !== to) db.remove('stats', id);
    db.replace('stats', to, { account: accountId, date: f.get('date'), followers, views });
    const up = before ? followers - before.followers : 0;
    toast(up > 0 ? `Saved. ${plural(up, 'new follower')}!` : 'Saved.');
  });
}

// Followers over time. The dot follows the finger; every number is also in the list below.
const W = 320, H = 150;
let points = [];
function chart(stats) {
  const t = (s) => L.fromKey(s.date).getTime();
  const from = t(stats[0]);
  const span = t(stats[stats.length - 1]) - from || 1;
  const values = stats.map((s) => s.followers);
  const { low, high, ticks } = L.niceAxis(Math.min(...values), Math.max(...values));
  const y = (v) => H - ((v - low) / (high - low)) * H;
  points = stats.map((s) => ({ x: ((t(s) - from) / span) * W, y: y(s.followers), s }));
  const last = points[points.length - 1];
  return h`<div class="chart" id="chart" tabindex="0" role="img" aria-label="Followers from ${nice(stats[0].date)} to ${nice(last.s.date)}: ${num(values[0])} to ${num(last.s.followers)}">
    <div class="axis" aria-hidden="true">${ticks.map((v) => h`<span style="top:${(y(v) / H) * 100}%">${num(v)}</span>`)}</div>
    <div class="plot">${ticks.map((v) => h`<hr style="top:${(y(v) / H) * 100}%">`)}<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"/></svg><u hidden></u><i style="left:${(last.x / W) * 100}%;top:${(last.y / H) * 100}%"></i></div>
    <p class="tip" id="tip"><b>${num(last.s.followers)}</b> on ${nice(last.s.date)}</p><div class="ends" aria-hidden="true"><small>${nice(stats[0].date, { day: 'numeric', month: 'short' })}</small><small>${nice(last.s.date, { day: 'numeric', month: 'short' })}</small></div></div>`;
}
export function wireSocials() {
  const box = $('#chart');
  if (!box) return;
  let at = points.length - 1;
  const show = (n) => {
    at = Math.max(0, Math.min(points.length - 1, n));
    const p = points[at];
    const dot = $('.plot i', box);
    const line = $('.plot u', box);
    dot.style.left = line.style.left = `${(p.x / W) * 100}%`;
    dot.style.top = `${(p.y / H) * 100}%`;
    line.hidden = false;
    $('#tip b').textContent = num(p.s.followers);
    $('#tip').lastChild.textContent = ` on ${nice(p.s.date)}`;
  };
  const near = (e) => {
    const r = $('.plot', box).getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    show(points.reduce((best, p, n) => (Math.abs(p.x - x) < Math.abs(points[best].x - x) ? n : best), 0));
  };
  box.addEventListener('pointermove', near);
  box.addEventListener('pointerdown', near);
  box.addEventListener('keydown', (e) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { e.preventDefault(); show(at + by); } });
}

function growthPart() {
  if (!state.accounts.length) return h`<button class="addcard" data-act="account"><i>${icon('plus')}</i><span><b>Add your social page</b><small>Then set a goal and watch it grow</small></span></button>`;
  const a = state.accounts.find((x) => x.id === picked) || state.accounts[0];
  const stats = statsOf(a);
  const g = L.growth(stats, a.goal);
  const link = { Instagram: 'https://www.instagram.com/', TikTok: 'https://www.tiktok.com/@', YouTube: 'https://www.youtube.com/@', Facebook: 'https://www.facebook.com/', X: 'https://x.com/', Threads: 'https://www.threads.com/@' }[a.platform];
  const from = L.addDays(today(), -6);
  const week = state.content.filter((c) => c.stage === 'Posted' && c.posted >= from && c.posted <= today()).length;
  const best = L.bestTypes(state.content);
  const most = best[0]?.average || 1;
  const change = (n) => (n > 0 ? `+${num(n)}` : num(n));
  return h`${state.accounts.length > 1 && h`<nav class="filter" aria-label="Page">${state.accounts.map((x) => h`<button data-act="accountPick" data-id="${x.id}" aria-pressed="${x === a}">${x.platform}</button>`)}</nav>`}
    <section class="grow"><div class="between"><span><b class="title">${a.name}</b><small>${a.platform}${a.handle ? ` · @${a.handle}` : ''}</small></span><button class="link" data-act="account" data-id="${a.id}">Edit</button></div>
      <strong class="big">${g ? num(g.now) : '0'}</strong><p>${!g ? 'Add your followers to begin' : g.left ? `followers. ${num(g.left)} to go until ${num(a.goal)}` : `followers. You passed ${num(a.goal)}!`}</p>
      <div class="meter" role="img" aria-label="${g ? Math.floor(g.share * 100) : 0}% of your goal"><i style="width:${g ? g.share * 100 : 0}%"></i></div>
      <div class="actions"><button class="btn small" data-act="stat" data-account="${a.id}">Update numbers</button>${link && a.handle && h`<a class="link" href="${link}${encodeURIComponent(a.handle)}" target="_blank" rel="noopener noreferrer">Open page</a>`}</div></section>
    <section class="trio"><div><small>Last 7 days</small><b>${g?.week == null ? 'Not yet' : change(g.week)}</b></div><div><small>Last 30 days</small><b>${g?.month == null ? 'Not yet' : change(g.month)}</b></div><div><small>Posted this week</small><b>${week}</b></div></section>
    ${stats.length > 1 ? h`<section class="card"><h2>Followers</h2>${chart(stats)}${g.reach && h`<p class="muted">At this pace you reach ${num(a.goal)} around ${nice(g.reach, { month: 'long', year: 'numeric' })}.</p>`}</section>` : h`<section class="card"><h2>Followers</h2><p>Update your numbers next week and your growth line starts here.</p></section>`}
    <section class="card"><h2>What works best</h2>${best.length ? h`<p class="muted">Average views for each type</p><ul class="list">${best.map((b) => h`<li class="budget"><i class="dot">${typeIcon(b.type)}</i><div><div class="between"><b>${b.type}</b><span>${num(b.average)}</span></div><div class="meter"><i style="width:${(b.average / most) * 100}%"></i></div><small>${plural(b.posts, 'post')}</small></div></li>`)}</ul>` : h`<p>When you post something, add its views in your content bank. I\u2019ll show you which type does best.</p>`}</section>
    ${stats.length > 0 && h`<section class="card"><h2>Your updates</h2><ul class="list">${[...stats].reverse().slice(0, 20).map((s) => h`<li><button class="tx" data-act="stat" data-account="${a.id}" data-id="${s.id}"><span><b>${nice(s.date)}</b>${s.views != null && h`<small>${plural(s.views, 'view')} that week</small>`}</span><em>${num(s.followers)}</em></button></li>`)}</ul></section>`}
    <button class="link" data-act="account">${icon('plus')}Add another page</button>`;
}

const PARTS = { bank: ['Content bank', bankPart], growth: ['Growth', growthPart] };
export function socialView() {
  return h`<header class="top"><h1>Socials</h1></header><nav class="parts halves" aria-label="Socials">${Object.entries(PARTS).map(([k, [name]]) => h`<button data-act="social" data-part="${k}" aria-pressed="${k === part}">${name}</button>`)}</nav>${PARTS[part][1]()}`;
}

export const socialActions = {
  social: (e) => { part = e.part; go('social'); },
  contentEdit: (e) => contentSheet(e.id, e.day), contentType: (e) => { type = e.type; render(true); },
  contentPosted: (e) => { db.save('content', e.id, { stage: 'Posted', posted: today() }); toast('Posted. Well done for showing up.'); },
  account: (e) => accountSheet(e.id), accountPick: (e) => { picked = e.id; render(true); }, stat: (e) => statSheet(e.account, e.id),
};
