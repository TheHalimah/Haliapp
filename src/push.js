// Turning reminders on and off for the phone or laptop in your hand.
import * as db from './store.js';
import { state } from './store.js';
import { need } from './ui.js';
import { to64, from64 } from './webpush.js';

const ID = 'reminder-device';
export const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const isOn = () => Boolean(localStorage.getItem(ID)) && canPush() && Notification.permission === 'granted';

// The key pair that proves a reminder really comes from the owner's own helper.
async function keys() {
  if (state.push?.priv) return state.push;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const made = { pub: to64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), priv: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d };
  db.save('settings', 'push', { ...made, first: '06:00', tz: Intl.DateTimeFormat().resolvedOptions().timeZone, site: location.origin + location.pathname });
  return made;
}

async function subscribe() {
  const { pub } = await keys();
  const { pushManager } = await navigator.serviceWorker.ready;
  let sub = await pushManager.getSubscription();
  if (sub && to64(new Uint8Array(sub.options.applicationServerKey)) !== pub) { await sub.unsubscribe(); sub = null; }
  sub ||= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: from64(pub) });
  const { endpoint, keys: { p256dh, auth } } = sub.toJSON();
  return { endpoint, p256dh, auth };
}

export async function turnOn() {
  need(canPush(), 'This browser can\u2019t show reminders. Please open Hali in Chrome.');
  need(await Notification.requestPermission() === 'granted', 'Your phone is blocking Hali\u2019s notifications. Allow them in Chrome\u2019s site settings, then try again.');
  let device;
  try { device = await subscribe(); } catch { throw new Error('Reminders could not be turned on. Check your internet and try again.'); }
  const id = localStorage.getItem(ID) || db.newId();
  db.replace('devices', id, device);
  localStorage.setItem(ID, id);
  (await navigator.serviceWorker.ready).showNotification('This is how I\u2019ll remind you', { body: 'Gently. But I won\u2019t forget.', icon: 'icon-192.png', badge: 'badge.png', tag: 'hali' });
}

export async function turnOff() {
  const id = localStorage.getItem(ID);
  localStorage.removeItem(ID);
  if (!id) return;
  // Give the database a moment to hear about it, because signing out may come next.
  await Promise.race([db.remove('devices', id), new Promise((r) => { setTimeout(r, 3000); })]);
  try { await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe(); } catch { /* already gone */ }
}

// Phones sometimes change their address for reminders, so check it each time Hali opens.
export async function refresh() {
  if (!isOn()) return;
  try { db.replace('devices', localStorage.getItem(ID), await subscribe()); } catch { /* try again next time */ }
}
