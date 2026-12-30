// Small helpers for building the screen. Everything put into `h` is escaped unless it
// was itself made with `h`, so text from bank emails or the assistant can't run as code.
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (v) => (v instanceof Html ? v.s : Array.isArray(v) ? v.map(show).join('') : v === false || v == null ? '' : esc(v));
export const h = (parts, ...values) => new Html(parts.reduce((s, p, i) => s + show(values[i - 1]) + p));

export const $ = (sel, root = document) => root.querySelector(sel);

const PATHS = {
  bullets: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01', numbers: 'M10 6h10M10 12h10M10 18h10M4 4.500l1.500-1v5M3.800 14.500c.300-1.500 2.700-1.500 2.700 0 0 1-2.700 2-2.700 3.500h2.900', quote: 'M9.500 7C6.500 8 5 10 5 13v4h5v-5H7.500M18.500 7c-3 1-4.500 3-4.500 6v4h5v-5h-2.500', picture: 'M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15.500 9h.01', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', money: 'M3 7h18v11H3zM3 11h18M7 15h3',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4', mind: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 9h6M9 13h4',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  next: 'M9 5l7 7-7 7', back: 'M15 5l-7 7 7 7', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', stop: 'M7 7h10v10H7z',
  check: 'M5 12.500l4.500 4.500L19 7.500', list: 'M4 6l1.500 1.500L8 5M11 6.500h9M4 12l1.500 1.500L8 11M11 12.500h9M4 18l1.500 1.500L8 17M11 18.500h9', moon: 'M19 14.500A7.500 7.500 0 0 1 9.500 5 7.500 7.500 0 1 0 19 14.500z', book: 'M12 6.500C10 5 7 5 4 5.500v13c3-.500 6-.500 8 1 2-1.500 5-1.500 8-1v-13c-3-.500-6-.500-8 1zM12 6.500v13', drop: 'M12 3.500c3.500 4 6 7 6 10a6 6 0 0 1-12 0c0-3 2.500-6 6-10z', pen: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3', walk: 'M13 4.500h.01M9 21l3-6-2.500-3 1-4.500 3 2 3 1M12 15l3 2 1 4M10.500 7.500L7.500 9v3', star: 'M12 4l2.300 5 5.500.600-4.100 3.700 1.200 5.400L12 16l-4.900 2.700 1.200-5.400L4.200 9.600 9.700 9z', people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.500 19a5.500 5.500 0 0 1 11 0M16 5.500a3 3 0 0 1 0 5M17 14a5.500 5.500 0 0 1 3.500 5', bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500h4',
  cart: 'M4 5h2l2 10h9l2-7H7M9 19h.01M16 19h.01', play: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8.500v7l5.500-3.500z', wifi: 'M4 10a12 12 0 0 1 16 0M7 13.500a7.500 7.500 0 0 1 10 0M12 17.500h.01',
  car: 'M5 16v-4l2-5h10l2 5v4zM5 12h14M8 16v2M16 16v2', cup: 'M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h2a2 2 0 0 1 0 5h-2', gift: 'M4 9h16v4H4zM6 13v7h12v-7M12 9v11M12 9c-5 0-5-5-2-5 2 0 2 5 2 5s0-5 2-5c3 0 3 5-2 5',
  film: 'M4 6h16v12H4zM8 6v12M16 6v12M4 12h16', face: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20a7.500 7.500 0 0 1 15 0', laugh: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9 10h.01M15 10h.01M8 13.500h8a4 4 0 0 1-8 0', text: 'M5 7V5h14v2M12 5v14M9.500 19h5', cards: 'M4 8h11v11H4zM8 8V5h12v11h-5',
  heart: 'M12 20C5 15 3 12 3 9a4.500 4.500 0 0 1 9-1 4.500 4.500 0 0 1 9 1c0 3-2 6-9 11z', bag: 'M4 8h16v11H4zM9 8V5h6v3', coin: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v8M9 12h6',
};
export const icon = (name) => new Html(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`);
// The flower from the Diary of a Phlegmatic dress.
// With a `mood` it also gets a face, and is called Daisy.
const EYES = '<g class="eyes"><circle class="eye" cx="-4.8" cy="-2" r="1.9"/><circle class="eye" cx="4.8" cy="-2" r="1.9"/></g>';
const CHEEKS = '<circle class="cheek" cx="-8.5" cy="2.8" r="2"/><circle class="cheek" cx="8.5" cy="2.8" r="2"/>';
const FACES = {
  happy: `${CHEEKS}${EYES}<path class="mouth" d="M-4 3.5Q0 8 4 3.5"/>`,
  sleepy: `${CHEEKS}<path class="shut" d="M-7.300-2q2.500 2.500 5 0M2.300-2q2.500 2.500 5 0"/><path class="mouth" d="M-2 4.500q2 2 4 0"/>`,
  worried: `${EYES}<path class="mouth" d="M-3.500 6.500Q0 3 3.500 6.500"/>`,
};
export const flower = (cls = '', mood = '') => new Html(`<svg class="flower ${cls}" viewBox="-50 -50 100 100" aria-hidden="true">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-26" rx="16" ry="20" transform="rotate(${a})"/>`).join('')}<circle r="${mood ? 15 : 11}"/>${FACES[mood] || ''}</svg>`);

let toastTimer;
export function toast(message, mood = 'happy') {
  const el = $('#toast');
  el.innerHTML = h`${flower('', mood)}<span>${message}</span>`.s;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 4200);
}

// Opens a sheet from the bottom of the screen. `onSubmit` gets the form values; returning
// false (or throwing) keeps the sheet open.
export function sheet(title, body, onSubmit, onOpen) {
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = h`<form method="dialog"><header><h2>${title}</h2><button type="button" class="round" data-close aria-label="Close">${icon('close')}</button></header>${body}<p class="error" role="alert"></p></form>`.s;
  document.body.append(dialog);
  const close = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('[data-close]')) close(); });
  dialog.addEventListener('input', () => { $('.error', dialog).textContent = ''; });
  $('form', dialog).addEventListener('submit', async (e) => {
    e.preventDefault();
    const error = $('.error', dialog);
    error.textContent = '';
    try {
      if (await onSubmit?.(new FormData(e.target), e.submitter, dialog) !== false) close();
    } catch (err) { error.textContent = err.message; }
  });
  dialog.showModal();
  onOpen?.(dialog, close);
  return dialog;
}

export const field = (label, name, value = '', attrs = '') => h`<label class="field"><span>${label}</span><input name="${name}" value="${value}" ${new Html(attrs)}></label>`;
export const select = (label, name, options, value) => h`<label class="field"><span>${label}</span><select name="${name}">${options.map((o) => h`<option ${o === value ? new Html('selected') : ''}>${o}</option>`)}</select></label>`;
export const scale = (name, label, low, high, value) => h`<fieldset class="scale"><legend>${label}</legend><div>${[1, 2, 3, 4, 5].map((n) => h`<label><input type="radio" name="${name}" value="${n}" ${n === value ? new Html('checked') : ''}><span>${n}</span></label>`)}</div><p><span>${low}</span><span>${high}</span></p></fieldset>`;
export const chips = (name, options, chosen = [], type = 'checkbox') => h`<div class="chips">${options.map((o) => h`<label><input type="${type}" name="${name}" value="${o}" ${chosen.includes(o) ? new Html('checked') : ''}><span>${o}</span></label>`)}</div>`;
export const need = (ok, message) => { if (!ok) throw new Error(message); };
