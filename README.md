# DOAP (Diary of a Phlegmatic)

A private life app: money, a daily check-in and journal, habits, tasks, notes, gentle reminders, and a voice assistant.

The code here is public. The owner's data is not in it: that lives in a private Firebase
database that only the signed-in owner can read (`firestore.rules`).

- `src/` the app. `alerts.js` reads bank emails, `logic.js` holds the calculations, `reminders.js` decides what to remind about and when, `webpush.js` encrypts reminders for the phone, and `helper.gs` is the Google Apps Script that the app hands to its owner.
- `src/calendar.js` is the calendar: tasks, content and subscriptions by month, week and day.
- `src/socials.js` is the content bank and the growth page.
- `src/friends.js` and `src/relay.gs` let invited friends use voice through the owner's Groq key. The relay runs in the owner's Google account, so the key never reaches a friend's browser.
- `src/whimsy.js` and `src/whimsy.css` are the playful extras: Daisy, today's garden and petals. They only add to a page.
- `src/wide.css` is the computer layout, from 1000px wide: the menu becomes a floating panel and pages become dashboards. `.pc` marks what only a computer shows. `tests/wide.test.js` covers it.
- `docs/` the built app, served by GitHub Pages. Do not edit it by hand.
- `npm run build` rebuilds `docs/`. `npm test` runs the calculation tests. `tests/app.test.js` explains how to run the browser tests; `tests/calendar.test.js` covers the calendar; `tests/plan.test.js` covers habits, tasks, notes and reminders.

Never commit names, balances, bank emails or API keys. The Firebase web settings are meant to be public.
