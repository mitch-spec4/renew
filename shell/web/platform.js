/*
 * platform.js — one place for everything outside the app's own logic.
 * On the phone it talks to the Android shell through window.Native; in a normal browser it falls
 * back to web features, so the same page also runs as a website.
 *
 * Ready for publishing later: storage, sign-in, cloud sync and email all go through the
 * adapters below, configured in config.js. Today they run on the phone only (provider "none").
 */
(function () {
  'use strict';
  const N = window.Native || null;
  const CFG = Object.assign({ appId: 'app', cloud: { provider: 'none' }, auth: { provider: 'none' }, email: { provider: 'mailto' } }, window.APP_CONFIG || {});
  const waiting = {};
  let seq = 0;
  const listeners = { back: [], resume: [], pause: [], focus: [] };

  function call(method, ...args) {
    return new Promise(res => {
      const id = 'cb' + (++seq);
      waiting[id] = res;
      try { N[method](id, ...args); } catch (e) { delete waiting[id]; res({ error: 'unavailable' }); }
    });
  }

  window.__native = {
    done(id, payload) { const f = waiting[id]; delete waiting[id]; if (f) f(payload); },
    back() { for (const f of listeners.back.slice().reverse()) { if (f()) return true; } return false; },
    resume() { listeners.resume.forEach(f => f()); },
    pause() { listeners.pause.forEach(f => f()); },
    focus(id) { listeners.focus.forEach(f => f(id)); }
  };

  // ---------- local storage (phone) ----------
  const store = {
    get(key, def) { try { const v = localStorage.getItem(CFG.appId + ':' + key); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(key, val) { try { localStorage.setItem(CFG.appId + ':' + key, JSON.stringify(val)); } catch (e) { } sync.push(key, val); },
    del(key) { try { localStorage.removeItem(CFG.appId + ':' + key); } catch (e) { } }
  };

  // ---------- bigger files such as photos (IndexedDB) ----------
  let dbp = null;
  function idb() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('no indexedDB'));
      const r = indexedDB.open(CFG.appId + '-files', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  function tx(mode, fn) {
    return idb().then(db => new Promise((res, rej) => {
      const t = db.transaction('files', mode); const s = t.objectStore('files');
      const r = fn(s); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error);
    }));
  }
  const files = {
    put: (id, data) => tx('readwrite', s => s.put(data, id)),
    get: id => tx('readonly', s => s.get(id)),
    del: id => tx('readwrite', s => s.delete(id)),
    keys: () => tx('readonly', s => s.getAllKeys())
  };

  // ---------- account ----------
  // Supabase Auth over its web API: set auth: { provider: 'supabase', url, key } in config.js (key = the publishable key).
  // Only the name and email are kept on the phone, never the password.
  const NOBODY = { id: 'local', name: '', email: '', local: true };
  async function authCall(path, body) {
    let r, d = {};
    try {
      r = await fetch(CFG.auth.url.replace(/\/$/, '') + '/auth/v1/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.auth.key }, body: JSON.stringify(body) });
    } catch (e) { throw new Error('No connection. Check your internet and try again.'); }
    try { d = await r.json(); } catch (e) { }
    if (r.ok) return d;
    const code = d.error_code || d.error || '';
    throw new Error({
      invalid_credentials: 'That email and password do not match.', invalid_grant: 'That email and password do not match.',
      email_not_confirmed: 'Open the link we emailed you first, then sign in.',
      user_already_exists: 'That email already has an account. Sign in instead.', email_exists: 'That email already has an account. Sign in instead.',
      weak_password: 'Pick a stronger password.', email_address_not_authorized: 'Sign-up is not open to that email address yet.', email_address_invalid: 'That email address was not accepted.'
    }[code] || (r.status === 429 ? 'Too many tries. Wait a few minutes and try again.' : 'That did not work. Try again in a moment.'));
  }
  function remember(u) {
    store.set('profile', { id: u.id, name: (u.user_metadata || {}).name || '', email: u.email, local: false });
    return auth.user();
  }
  const auth = {
    provider: CFG.auth.provider,
    ready: CFG.auth.provider === 'supabase' && !!CFG.auth.url && !!CFG.auth.key,
    user() { return store.get('profile', NOBODY); },
    /** Resolves to { user } when signed in, or { confirm: true } when the person must open an emailed link first. */
    async signUp({ name, email, password }) {
      const d = await authCall('signup', { email, password, data: { name } });
      if (d.access_token) return { user: remember(d.user) };
      if (d.identities && !d.identities.length) throw new Error('That email already has an account. Sign in instead.');
      return { confirm: true };
    },
    async signIn({ email, password }) { return { user: remember((await authCall('token?grant_type=password', { email, password })).user) }; },
    signOut() { store.del('profile'); }
  };

  // ---------- cloud sync (placeholder: pushes go nowhere until configured) ----------
  const sync = {
    enabled: CFG.cloud.provider !== 'none',
    queue: [],
    push(key, val) { if (sync.enabled) sync.queue.push({ key, val, at: Date.now() }); }
  };

  // ---------- app updates ----------
  /** True when version a (like '1.10') is later than b (like '1.9'). */
  function newer(a, b) {
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  }
  const updates = {
    ready: !!N && !!(CFG.updates && CFG.updates.url),
    /** Resolves to { version, apk, notes } when a later version is out, null when up to date. Throws when offline. */
    async check() {
      if (!updates.ready) return null;
      const r = await fetch(CFG.updates.url, { cache: 'no-store' });
      if (!r.ok) throw new Error('update check failed');
      const d = await r.json();
      return /^\d+(\.\d+)*$/.test(d.version) && /^https:\/\//.test(d.apk) && newer(d.version, info.version || CFG.version) ? { version: d.version, apk: d.apk, notes: String(d.notes || '') } : null;
    }
  };

  // ---------- email ----------
  const mail = {
    send({ to = '', subject = '', body = '' }) {
      if (CFG.email.provider === 'mailto' || !CFG.email.endpoint) {
        open('mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body));
        return Promise.resolve({ ok: true, via: 'mail app' });
      }
      return fetch(CFG.email.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, subject, body }) })
        .then(r => ({ ok: r.ok, via: 'server' }));
    }
  };

  function open(url) { if (N) N.open(url); else window.open(url, '_blank', 'noopener'); }

  async function copy(text) {
    if (N) { N.copy(text); return true; }
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; }
  }

  function share(text) {
    if (N) return N.share(text);
    if (navigator.share) return navigator.share({ text }).catch(() => { });
    open('https://wa.me/?text=' + encodeURIComponent(text));
  }

  function dataUrlParts(d) { const m = /^data:([^;]+);base64,(.*)$/.exec(d); return m ? { mime: m[1], b64: m[2] } : null; }

  async function shareImage(dataUrl, name, text) {
    const p = dataUrlParts(dataUrl); if (!p) return;
    if (N) return N.shareFile(name, p.mime, p.b64, text || '');
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], name, { type: p.mime });
      if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], text });
    } catch (e) { }
    const a = document.createElement('a'); a.href = dataUrl; a.download = name; a.click();
  }

  async function saveFile(name, mime, content) {
    if (N) return call('saveFile', name, mime, content);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime })); a.download = name; a.click();
    return { ok: true };
  }

  function speech(prompt) {
    if (N) return call('speech', prompt || 'Speak now');
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return Promise.resolve({ error: 'unavailable' });
    return new Promise(res => {
      const r = new SR(); r.lang = 'en-KE'; r.maxAlternatives = 1;
      r.onresult = e => res({ text: e.results[0][0].transcript });
      r.onerror = () => res({ error: 'cancelled' }); r.start();
    });
  }

  const info = (() => { try { return N ? JSON.parse(N.info()) : { platform: 'web' }; } catch (e) { return { platform: 'web' }; } })();

  window.App = {
    config: CFG,
    native: !!N,
    info,
    refreshInfo() { try { if (N) Object.assign(info, JSON.parse(N.info())); } catch (e) { } return info; },
    on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    off(ev, fn) { listeners[ev] = (listeners[ev] || []).filter(f => f !== fn); },
    store, files, auth, sync, mail, updates,
    open, copy, share, shareImage, saveFile, speech,
    pickContact: () => N ? call('pickContact') : Promise.resolve({ error: 'unavailable' }),
    unlock: title => N ? call('unlock', title || 'Unlock') : Promise.resolve({ ok: true, noLock: true }),
    askNotifications: () => N ? call('askNotifications') : (window.Notification ? Notification.requestPermission().then(p => p === 'granted') : Promise.resolve(false)),
    setReminders(list) { if (N) N.setReminders(JSON.stringify(list || [])); },
    setWidget(obj) { if (N) N.setWidget(JSON.stringify(obj || {})); },
    vibrate(ms) { if (N) N.vibrate(ms || 20); else if (navigator.vibrate) navigator.vibrate(ms || 20); },
    toast(m) { if (N) N.toast(m); }
  };
})();
