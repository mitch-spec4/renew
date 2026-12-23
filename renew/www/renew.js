/* Renew: every expiry date in one place, with phone reminders, a widget, document photos and a lock. */
(function () {
'use strict';
const CATS = ['Document', 'Vehicle', 'Business', 'Subscription', 'Home', 'Health', 'Other'];
const EC = 'https://www.ecitizen.go.ke', KRA = 'https://itax.kra.go.ke';
// name, type, warn days, renews every (months, or 'dec31' / 'jun30' for fixed yearly dates), link
const PRESETS = [
  ['Driving licence', 'Document', 30, 36, EC], ['Car insurance', 'Vehicle', 30, 12], ['Vehicle inspection', 'Vehicle', 30, 12],
  ['Passport', 'Document', 180, 120, EC], ['Good conduct certificate', 'Document', 30, 6, EC], ['Business permit', 'Business', 30, 'dec31'],
  ['KRA tax return', 'Business', 30, 'jun30', KRA], ['Domain name', 'Business', 30, 12], ['Website hosting', 'Business', 14, 12],
  ['Medical cover', 'Health', 30, 12], ['Car service', 'Vehicle', 14, 6], ['Gym membership', 'Subscription', 7, 1],
  ['TV subscription', 'Subscription', 7, 1], ['Fire extinguisher service', 'Home', 30, 12]
];
const VALS = [['', 'Not set'], ['1', 'Every month'], ['3', 'Every 3 months'], ['6', 'Every 6 months'], ['12', 'Every year'], ['24', 'Every 2 years'], ['36', 'Every 3 years'], ['60', 'Every 5 years'], ['120', 'Every 10 years'], ['dec31', 'Yearly, ends 31 Dec'], ['jun30', 'Yearly, due 30 June']];
const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const today = () => ymd(new Date());
const dn = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const fromDn = n => new Date(n * 864e5).toISOString().slice(0, 10);
const nice = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
const kes = n => 'KES ' + Math.round(n).toLocaleString('en-KE');
const addMonths = (s, m) => { const [y, mo, d] = s.split('-').map(Number); const t = new Date(Date.UTC(y, mo - 1 + m, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d, last)); return t.toISOString().slice(0, 10); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const valLabel = v => (VALS.find(x => x[0] === String(v ?? '')) || VALS[0])[1];

/** Next expiry after renewing on `from`, for a validity like 12, 'dec31' or 'jun30'. Always later than `from`. */
function nextExpiry(from, val) {
  if (!val) return '';
  if (val === 'dec31' || val === 'jun30') {
    const [y] = from.split('-').map(Number); const md = val === 'dec31' ? '-12-31' : '-06-30';
    const same = y + md; return dn(same) > dn(from) ? same : (y + 1) + md;
  }
  return addMonths(from, +val);
}

// ---------- state ----------
let things = App.store.get('things', null);
if (!things) { try { things = JSON.parse(localStorage.getItem('renew-v1') || '[]'); } catch (e) { things = []; } }
let SET = Object.assign({ notify: true, hour: 9, lock: false }, App.store.get('settings', {}));
let editing = null, undo = null, filter = '', formPhotos = [], viewing = null, pausedAt = 0, locked = false;

function persist() { App.store.set('things', things); afterChange(); }
function put(t) { const i = things.findIndex(x => x.id === t.id); if (i < 0) things.push(t); else things[i] = t; persist(); render(); }
function drop(id) { things = things.filter(x => x.id !== id); persist(); render(); }
function toast(m, fn) { undo = fn; $('tMsg').textContent = m; $('tBtn').hidden = !fn; $('toast').classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('on'), 4500); }
const left = t => dn(t.exp) - dn(today());
const state = t => { const l = left(t); return l < 0 ? 'late' : l <= (+t.remind || 30) ? 'soon' : 'ok'; };

function calLink(t) {
  const r = Math.max(dn(today()), dn(t.exp) - (+t.remind || 30)); const a = fromDn(r).replace(/-/g, ''), b = fromDn(r + 1).replace(/-/g, '');
  const q = new URLSearchParams({ action: 'TEMPLATE', text: 'Renew: ' + t.name, dates: a + '/' + b, details: `${t.name} expires on ${nice(t.exp)}.${t.note ? ' ' + t.note : ''}` });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}
function countText(l) {
  return l < 0 ? `${-l}<small>day${l < -1 ? 's' : ''} ago</small>` : l === 0 ? `Today<small>expires</small>` : l <= 60 ? `${l}<small>day${l > 1 ? 's' : ''} left</small>` : l < 730 ? `${Math.round(l / 30.4)}<small>months left</small>` : `${(l / 365).toFixed(1)}<small>years left</small>`;
}
function card(t) {
  const l = left(t), s = state(t);
  const usual = t.val ? nextExpiry(l < 0 ? today() : t.exp, t.val) : '';
  return `<article class="th ${s}" data-id="${esc(t.id)}" id="t-${esc(t.id)}"><h3>${esc(t.name)}</h3><div class="cnt">${countText(l)}</div>
   <div class="sub"><span class="pill">${esc(t.cat)}</span>${t.owner ? `<span class="pill">${esc(t.owner)}</span>` : ''}${l < 0 ? 'Expired' : 'Expires'} ${nice(t.exp)}${t.cost ? ' · ' + kes(t.cost) : ''}${t.note ? '<br>' + esc(t.note) : ''}</div>
   ${(t.photos || []).length ? `<div class="pics">${t.photos.map(p => `<img data-photo="${esc(p)}" alt="Photo of ${esc(t.name)}">`).join('')}</div>` : ''}
   <div class="acts"><button class="main" data-a="renew">I renewed it</button>${t.link ? '<button data-a="link">Renew online</button>' : ''}<button data-a="cal">Calendar</button><button data-a="edit">Edit</button><button data-a="del">Delete</button></div>
   <div class="renew" hidden><p>New expiry date</p><div class="quick">${usual ? `<button class="usual" data-to="${usual}">${esc(valLabel(t.val))}: ${nice(usual)}</button>` : ''}${[[1, '+1 month'], [3, '+3 months'], [6, '+6 months'], [12, '+1 year'], [24, '+2 years'], [36, '+3 years'], [60, '+5 years'], [120, '+10 years']].map(([m, n]) => `<button data-m="${m}">${n}</button>`).join('')}</div>
   <div class="own"><input type="date" aria-label="Pick the new expiry date"><input type="number" inputmode="numeric" min="0" placeholder="Paid KES" aria-label="What you paid" value="${t.cost || ''}"><button data-a="setdate">Set</button></div></div></article>`;
}

// ---------- money ----------
function forecast() {
  // renewal costs over the next 12 months, repeating short validities
  const months = []; const now = new Date(); const start = new Date(now.getFullYear(), now.getMonth(), 1);
  for (let k = 0; k < 12; k++) { const d = new Date(start.getFullYear(), start.getMonth() + k, 1); months.push({ key: d.getFullYear() * 12 + d.getMonth(), label: d.toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3), sum: 0 }); }
  const end = months[11].key;
  for (const t of things) {
    if (!t.cost) continue;
    let e = left(t) < 0 ? today() : t.exp, guard = 0;
    while (guard++ < 40) {
      const [y, m] = e.split('-').map(Number); const kk = y * 12 + m - 1;
      if (kk > end) break;
      const slot = months.find(x => x.key === kk); if (slot) slot.sum += +t.cost;
      if (!t.val) break; e = nextExpiry(e, t.val);
    }
  }
  return months;
}
function renderMoney() {
  const y = new Date().getFullYear();
  const spent = things.reduce((s, t) => s + (t.history || []).filter(h => h.date.startsWith(String(y))).reduce((a, h) => a + (+h.cost || 0), 0), 0);
  const f = forecast(), max = Math.max(1, ...f.map(x => x.sum)), total = f.reduce((s, x) => s + x.sum, 0);
  $('money').hidden = !things.length;
  $('money').innerHTML = `<h2>Money</h2><div class="row"><span>Spent on renewals in ${y}</span><b>${kes(spent)}</b></div><div class="row"><span>Coming up in the next 12 months</span><b>${kes(total)}</b></div>
   <div class="bars" aria-label="Renewal costs by month">${f.map(m => `<div class="${m.sum ? '' : 'zero'}" style="height:${Math.max(3, Math.round(m.sum / max * 100))}%" title="${m.label}: ${kes(m.sum)}"></div>`).join('')}</div>
   <div class="blabels">${f.map(m => `<span>${m.label}</span>`).join('')}</div>
   ${total ? `<p class="note" style="margin:8px 0 0">Busiest month: ${f.reduce((a, b) => b.sum > a.sum ? b : a).label}, ${kes(Math.max(...f.map(x => x.sum)))}. Set money aside about ${kes(total / 12)} a month to cover it all.</p>` : '<p class="note" style="margin:8px 0 0">Add renewal costs to see what is coming.</p>'}`;
}

function render() {
  const sorted = [...things].sort((a, b) => dn(a.exp) - dn(b.exp));
  const need = sorted.filter(t => state(t) !== 'ok');
  const soonCost = sorted.filter(t => left(t) <= 90).reduce((s, t) => s + (+t.cost || 0), 0);
  const nextOne = sorted.find(t => left(t) >= 0);
  $('hero').innerHTML = `<div class="${need.length ? 'hot' : ''}"><b>${need.length}</b><span>need renewing</span></div><div><b>${nextOne ? (left(nextOne) === 0 ? 'Today' : left(nextOne) + 'd') : 'None'}</b><span>${nextOne ? 'until ' + esc(nextOne.name) : 'coming up'}</span></div><div><b>${soonCost ? kes(soonCost) : 'KES 0'}</b><span>due in 3 months</span></div>`;
  const okN = things.length - need.length, pct = things.length ? okN / things.length : 1, C = 2 * Math.PI * 18;
  $('ring').hidden = !things.length;
  $('ring').innerHTML = `<svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="18" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="6"/><circle cx="23" cy="23" r="18" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-dasharray="${(C * pct).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 23 23)"/></svg><div><b>${Math.round(pct * 100)}% up to date</b><small>${okN} of ${things.length} are fine for now${need.length ? ', ' + need.length + ' need you' : ''}</small></div>`;
  const owners = [...new Set(things.map(t => t.owner).filter(Boolean))];
  const tags = [...owners, ...CATS.filter(c => things.some(t => t.cat === c))];
  $('filters').hidden = things.length < 4 || tags.length < 2;
  $('filters').innerHTML = `<button data-f="" aria-pressed="${!filter}">All</button>` + tags.map(x => `<button data-f="${esc(x)}" aria-pressed="${filter === x}">${esc(x)}</button>`).join('');
  const shown = filter ? sorted.filter(t => t.owner === filter || t.cat === filter) : sorted;
  const sNeed = shown.filter(t => state(t) !== 'ok'), sLater = shown.filter(t => state(t) === 'ok');
  if (!things.length) { $('out').innerHTML = `<div class="empty"><h2>What could lapse on you?</h2><p>Tap one to add it, then pick its expiry date.</p></div><div class="presets">${PRESETS.map((p, i) => `<button data-p="${i}">${esc(p[0])}</button>`).join('')}</div>`; renderMoney(); return; }
  $('out').innerHTML = (sNeed.length ? `<h2 class="sec">Needs attention</h2><div class="list">${sNeed.map(card).join('')}</div>` : '') + (sLater.length ? `<h2 class="sec">${sNeed.length ? 'Later' : 'All good for now'}</h2><div class="list">${sLater.map(card).join('')}</div>` : '') +
    `<h2 class="sec">Quick add</h2><div class="presets" style="justify-content:flex-start">${PRESETS.filter(p => !things.some(t => t.name === p[0])).map(p => `<button data-p="${PRESETS.indexOf(p)}">${esc(p[0])}</button>`).join('')}</div>`;
  loadThumbs($('out')); renderMoney();
}
async function loadThumbs(scope) {
  for (const img of scope.querySelectorAll('img[data-photo]')) { try { const d = await App.files.get(img.dataset.photo); if (d) img.src = d; } catch (e) { } }
}

// ---------- form ----------
function openForm(t, preset) {
  editing = t || null; $('sTitle').textContent = t ? 'Edit' : 'Add something'; $('fErr').textContent = '';
  $('fCat').innerHTML = CATS.map(c => `<option>${c}</option>`).join('');
  $('fVal').innerHTML = VALS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
  $('owners').innerHTML = [...new Set(things.map(x => x.owner).filter(Boolean))].map(o => `<option value="${esc(o)}">`).join('');
  $('fName').value = t?.name || preset?.[0] || ''; $('fCat').value = t?.cat || preset?.[1] || 'Document'; $('fExp').value = t?.exp || '';
  $('fRem').value = String(t?.remind || preset?.[2] || 30); $('fVal').value = String(t?.val ?? preset?.[3] ?? ''); $('fCost').value = t?.cost || '';
  $('fNote').value = t?.note || ''; $('fOwner').value = t?.owner || ''; $('fLink').value = t?.link || preset?.[4] || '';
  formPhotos = [...(t?.photos || [])]; renderFormPhotos();
  openSheet('sheet'); setTimeout(() => $(preset || t ? 'fExp' : 'fName').focus(), 50);
}
function renderFormPhotos() {
  $('fPics').innerHTML = formPhotos.map(p => `<div class="ph"><img data-photo="${esc(p)}" alt="Document photo"><button type="button" data-rmph="${esc(p)}" aria-label="Remove photo">✕</button></div>`).join('') + (formPhotos.length < 4 ? '<button type="button" class="addp" id="addPhoto">+ Photo</button>' : '');
  loadThumbs($('fPics'));
}
$('fPics').onclick = e => {
  if (e.target.id === 'addPhoto') { $('photoIn').click(); return; }
  const b = e.target.closest('[data-rmph]'); if (b) { formPhotos = formPhotos.filter(x => x !== b.dataset.rmph); renderFormPhotos(); }
};
function shrink(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader(); fr.onerror = rej;
    fr.onload = () => { const img = new Image(); img.onerror = rej; img.onload = () => {
      const max = 1600, k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.82)); }; img.src = fr.result; };
    fr.readAsDataURL(file);
  });
}
async function addPhotoData(dataUrl) { const id = 'ph-' + uid(); await App.files.put(id, dataUrl); formPhotos.push(id); renderFormPhotos(); return id; }
$('photoIn').onchange = async () => {
  const f = $('photoIn').files[0]; $('photoIn').value = ''; if (!f) return;
  try { await addPhotoData(await shrink(f)); } catch (e) { $('fErr').textContent = 'That photo could not be added.'; }
};
$('smartBtn').onclick = () => {
  const v = $('fVal').value; if (!v) { $('fErr').textContent = 'Pick how often it renews first.'; $('fVal').focus(); return; }
  $('fExp').value = nextExpiry(today(), v); $('fErr').textContent = ''; App.vibrate(15);
};
$('addBtn').onclick = () => openForm();
$('cancel').onclick = () => closeSheets();
$('form').onsubmit = e => {
  e.preventDefault(); const name = $('fName').value.trim(), exp = $('fExp').value;
  if (!name) { $('fErr').textContent = 'Say what expires.'; return; }
  if (!exp) { $('fErr').textContent = 'Add the expiry date. It is usually printed on the document or in the renewal message.'; return; }
  let link = $('fLink').value.trim(); if (link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
  const t = editing ? { ...editing } : { id: uid(), created: Date.now(), history: [] };
  const removed = (editing?.photos || []).filter(p => !formPhotos.includes(p)); removed.forEach(p => App.files.del(p).catch(() => { }));
  Object.assign(t, { name, cat: $('fCat').value, exp, remind: +$('fRem').value, cost: Number($('fCost').value) || 0, note: $('fNote').value.trim(), owner: $('fOwner').value.trim(), link, val: $('fVal').value, photos: formPhotos });
  put(t); closeSheets(); toast(editing ? 'Saved' : 'Added ' + name); editing = null; allowReminders();
};

// ---------- card actions ----------
function renewTo(t, exp, cost) {
  const prev = JSON.parse(JSON.stringify(t));
  const h = { date: today(), from: t.exp, to: exp, cost: cost === undefined ? (+t.cost || 0) : cost };
  put({ ...t, exp, cost: h.cost || t.cost, history: [...(t.history || []), h] });
  App.vibrate(40); toast(`${t.name} now runs to ${nice(exp)}`, () => put(prev));
}
$('out').onclick = e => {
  const img = e.target.closest('img[data-photo]'); if (img) { openViewer(img.dataset.photo, img.closest('.th')?.dataset.id); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.p !== undefined) { openForm(null, PRESETS[+b.dataset.p]); return; }
  const el = b.closest('.th'), t = things.find(x => x.id === el?.dataset.id); if (!t) return;
  const prev = JSON.parse(JSON.stringify(t)), from = left(t) < 0 ? today() : t.exp;
  const paid = () => { const v = el.querySelector('.own input[type=number]').value; return v === '' ? undefined : Number(v) || 0; };
  if (b.dataset.a === 'renew') { const r = el.querySelector('.renew'); r.hidden = !r.hidden; }
  if (b.dataset.to) renewTo(t, b.dataset.to, paid());
  if (b.dataset.m) renewTo(t, addMonths(from, +b.dataset.m), paid());
  if (b.dataset.a === 'setdate') { const v = el.querySelector('.own input[type=date]').value; if (!v) { el.querySelector('.own input[type=date]').focus(); return; } renewTo(t, v, paid()); }
  if (b.dataset.a === 'link') App.open(t.link);
  if (b.dataset.a === 'cal') App.open(calLink(t));
  if (b.dataset.a === 'edit') openForm(t);
  if (b.dataset.a === 'del') { drop(t.id); toast('Deleted ' + t.name, () => put(prev)); }
};
$('tBtn').onclick = () => { if (undo) undo(); $('toast').classList.remove('on'); };
$('filters').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; filter = b.dataset.f; render(); };

