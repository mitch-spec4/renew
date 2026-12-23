// Loads an app page in jsdom with a fake Android bridge, so the app can be tested without a phone.
const { JSDOM } = require('jsdom');
const fs = require('fs'), path = require('path');
module.exports = async function load(app, opts = {}) {
  const root = path.join(__dirname, '..');
  const www = f => fs.existsSync(path.join(root, app, 'www', f)) ? path.join(root, app, 'www', f) : path.join(root, 'shell', 'web', f);
  let html = fs.readFileSync(www('index.html'), 'utf8');
  html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, f) => `<script>${fs.readFileSync(www(f), 'utf8')}${f === 'config.js' ? 'APP_CONFIG.auth=' + JSON.stringify(opts.auth || { provider: 'none' }) + (opts.updates ? ';APP_CONFIG.updates=' + JSON.stringify(opts.updates) : '') : ''}<\/script>`);
  const calls = [], errors = [];
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/index.html',
    beforeParse(w) {
      w.__calls = calls;
      const ctx = new Proxy({}, { get: (t, k) => k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop() { } }) : (typeof k === 'string' ? (t[k] ?? (() => { })) : undefined), set: (t, k, v) => { t[k] = v; return true; } });
      w.HTMLCanvasElement.prototype.getContext = () => ctx;
      w.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,iVBORw0KGgo=';
      if (opts.idb) { const f = require('fake-indexeddb'); w.indexedDB = f.indexedDB; w.IDBKeyRange = f.IDBKeyRange; }
      if (opts.fetch) w.fetch = opts.fetch;
      w.confirm = () => true;
      w.scrollTo = () => { }; w.HTMLElement.prototype.scrollIntoView = () => { };
      if (opts.storage) for (const [k, v] of Object.entries(opts.storage)) w.localStorage.setItem(k, v);
      const answers = opts.answers || {};
      const rec = (name) => (...a) => { calls.push([name, ...a]); };
      w.Native = {
        info: () => JSON.stringify({ platform: 'android', version: '1.0', sdk: 34, secure: true, notify: opts.notify !== false }),
        share: rec('share'), shareFile: rec('shareFile'), copy: rec('copy'), open: rec('open'), toast: rec('toast'), vibrate: rec('vibrate'),
        setReminders: rec('setReminders'), setWidget: rec('setWidget'),
        speech: (cb, p) => { calls.push(['speech', p]); setTimeout(() => w.__native.done(cb, answers.speech || { text: '' }), 5); },
        pickContact: cb => { calls.push(['pickContact']); setTimeout(() => w.__native.done(cb, answers.contact || { error: 'cancelled' }), 5); },
        saveFile: (cb, n, m, c) => { calls.push(['saveFile', n, m, c]); setTimeout(() => w.__native.done(cb, { ok: true }), 5); },
        unlock: (cb, t) => { calls.push(['unlock', t]); setTimeout(() => w.__native.done(cb, answers.unlock || { ok: true }), 5); },
        askNotifications: cb => { calls.push(['askNotifications']); setTimeout(() => w.__native.done(cb, answers.notify !== false), 5); }
      };
      w.addEventListener('error', e => errors.push(e.message));
    }
  });
  const w = dom.window;
  w.document.fonts = { ready: Promise.resolve() };
  const wait = ms => new Promise(r => setTimeout(r, ms || 20));
  const $ = id => w.document.getElementById(id);
  const click = el => { (typeof el === 'string' ? $(el) : el).dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  const type = (el, v) => { el = typeof el === 'string' ? $(el) : el; el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const submit = id => $(id).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  return { dom, w, $, click, type, submit, wait, calls, errors, last: n => calls.filter(c => c[0] === n).slice(-1)[0] };
};
