// Light or dark, the colours, and the journal's handwriting. Kept on the device too, so
// Hali opens in the right colours before the data has loaded.
import { h, icon } from './ui.js';

const MODES = { light: 'Light', dark: 'Dark', auto: 'Match my phone' };
const COLOURS = { butter: 'Butter', blush: 'Butter and blush', lilac: 'Butter and lilac' };
const HANDS = { bubbly: 'Bubbly', neat: 'Neat', quick: 'Quick', joined: 'Joined-up' };
const system = matchMedia('(prefers-color-scheme: dark)');
let look = {};
try { look = JSON.parse(localStorage.getItem('look')) || {}; } catch { /* first visit */ }
const pick = (options, value) => (value in options ? value : Object.keys(options)[0]);

export function applyLook(saved = look) {
  look = { mode: pick(MODES, saved.mode), colour: pick(COLOURS, saved.colour), hand: pick(HANDS, saved.hand) };
  localStorage.setItem('look', JSON.stringify(look));
  const dark = look.mode === 'dark' || (look.mode === 'auto' && system.matches);
  Object.assign(document.documentElement.dataset, { mode: dark ? 'dark' : 'light', colour: look.colour, hand: look.hand });
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
}
system.addEventListener('change', () => applyLook());

const options = (name, list, inside) => h`<div class="looks ${name}">${Object.entries(list).map(([k, label]) => h`<button data-act="look" data-name="${name}" data-value="${k}" aria-pressed="${look[name] === k}">${inside(k)}<span>${label}</span></button>`)}</div>`;
export const lookPicker = () => h`<section class="card"><h2>How Hali looks</h2>
  ${options('mode', MODES, () => '')}
  <h3>Colours</h3>${options('colour', COLOURS, (k) => h`<i class="swatch" data-colour="${k}"><b></b><b></b><b></b></i>`)}
  <h3>Journal handwriting</h3>${options('hand', HANDS, (k) => h`<i class="sample" data-hand="${k}">Dear me</i>`)}</section>`;
export const changeLook = (name, value) => { applyLook({ ...look, [name]: value }); return look; };