// ---------- photo viewer ----------
async function openViewer(id, thingId) { viewing = { id, thingId }; $('vImg').src = (await App.files.get(id).catch(() => '')) || ''; $('viewer').classList.add('on'); }
function closeViewer() { if (!$('viewer').classList.contains('on')) return false; $('viewer').classList.remove('on'); viewing = null; return true; }
$('vClose').onclick = closeViewer;
$('vShare').onclick = () => { if (viewing) App.shareImage($('vImg').src, 'document.jpg', ''); };
$('vDel').onclick = () => {
  if (!viewing || !confirm('Delete this photo?')) return;
  const t = things.find(x => x.id === viewing.thingId);
  if (t) { put({ ...t, photos: (t.photos || []).filter(p => p !== viewing.id) }); App.files.del(viewing.id).catch(() => { }); }
  closeViewer();
};

// ---------- reminders and widget ----------
function reminderList() {
  const out = []; const hour = +SET.hour || 9;
  const at = (s, off) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d - off, hour, 0, 0).getTime(); };
  for (const t of things) {
    const w = +t.remind || 30;
    const marks = [[w, `${t.name} expires in ${w} days`], [7, `${t.name} expires in a week`], [1, `${t.name} expires tomorrow`], [0, `${t.name} expires today`], [-3, `${t.name} expired 3 days ago`]];
    const seen = new Set();
    for (const [off, title] of marks) {
      if (off > w || seen.has(off)) continue; seen.add(off);
      out.push({ id: t.id + '-' + off, when: at(t.exp, off), title, body: `Expiry date ${nice(t.exp)}${t.cost ? ', renewal about ' + kes(t.cost) : ''}. Tap to mark it renewed.` });
    }
  }
  return out.filter(r => r.when > Date.now()).sort((a, b) => a.when - b.when).slice(0, 150);
}
function afterChange() {
  App.setReminders(SET.notify ? reminderList() : []);
  const sorted = [...things].sort((a, b) => dn(a.exp) - dn(b.exp));
  App.setWidget({ title: 'Renew · next up', empty: 'Nothing to renew yet. Tap to add your first expiry date.', lines: sorted.slice(0, 4).map(t => ({ l: t.name + (t.owner ? ' · ' + t.owner : ''), date: t.exp, warn: +t.remind || 30 })) });
}
/** Android 13+ shows no reminders until the person allows them, so ask once there is something to remind about. */
async function allowReminders() {
  if (!App.native || !SET.notify || App.refreshInfo().notify || App.store.get('askedNotify', false)) return;
  App.store.set('askedNotify', true);
  if (!await App.askNotifications()) toast('Reminders are off. Turn them on in Settings.');
}
function focusThing(id) {
  const tid = String(id).split('-')[0]; closeSheets(); $('home').classList.remove('on'); filter = ''; render();
  const el = document.getElementById('t-' + tid); if (!el) return;
  el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); el.querySelector('.renew').hidden = false; setTimeout(() => el.classList.remove('flash'), 1600);
}

