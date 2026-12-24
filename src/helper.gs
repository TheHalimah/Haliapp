/**
 * Hali's helper. It runs in your own Google account, every 5 minutes, and does two jobs.
 * 1. It looks for alert emails from GTBank and FCMB, and copies the amount, date and name
 *    into your Hali. It does not copy balances or account numbers, and it never sends,
 *    changes or deletes email.
 * 2. It sends your reminders to the phones where you turned them on in Hali.
 *
 * To start it: choose "start" at the top, then press Run.
 * KEEP THIS PRIVATE. The key below opens your Hali.
 */
const KEY = 'PASTE_KEY';
const API_KEY = '__API_KEY__';
const PROJECT = '__PROJECT__';
const SENDERS = /@([\w-]+\.)*(gtbank|gtcoplc|fcmb)\.(com|com\.ng|ng)>?\s*$/i;

function start() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  PropertiesService.getScriptProperties().deleteAllProperties();
  ScriptApp.newTrigger('check').timeBased().everyMinutes(5).create();
  check();
  console.log('Hali is connected. You can close this page.');
}

function check() {
  const props = PropertiesService.getScriptProperties();
  const started = Date.now();
  const session = signIn();
  const problems = [];
  // One job failing must not stop the other.
  [readBank, remind].forEach((job) => {
    try { const problem = job(session, props, started); if (problem) problems.push(problem); } catch (e) { problems.push(e.message + ' Please tell Claude.'); }
  });
  send(session, 'patch', 'settings/helper', { last: started, version: 2, problem: problems.join(' ') });
}

function readBank(session, props, started) {
  const since = Number(props.getProperty('since') || 0);
  const found = [];
  let unread = 0;
  const search = '(from:gtbank OR from:gtcoplc OR from:fcmb) newer_than:' + (since ? '2d' : '30d');
  for (let page = 0; page < 10; page++) {
    const threads = GmailApp.search(search, page * 50, 50);
    GmailApp.getMessagesForThreads(threads).forEach((messages) => messages.forEach((m) => {
      // Look back an hour each time, in case an email arrived late. Repeats are skipped below.
      if (m.getDate().getTime() < since - 3600e3 || !SENDERS.test(m.getFrom())) return;
      const body = m.getBody();
      const alert = parseAlert(body);
      if (alert) found.push(Object.assign({ id: 'mail-' + m.getId() }, alert));
      else if (/transaction (that has )?occurred/i.test(plainText(body))) unread++;
    }));
    if (threads.length < 50) break;
  }
  found.forEach((t) => addOnce(session, t));
  props.setProperty('since', String(started));
  return unread ? unread + ' bank email(s) could not be read. Please tell Claude.' : '';
}

// Sends one reminder at each reminder time while something is still open, plus any task
// that has its own time.
function remind(session, props, started) {
  const push = read(session, 'settings/push');
  if (!push) return '';
  const now = Utilities.formatDate(new Date(started), push.tz, 'yyyy-MM-dd HH:mm').split(' ');
  const day = now[0];
  const minutes = minutesOf(now[1]);
  if (minutes >= QUIET_FROM) return '';
  const tasks = openTasks(session);
  const messages = timedTasks(tasks, day, props.getProperty('timedDay') === day ? Number(props.getProperty('timedAt')) : minutes - 6, minutes);
  props.setProperty('timedDay', day);
  props.setProperty('timedAt', String(minutes));
  const slots = slotsFrom(push.first);
  const slot = slots.filter((m) => m <= minutes).pop();
  if (slot !== undefined && props.getProperty('slot') !== day + ' ' + slot) {
    const logs = {};
    weekDays(day).forEach((d) => { if (d <= day) logs[d] = read(session, 'habitlog/' + d) || {}; });
    const today = read(session, 'days/' + day);
    const habits = all(session, 'habits').sort((a, b) => (a.order || 0) - (b.order || 0));
    const due = nudge({ habits: habits, logs: logs, tasks: tasks.filter((t) => !messages.some((m) => m.tag === 'task-' + t.id)), day: day, minutes: minutes, first: push.first, last: props.getProperty('slot'), checkedIn: Boolean(today && today.checkin) });
    if (due && due.message) messages.push(due.message);
    props.setProperty('slot', day + ' ' + slot);
  }
  if (messages.length) all(session, 'devices').forEach((device) => messages.forEach((m) => deliver(session, push, device, m, started)));
  return '';
}

