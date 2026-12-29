import { initializeApp } from 'firebase/app';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, reauthenticateWithCredential, EmailAuthProvider } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, collection, doc, onSnapshot,
  query, where, getDoc, setDoc, deleteDoc, addDoc, writeBatch, arrayUnion } from 'firebase/firestore';
import { firebaseConfig } from './firebase-config.js';
import { addDays } from './logic.js';

const app = initializeApp(firebaseConfig);
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }), ignoreUndefinedProperties: true });
if (__EMULATOR__) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

const empty = () => ({ user: null, loaded: false, settings: {}, helper: null, tx: [], budgets: {}, goals: [], savings: [], subs: [], days: {}, rules: {}, later: [], habits: [], habitlog: {}, tasks: [], notes: [], content: [], accounts: [], stats: [], push: null });
export const state = empty();
let stops = [];
let notify = () => {};
let onError = () => {};
export const onChange = (fn, failed) => { notify = fn; onError = failed; };

const mine = (...path) => doc(db, 'users', auth.currentUser.uid, ...path);
const list = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));
const map = (snap) => Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));

function listen() {
  const col = (name) => collection(db, 'users', auth.currentUser.uid, name);
  const waiting = new Set();
  const on = (name, ref, apply) => {
    waiting.add(name);
    stops.push(onSnapshot(ref, (snap) => {
      apply(snap);
      waiting.delete(name);
      state.loaded = waiting.size === 0;
      notify(name);
    }, onError));
  };
  on('settings', mine('settings', 'main'), (s) => { state.settings = s.data() || {}; });
  on('helper', mine('settings', 'helper'), (s) => { state.helper = s.data() || null; });
  on('tx', query(col('tx'), where('date', '>=', addDays(new Date().toISOString().slice(0, 10), -400))), (s) => {
    state.tx = list(s).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  });
  on('budgets', col('budgets'), (s) => { state.budgets = map(s); });
  on('goals', col('goals'), (s) => { state.goals = list(s).sort((a, b) => (a.order || 0) - (b.order || 0)); });
  on('savings', col('savings'), (s) => { state.savings = list(s).sort((a, b) => b.date.localeCompare(a.date)); });
  on('subs', col('subs'), (s) => { state.subs = list(s); });
  on('days', col('days'), (s) => { state.days = map(s); });
  on('rules', col('rules'), (s) => { state.rules = Object.fromEntries(s.docs.map((d) => [d.id, d.data().cat])); });
  on('later', col('later'), (s) => { state.later = list(s); });
  on('push', mine('settings', 'push'), (s) => { state.push = s.data() || null; });
  on('habits', col('habits'), (s) => { state.habits = list(s).sort((a, b) => (a.order || 0) - (b.order || 0)); });
  on('habitlog', col('habitlog'), (s) => { state.habitlog = map(s); });
  on('tasks', col('tasks'), (s) => { state.tasks = list(s); });
  on('content', col('content'), (s) => { state.content = list(s); });
  on('accounts', col('accounts'), (s) => { state.accounts = list(s).sort((a, b) => (a.order || 0) - (b.order || 0)); });
  on('stats', col('stats'), (s) => { state.stats = list(s); });
  on('notes', col('notes'), (s) => { state.notes = list(s).sort((a, b) => (b.changed || 0) - (a.changed || 0)); });
}

onAuthStateChanged(auth, (user) => {
  stops.forEach((stop) => stop());
  stops = [];
  seen = new Map();
  Object.assign(state, empty(), { user });
  if (user) listen();
  notify('user');
});

// Writes are saved on the phone first and sent when there is internet, so the screen
// does not wait for them. A refusal by the database is reported through onError.
const run = (promise) => promise.catch(onError);
export const save = (name, id, data) => run(setDoc(mine(name, id), data, { merge: true }));
export const replace = (name, id, data) => run(setDoc(mine(name, id), data));
export const add = (name, data) => run(addDoc(collection(db, 'users', auth.currentUser.uid, name), data));
export const remove = (name, id) => run(deleteDoc(mine(name, id)));
export const saveMany = (writes) => {
  const batch = writeBatch(db);
  for (const w of writes) batch.set(w.id ? mine(w.name, w.id) : doc(collection(db, 'users', auth.currentUser.uid, w.name)), w.data, { merge: true });
  run(batch.commit());
};
// Pictures in notes and the journal. Each is its own entry, opened only when it is shown.
let seen = new Map();
export function addPicture(src) {
  const id = newId();
  seen.set(id, src);
  run(setDoc(mine('pictures', id), { src }));
  return id;
}
export const keepPicture = (id) => { if (seen.has(id)) run(setDoc(mine('pictures', id), { src: seen.get(id) })); };
export async function picture(id) {
  if (!seen.has(id)) {
    const src = (await getDoc(mine('pictures', id))).data()?.src;
    if (!/^data:image\/jpeg;base64,/.test(src || '')) throw new Error('No picture');
    seen.set(id, src);
  }
  return seen.get(id);
}
export const append = arrayUnion;
export const newId = () => doc(collection(db, 'x')).id;

export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const signUp = (email, password) => createUserWithEmailAndPassword(auth, email, password);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);
export const leave = () => signOut(auth);
export const confirmPassword = (password) => reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, password));
