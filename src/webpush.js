// Locks a reminder so that only the owner's phone can read it, and signs it so the
// phone's push service accepts it (RFC 8291 and RFC 8292). It runs inside Google Apps
// Script, which has no TextEncoder, atob or crypto, so those are done here by hand.
import { p256 } from '@noble/curves/nist.js';
import { gcm } from '@noble/ciphers/aes.js';
import { expand, extract } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const bytes = (text) => Uint8Array.from(unescape(encodeURIComponent(text)), (c) => c.charCodeAt(0));
export const to64 = (data) => {
  let out = '';
  for (let i = 0; i < data.length; i += 3) {
    const n = (data[i] << 16) | ((data[i + 1] || 0) << 8) | (data[i + 2] || 0);
    out += [18, 12, 6, 0].slice(0, Math.min(4, data.length - i + 1)).map((s) => ABC[(n >> s) & 63]).join('');
  }
  return out;
};
export const from64 = (text) => {
  const out = [];
  let held = 0, bits = 0;
  for (const c of text.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')) {
    held = ((held << 6) | ABC.indexOf(c)) & 0xffff;
    bits += 6;
    if (bits >= 8) { bits -= 8; out.push((held >> bits) & 255); }
  }
  return Uint8Array.from(out);
};
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

// `random` is 64 fresh random bytes, `now` is in milliseconds.
export function seal(device, keys, message, random, now, site) {
  const theirs = from64(device.p256dh);
  const once = p256.utils.randomSecretKey(random.slice(0, 48));
  const mine = p256.getPublicKey(once, false);
  const salt = random.slice(48, 64);
  const shared = p256.getSharedSecret(once, theirs, true).slice(1);
  const ikm = expand(sha256, extract(sha256, shared, from64(device.auth)), join(bytes('WebPush: info\0'), theirs, mine), 32);
  const prk = extract(sha256, ikm, salt);
  const key = expand(sha256, prk, bytes('Content-Encoding: aes128gcm\0'), 16);
  const nonce = expand(sha256, prk, bytes('Content-Encoding: nonce\0'), 12);
  const body = join(salt, Uint8Array.of(0, 0, 16, 0, 65), mine, gcm(key, nonce).encrypt(join(bytes(message), Uint8Array.of(2))));
  const part = (o) => to64(bytes(JSON.stringify(o)));
  const token = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: /^https:\/\/[^/]+/.exec(device.endpoint)[0], exp: Math.floor(now / 1000) + 12 * 3600, sub: site })}`;
  const signature = to64(p256.sign(bytes(token), from64(keys.priv)));
  return { body, headers: { TTL: '10800', Urgency: 'high', 'Content-Encoding': 'aes128gcm', Authorization: `vapid t=${token}.${signature}, k=${keys.pub}` } };
}