// ---------- lock ----------
async function doLock() {
  if (!SET.lock || !App.native) return; locked = true; $('lock').classList.add('on');
  const r = await App.unlock('Unlock Renew');
  if (r && r.ok) { locked = false; $('lock').classList.remove('on'); }
}
$('unlockBtn').onclick = doLock;
App.on('pause', () => { pausedAt = Date.now(); });
App.on('resume', () => { if (SET.lock && pausedAt && Date.now() - pausedAt > 60000 && !locked) doLock(); render(); afterChange(); });

// ---------- settings, calendar file, backup ----------
$('setBtn').onclick = () => {
  $('sHour').innerHTML = Array.from({ length: 17 }, (_, i) => i + 6).map(h => `<option value="${h}">${h < 12 ? h + ' AM' : h === 12 ? '12 PM' : (h - 12) + ' PM'}</option>`).join('');
  $('sNotify').checked = !!SET.notify; $('sHour').value = String(SET.hour || 9); $('sLock').checked = !!SET.lock;
  $('lockNote').textContent = App.native && App.info.secure === false ? 'Set a screen lock on your phone first, then this works.' : '';
  $('aboutLine').textContent = 'Renew ' + (App.info.version || App.config.version) + (App.native ? ' · phone app' : '');
  const me = App.auth.user(); $('acct').hidden = me.local && !App.auth.ready;
  $('acctWho').textContent = me.local ? 'You are using Renew without an account.' : 'Signed in as ' + me.email; $('acctBtn').textContent = me.local ? 'Create an account or sign in' : 'Sign out';
  $('updCheck').hidden = !App.updates.ready;
  openSheet('setSheet');
};
$('setClose').onclick = () => closeSheets();
$('setSave').onclick = async () => {
  SET.notify = $('sNotify').checked; SET.hour = +$('sHour').value; SET.lock = $('sLock').checked; let msg = 'Settings saved';
  if (SET.notify && App.native) { const ok = await App.askNotifications(); if (!ok) msg = 'Allow notifications for Renew in your phone settings'; }
  if (SET.lock && App.native) { const r = await App.unlock('Confirm it is you'); if (!r || !r.ok) { SET.lock = false; msg = 'Lock not turned on'; } }
  App.store.set('settings', SET); afterChange(); closeSheets(); toast(msg);
};
function icsText() {
  const pad = s => s.replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const ev = things.map(t => { const d = t.exp.replace(/-/g, ''), d2 = fromDn(dn(t.exp) + 1).replace(/-/g, '');
    return ['BEGIN:VEVENT', 'UID:' + t.id + '@renew', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + d2, 'SUMMARY:' + pad(t.name + ' expires'), 'DESCRIPTION:' + pad((t.note || '') + (t.cost ? ' Renewal about ' + kes(t.cost) + '.' : '')),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + pad('Renew ' + t.name), 'TRIGGER:-P' + (+t.remind || 30) + 'D', 'END:VALARM', 'END:VEVENT'].join('\r\n'); });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Renew//EN', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n';
}
$('icsBtn').onclick = async () => { if (!things.length) { toast('Add something first'); return; } const r = await App.saveFile('renew-expiries.ics', 'text/calendar', icsText()); toast(r && r.ok ? 'Saved. Open the file to add it to your calendar.' : 'Not saved'); };
$('exportBtn').onclick = async () => {
  const photos = {}; for (const t of things) for (const p of t.photos || []) { try { photos[p] = await App.files.get(p); } catch (e) { } }
  const r = await App.saveFile('renew-backup-' + today() + '.json', 'application/json', JSON.stringify({ app: 'renew', v: 1, at: new Date().toISOString(), things, settings: SET, photos }));
  toast(r && r.ok ? 'Backup saved' : 'Backup not saved');
};
$('importBtn').onclick = () => $('importFile').click();
$('importFile').onchange = async () => {
  const f = $('importFile').files[0]; $('importFile').value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); if (d.app !== 'renew') throw 0;
    if (!confirm('Replace everything in Renew with this backup?')) return;
    for (const [id, data] of Object.entries(d.photos || {})) if (data) await App.files.put(id, data);
    things = d.things || []; SET = Object.assign(SET, d.settings || {}); App.store.set('settings', SET); persist(); render(); closeSheets(); toast('Backup restored');
  } catch (e) { toast('That file is not a Renew backup'); }
};

