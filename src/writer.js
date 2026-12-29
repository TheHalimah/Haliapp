// The writing box in notes and the journal: formatting, colours and pictures. What is
// written is kept twice: as HTML for showing it, and as plain words for previews and search.
// HTML is only ever shown through the editor, which drops anything it does not know.
import { Editor, Mark, Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { h, $, icon, toast } from './ui.js';
import { textToHtml } from './logic.js';
import * as db from './store.js';

const INKS = { rose: 'Rose', orange: 'Orange', green: 'Green', blue: 'Blue', purple: 'Purple' };
const LINE = 34; // the height of a notebook line

const Ink = Mark.create({
  name: 'ink',
  addAttributes: () => ({ colour: { parseHTML: (el) => (el.dataset.ink in INKS ? el.dataset.ink : null), renderHTML: ({ colour }) => (colour ? { 'data-ink': colour } : {}) } }),
  parseHTML: () => [{ tag: 'span[data-ink]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
});

const Picture = Node.create({
  name: 'picture', group: 'block', atom: true, selectable: false, // so typing after a tap on a picture can't replace it
 
  addAttributes: () => ({ id: { parseHTML: (el) => el.dataset.picture, renderHTML: ({ id }) => ({ 'data-picture': id }) } }),
  parseHTML: () => [{ tag: 'figure[data-picture]' }],
  renderHTML: ({ HTMLAttributes }) => ['figure', HTMLAttributes],
  renderText: () => '[Picture]',
  addNodeView: () => ({ node, editor, getPos }) => {
    const dom = document.createElement('figure');
    dom.innerHTML = h`<p>Opening your picture</p><button type="button" class="round" aria-label="Remove this picture">${icon('close')}</button>`.toString();
    $('button', dom).addEventListener('click', () => { const from = getPos(); editor.chain().focus().deleteRange({ from, to: from + 1 }).run(); });
    db.picture(node.attrs.id).then((src) => {
      const img = new Image();
      img.alt = 'Your picture';
      // On the notebook page a picture fills whole lines, so the words after it stay on theirs.
      img.onload = () => { if (dom.closest('.lined')) dom.style.height = `${Math.ceil((img.offsetHeight + 12) / LINE) * LINE}px`; };
      img.src = src;
      $('p', dom).replaceWith(img);
    }).catch(() => { $('p', dom).textContent = 'This picture will show when you\u2019re online.'; });
    return { dom, stopEvent: (e) => Boolean(e.target.closest?.('button')), ignoreMutation: () => true };
  },
});

// Pictures are made small enough to keep in the free database, which takes up to 1 MB each.
async function shrink(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('I can\u2019t open that picture. Please try a JPG or PNG.'); }
  for (const [side, quality] of [[1400, 0.8], [1200, 0.7], [900, 0.65], [700, 0.55]]) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const src = canvas.toDataURL('image/jpeg', quality);
    if (src.length < 700_000) return src;
  }
  throw new Error('That picture is too big. Please try a smaller one.');
}

// Changes the letters of the chosen words and keeps their formatting.
const CASES = { upper: (s) => s.toUpperCase(), lower: (s) => s.toLowerCase(), first: (s, start) => { const low = s.toLowerCase(); return start ? low.replace(/\p{L}/u, (c) => c.toUpperCase()) : low; } };
function changeCase(how) {
  const { from, to, empty } = editor.state.selection;
  if (empty) return toast('Choose the words first, then tap this.');
  editor.chain().focus().command(({ tr, state }) => {
    const parts = [];
    let last = null;
    state.doc.nodesBetween(from, to, (node, pos, parent) => {
      if (!node.isText) return;
      const a = Math.max(from, pos);
      parts.push({ a, b: Math.min(to, pos + node.nodeSize), text: node.text.slice(a - pos, to - pos), marks: node.marks, start: parent !== last });
      last = parent;
    });
    // From the end, in case a letter becomes two, like ß.
    for (const p of parts.reverse()) tr.replaceWith(p.a, p.b, state.schema.text(CASES[how](p.text, p.start), p.marks));
    return true;
  }).setTextSelection({ from, to }).run();
}

let editor = null;
let bar = null;
let picking = 0; // when the phone's picture chooser was opened
export const isPicking = () => Date.now() - picking < 5 * 60e3;
export const usesEditor = (el) => Boolean(el?.closest?.('.ProseMirror'));

const tool = (name, label, face, more = '') => h`<button type="button" data-tool="${name}" aria-label="${label}" title="${label}" ${more}>${face}</button>`;
const letter = (cls, text) => h`<b class="${cls}">${text}</b>`;
// `full` is the set for notes; the journal gets the lighter one.
export const writerBar = (full) => h`<div class="tools" role="toolbar" aria-label="Formatting"><div>
    ${full && tool('style', 'Headings', letter('t-style', 'Heading'), h`aria-expanded="false"`)}
    ${tool('bold', 'Bold', letter('t-bold', 'B'))}${tool('italic', 'Italics', letter('t-italic', 'I'))}${tool('underline', 'Underline', letter('t-under', 'U'))}
    ${full && h`${tool('strike', 'Strikeout', letter('t-strike', 'S'))}${tool('bulletList', 'Bullets', icon('bullets'))}${tool('orderedList', 'Numbers', icon('numbers'))}`}
    ${tool('ink', 'Text colour', letter('t-ink', 'A'), h`aria-expanded="false"`)}${tool('picture', 'Add a picture', icon('picture'))}${tool('blockquote', 'Quote', icon('quote'))}
    ${full && tool('case', 'Upper or lower case', letter('', 'Aa'), h`aria-expanded="false"`)}${tool('undo', 'Undo', icon('undo'))}${full && tool('redo', 'Redo', icon('redo'))}</div>
  <div class="more" data-more="style" hidden>${tool('h1', 'Heading 1', 'Heading 1')}${tool('h2', 'Heading 2', 'Heading 2')}${tool('h0', 'Normal text', 'Normal')}</div>
  <div class="more" data-more="ink" hidden>${tool('ink-', 'Normal colour', h`<i></i>`)}${Object.entries(INKS).map(([k, name]) => tool(`ink-${k}`, name, h`<i data-ink="${k}"></i>`))}</div>
  <div class="more" data-more="case" hidden>${tool('case-upper', 'Upper case', 'ABC')}${tool('case-lower', 'Lower case', 'abc')}${tool('case-first', 'First letter only', 'Abc')}</div>
  <input type="file" accept="image/*" multiple hidden></div>`;

const active = {
  bold: () => editor.isActive('bold'), italic: () => editor.isActive('italic'), underline: () => editor.isActive('underline'), strike: () => editor.isActive('strike'),
  bulletList: () => editor.isActive('bulletList'), orderedList: () => editor.isActive('orderedList'), blockquote: () => editor.isActive('blockquote'),
  h1: () => editor.isActive('heading', { level: 1 }), h2: () => editor.isActive('heading', { level: 2 }), h0: () => !editor.isActive('heading'),
};
function showState() {
  if (!bar || !editor) return;
  const colour = editor.getAttributes('ink').colour || '';
  bar.querySelectorAll('[data-tool]').forEach((b) => {
    const name = b.dataset.tool;
    const on = name.startsWith('ink-') ? name === `ink-${colour}` : active[name]?.();
    if (on !== undefined) b.setAttribute('aria-pressed', on);
  });
  $('.t-ink', bar).dataset.ink = colour;
  const heading = $('.t-style', bar);
  if (heading) heading.textContent = active.h1() ? 'Heading 1' : active.h2() ? 'Heading 2' : 'Normal';
  $('[data-tool=undo]', bar).disabled = !editor.can().undo();
  const redo = $('[data-tool=redo]', bar);
  if (redo) redo.disabled = !editor.can().redo();
}
const open = (name) => bar.querySelectorAll('[data-more]').forEach((row) => {
  const on = row.dataset.more === name && row.hidden;
  row.hidden = !on;
  $(`[data-tool=${row.dataset.more}]`, bar)?.setAttribute('aria-expanded', on);
});
function use(name) {
  const [kind, what] = name.split('-');
  if (['style', 'ink', 'case'].includes(name)) return open(name);
  if (kind === 'case') return changeCase(what);
  if (name === 'picture') { picking = Date.now(); return $('input', bar).click(); }
  const run = editor.chain().focus();
  if (kind === 'ink') (what ? run.setMark('ink', { colour: what }) : run.unsetMark('ink')).run();
  else if (name === 'undo') run.undo().run();
  else if (name === 'redo') run.redo().run();
  else if (name === 'h0') run.setParagraph().run();
  else if (name === 'h1' || name === 'h2') run.toggleHeading({ level: Number(name[1]) }).run();
  else if (kind.endsWith('List')) run[name === 'bulletList' ? 'toggleBulletList' : 'toggleOrderedList']().run();
  else if (name === 'blockquote') run.toggleBlockquote().run();
  else run.toggleMark(name).run();
  if (kind === 'ink' || /^h\d$/.test(name)) open('');
}

async function addPictures(files) {
  const target = editor;
  const pictures = [...files].filter((f) => f.type.startsWith('image/'));
  if (!pictures.length) return;
  toast(pictures.length === 1 ? 'Adding your picture.' : 'Adding your pictures.');
  for (const file of pictures) {
    try {
      const id = db.addPicture(await shrink(file));
      if (target !== editor) { db.remove('pictures', id); return; }
      const { $from, empty } = target.state.selection;
      const pic = { type: 'picture', attrs: { id } };
      // On an empty line the picture takes that line; otherwise it goes under the one being written.
      const chain = target.chain().focus();
      if (empty && !$from.parent.content.size && $from.depth === 1) chain.insertContent([pic, { type: 'paragraph' }]).run();
      else chain.insertContentAt($from.depth ? $from.after(1) : target.state.selection.to, [pic, { type: 'paragraph' }]).run();
    } catch (err) { toast(err.message); }
  }
}

// Puts the editor into the page after each drawing of the screen.
export function mountWriter(el, { html, text, full, label, hint, onChange } = {}) {
  if (editor) tidyPictures([...placed].filter((id) => !picturesIn(editor.getHTML()).includes(id)));
  editor?.destroy();
  editor = null;
  bar = null;
  if (!el) return;
  bar = $('.tools');
  editor = new Editor({
    element: el, injectCSS: false, content: html || textToHtml(text),
    extensions: [StarterKit.configure({ code: false, codeBlock: false, horizontalRule: false, link: false, trailingNode: false, ...(full ? { heading: { levels: [1, 2] } } : { heading: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false }) }), Ink, Picture],
    editorProps: {
      attributes: { 'aria-label': label, 'aria-multiline': 'true', role: 'textbox', 'data-hint': hint },
      handlePaste: (_, e) => { const files = e.clipboardData?.files; if (!files?.length || e.clipboardData.getData('text/plain')) return false; addPictures(files); return true; },
      handleDrop: (_, e, __, moved) => { if (moved || !e.dataTransfer?.files.length) return false; e.preventDefault(); addPictures(e.dataTransfer.files); return true; },
    },
    onUpdate: () => {
      hintState();
      const now = written();
      picturesIn(now.html).forEach((id) => { placed.add(id); if (removed.delete(id)) db.keepPicture(id); });
      onChange(now);
    },
    onTransaction: showState,
  });
  placed = new Set(picturesIn(editor.getHTML()));
  hintState();
  showState();
  // Keep the keyboard open and the words chosen while a button is tapped.
  bar.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  bar.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  bar.addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) use(b.dataset.tool); });
  const input = $('input', bar);
  input.addEventListener('change', async () => { const files = [...input.files]; input.value = ''; await addPictures(files); picking = 0; });
  input.addEventListener('cancel', () => { picking = 0; });
}
function hintState() { editor?.view.dom.classList.toggle('empty', editor.isEmpty); }
const written = () => (editor.isEmpty ? { html: '', text: '' } : { html: editor.getHTML(), text: editor.getText({ blockSeparator: '\n' }).trim() });
// Adds spoken words at the end.
export function addWords(words) {
  if (!editor) return;
  const extra = textToHtml(words);
  if (editor.isEmpty) editor.commands.setContent(extra, { emitUpdate: true });
  else editor.commands.insertContentAt(editor.state.doc.content.size, `<p></p>${extra}`);
}

const picturesIn = (html) => [...String(html || '').matchAll(/data-picture="([\w-]+)"/g)].map((m) => m[1]);
let placed = new Set(); // every picture this editor has held
const removed = new Set(); // deleted since opening the app, in case one is pasted back
// Deletes pictures that no note or journal page uses any more.
export function tidyPictures(ids) {
  const used = new Set([...db.state.notes.map((n) => n.html), ...Object.values(db.state.days).map((d) => d.journalHtml)].flatMap(picturesIn));
  ids.filter((id) => !used.has(id)).forEach((id) => { removed.add(id); db.remove('pictures', id); });
}
// A note is on its way out: delete the pictures only it used.
export const tidyNote = (note) => { placed = new Set(); tidyPictures(picturesIn(note.html)); };
