// Letting a few friends use voice through the owner's Groq key. The owner runs relay.gs in
// their own Google account; each friend gets an invite link holding its address and a code.
import * as db from './store.js';
import { state } from './store.js';
import { h, icon, toast, sheet, field, need } from './ui.js';
import * as voice from './voice.js';
import { fail } from './shared.js';
import relaySource from './relay.gs';

const friends = () => state.settings.friends || [];
const invite = (f) => `${location.origin}${location.pathname}#voice=${state.settings.relay}=${f.code}`;
const newCode = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function copy(text, said) {
  try { await navigator.clipboard.writeText(text); toast(said); } catch { fail('Your browser blocked copying. Please try in Chrome.'); }
}

export const friendsStatus = () => (!state.settings.relay ? 'Not set up yet' : friends().map((f) => f.name).join(', ') || 'Nobody added yet');
export function friendsBody() {
  const ready = state.settings.relay;
  return h`<p>Friends can use voice in their own DOAP without a Groq key. It goes through yours, and they never see it.</p>
    ${ready ? h`${friends().length > 0 && h`<ul class="list">${friends().map((f) => h`<li><b>${f.name}</b><div class="actions"><button class="btn small quiet" data-act="copyInvite" data-code="${f.code}">Copy invite</button><button class="link" data-act="removeFriend" data-code="${f.code}">Remove</button></div></li>`)}</ul>`}
      <form data-form="friend">${field('Friend\u2019s name', 'friend', '', 'maxlength="40" autocomplete="off" required')}<button class="btn small">Add friend</button></form><p class="muted">Send each friend their own invite. Everyone shares your free Groq limit, so each friend gets 20 recordings a day.</p>`
    : h`<p>First, set it up once on your laptop: copy the voice helper, paste it into a new project at script.google.com, run \u201cstart\u201d, then deploy it as a web app.</p><button class="btn small" data-act="copyRelay">Copy the voice helper</button><p class="muted">The copied text contains a private key to your DOAP. Paste it only into your own Google Apps Script. Never send it to anyone.</p>`}
    <form data-form="relay">${field(ready ? 'Web app address, if it ever changes' : 'Then paste the web app address here', 'relay', '', 'inputmode="url" autocomplete="off" placeholder="https://script.google.com/" required')}<button class="btn small quiet">Save address</button></form>${ready && h`<button class="link" data-act="copyRelay">Copy the voice helper again</button>`}`;
}

// A friend has opened their invite link.
export function acceptInvite(relay, code) {
  if (!/^[\w-]{20,}$/.test(relay || '') || !/^[0-9a-f]{32}$/.test(code || '')) return fail('That invite link is not complete. Please ask for it again.');
  if (state.settings.groqKey) return fail('You already have voice, with your own Groq key.');
  sheet('Turn on voice?', h`<p>Your friend is sharing their voice helper with you, so you can talk to DOAP and speak your journal.</p><p>What you record, and anything you ask DOAP to sort, passes through your friend\u2019s Google account to a company called Groq, which turns it into text. The helper does not save it.</p><p class="muted">Only say yes if you know who sent you this link.</p><button class="btn wide">${icon('mic')}Turn on voice</button>`,
    () => { db.save('settings', 'main', { shared: { relay, code } }); toast('Voice is on.'); });
}

export const friendActions = {
  copyRelay: () => copy(relaySource.replace('PASTE_KEY', db.auth.currentUser.refreshToken), 'Copied. Now paste it into Google Apps Script.'),
  copyInvite: (e) => copy(invite(friends().find((f) => f.code === e.code)), 'Copied. Send it only to that friend.'),
  removeFriend: (e) => {
    const f = friends().find((x) => x.code === e.code);
    sheet(`Remove ${f.name}?`, h`<p>${f.name} keeps their DOAP and everything in it. Only voice through your key stops.</p><button class="btn wide">Remove</button>`, () => { db.save('settings', 'main', { friends: friends().filter((x) => x.code !== f.code) }); toast('Removed.'); });
  },
  voiceOff: () => { db.save('settings', 'main', { shared: null }); toast('Voice is off.'); },
};
export const friendForms = {
  relay: async (f, form) => {
    const relay = f.get('relay').trim().match(/^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/([\w-]{20,})\/exec$/)?.[1];
    need(relay, 'That is not the web app address. It starts with https://script.google.com and ends with /exec.');
    await voice.checkRelay(relay);
    db.save('settings', 'main', { relay });
    form.reset();
    toast('It works. Now add a friend.');
  },
  friend: (f, form) => {
    const name = f.get('friend').trim();
    need(name, 'Please type your friend\u2019s name.');
    db.save('settings', 'main', { friends: [...friends(), { name, code: newCode() }] });
    form.reset();
    document.activeElement?.blur();
    toast(`${name} is added. Copy the invite and send it.`);
  },
};
