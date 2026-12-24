# Hali

A private life app: money, a daily check-in and journal, and a voice assistant.

The code here is public. The owner's data is not in it: that lives in a private Firebase
database that only the signed-in owner can read (`firestore.rules`).

- `src/` the app. `alerts.js` reads bank emails, `logic.js` holds the calculations, and `helper.gs` is the Google Apps Script that the app hands to its owner.
- `docs/` the built app, served by GitHub Pages. Do not edit it by hand.
- `npm run build` rebuilds `docs/`. `npm test` runs the calculation tests. `tests/app.test.js` explains how to run the browser tests.

Never commit names, balances, bank emails or API keys. The Firebase web settings are meant to be public.
