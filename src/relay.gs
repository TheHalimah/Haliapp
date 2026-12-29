/**
 * DOAP voice for friends. It runs in your own Google account, so the friends you invite can
 * use voice without their own Groq key. They never see your key.
 *
 * It only answers people on your Friends list in DOAP. It passes on what they say or type to
 * Groq and hands back the words. It saves nothing they say, and it cannot see your email.
 *
 * KEEP THIS PRIVATE. The key below opens your DOAP.
 */
const KEY = 'PASTE_KEY';
const API_KEY = '__API_KEY__';
const PROJECT = '__PROJECT__';
const GROQ = 'https://api.groq.com/openai/v1/';
// For each friend, each day: this many recordings, and this many notes to sort. Groq's free
// limit is shared by everyone, so this leaves room for you.
const DAILY = 20;

function start() {
  if (!owner().groqKey) throw new Error('Add your Groq key in DOAP first, then run this again.');
  console.log('DOAP is ready. Now press Deploy, then New deployment.');
}

function doGet() { return ContentService.createTextOutput('DOAP voice is running.'); }

function doPost(e) {
  let result;
  try { result = handle(JSON.parse(e.postData.contents)); } catch (err) { console.error(err.message); result = { error: 'trouble' }; }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

function handle(ask) {
  const me = owner();
  if (!me.groqKey) return { error: 'owner' };
  if (ask.kind === 'check') return { data: { ready: true } };
  if (typeof ask.code !== 'string' || ask.code.length < 20 || me.codes.indexOf(ask.code) < 0) return { error: 'removed' };
  let options;
  if (ask.kind === 'hear') {
    if (typeof ask.audio !== 'string' || ask.audio.length > 5.6e6) return { error: 'long' };
    const mp4 = ask.type === 'mp4';
    const file = Utilities.newBlob(Utilities.base64Decode(ask.audio), mp4 ? 'audio/mp4' : 'audio/webm', mp4 ? 'note.m4a' : 'note.webm');
    options = { payload: { file: file, model: '__HEAR__', prompt: '__HEAR_PROMPT__' } };
  } else if (ask.kind === 'sort') {
    if (typeof ask.system !== 'string' || typeof ask.words !== 'string' || ask.system.length + ask.words.length > 40000) return { error: 'long' };
    options = { contentType: 'application/json', payload: JSON.stringify({ model: '__SORT__', temperature: 0.1, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: ask.system }, { role: 'user', content: ask.words }] }) };
  } else return { error: 'trouble' };
  if (!countOne(ask.code + ' ' + ask.kind)) return { error: 'limit' };
  const res = UrlFetchApp.fetch(GROQ + (ask.kind === 'hear' ? 'audio/transcriptions' : 'chat/completions'),
    Object.assign({ method: 'post', headers: { Authorization: 'Bearer ' + me.groqKey }, muteHttpExceptions: true }, options));
  const code = res.getResponseCode();
  if (code === 200) return { data: JSON.parse(res.getContentText()) };
  console.error('Groq answered with code ' + code);
  return { error: code === 429 ? 'busy' : code === 401 ? 'owner' : 'trouble' };
}

// Counts today's use for each friend. False when this one is over the limit.
function countOne(name) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const today = new Date().toISOString().slice(0, 10);
    let used = JSON.parse(props.getProperty('used') || '{}');
    if (used.day !== today) used = { day: today, counts: {} };
    const n = (used.counts[name] || 0) + 1;
    if (n > DAILY) return false;
    used.counts[name] = n;
    props.setProperty('used', JSON.stringify(used));
    return true;
  } finally { lock.releaseLock(); }
}

// Your Groq key and Friends list, read fresh each time so a change in DOAP counts at once.
function owner() {
  const session = signIn();
  const res = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents/users/' + session.uid
    + '/settings/main?mask.fieldPaths=groqKey&mask.fieldPaths=friends', { method: 'get', headers: { Authorization: 'Bearer ' + session.token }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('DOAP could not be read (code ' + res.getResponseCode() + ').');
  const fields = JSON.parse(res.getContentText()).fields || {};
  const friends = (fields.friends && fields.friends.arrayValue.values) || [];
  return { groqKey: fields.groqKey && fields.groqKey.stringValue, codes: friends.map((f) => f.mapValue.fields.code.stringValue) };
}

function signIn() {
  const cache = CacheService.getScriptCache();
  const kept = cache.get('session');
  if (kept) return JSON.parse(kept);
  const res = UrlFetchApp.fetch('https://securetoken.googleapis.com/v1/token?key=' + API_KEY, {
    method: 'post', payload: { grant_type: 'refresh_token', refresh_token: KEY }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('DOAP did not accept the key. Open DOAP, copy the voice helper again and paste it here.');
  const data = JSON.parse(res.getContentText());
  const session = { token: data.id_token, uid: data.user_id };
  cache.put('session', JSON.stringify(session), 3000);
  return session;
}