function deliver(session, push, device, message, now) {
  const random = [];
  while (random.length < 64) Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + push.priv).forEach((b) => random.push(b & 255));
  const sealed = HaliPush.seal(device, push, JSON.stringify(message), Uint8Array.from(random), now, push.site);
  const code = UrlFetchApp.fetch(device.endpoint, {
    method: 'post', contentType: 'application/octet-stream', headers: sealed.headers, muteHttpExceptions: true,
    payload: Array.from(sealed.body, (b) => (b > 127 ? b - 256 : b)),
  }).getResponseCode();
  // The phone has turned reminders off, so forget it.
  if (code === 404 || code === 410) request(session, 'delete', 'devices/' + device.id);
  else if (code >= 300) throw new Error('A reminder could not be sent (code ' + code + ').');
}

function signIn() {
  const res = UrlFetchApp.fetch('https://securetoken.googleapis.com/v1/token?key=' + API_KEY, {
    method: 'post', payload: { grant_type: 'refresh_token', refresh_token: KEY }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('Hali did not accept the key. Open Hali, copy the helper again and paste it here.');
  const data = JSON.parse(res.getContentText());
  return { token: data.id_token, uid: data.user_id };
}

const value = (v) => typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { doubleValue: v } : { stringValue: String(v) };

function request(session, method, path, body) {
  const options = { method: method, contentType: 'application/json', headers: { Authorization: 'Bearer ' + session.token }, muteHttpExceptions: true };
  if (body) options.payload = JSON.stringify(body);
  return UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents/users/' + session.uid + (path[0] === ':' ? '' : '/') + path, options);
}
function send(session, method, path, data, query) {
  const fields = {};
  Object.keys(data).forEach((k) => { fields[k] = value(data[k]); });
  return request(session, method, path + (query || ''), { fields: fields });
}

const plain = (v) => 'mapValue' in v ? plainAll(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(plain)
  : 'integerValue' in v ? Number(v.integerValue) : 'nullValue' in v ? null : v[Object.keys(v)[0]];
const plainAll = (fields) => { const out = {}; Object.keys(fields || {}).forEach((k) => { out[k] = plain(fields[k]); }); return out; };
const plainDoc = (d) => Object.assign(plainAll(d.fields), { id: d.name.split('/').pop() });
function answer(res) {
  if (res.getResponseCode() !== 200) throw new Error('Hali could not be read (code ' + res.getResponseCode() + ').');
  return JSON.parse(res.getContentText());
}
function read(session, path) {
  const res = request(session, 'get', path);
  return res.getResponseCode() === 404 ? null : plainDoc(answer(res));
}
const all = (session, name) => (answer(request(session, 'get', name + '?pageSize=200')).documents || []).map(plainDoc);
const openTasks = (session) => answer(request(session, 'post', ':runQuery', { structuredQuery: { from: [{ collectionId: 'tasks' }],
  where: { fieldFilter: { field: { fieldPath: 'open' }, op: 'EQUAL', value: { booleanValue: true } } } } })).filter((r) => r.document).map((r) => plainDoc(r.document));

// Creates the transaction only if it isn't there yet, so your own changes are never overwritten.
function addOnce(session, t) {
  const data = { bank: t.bank, dir: t.dir, amount: t.amount, date: t.date, time: t.time, who: t.who, desc: t.desc, charge: t.charge, source: 'email' };
  const code = send(session, 'post', 'tx', data, '?documentId=' + t.id).getResponseCode();
  if (code !== 200 && code !== 409) throw new Error('Hali could not save a transaction (code ' + code + ').');
}

__ALERTS__
__REMINDERS__
// The rest is standard encryption code, so that only your phone can read a reminder.
__WEBPUSH__
