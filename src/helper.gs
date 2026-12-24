/**
 * Hali's bank email helper. It runs in your own Google account.
 * Every 10 minutes it looks for alert emails from GTBank and FCMB, and copies the
 * amount, date and name into your Hali. It does not copy balances or account numbers,
 * and it never sends, changes or deletes email.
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
  ScriptApp.newTrigger('check').timeBased().everyMinutes(10).create();
  const added = check();
  console.log('Hali is connected. Transactions found in the last 30 days: ' + added);
}

function check() {
  const props = PropertiesService.getScriptProperties();
  const since = Number(props.getProperty('since') || 0);
  const started = Date.now();
  const session = signIn();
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
  const problem = unread ? unread + ' bank email(s) could not be read. Please tell Claude.' : '';
  send(session, 'patch', 'settings/helper', { last: started, problem: problem });
  props.setProperty('since', String(started));
  return found.length;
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

function send(session, method, path, data, query) {
  const fields = {};
  Object.keys(data).forEach((k) => { fields[k] = value(data[k]); });
  return UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents/users/' + session.uid + '/' + path + (query || ''), {
    method: method, contentType: 'application/json', payload: JSON.stringify({ fields: fields }),
    headers: { Authorization: 'Bearer ' + session.token }, muteHttpExceptions: true,
  });
}

// Creates the transaction only if it isn't there yet, so your own changes are never overwritten.
function addOnce(session, t) {
  const data = { bank: t.bank, dir: t.dir, amount: t.amount, date: t.date, time: t.time, who: t.who, desc: t.desc, charge: t.charge, source: 'email' };
  const code = send(session, 'post', 'tx', data, '?documentId=' + t.id).getResponseCode();
  if (code !== 200 && code !== 409) throw new Error('Hali could not save a transaction (code ' + code + ').');
}

__ALERTS__
