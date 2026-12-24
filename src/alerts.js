// Reads a bank alert email and returns the transaction in it, or null.
// This file is also copied into the Google helper at build time, so it must stay
// plain JavaScript with no imports.

const LABELS = [
  'Account Number', 'Transaction Location', 'Description', 'Amount', 'Value Date',
  'Remarks', 'Time of Transaction', 'Document Number', 'Date/time', 'Credit/Debit',
  'Current Balance', 'Available Balance', 'Pending Debit', 'Pending Credit',
];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function plainText(body) {
  return String(body)
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/[\s\u00a0|*]+/g, ' ')
    .trim();
}

function fields(text) {
  const label = new RegExp('(' + LABELS.join('|') + ')\\s*:', 'gi');
  const found = [];
  let m;
  while ((m = label.exec(text))) found.push({ name: m[1].toLowerCase(), at: m.index, end: label.lastIndex });
  const out = {};
  found.forEach((f, i) => {
    let value = text.slice(f.end, i + 1 < found.length ? found[i + 1].at : f.end + 160);
    value = value.split(/The balances on this account/i)[0].trim();
    if (!(f.name in out)) out[f.name] = value;
  });
  return out;
}

const pad = (n) => String(n).padStart(2, '0');

function when(f) {
  const fcmb = /(\d{1,2})-([A-Za-z]{3})[a-z]*-(\d{4})(?:\s+(\d{1,2}:\d{2}))?/.exec(f['date/time'] || '');
  if (fcmb) {
    const month = MONTHS.indexOf(fcmb[2].toLowerCase()) + 1;
    if (month) return { date: `${fcmb[3]}-${pad(month)}-${pad(fcmb[1])}`, time: fcmb[4] || '' };
  }
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(f['value date'] || '');
  if (!iso) return null;
  const t = /(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i.exec(f['time of transaction'] || '');
  let time = '';
  if (t) {
    let hour = Number(t[1]);
    if (/pm/i.test(t[3] || '') && hour < 12) hour += 12;
    if (/am/i.test(t[3] || '') && hour === 12) hour = 0;
    time = `${pad(hour)}:${t[2]}`;
  }
  return { date: iso[0], time };
}

// The other person or business in the transaction.
export function otherParty(description, dir) {
  const d = String(description || '').replace(/^TRANSFER\s*\(([\s\S]*?)\)?$/i, '$1').trim();
  if (dir === 'in') {
    const slash = /\/\s*([^/]+)$/.exec(d);
    if (slash) return slash[1].trim();
    const from = /\bFROM\s+(.+?)(?:\s+TO\b.*)?$/i.exec(d);
    if (from) return from[1].trim();
  } else {
    const to = /\bTO\s+(.+)$/i.exec(d);
    if (to) return to[1].trim();
  }
  return d;
}

export function parseAlert(body) {
  const text = plainText(body);
  const isGt = /Guaranty Trust Bank|\bGeNS\b/i.test(text);
  const isFcmb = !isGt && /transaction that has occurred on your account/i.test(text);
  if (!isGt && !isFcmb) return null;
  const f = fields(text);
  const amount = Number((/([\d,]+(?:\.\d+)?)/.exec(f.amount || '') || [])[1]?.replace(/,/g, ''));
  const kind = isGt
    ? (/\ba (DEBIT|CREDIT) transaction/i.exec(text) || [])[1]
    : (/(debit|credit)/i.exec(f['credit/debit'] || '') || [])[1];
  const at = when(f);
  if (!amount || !kind || !at) return null;
  const dir = /credit/i.test(kind) ? 'in' : 'out';
  const desc = [f.description, f.remarks].filter(Boolean).join(' · ').slice(0, 200);
  const charge = dir === 'out' && (/TRANSACTION CHARGE|STAMP DUTY|\bVAT\b|SMS ALERT|MAINTENANCE FEE|\bLEVY\b/i.test(f.description || '')
    || /^(CHARGES?|VAT)$/i.test(f.remarks || ''));
  return {
    bank: isGt ? 'GTBank' : 'FCMB',
    dir, amount, date: at.date, time: at.time, desc,
    who: charge ? 'Bank charges' : otherParty(f.description, dir).slice(0, 80) || desc,
    charge,
  };
}
