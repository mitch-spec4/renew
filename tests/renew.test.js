const load = require('./harness');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
(async () => {
  const t = await load('renew', { idb: true });
  const { w, $, click, type, submit, wait, last, calls } = t;
  await wait(50);
  ok(!t.errors.length, 'no script errors ' + t.errors.join('|'));
  ok($('out').querySelectorAll('[data-p]').length >= 14, 'presets shown when empty');
  // add from preset: driving licence
  click($('out').querySelector('[data-p="0"]'));
  ok($('sheet').classList.contains('on') && $('fName').value === 'Driving licence' && $('fVal').value === '36' && $('fLink').value.includes('ecitizen'), 'preset fills form');
  click('smartBtn'); ok($('fExp').value === w.Renew.nextExpiry(ymd(new Date()), 36), 'smart expiry 3 years');
  $('fCost').value = '3050'; $('fOwner').value = 'Mitch';
  await w.Renew.addPhotoData('data:image/jpeg;base64,/9j/4AAQ'); ok($('fPics').querySelectorAll('img').length === 1, 'photo added to form');
  submit('form'); await wait(30);
  ok(w.Renew.things.length === 1 && w.Renew.things[0].photos.length === 1, 'saved with photo');
  // add insurance expiring in 10 days, and a passport expired
  click('addBtn'); $('fName').value = 'Car insurance'; $('fCat').value = 'Vehicle'; $('fExp').value = plus(10); $('fVal').value = '12'; $('fCost').value = '42000'; $('fOwner').value = 'KDA 123A'; submit('form');
  click('addBtn'); $('fName').value = 'Gym'; $('fExp').value = plus(-2); $('fVal').value = '1'; $('fCost').value = '4000'; $('fRem').value = '7'; submit('form');
  click('addBtn'); $('fName').value = 'Business permit'; $('fExp').value = plus(200); $('fVal').value = 'dec31'; $('fCost').value = '15000'; submit('form');
  ok(w.Renew.things.length === 4, 'four things');
  ok($('hero').textContent.includes('2need renewing'), 'hero counts 2 needing renewal: ' + $('hero').textContent);
  ok($('ring').textContent.includes('50% up to date'), 'health ring 50%');
  ok(!$('filters').hidden && $('filters').textContent.includes('KDA 123A'), 'owner filters');
  click([...$('filters').querySelectorAll('button')].find(b => b.textContent === 'KDA 123A'));
  ok($('out').querySelectorAll('.th').length === 1, 'filter by owner');
  ok(w.__native.back() === true && $('out').querySelectorAll('.th').length === 4, 'back clears filter');
  // validity maths
  ok(w.Renew.nextExpiry('2026-03-15', 'dec31') === '2026-12-31' && w.Renew.nextExpiry('2026-12-31', 'jun30') === '2027-06-30' && w.Renew.nextExpiry('2026-01-31', 1) === '2026-02-28', 'validity maths');
  // yearly fixed dates: renewing on the date itself moves on a year, and is counted once
  ok(w.Renew.nextExpiry('2026-12-31', 'dec31') === '2027-12-31' && w.Renew.nextExpiry('2026-06-30', 'jun30') === '2027-06-30', 'fixed dates move on a year');
  { const y = new Date().getFullYear(), p = await load('renew', { idb: true }); p.click('addBtn'); p.$('fName').value = 'Permit'; p.$('fExp').value = y + '-12-31'; p.$('fVal').value = 'dec31'; p.$('fCost').value = '15000'; p.submit('form');
    ok(p.w.Renew.forecast().reduce((s, x) => s + x.sum, 0) === 15000, 'yearly permit counted once in forecast');
    ok(!p.last('askNotifications'), 'no permission prompt when already allowed'); }
  // new phone: first save asks for notifications, once, and says so if refused
  { const p = await load('renew', { idb: true, notify: false, answers: { notify: false, unlock: { ok: false } } });
    const add = async n => { p.click('addBtn'); p.$('fName').value = n; p.$('fExp').value = plus(40); p.submit('form'); await p.wait(30); };
    await add('One'); ok(p.last('askNotifications') && p.$('tMsg').textContent.includes('Reminders are off'), 'asks for notifications after first save');
    await add('Two'); ok(p.calls.filter(c => c[0] === 'askNotifications').length === 1, 'asks only once');
    p.click('setBtn'); p.$('sLock').checked = true; p.click('setSave'); await p.wait(40);
    ok(p.$('tMsg').textContent === 'Lock not turned on', 'says when the lock was not turned on'); }
  // homepage: without a server it only offers to start; with one, people can sign up, sign in and sign out
  { const p = await load('renew', { idb: true }); ok(p.$('home').classList.contains('on') && p.$('hUp').hidden && p.$('hSkip').textContent === 'Get started', 'homepage without accounts');
    p.click('hSkip'); ok(!p.$('home').classList.contains('on') && p.w.App.store.get('homeSeen'), 'homepage dismissed for good'); }
  { const sent = []; let next; const p = await load('renew', { idb: true, auth: { provider: 'supabase', url: 'https://x.test', key: 'pk' }, fetch: async (u, o) => { sent.push([u, JSON.parse(o.body), o.headers.apikey]); return { ok: next[0] < 400, status: next[0], json: async () => next[1] }; } });
    const go = async (n, e, pw) => { p.$('aName').value = n; p.$('aEmail').value = e; p.$('aPass').value = pw; p.submit('authForm'); await p.wait(20); };
    p.click('hUp'); await go('Ann', 'ann@x.test', 'short'); ok(!sent.length && p.$('aErr').textContent.includes('8 characters'), 'short password stopped');
    next = [422, { error_code: 'user_already_exists' }]; await go('Ann', 'ann@x.test', 'longenough'); ok(p.$('aErr').textContent.includes('already has an account') && !p.$('aGo').disabled, 'existing email explained');
    next = [200, { id: 'u1', email: 'ann@x.test', identities: [{}] }]; await go('Ann', 'ann@x.test', 'longenough');
    ok(sent[1][0] === 'https://x.test/auth/v1/signup' && sent[1][1].data.name === 'Ann' && sent[1][2] === 'pk' && p.$('aTitle').textContent === 'Check your email' && p.$('home').classList.contains('on'), 'sign up asks to confirm email');
    next = [200, { access_token: 't', user: { id: 'u1', email: 'ann@x.test', user_metadata: { name: 'Ann' } } }]; await go('', 'ann@x.test', 'longenough');
    ok(p.w.App.auth.user().email === 'ann@x.test' && !p.$('home').classList.contains('on') && !JSON.stringify(p.w.localStorage).includes('longenough'), 'signed in, password not kept');
    p.click('setBtn'); ok(p.$('acctWho').textContent.includes('ann@x.test'), 'settings show the account'); p.click('acctBtn'); ok(p.w.App.auth.user().local && p.$('home').classList.contains('on'), 'signed out'); }
  // updates: offers a later version only, opens the download, stays quiet when offline
  { let d = { version: '1.10', apk: 'https://x.test/a.apk', notes: 'New look' }; const p = await load('renew', { idb: true, updates: { url: 'https://x.test/v.json' }, fetch: async () => { if (!d) throw new Error('offline'); return { ok: true, json: async () => d }; } }); await p.wait(20);
    ok(!p.$('upd').hidden && p.$('updT').textContent.includes('1.10') && p.$('updN').textContent === 'New look', 'update offered'); p.click('updBtn'); ok(p.last('open')[1] === 'https://x.test/a.apk', 'update opens the download');
    d.version = '1.0'; p.click('updCheck'); await p.wait(20); ok(p.$('upd').hidden && p.$('tMsg').textContent.includes('latest'), 'same version is not offered');
    d = null; p.click('updCheck'); await p.wait(20); ok(p.$('tMsg').textContent.includes('Could not check'), 'offline explained'); }
  // renew the gym with the usual period, paying 4500
  const gym = w.Renew.things.find(x => x.name === 'Gym'); const el = $('t-' + gym.id);
  click(el.querySelector('[data-a=renew]')); el.querySelector('.own input[type=number]').value = '4500';
  click(el.querySelector('.usual'));
  const g2 = w.Renew.things.find(x => x.name === 'Gym');
  ok(g2.exp === w.Renew.nextExpiry(ymd(new Date()), 1) && g2.history.length === 1 && g2.history[0].cost === 4500 && g2.cost === 4500, 'renewed with history ' + JSON.stringify(g2));
  click('tBtn'); ok(w.Renew.things.find(x => x.name === 'Gym').exp === plus(-2), 'undo renew');
  click(el.querySelector('.usual') || $('t-' + gym.id).querySelector('.usual'));
  ok($('money').textContent.includes('Spent on renewals'), 'money panel');
  const f = w.Renew.forecast(); ok(f.length === 12 && f.reduce((s, x) => s + x.sum, 0) > 42000, 'forecast includes repeats ' + f.map(x => x.sum).join(','));
  // reminders and widget
  const rem = JSON.parse(last('setReminders')[1]);
  ok(rem.length > 5 && rem.every(r => r.when > Date.now()) && rem.some(r => r.title.includes('Car insurance expires in a week')), 'reminders built: ' + rem.length);
  ok(new Date(rem[0].when).getHours() === 9, 'reminders at 9 AM');
  const wd = JSON.parse(last('setWidget')[1]); ok(wd.lines.length === 4 && wd.lines[0].date && wd.lines.some(l => l.l.includes('KDA 123A')), 'widget lines ' + JSON.stringify(wd.lines));
  // notification tap focuses the card
  const ins = w.Renew.things.find(x => x.name === 'Car insurance');
  w.__native.focus(ins.id + '-7'); ok(!$('t-' + ins.id).querySelector('.renew').hidden, 'notification opens the item');
  // links
  const dl = w.Renew.things.find(x => x.name === 'Driving licence');
  click($('t-' + dl.id).querySelector('[data-a=link]')); ok(last('open')[1] === 'https://www.ecitizen.go.ke', 'renew online link');
  click($('t-' + dl.id).querySelector('[data-a=cal]')); ok(last('open')[1].startsWith('https://calendar.google.com/calendar/render?'), 'calendar link');
  // photo viewer
  await wait(30); const img = $('t-' + dl.id).querySelector('img[data-photo]');
  ok(img && img.src.startsWith('data:image/jpeg'), 'thumbnail loaded from storage');
  click(img); await wait(20); ok($('viewer').classList.contains('on') && $('vImg').src.startsWith('data:'), 'viewer opens');
  ok(w.__native.back() === true && !$('viewer').classList.contains('on'), 'back closes viewer');
  // settings: lock + ics + backup
  click('setBtn'); $('sLock').checked = true; $('sHour').value = '18'; click('setSave'); await wait(40);
  ok(last('unlock') && JSON.parse(last('setReminders')[1]).every(r => new Date(r.when).getHours() === 18), 'lock confirmed and reminder hour changed');
  click('setBtn'); click('icsBtn'); await wait(30); const ics = last('saveFile'); ok(ics[2] === 'text/calendar' && ics[3].includes('BEGIN:VEVENT') && ics[3].includes('TRIGGER:-P30D'), 'ics file');
  click('exportBtn'); await wait(60); const bk = JSON.parse(last('saveFile')[3]); ok(bk.app === 'renew' && Object.keys(bk.photos).length === 1, 'backup with photos');
  // restart with lock on: asks to unlock
  const store = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); store[k] = w.localStorage.getItem(k); }
  const t2 = await load('renew', { idb: true, storage: store, answers: { unlock: { ok: false } } }); await t2.wait(40);
  ok(t2.$('lock').classList.contains('on') && t2.w.Renew.things.length === 4, 'locked after restart, data kept');
  ok(t2.w.__native.back() === false, 'back while locked leaves the app');
  // delete with undo
  const before = w.Renew.things.length; const del = $('out').querySelector('[data-a=del]'); click(del);
  ok(w.Renew.things.length === before - 1, 'delete'); click('tBtn'); ok(w.Renew.things.length === before, 'undo delete');
  console.log(`Renew: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