// ---------- app updates: look at most every 6 hours, and stay quiet when offline ----------
let update = null, checkedAt = 0;
async function checkUpdate(asked) {
  if (!App.updates.ready || (!asked && Date.now() - checkedAt < 6 * 36e5)) return;
  try {
    update = await App.updates.check(); checkedAt = Date.now();
    $('upd').hidden = !update;
    if (update) { $('updT').textContent = `Renew ${update.version} is ready`; $('updN').textContent = update.notes || 'Your items stay as they are.'; }
    if (asked) { closeSheets(); if (update) scrollTo(0, 0); else toast('You have the latest version'); }
  } catch (e) { if (asked) { closeSheets(); toast('Could not check. Try again when you are online.'); } }
}
$('updBtn').onclick = () => { if (update) { App.open(update.apk); toast('Open the downloaded file to install'); } };
$('updCheck').onclick = () => checkUpdate(true);
App.on('resume', () => checkUpdate());

// ---------- homepage and account ----------
let authMode = 'up';
function showHome() {
  $('hUp').hidden = $('hIn').hidden = !App.auth.ready;
  $('hSkip').className = App.auth.ready ? 'skip' : 'big'; $('hSkip').textContent = App.auth.ready ? 'Use Renew without an account' : 'Get started';
  $('home').classList.add('on');
}
function leaveHome() { App.store.set('homeSeen', true); $('home').classList.remove('on'); }
function openAuth(mode) {
  authMode = mode; const up = mode === 'up';
  $('aTitle').textContent = up ? 'Create your account' : 'Welcome back'; $('aGo').textContent = up ? 'Create my account' : 'Sign in';
  $('aSwap').textContent = up ? 'I already have an account' : 'I need an account';
  $('aNameBox').hidden = $('aHint').hidden = !up; $('aPass').autocomplete = up ? 'new-password' : 'current-password';
  $('aFields').hidden = $('aGo').hidden = false; $('aDone').hidden = true; $('aErr').textContent = ''; $('aPass').value = '';
  $('aPass').type = 'password'; $('aShow').textContent = 'Show';
  openSheet('authSheet');
}
$('hUp').onclick = () => openAuth('up'); $('hIn').onclick = () => openAuth('in'); $('hSkip').onclick = leaveHome;
$('aSwap').onclick = () => openAuth(authMode === 'up' ? 'in' : 'up'); $('aClose').onclick = () => closeSheets();
$('aShow').onclick = () => { const h = $('aPass').type === 'password'; $('aPass').type = h ? 'text' : 'password'; $('aShow').textContent = h ? 'Hide' : 'Show'; };
$('acctBtn').onclick = () => { closeSheets(); if (App.auth.user().local) { openAuth('up'); return; } App.auth.signOut(); showHome(); toast('Signed out. Your items are still on this phone.'); };
$('authForm').onsubmit = async e => {
  e.preventDefault(); if ($('aGo').disabled) return;
  const up = authMode === 'up', name = $('aName').value.trim(), email = $('aEmail').value.trim(), password = $('aPass').value;
  const bad = (m, id) => { $('aErr').textContent = m; $(id).focus(); };
  if (up && !name) return bad('Add your name.', 'aName');
  if (!/^\S+@\S+\.\S+$/.test(email)) return bad('Check your email address.', 'aEmail');
  if (up ? password.length < 8 : !password) return bad(up ? 'Use at least 8 characters for your password.' : 'Enter your password.', 'aPass');
  const label = $('aGo').textContent; $('aGo').disabled = true; $('aGo').textContent = 'One moment'; $('aErr').textContent = '';
  try {
    const r = await (up ? App.auth.signUp({ name, email, password }) : App.auth.signIn({ email, password })); $('aPass').value = '';
    if (r.confirm) { openAuth('in'); $('aTitle').textContent = 'Check your email'; $('aDone').textContent = `We sent a link to ${email}. Open it, then come back and sign in.`; $('aDone').hidden = false; return; }
    closeSheets(); leaveHome(); toast(r.user.name ? 'Welcome, ' + r.user.name : 'Signed in');
  } catch (err) { $('aErr').textContent = err.message; }
  finally { $('aGo').disabled = false; if ($('aGo').textContent === 'One moment') $('aGo').textContent = label; }
};

// ---------- sheets and back button ----------
function openSheet(id) { $(id).classList.add('on'); }
function closeSheets() { let any = false; document.querySelectorAll('.sheet.on').forEach(s => { s.classList.remove('on'); any = true; }); return any; }
document.querySelectorAll('.sheet').forEach(s => s.addEventListener('click', e => { if (e.target === s) closeSheets(); }));
addEventListener('keydown', e => { if (e.key === 'Escape') { closeViewer() || closeSheets(); } });
App.on('back', () => { if (locked) return false; if (closeViewer()) return true; if (closeSheets()) return true; if (filter) { filter = ''; render(); return true; } return false; });
App.on('focus', id => focusThing(id));

// ---------- start ----------
things.forEach(t => { t.history = t.history || []; t.photos = t.photos || []; });
render(); afterChange(); if (App.auth.user().local && !App.store.get('homeSeen', false)) showHome(); doLock(); checkUpdate();
window.Renew = { nextExpiry, reminderList, forecast, icsText, addPhotoData, get things() { return things; }, focusThing };
})();
