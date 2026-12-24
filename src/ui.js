// Small helpers for building the screen. Everything put into `h` is escaped unless it
// was itself made with `h`, so text from bank emails or the assistant can't run as code.
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (v) => (v instanceof Html ? v.s : Array.isArray(v) ? v.map(show).join('') : v === false || v == null ? '' : esc(v));
export const h = (parts, ...values) => new Html(parts.reduce((s, p, i) => s + show(values[i - 1]) + p));

export const $ = (sel, root = document) => root.querySelector(sel);

const PATHS = {
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', money: 'M3 7h18v11H3zM3 11h18M7 15h3',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4', mind: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 9h6M9 13h4',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  next: 'M9 5l7 7-7 7', back: 'M15 5l-7 7 7 7', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', stop: 'M7 7h10v10H7z',
};
export const icon = (name) => new Html(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`);
// The flower from the Diary of a Phlegmatic dress.
export const flower = (cls = '') => new Html(`<svg class="flower ${cls}" viewBox="-50 -50 100 100" aria-hidden="true">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-26" rx="16" ry="20" transform="rotate(${a})"/>`).join('')}<circle r="11"/></svg>`);

let toastTimer;
export function toast(message) {
  const el = $('#toast');
  el.textContent = message;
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
