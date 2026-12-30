// Things the money, journal and plan screens all use.
import { toast } from './ui.js';
import * as L from './logic.js';

export const today = () => L.dayKey();
export const nice = (key, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => L.fromKey(key).toLocaleDateString('en-GB', opts);
export const fail = (message) => toast(message, 'worried');
// "today", "tomorrow", "yesterday" or a date.
export const soon = (key) => ({ [L.addDays(today(), -1)]: 'Yesterday', [today()]: 'Today', [L.addDays(today(), 1)]: 'Tomorrow' }[key] || nice(key));
