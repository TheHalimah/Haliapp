// Builds the app into docs/, which GitHub Pages serves. `node build.js test` builds a
// copy into test-build/ that talks to the local Firebase emulators instead.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { firebaseConfig } from './src/firebase-config.js';

const testing = process.argv[2] === 'test';
const out = testing ? 'test-build' : 'docs';
rmSync(out, { recursive: true, force: true });
mkdirSync(out);

const webpush = await build({ entryPoints: ['src/webpush.js'], bundle: true, minify: true, format: 'iife', globalName: 'HaliPush', target: 'es2020', charset: 'ascii', legalComments: 'none', write: false });
const shared = (file) => () => readFileSync(file, 'utf8').replace(/^export /gm, '');
const helper = readFileSync('src/helper.gs', 'utf8')
  .replace('__API_KEY__', firebaseConfig.apiKey).replace('__PROJECT__', firebaseConfig.projectId)
  .replace('__ALERTS__', shared('src/alerts.js')).replace('__REMINDERS__', shared('src/reminders.js')).replace('__WEBPUSH__', () => webpush.outputFiles[0].text);

const { HEAR, HEAR_PROMPT, SORT } = Object.fromEntries([...readFileSync('src/voice.js', 'utf8').matchAll(/^export const (HEAR|HEAR_PROMPT|SORT) = '(.*)';$/gm)].map((m) => [m[1], m[2]]));
const relay = readFileSync('src/relay.gs', 'utf8').replace('__API_KEY__', firebaseConfig.apiKey).replace('__PROJECT__', firebaseConfig.projectId)
  .replace('__HEAR__', HEAR).replace('__HEAR_PROMPT__', HEAR_PROMPT).replace('__SORT__', SORT);

await build({
  entryPoints: ['src/app.js'], bundle: true, minify: !testing, format: 'esm', target: 'es2022', outdir: out, legalComments: 'none',
  loader: { '.woff2': 'file', '.woff': 'empty' }, assetNames: '[name]', define: { __EMULATOR__: String(testing) },
  plugins: [{ name: 'helper', setup: (b) => b.onLoad({ filter: /\.gs$/ }, ({ path }) => ({ contents: path.endsWith('relay.gs') ? relay : helper, loader: 'text' })) }],
});
cpSync('public', out, { recursive: true });
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://api.groq.com https://script.google.com https://script.googleusercontent.com; object-src 'none'; base-uri 'none'; form-action 'none'">`;
writeFileSync(`${out}/index.html`, readFileSync('src/index.html', 'utf8').replace('__CSP__', testing ? '' : csp));
const files = readdirSync(out).filter((f) => !f.startsWith('.'));
const hash = createHash('sha256');
files.forEach((f) => hash.update(readFileSync(`${out}/${f}`)));
writeFileSync(`${out}/sw.js`, readFileSync('src/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 10)).replace('__FILES__', JSON.stringify(['./', ...files])));
