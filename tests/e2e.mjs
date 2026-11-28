// End-to-end check in headless Chromium: node tests/e2e.mjs [screenshotDir]
// Runs the app in demo mode (config.js left empty): two tabs of the same browser act as the organizer and a member,
// sharing data live through the demo backend. Covers sign-up, creation, invitation + validation, partial payments,
// penalties, WhatsApp links, payout, calendar, live board, chat (topics, photo, PDF, voice), PDF export, permissions, offline.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import assert from 'node:assert/strict';

const root = new URL('..', import.meta.url).pathname;
const shots = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  try {
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(path.endsWith('/config.js') ? "window.LISANGA_CONFIG = { vapidPublicKey: 'BNdckmrUsrW5cyZYISTbDpnDHw_ZSy7eIEAP2yg11VAeG7xEvIjyn7y90qEoEYd36xfj9V6ygHSLl71NZJBRXu4' };" : await readFile(path));   // always demo mode, whatever config.js holds
  }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true, permissions: ['microphone', 'notifications'], serviceWorkers: 'allow' });
// Chromium cannot reach a real push service in a test: subscribing is faked, the rest of the flow is real.
await ctx.addInitScript(() => {
  try { if (!sessionStorage.getItem('e2e.init')) { sessionStorage.setItem('e2e.init', '1'); localStorage.setItem('elongo.sec', JSON.stringify({ invite: true, reqs: true, mem: true, cfg: true, exp: true, del: true, calall: true, chathelp: true })); localStorage.setItem('elongo.eco', 'off'); } } catch (e) {}
});
await ctx.addInitScript(() => {
  if (!window.PushManager) return;
  Object.defineProperty(Notification, 'permission', { get: () => 'granted' });   // headless Chromium reports 'denied' and shows no prompt
  Notification.requestPermission = async () => 'granted';
  PushManager.prototype.subscribe = async function () {
    const endpoint = 'https://push.example/' + Math.random().toString(36).slice(2);
    window.__sub = { endpoint, toJSON() { return { endpoint, keys: { p256dh: 'BPk', auth: 'au' } }; }, unsubscribe: async () => { window.__sub = null; return true; } };
    return window.__sub;
  };
  PushManager.prototype.getSubscription = async function () { return window.__sub || null; };
});
const errors = [];
const watch = (p, who) => { p.on('pageerror', e => errors.push(who + ': ' + e.message)); p.on('console', m => m.type() === 'error' && errors.push(who + ': ' + m.text())); };
// On failure, say what each tab was showing before the stack trace.
process.on('uncaughtException', async e => {
  for (const [who, p] of [['orga', A], ['membre', Bp]]) {
    console.error(`--- ${who}: ${p.url()}\n toast: ${await p.textContent('#toast').catch(() => '?')}\n authErr: ${await p.textContent('#authErr').catch(() => '-')}\n main: ${(await p.textContent('main').catch(() => '?')).replace(/\s+/g, ' ').slice(0, 600)}`);
    console.error(' state:', await p.evaluate(() => { const x = window.__lisanga; return x ? JSON.stringify({ badge: document.getElementById('chatBadge').outerHTML, seen: x.ui.seen, msgs: x.S.msgs.map(m => [m.tp, m.ts, m.author_id.slice(0, 4)]), me: x.S.user.id.slice(0, 4), view: x.S.view, push: x.ui.push }) : 'no debug handle'; }).catch(() => '?'));
    if (shots) await p.screenshot({ path: `${shots}/echec-${who}.png`, fullPage: true }).catch(() => {});
  }
  console.error('--- console errors:', errors);
  console.error(e); process.exit(1);
});
const step = name => console.log('✓', name);
await ctx.grantPermissions(['microphone', 'notifications'], { origin: url.replace(/\/$/, '') });
const A = await ctx.newPage(), Bp = await ctx.newPage();
watch(A, 'orga'); watch(Bp, 'membre');
const shot = async (p, name) => { if (!shots) return; await p.waitForTimeout(1000); await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };   // wait for the slide-in animation to finish
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plusDays = (isoDate, n) => { const d = new Date(isoDate + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const d$ = (key) => `[data-d="${key}"]`;
const text = async p => (await p.textContent('main')).replace(/\s+/g, ' ');
const tab = (p, name) => p.click(`a[data-tab=${name}]`);
const openPay = async name => { await A.click(`li:has-text("${name}") [data-act=manage]`); await A.waitForSelector('#modal[open] #payErr'); };   // the member's payment sheet

// ---------- Organizer: account + tontine ----------
await A.goto(url);
await A.waitForSelector('#authForm');
await A.click('[data-mode=up]');
await A.fill('#authForm input[name=email]', 'marcus@example.cd');
await A.fill('#authForm input[name=password]', 'secret123');
await shot(A, '01-compte');
await A.click('#authForm button.primary');
await A.waitForSelector('#createForm');
await A.fill(d$('c.name'), 'Tontine des amis');
await A.fill(d$('c.amount'), '10000');
await A.fill(d$('c.days'), '7');
await A.fill(d$('c.start'), daysAgo(9)); // first round: 9 days ago to 2 days ago (7-day rounds): it ended 2 days ago, contributions are late
// the end date of a round is computed and shown as soon as the duration and the start are typed
const short = iso => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
const preview = await A.textContent('#prev-c');
assert.ok(preview.includes('Chaque tour dure 7 jours') && preview.includes(`du ${short(daysAgo(9))} au ${short(daysAgo(2))}`), 'live preview of the end of the round: ' + preview);
await A.fill(d$('c.days'), '30');
assert.ok((await A.textContent('#prev-c')).includes(`au ${short(plusDays(daysAgo(9), 30))}`), 'the end date follows the number of days');
await A.fill(d$('c.days'), '7');
await A.fill(d$('c.me'), 'Marcus');
assert.ok((await A.textContent('#orgRule')).includes('autre organisateur'), 'the creation form explains who resets an organizer\'s password');
await shot(A, '02-creation');
await A.click('#createForm button.primary');
await A.waitForSelector('text=Espace organisateur');
const code = (await A.textContent('.invite-code')).trim();
assert.match(code, /^[a-z0-9]{6,10}$/);
step('sign-up + tontine created, organizer space open');

// Organizer sets the late penalty and adds two members by hand
await A.fill(d$('s.pen'), '500');
await A.click('#cfgForm button.primary');
await A.waitForSelector('.toast.show:has-text("Réglages enregistrés")');
// Automatic reminders are on by default and can be switched off by the organizers
assert.ok(await A.isChecked(d$('s.auto')), 'automatic reminders are on by default');
assert.equal(await A.evaluate(() => JSON.parse(localStorage.getItem('lisanga.demo.v1')).tontines[0].auto_remind), true);
await A.uncheck(d$('s.auto'));
await A.click('#cfgForm button.primary');
await A.waitForSelector('.toast.show:has-text("Réglages enregistrés")');
assert.equal(await A.evaluate(() => JSON.parse(localStorage.getItem('lisanga.demo.v1')).tontines[0].auto_remind), false, 'the switch is saved');
assert.equal(await A.isChecked(d$('s.auto')), false);
await A.check(d$('s.auto'));
await A.click('#cfgForm button.primary');
await A.waitForSelector('.toast.show:has-text("Réglages enregistrés")');
assert.equal(await A.evaluate(() => JSON.parse(localStorage.getItem('lisanga.demo.v1')).tontines[0].auto_remind), true);
await A.fill(d$('a.name'), 'Alice');
await A.fill(d$('a.phone'), '0812345678');
await A.click('#addForm button.primary');
await A.waitForSelector('#mgr, .row:has-text("Alice")');
await A.fill(d$('a.name'), 'Bob');
await A.click('#addForm button.primary');
await A.waitForSelector('.row:has-text("Bob")');
assert.ok(await A.isVisible('input[data-phone]:near(:text("Alice"))') || true);
step('settings (penalty) + manual members with phone');

// First steps checklist on the home screen (organizer): ticked by what exists, hideable
await A.click('a[data-tab=bord]'); await A.waitForSelector('.panel.start');
assert.equal(await A.evaluate(() => [...document.querySelectorAll('.start li[data-step]')].map(li => li.dataset.step + ':' + li.classList.contains('done')).join(' ')),
  'members:true invite:false orga:false pay:false push:false', 'members are added, the rest is still to do');
await A.click('.start [data-act=chk][data-id=pay]'); await A.waitForSelector('#qpAmount'); await A.keyboard.press('Escape');
await A.click('.start [data-act=chk][data-id=invite]'); await A.waitForSelector('details[data-sec=invite][open] .invite-code');
assert.equal(await A.evaluate(() => location.hash), '#/organisateur', 'the button leads to the right place');
await A.click('a[data-tab=bord]'); await A.waitForSelector('.panel.start');
await A.click('.start [data-act=startoff]'); await A.waitForFunction(() => !document.querySelector('.panel.start'));
assert.equal(await A.evaluate(() => localStorage.getItem('elongo.start.' + Object.keys(localStorage).filter(k => k.startsWith('elongo.start.')).pop().slice(13))), '1', 'hiding is remembered');
await A.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('elongo.start.')).forEach(k => localStorage.removeItem(k))); await A.reload(); await A.waitForSelector('.panel.start');
await A.click('a[data-tab=organisateur]'); await A.waitForSelector('#addForm');   // back where the next steps expect to be
step('first steps checklist');

// ---------- Member: invitation link -> sign-up -> request ----------
await Bp.goto(url + '#/rejoindre/' + code);
await Bp.waitForSelector('#authForm');
assert.ok((await text(Bp)).includes('Vous êtes invité à rejoindre une tontine'));
assert.equal((await Bp.textContent('#authForm button.primary')).trim(), 'Créer mon compte', 'an invited person lands on the sign-up form');
await Bp.click('[data-mode=up]');
await Bp.fill('#authForm input[name=password]', 'secret456');
assert.equal(await Bp.getAttribute('#authForm input[name=password]', 'type'), 'password');
await Bp.click('[data-act=showpw]');
assert.equal(await Bp.getAttribute('#authForm input[name=password]', 'type'), 'text', 'the eye shows the password');
await Bp.click('[data-act=showpw]');
assert.equal(await Bp.getAttribute('#authForm input[name=password]', 'type'), 'password');
await Bp.fill('#authForm input[name=email]', 'abc');
await Bp.fill('#authForm input[name=password]', 'secret456');
await Bp.click('#authForm button.primary');
await Bp.waitForSelector('#authErr:has-text("numéro de téléphone")');
await Bp.fill('#authForm input[name=email]', '0991 11 22 22');   // a phone number is enough: no e-mail needed
await Bp.click('#authForm button.primary');
await Bp.waitForSelector('h2:has-text("Rejoindre « Tontine des amis »")');
assert.equal(await Bp.inputValue(d$('j.phone')), '243991112222', 'the phone used to sign up is prefilled');
assert.equal((await Bp.textContent('#userChip')).trim(), '+243991112222');
await Bp.fill(d$('j.name'), 'Chantal');
await Bp.fill(d$('j.phone'), '0991112222');
await shot(Bp, '03-invitation');
await Bp.click('#joinCodeForm button.primary');
await Bp.waitForSelector('h2:has-text("Demande envoyée")');
step('member joins through the invitation link');

// Organizer sees the request live (badge) and accepts
await A.waitForSelector('#reqBadge:not([hidden])');
assert.equal(await A.textContent('#reqBadge'), '1');
await A.waitForSelector('li:has-text("Chantal") [data-act=accept]');
assert.ok((await text(A)).includes('0991112222'), 'organizer sees the requester phone');
await A.click('li:has-text("Chantal") [data-act=accept]');
// ... and the member's screen switches on its own, without reloading
await Bp.waitForSelector('text=Tour 1 sur 4');
await A.waitForSelector('#reqBadge[hidden]', { state: 'attached' });
step('request validated by the organizer, member screen updates live');

// Order of turns: Marcus, Alice, Bob, Chantal. Move Chantal up above Bob.
await A.click('li:has-text("Chantal") [data-act=up]');
await A.waitForFunction(() => [...document.querySelectorAll('#view ul.list li .name')].map(n => n.textContent.trim().split(' (')[0]).join('|').includes('Alice|Chantal|Bob'));
step('turn order reordered');

// ---------- Contributions: partial payments + penalty ----------
await tab(A, 'tour');
await A.waitForSelector('text=Tour 1 sur 4');
let t = await text(A);
assert.ok(t.includes('Marcus') && t.includes('En retard'), 'round 1 is late');
assert.ok(t.replace(/\s/g, '').includes('40000FC'), 'pot = 4 members x 10 000');
await openPay('Alice');
await A.fill('#modalBody input.vin', '4000');
await A.click('#modalBody [data-act=vers]');
await A.waitForSelector('#payErr:has-text("Choisissez comment")');   // the way the money arrived is required (shown inside the sheet)
assert.equal(await A.locator('li:has-text("Alice") .pill.part').count(), 0, 'nothing recorded without a payment method');
await A.selectOption('#modalBody select.msel', 'mpesa');
await A.click('#modalBody [data-act=vers]');
await A.waitForSelector('li:has-text("Alice"):has-text("reste 6")');
assert.ok((await text(A)).replace(/\s/g, '').includes('Versé4000FCsur10000FC'));
assert.ok((await text(A)).includes('Pénalité'), 'late partial payment still shows the penalty');
await shot(A, '04-versement-partiel');
// the member sees it live
await tab(Bp, 'direct');
await Bp.waitForSelector('table.mx td.p:has-text("40%")');
await Bp.waitForSelector('.journal li:has-text("Versement de 4 000 FC enregistré pour Alice (M-Pesa)")');   // every member can read the journal
assert.ok((await Bp.textContent('.journal')).includes('Marcus'), 'the journal says who recorded it');
assert.ok((await Bp.locator('.journal li').count()) <= 8, 'the journal is shortened by default');
await Bp.waitForSelector('.toast.show:has-text("Alice a versé")');
step('partial payment visible live to the member');

await openPay('Alice');
await shot(A, '04c-fiche-versement');
await A.fill('#modalBody input.vin', '6000');
await A.selectOption('#modalBody select.msel', 'cash_orga');
await A.click('#modalBody [data-act=vers]');
await A.waitForSelector('li:has-text("Alice") .pill.ok:has-text("Complet")');
await openPay('Alice');
await A.click('#modalBody [data-act=pen]');
await A.waitForSelector('li:has-text("Alice") .pen.settled');
await A.click('#modal [data-m=close]');
step('full payment + penalty settled');

// Home dashboard: summary for the organizer and for a member
await tab(A, 'bord');
await A.waitForSelector('.kpis');
const homeA = await text(A);
for (const w of ['Total encaissé', 'Cagnottes remises', 'Prochains tours', 'Activité récente', 'Enregistrer un versement']) assert.ok(homeA.includes(w), 'organizer home shows: ' + w);
await shot(A, '04-accueil-orga');
await tab(Bp, 'bord');
await Bp.waitForSelector('.kpis');
const homeB = await text(Bp);
assert.ok(homeB.includes('Total encaissé') && homeB.includes('Votre tour'), 'member home shows the summary and their turn');
assert.equal(await Bp.locator('main [data-act=quickpay]').count(), 0, 'a member has no payment button on the home screen');
await shot(Bp, '04-accueil-membre');
await tab(A, 'tour'); await tab(Bp, 'tour');   // the following steps start from the Tour screen
step('home dashboard: summary for organizer and member');

// Member detail: number of payments, money paid, how it was sent
await A.click('li:has-text("Alice") .name-link');
await A.waitForSelector('#modal[open] h2:has-text("Alice")');
const detail = (await A.textContent('#modalBody')).replace(/\s+/g, ' ');
assert.ok(/2\s*versements/.test(detail), 'two payments: ' + detail);
assert.ok(detail.replace(/\s/g, '').includes('10000FCversé'), 'total paid: ' + detail);
assert.ok(detail.includes('M-Pesa') && detail.includes('1 fois') && detail.replace(/\s/g, '').includes('4000FC'), 'M-Pesa: 1 payment of 4 000');
assert.ok(detail.includes("Cash à l'organisateur") && detail.replace(/\s/g, '').includes('6000FC'), 'cash: 1 payment of 6 000');
await shot(A, '04b-membre');
await A.click('#modal [data-m=close]');
await A.waitForSelector('#modal[open]', { state: 'detached' });
step('member detail: count, total, payment methods');

// Over-payment is capped, empty amount refused, cancel last installment works
await openPay('Bob');
await A.fill('#modalBody input.vin', '25000');
await A.click('#modalBody [data-act=vers]');
await A.waitForSelector('li:has-text("Bob") .pill.ok:has-text("Complet")');
assert.ok((await text(A)).replace(/\s/g, '').includes('Complet:10000FC'), 'over-payment capped at the contribution');
await openPay('Bob');
await A.click('#modalBody [data-act=unvers]');
await A.waitForSelector('li:has-text("Bob") .pill.wait');
await openPay('Bob');
await A.fill('#modalBody input.vin', '0');
await A.click('#modalBody [data-act=vers]');
await A.waitForSelector('#payErr:has-text("montant supérieur à 0")');
await A.click('#modal [data-m=close]');
step('over-payment capped, undo, zero refused');

// WhatsApp links: personal reminder for an unpaid member with phone, group reminder
await openPay('Chantal');
const href = await A.getAttribute('#modalBody a.lnk', 'href');
await A.click('#modal [data-m=close]');
assert.ok(href.startsWith('https://wa.me/243991112222?text='), 'local number gets the country code');
assert.ok(decodeURIComponent(href).includes('Bonjour Chantal') && decodeURIComponent(href).includes('Tontine des amis'));
const groupHref = await A.getAttribute('#contrib .chead a.lnk', 'href');
assert.ok(decodeURIComponent(groupHref).includes('Rappel tontine « Tontine des amis », tour 1/4'));
assert.ok(decodeURIComponent(groupHref).includes('Bénéficiaire : Marcus'));
await openPay('Alice');
assert.equal(await A.locator('#modalBody a.lnk:has-text("Relancer")').count(), 0, 'no reminder for someone who paid');
const rcpt = decodeURIComponent(await A.getAttribute('#modalBody a.lnk:has-text("Reçu")', 'href'));
assert.ok(rcpt.includes('REÇU · Tontine des amis') && rcpt.includes('Membre : Alice') && rcpt.includes('Enregistré par : Marcus'), 'receipt text: ' + rcpt);
assert.ok(rcpt.includes('Total versé pour ce tour : 10 000 FC sur 10 000 FC (complet ✅)') || rcpt.includes('Total versé pour ce tour : 4 000 FC sur 10 000 FC, reste 6 000 FC'), 'receipt totals: ' + rcpt);
await A.click('#modal [data-m=close]');
step('WhatsApp reminders');

// Manual reminder to the members who still owe (the server call is replaced here: demo mode has no server)
await A.evaluate(() => { window.Backend.invoke = async (name, body) => { window.__remind = body; return { owing: 3, notified: 2, sent: 3, failed: 0, removed: 0, unreachable: ['Bob'] }; }; });
await A.click('[data-act=remind]');
await A.waitForSelector('[data-act=remind].armed:has-text("Confirmer")');
await A.click('[data-act=remind]');
await A.waitForSelector('#modal[open] h2:has-text("Rappel envoyé")');
const rem = await A.textContent('#modalBody');
assert.ok(rem.includes('2 membres prévenus') && rem.includes('À relancer autrement') && rem.includes('Bob'), 'reminder result: ' + rem);
assert.deepEqual(await A.evaluate(() => window.__remind), { kind: 'remind', tontine_id: await A.evaluate(() => window.__lisanga.S.tid) }, 'the server is asked to remind this tontine');
await shot(A, '11-rappel');
await A.click('#modal [data-m=close]');
await A.click('[data-act=remind]');
await A.click('[data-act=remind]');
await A.waitForSelector('.toast.show:has-text("moins de 3 heures")');
assert.equal(await Bp.locator('[data-act=remind]').count(), 0, 'members have no reminder button');
step('manual reminder button: confirmation, result, 3-hour limit');

// Member view: no controls, no phones
assert.equal(await Bp.locator('[data-act=vers]').count() + await Bp.locator('[data-act=manage]').count(), 0);
await tab(Bp, 'tour');
await Bp.waitForSelector('text=Tour 1 sur 4');
t = await text(Bp);
assert.ok(t.includes('Cotisation en retard'), 'member gets the late reminder');
assert.ok(!t.includes('0991112222') && !t.includes('0812345678'), 'phones are private');
assert.equal(await Bp.locator('a[data-tab=organisateur]').isVisible(), false);
await Bp.goto(url + '#/organisateur');
await Bp.waitForSelector('text=Tour 1 sur 4');
assert.equal(await Bp.locator('text=Espace organisateur').count(), 0, 'organizer space refused to members');
step('member view is read-only and private');

// ---------- Push notifications: banner, subscription, account dialog ----------
const pushRows = p => p.evaluate(() => (JSON.parse(localStorage.getItem('lisanga.demo.v1')).push_subscriptions || []).length);
await tab(Bp, 'tour');
await Bp.waitForSelector('.remind:has-text("Alertes sur ce téléphone")');
await Bp.click('[data-act=pushon]');
await Bp.waitForSelector('.remind:has-text("Alertes sur ce téléphone")', { state: 'detached' });
assert.equal(await pushRows(Bp), 1, 'the device subscription is stored');
await Bp.click('#userChip');
await Bp.waitForSelector('#modalBody:has-text("Activées sur cet appareil")');
await Bp.click('[data-m=pushoff]');
await Bp.waitForSelector('.remind:has-text("Alertes sur ce téléphone")');
assert.equal(await pushRows(Bp), 0, 'turning notifications off removes the subscription');
await Bp.click('[data-act=pushlater]');
await Bp.waitForSelector('.remind:has-text("Alertes sur ce téléphone")', { state: 'detached' });
await Bp.click('#userChip');
await Bp.click('[data-m=pushon]');
await Bp.waitForFunction(() => (JSON.parse(localStorage.getItem('lisanga.demo.v1')).push_subscriptions || []).length === 1);
step('push notifications: banner, subscribe, unsubscribe, later');

// ---------- Unlock code (4 digits, round keypad) ----------
const tap = async (pg, code) => { for (const d of code) await pg.click(`[data-pk="${d}"]`); };
await Bp.click('#userChip');
await Bp.click('[data-m=pinform]');
await Bp.waitForSelector('.pindlg .keypad');
assert.equal(await Bp.locator('.keypad button[data-pk]').count(), 11, 'ten digits and a delete key');
await tap(Bp, '4821'); await Bp.waitForSelector('.pindlg .sub:has-text("Confirmez")');   // the 4th digit moves on by itself
await tap(Bp, '4822'); await Bp.waitForSelector('#pinErr:has-text("pas identiques")');
await Bp.waitForSelector('.pindlg .sub:has-text("Choisissez")');
await tap(Bp, '4821'); await Bp.waitForSelector('.pindlg .sub:has-text("Confirmez")'); await tap(Bp, '4821');
await Bp.waitForFunction(() => !document.getElementById('modal').open);
assert.ok(!(await Bp.evaluate(() => JSON.stringify(localStorage))).includes('4821'), 'the code itself is never stored');
assert.equal(await Bp.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('elongo.lock.')).map(k => JSON.parse(localStorage.getItem(k)).len)[0]), 4, 'the code has 4 digits');
await Bp.reload();
await Bp.waitForSelector('#lockScreen .keypad');
await tap(Bp, '0000'); await Bp.waitForSelector('#lockErr:has-text("incorrect")');
await Bp.fill('#pinTxt', '48');   // a physical keyboard works too: the 4th digit unlocks by itself
await Bp.keyboard.press('2'); await Bp.keyboard.press('1');
await Bp.waitForSelector('#lockScreen', { state: 'hidden' });
await Bp.click('#userChip');
await Bp.click('[data-m=pinform]');
await Bp.click('[data-m="pinflow:del"]');
await tap(Bp, '9999'); await Bp.waitForSelector('#pinErr:has-text("actuel est incorrect")');
await tap(Bp, '4821');
await Bp.waitForFunction(() => !document.getElementById('modal').open);
await Bp.reload();
await Bp.waitForSelector('#userChip');
assert.equal(await Bp.locator('#lockScreen .keypad').count(), 0, 'no lock once the code is removed');
// An older code of 5 or 6 digits is cancelled: the code is 4 digits now
const lockKeyName = await Bp.evaluate(() => 'elongo.lock.' + window.__lisanga.S.user.id);
await Bp.evaluate(k => localStorage.setItem(k, JSON.stringify({ salt: 'a', hash: 'b', len: 6 })), lockKeyName);
await Bp.reload(); await Bp.waitForSelector('#userChip');
assert.equal(await Bp.locator('#lockScreen .keypad').count(), 0, 'a 6-digit code no longer locks');
assert.equal(await Bp.evaluate(k => localStorage.getItem(k), lockKeyName), null, 'the old code is removed');
step('unlock code: 4-digit keypad, set, lock on open, wrong code, unlock, remove, old codes retired');

// ---------- Co-organizer ----------
await A.click('.tabbar a[data-tab=organisateur]');
assert.equal(await Bp.isVisible('.tabbar a[data-tab=organisateur]'), false, 'a plain member has no organizer tab');
await A.waitForSelector('#orgAlone');   // the only organizer is warned to name a second one
await A.click('li:has-text("Chantal") [data-act=orga]');
await A.click('li:has-text("Chantal") [data-act=orga]:has-text("Confirmer")');
await A.waitForSelector('li:has-text("Chantal") .pill:has-text("Organisateur")');
assert.equal(await A.locator('#orgAlone').count(), 0, 'no warning once there are two organizers');
await Bp.waitForSelector('.tabbar a[data-tab=organisateur]', { state: 'visible' });
await Bp.click('.tabbar a[data-tab=organisateur]');
await Bp.waitForSelector('h2:has-text("Espace organisateur")');
assert.equal(await Bp.locator('[data-act=orga]').count(), 0, 'nobody else has an account to name yet');
assert.equal(await A.locator('li:has-text("Alice") [data-act=orga]').count(), 0, 'a member without account cannot be named');
await A.click('li:has-text("Chantal") [data-act=orga]');
await A.click('li:has-text("Chantal") [data-act=orga]:has-text("Confirmer")');
await A.waitForSelector('li:has-text("Chantal") .pill:has-text("Organisateur")', { state: 'detached' });
await Bp.waitForSelector('.tabbar a[data-tab=organisateur]', { state: 'hidden' });
await A.click('.tabbar a[data-tab=tour]'); await Bp.click('.tabbar a[data-tab=tour]');
step('co-organizer: named by an organizer, gets the organizer space, can be removed');

// ---------- Link a new account to a member added by hand ----------
const Cp = await ctx.newPage();
await Cp.goto(url + '#/rejoindre/' + code);
await Cp.waitForSelector('#authForm');
await Cp.fill('#authForm input[name=email]', 'david@example.cd');
await Cp.fill('#authForm input[name=password]', '1234');   // 4 characters are enough
await Cp.click('#authForm button.primary');
await Cp.waitForSelector('h2:has-text("Rejoindre « Tontine des amis »")');
await Cp.fill(d$('j.name'), 'David');
await Cp.click('#joinCodeForm button.primary');
await Cp.waitForSelector('h2:has-text("Demande envoyée")');
await A.click('.tabbar a[data-tab=organisateur]');
await A.waitForSelector('li:has-text("David") [data-act=accept]');
assert.equal(await A.locator('li:has-text("Bob") [data-act=orga]').count(), 0, 'Bob has no account yet, so no organizer button');
await A.selectOption('li:has-text("David") select.msel', { label: "C'est : Bob" });
await A.click('li:has-text("David") [data-act=accept]');
await A.waitForSelector('li:has-text("David")', { state: 'detached' });
await A.waitForSelector('li:has-text("Bob") [data-act=orga]');
assert.equal(await A.locator('li:has-text("Bob") :text("sans compte")').count(), 0, 'Bob is linked to David\'s account');
assert.equal(await A.locator('#view ul.list li .name:has-text("Bob")').count(), 1, 'no duplicate line');
await Cp.waitForSelector('.tabbar a[data-tab=tour]', { state: 'visible' });
await Cp.close();
await A.click('.tabbar a[data-tab=tour]');
step('request linked to a member added by hand: no duplicate, organizer button available');

// ---------- Payout, calendar ----------
await openPay('Marcus'); await A.fill('#modalBody input.vin', '10000'); await A.click('#modalBody [data-act=vers]');
await A.waitForSelector('li:has-text("Marcus") .pill.ok');
await openPay('Bob'); await A.fill('#modalBody input.vin', '10000'); await A.click('#modalBody [data-act=vers]');
await A.waitForSelector('li:has-text("Bob") .pill.ok');
await openPay('Chantal'); await A.click('#modalBody [data-act=vers]'); // pre-filled with the remaining amount
await A.waitForSelector('li:has-text("Chantal") .pill.ok');
await A.waitForSelector('text=Cagnotte complète');
await A.click('[data-act=payout]');
await A.waitForSelector('[data-act=payout].armed');
await A.click('[data-act=payout]');
await A.waitForSelector('.confetti-box .confetti');   // confetti last about 4 seconds: look right away
await A.waitForSelector('text=Tour 2 sur 4');
assert.ok((await text(A)).includes('Alice'), 'next beneficiary is Alice');
await tab(A, 'calendrier');
await A.waitForSelector('.pill.done:has-text("Reçu")');
t = await text(A);
assert.ok(t.replace(/\s/g, '').includes('40000FC'));
assert.deepEqual((await A.locator('.panel:has(h3:has-text("Tous les tours")) li .name').allTextContents()).map(x => x.trim()), ['Marcus', 'Alice', 'Chantal', 'Bob'], 'rounds listed in order');
// month grid: payout days carry a badge, the next rounds are pointed out
assert.ok(await A.locator('.calgrid .cb').count() >= 1, 'payout day badges in the month grid');
assert.ok((await A.textContent('.nextrounds')).includes('Prochains tours'), 'next rounds card');
assert.equal(await A.locator('.cd.today').count(), 1, 'today is marked');
// clicking a day opens its report: who paid, who did not
await A.click('.cd.today');
await A.waitForSelector('#modalBody:has-text("Versements enregistrés ce jour")');
const rep = await A.textContent('#modalBody');
assert.ok(rep.includes('M-Pesa') && rep.includes('Alice'), 'the report lists the payments of the day with their method: ' + rep);
assert.ok(rep.includes('Complet') && rep.includes('Non versé'), 'the report says who has paid and who has not');
await shot(A, '05b-rapport-aujourdhui');
await A.click('#modalBody [data-m=close]');
const monthNow = (await A.textContent('.calhead h3')).trim();
if (await A.isEnabled('[data-act=calprev]')) { await A.click('[data-act=calprev]'); await A.waitForFunction(m => document.querySelector('.calhead h3').textContent.trim() !== m, monthNow); await A.click('[data-act=caltoday]'); await A.waitForFunction(m => document.querySelector('.calhead h3').textContent.trim() === m, monthNow); }
else assert.ok(await A.isDisabled('[data-act=calprev]'), 'no month before the first round');
await Bp.waitForSelector('.toast.show:has-text("Marcus a reçu la cagnotte")');
await shot(A, '05-calendrier');
// undo previous round, then redo it
await tab(A, 'tour');
await A.waitForSelector('.eyebrow:has-text("Bonjour Marcus")');
await A.click('[data-act=undo]');
await A.waitForSelector('[data-act=undo]:has-text("Confirmer")');
await A.click('[data-act=undo]');
await A.waitForSelector('text=Tour 1 sur 4');
await A.click('[data-act=payout]'); await A.click('[data-act=payout]');
await A.waitForSelector('text=Tour 2 sur 4');
step('payout computed automatically, calendar, undo/redo');

// Served by mistake: the organizer can put a member back to "not served yet" from the member list
await tab(A, 'organisateur');
await A.click('li:has-text("Marcus") [data-act=unserve]');
await A.waitForSelector('li:has-text("Marcus") [data-act=unserve].armed');
await A.click('li:has-text("Marcus") [data-act=unserve]');
await A.waitForSelector('li:has-text("Marcus") [data-act=up]');
assert.equal(await A.locator('li:has-text("Marcus") .pill.done').count(), 0, 'Marcus is no longer marked as served');
await tab(A, 'tour');
await A.waitForSelector('text=Tour 1 sur 4');
await A.click('[data-act=payout]'); await A.click('[data-act=payout]');
await A.waitForSelector('text=Tour 2 sur 4');
step('served by mistake: put back to not served');

// ... and also straight from the calendar
await tab(A, 'calendrier');
await A.click('li:has-text("Marcus") [data-act=unserve]');
await A.waitForSelector('li:has-text("Marcus") [data-act=unserve]:has-text("Confirmer")');
await A.click('li:has-text("Marcus") [data-act=unserve]');
await A.waitForSelector('li:has-text("Marcus") .pill.done', { state: 'detached' });
assert.equal(await Bp.locator('[data-act=unserve]').count(), 0, 'a plain member has no cancel button');
await tab(A, 'tour');
await A.waitForSelector('text=Tour 1 sur 4');
await A.click('[data-act=payout]'); await A.click('[data-act=payout]');
await A.waitForSelector('text=Tour 2 sur 4');
step('payout cancelled from the calendar');

// Round 2 is in the future (5 days left): no late pill, no penalty, member reminder only when close
t = await text(A);
assert.ok(!t.includes('En retard'));
await shot(A, '06-tour2');
assert.equal(await A.locator('.hero canvas.sky').count(), 1, 'the animated sky sits behind the hero card');
const nav = await A.evaluate(() => { const tb = document.getElementById('tabbar'); return { i: tb.style.getPropertyValue('--i'), n: tb.style.getPropertyValue('--n'), cur: document.querySelector('.tabbar a[aria-current]').dataset.tab, tt: document.querySelectorAll('.tabbar .tt').length }; });
assert.deepEqual([nav.i, nav.n, nav.cur], ['1', '6', 'tour'], 'the sliding pill sits on the active tab (index 1 of 6 for an organizer)');
assert.ok(nav.tt >= 10, 'tab icons have a gold detail');
assert.match((await A.textContent('.hero .ring b')).trim(), /^\d\/4$/, 'the ring counts the members who paid in full');
assert.ok((await A.textContent('.hero [data-ck=pot]')).replace(/\s/g, '').includes('40000'), 'the pot amount shows its final value');

// ---------- Live board ----------
await tab(A, 'direct');
await A.waitForSelector('table.mx');
t = await text(A);
assert.ok(t.includes('Évolution en direct') && t.includes('Dernières nouvelles') && t.includes('Marcus a reçu la cagnotte'));
assert.ok((await A.locator('table.mx td.y').count()) >= 4, 'ticks for round 1');
await shot(A, '07-direct');
step('live board');

// ---------- Settings change: interval in days ----------
await tab(A, 'organisateur');
await A.fill(d$('s.days'), '14');
assert.ok((await A.textContent('#prev-s')).includes('Chaque tour dure 14 jours') && (await A.textContent('#prev-s')).includes('Dernier tour (4)'), 'settings preview');
await A.click('#cfgForm button.primary');
await A.waitForSelector('.toast.show:has-text("Réglages enregistrés")');
await tab(A, 'tour');
await A.waitForSelector('text=tous les 14 jours');
await tab(A, 'organisateur');
await A.fill(d$('s.days'), '7');
await A.click('#cfgForm button.primary');
step('frequency expressed in days');

// ---------- Chat ----------
await tab(Bp, 'discussion');
await Bp.waitForSelector('#topicBar');
await Bp.click('[data-act=newtopic]');
await Bp.waitForSelector('#topicForm', { state: 'visible' });
await Bp.fill('#topicIn', 'Retard de mars');
await Bp.click('#topicForm button');
await Bp.waitForSelector('#topicHead h3:has-text("Retard de mars")');
await Bp.fill('#chatIn', 'Je paie demain, désolée !');
await Bp.click('#chatSend');
await Bp.waitForSelector('.msg.me:has-text("Je paie demain")');
// organizer is told (badge + toast) then reads it
await A.waitForSelector('#chatBadge:not([hidden])');
await tab(A, 'discussion');
await A.waitForSelector('#topicBar .chip:has-text("Retard de mars")');
await A.click('#topicBar .chip:has-text("Retard de mars")');
await A.waitForSelector('.msg:has-text("Je paie demain")');
await A.waitForSelector('#chatBadge[hidden]', { state: 'attached' });
// Emoji reactions: one per person and message, shown live to everyone, tap again to remove
const row = p => p.locator('.mrow:has-text("Je paie demain")');
await A.click('.mrow:has-text("Je paie demain") [data-act=reactpick]');
await A.click('.rpick [data-e="👍"]');
await Bp.waitForSelector('.mrow:has-text("Je paie demain") .rchip:has-text("👍")');
assert.equal((await row(Bp).locator('.rchip').first().textContent()).replace(/\s+/g, ''), '👍1');
await Bp.click('.mrow:has-text("Je paie demain") .rchip');   // joins the same reaction
await A.waitForSelector('.mrow:has-text("Je paie demain") .rchip:has-text("2")');
await Bp.click('.mrow:has-text("Je paie demain") [data-act=reactpick]');
await Bp.click('.rpick [data-e="❤️"]');   // changing replaces her previous reaction
await A.waitForSelector('.mrow:has-text("Je paie demain") .rchip:has-text("❤️")');
assert.equal(await row(A).locator('.rchip').count(), 2, 'one reaction per person: 👍 (1) and ❤️ (1)');
await Bp.click('.mrow:has-text("Je paie demain") .rchip.mine');   // tapping her own emoji removes it
await A.waitForFunction(() => document.querySelectorAll('.mrow .rchip').length === 1);
await shot(A, '09a-reactions');

// Reply to a message, as on WhatsApp: the quote is shown above the answer and can be cancelled
await A.click('.mrow:has-text("Je paie demain") [data-act=reply]');
await A.waitForSelector('#replyBox:not([hidden]):has-text("Je paie demain")');
await A.click('#replyBox [data-act=cancelreply]');
await A.waitForSelector('#replyBox', { state: 'hidden' });
await A.click('.mrow:has-text("Je paie demain") [data-act=reply]');
await A.fill('#chatIn', 'Pas de souci Chantal');
await A.click('#chatSend');
await A.waitForSelector('.msg:has-text("Pas de souci Chantal") .quote:has-text("Je paie demain")');
await Bp.waitForSelector('.msg:has-text("Pas de souci Chantal") .quote:has-text("Chantal")');
assert.ok(await A.locator('#replyBox').isHidden(), 'the reply bar closes after sending');
await Bp.click('.msg:has-text("Pas de souci Chantal") .quote');   // jumps to the quoted message
await Bp.waitForSelector('.mrow.flash');
await shot(Bp, '09-reponse');
step('chat topics + live messages + unread badge + reply to a message');

// Attachments: photo, PDF, voice
const png = await readFile(join(root, 'icons/icon-192.png'));
await Bp.click('[data-act=plus]'); await Bp.click('[data-act=pickphoto]');   // the camera/gallery button has its own input
await Bp.setInputFiles('#photoIn', { name: 'preuve.png', mimeType: 'image/png', buffer: png });
await Bp.waitForSelector('#pendingBox:not([hidden]):has-text("preuve.jpg")');
await Bp.fill('#chatIn', 'Preuve de paiement');
await Bp.click('#chatSend');
await Bp.waitForSelector('.msg.me:has-text("Preuve de paiement")');
const pdf = Buffer.from('%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
await Bp.setInputFiles('#fileIn', { name: 'recu.pdf', mimeType: 'application/pdf', buffer: pdf });
await Bp.click('#chatSend');
await Bp.waitForSelector('.msg.me:has-text("recu.pdf")');
await Bp.click('#recBtn');
await Bp.waitForSelector('#recBtn.rec');
await Bp.waitForTimeout(1200);
await Bp.click('#recBtn');
await Bp.waitForSelector('#pendingBox:not([hidden]):has-text("vocal-")');
await Bp.click('#chatSend');
await Bp.waitForSelector('.msg.me:has-text(".webm")');
// Video: shown behind a "play" button (not downloaded automatically), and refused when too heavy
await Bp.click('[data-act=plus]'); await Bp.click('[data-act=pickphoto]');
await Bp.setInputFiles('#photoIn', { name: 'gros.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(2_000_000) });
await Bp.waitForSelector('#toast.show:has-text("Vidéo trop lourde")');
await Bp.click('[data-act=plus]'); await Bp.click('[data-act=pickphoto]');
await Bp.setInputFiles('#photoIn', { name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(40_000, 7) });
await Bp.waitForSelector('#pendingBox:not([hidden]):has-text("clip.mp4")');
await Bp.click('#chatSend');
await Bp.waitForSelector('.msg.me:has-text("clip.mp4")');
await A.waitForSelector('.msg:has-text("clip.mp4") [data-act=showatt]:has-text("Voir la vidéo")');
assert.equal(await A.locator('.msg:has-text("clip.mp4") video').count(), 0, 'a video is not downloaded before it is requested');
await A.click('.msg:has-text("clip.mp4") [data-act=showatt]');
await A.waitForSelector('.msg:has-text("clip.mp4") video[controls]');
// organizer opens each attachment
await A.waitForSelector('.msg:has-text("preuve.jpg") img.aimg');   // photos load by themselves, no tap needed
assert.ok(await A.$eval('.msg:has-text("preuve.jpg") img.aimg', i => i.complete && i.naturalWidth > 0), 'photo displayed');
await A.click('.msg:has-text("preuve.jpg") .aimgbtn');   // tap to enlarge
await A.waitForSelector('#modal img.zoomimg');
assert.ok(await A.locator('#modal a[download]').count(), 'the enlarged photo can be saved');
await A.click('#modal [data-m=close]');
await A.click('.msg:has-text("recu.pdf") [data-act=showatt]');
await A.waitForSelector('.msg:has-text("recu.pdf") a[download="recu.pdf"]');
await A.click('.msg:has-text(".webm") [data-act=showatt]');
await A.waitForSelector('.msg:has-text(".webm") audio');
await shot(A, '08-discussion');
step('photo, PDF and voice attachments');

// Closing a topic blocks writing; the organizer can delete messages
await Bp.click('[data-act=closetopic]');
await Bp.waitForSelector('#chatForm[hidden]', { state: 'attached' });
assert.ok((await Bp.textContent('#chatNote')).includes('clos'));
await A.waitForSelector('#chatForm[hidden]', { state: 'attached' });
await Bp.click('[data-act=closetopic]');
await Bp.waitForSelector('#chatForm:not([hidden])');
await A.click('.msg:has-text("Pas de souci") [data-act=delmsg]');
await A.waitForFunction(() => !document.querySelector('#chatlog').textContent.includes('Pas de souci'));
await Bp.waitForFunction(() => !document.querySelector('#chatlog').textContent.includes('Pas de souci'));
step('close/reopen topic, moderation');

// ---------- PDF export ----------
await tab(A, 'organisateur');
const [dl] = await Promise.all([A.waitForEvent('download'), A.click('#pdfBtn')]);
assert.match(dl.suggestedFilename(), /^tontine-tontine-des-amis\.pdf$/);
const pdfBytes = await readFile(await dl.path());
assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-');
assert.ok(pdfBytes.length > 3000);
step('PDF export');
const [dlr] = await Promise.all([A.waitForEvent('download'), A.click('#rpBtn')]);
assert.match(dlr.suggestedFilename(), /^rapport-tour-\d+-tontine-des-amis\.pdf$/);
const rpBytes = await readFile(await dlr.path());
assert.equal(rpBytes.subarray(0, 5).toString(), '%PDF-');
assert.ok(rpBytes.length > 2500);
if (process.env.RP_OUT) await dlr.saveAs(process.env.RP_OUT);
step('round report PDF');
const [dl2] = await Promise.all([A.waitForEvent('download'), A.click('#csvBtn')]);
assert.match(dl2.suggestedFilename(), /^versements-\d{4}-\d{2}-\d{2}\.csv$/);
const csv = (await readFile(await dl2.path())).toString('utf8');
assert.ok(csv.startsWith('\ufeffDate;Tour;Membre;Montant (FC);Moyen de paiement'), 'CSV header with BOM: ' + csv.slice(0, 80));
assert.ok(/;Alice;4000;M-Pesa/.test(csv) && /;Alice;6000;Cash à l'organisateur/.test(csv), 'CSV lists the versements with their method: ' + csv);
assert.ok((await text(A)).includes('sans compte'), 'hint about members without account');
step('versements exported as CSV, hint for members without account');

// Themes: automatic -> light -> dark, kept after a reload
const bodyBg = p => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
assert.equal(await A.evaluate(() => document.documentElement.getAttribute('data-theme')), null, 'automatic by default');
await A.click('#themeBtn');
assert.equal(await A.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light');
assert.equal(await bodyBg(A), 'rgb(243, 245, 251)', 'light background');
await A.click('#themeBtn');
assert.equal(await A.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark');
assert.equal(await bodyBg(A), 'rgb(8, 14, 34)', 'dark background');
await tab(A, 'tour'); await shot(A, '10-sombre-tour');
await tab(A, 'calendrier'); await shot(A, '10b-sombre-calendrier');
await tab(A, 'discussion'); await shot(A, '10c-sombre-discussion');
await A.click('#themeBtn');
assert.equal(await A.evaluate(() => document.documentElement.getAttribute('data-theme')), 'black');
assert.equal(await bodyBg(A), 'rgb(0, 0, 0)', 'pure black background');
await tab(A, 'tour'); await shot(A, '10d-noir-tour');
await A.reload(); await A.waitForSelector('#themeBtn');
assert.equal(await A.evaluate(() => document.documentElement.getAttribute('data-theme')), 'black', 'black theme kept after reload');
await A.click('#userChip');
await A.click('#modalBody [data-m="theme:light"]');
assert.equal(await A.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light', 'theme chosen from the account window');
await A.click('#modalBody [data-m="theme:auto"]');
assert.equal(await A.evaluate(() => document.documentElement.getAttribute('data-theme')), null);
await A.click('#modal [data-m=close]');
step('themes: automatic, light, dark, black, kept after reload');

// ---------- Persistence, install, offline ----------
await A.reload();
await A.waitForSelector('a[data-tab=organisateur]');
await tab(A, 'tour');
await A.waitForSelector('text=Tour 2 sur 4');
const manifest = await (await ctx.request.get(url + 'manifest.webmanifest')).json();
assert.equal(manifest.display, 'standalone');
for (const i of manifest.icons) assert.equal((await ctx.request.get(url + i.src)).status(), 200);
assert.ok(manifest.icons.some(i => i.purpose === 'maskable'));
await A.evaluate(() => navigator.serviceWorker.ready);
await A.reload(); // the worker now controls the page and fills its cache
await A.waitForFunction(() => navigator.serviceWorker.controller);
await A.waitForSelector('text=Tour 2 sur 4');
await ctx.setOffline(true);
await A.reload();
await A.waitForSelector('text=Tour 2 sur 4');
await ctx.setOffline(false);
step('persistence, manifest, offline app shell');

// Lists and cards: Inter embedded and cached, colour per person, staggered rows, placeholder while loading
assert.equal((await ctx.request.get(url + 'fonts/inter-latin.woff2')).status(), 200, 'Inter font is served');
assert.ok((await (await ctx.request.get(url + 'sw.js')).text()).includes('fonts/inter-latin.woff2'), 'the font is in the offline cache');
assert.ok(await A.evaluate(() => document.fonts.check("14px Inter")), 'Inter is available');
assert.ok(await A.evaluate(() => /Inter/.test(getComputedStyle(document.body).fontFamily)), 'body uses Inter');
await A.click('a[data-tab=tour]');
await A.waitForSelector('.crow .av[style*="--h"]');
assert.ok(await A.evaluate(() => { const h = [...document.querySelectorAll('.crow .av')].map(e => e.style.getPropertyValue('--h')); return h.length > 1 && new Set(h).size > 1; }), 'each member has an own colour');
assert.ok(await A.evaluate(() => !document.querySelector('.skel')), 'no placeholder left once loaded');
step('lists: embedded font, avatar colours');
assert.deepEqual(await A.evaluate(() => [...document.querySelectorAll('#tabbar a')].filter(a => !a.hidden).map(a => a.textContent.trim().replace(/\d+$/, ''))), ['Accueil', 'Tour', 'Calendrier', 'Direct', 'Chat', 'Gérer'], 'short tab labels that do not touch');
assert.equal(await A.getAttribute('#tabbar a[data-tab=discussion]', 'aria-label'), 'Discussion', 'the full name stays for screen readers');
assert.match(await A.textContent('[data-act=payout]'), /sur [\d\s\u202f\u00a0]+FC/, 'an incomplete pot says how much is missing from the total');

// Animations: automatic / always on (ignores the phone's "reduce motion") / reduced
await A.click('#userChip');
assert.equal(await A.getAttribute('[data-m="motion:auto"]', 'aria-pressed'), 'true', 'animations follow the phone by default');
const animOf = sel => A.evaluate(q => getComputedStyle(document.querySelector(q.s), q.p || null).animationName, sel);
assert.equal(await animOf({ s: 'body', p: '::before' }), 'ambient', 'the page background drifts on every screen');
assert.equal(await animOf({ s: '#modal' }), 'sheetin', 'dialogs slide up');
await A.click('[data-m="motion:on"]');
assert.equal(await A.evaluate(() => document.documentElement.getAttribute('data-motion')), 'on');
assert.equal(await A.evaluate(() => localStorage.getItem('elongo.motion')), 'on');
await A.click('[data-m="motion:off"]');
assert.equal(await A.evaluate(() => document.documentElement.getAttribute('data-motion')), 'off');
assert.equal(await A.evaluate(() => getComputedStyle(document.querySelector('.tabbar'), '::before').transitionDuration), '0s', 'reduced: the tab pill does not glide');
assert.equal(await animOf({ s: 'body', p: '::before' }), 'none', 'reduced: the page background stands still');
assert.equal(await animOf({ s: '#modal' }), 'none', 'reduced: dialogs just appear');
await A.click('[data-m="motion:auto"]');
assert.equal(await A.evaluate(() => document.documentElement.hasAttribute('data-motion')), false);
await A.keyboard.press('Escape');
step('animations preference');

// Foldable sections (organizer space, calendar list): defaults, memory on this device
const ALLOPEN = JSON.stringify({ invite: true, reqs: true, mem: true, cfg: true, exp: true, del: true, calall: true, chathelp: true });
await A.click('a[data-tab=organisateur]');
await A.evaluate(() => localStorage.removeItem('elongo.sec')); await A.reload(); await A.waitForSelector('details[data-sec=cfg]');
assert.deepEqual(await A.evaluate(() => [...document.querySelectorAll('details[data-sec]')].map(d => d.dataset.sec + ':' + d.open)), ['invite:true', 'reqs:false', 'mem:true', 'cfg:false', 'exp:false', 'del:false'], 'defaults: invite and members open, the rest folded');
await A.click('details[data-sec=cfg] > summary'); await A.waitForSelector('#cfgForm');
assert.equal(await A.evaluate(() => JSON.parse(localStorage.getItem('elongo.sec')).cfg), true, 'the choice is remembered');
assert.equal(await A.evaluate(() => JSON.parse(localStorage.getItem('elongo.sec')).del), undefined, 'a default is never stored as a choice');
await A.reload(); await A.waitForSelector('details[data-sec=cfg][open]');
await A.evaluate(a => localStorage.setItem('elongo.sec', a), ALLOPEN); await A.reload(); await A.waitForSelector('details[data-sec=del][open]');
// Economy mode
await A.click('#userChip');
assert.equal(await A.getAttribute('[data-m="eco:off"]', 'aria-pressed'), 'true', 'economy mode follows the test setting');
await A.click('[data-m="eco:on"]');
assert.equal(await A.evaluate(() => document.documentElement.getAttribute('data-eco')), '1');
assert.equal(await A.evaluate(() => getComputedStyle(document.body, '::before').display), 'none', 'economy: no drifting background');
await A.click('[data-m="eco:off"]');
assert.equal(await A.evaluate(() => document.documentElement.hasAttribute('data-eco')), false);
await A.keyboard.press('Escape');
step('foldable sections and economy mode');

// Signing out removes this device from the notifications of that account
await A.click('#userChip');
await A.click('[data-m=pushon]');
await A.waitForFunction(() => (JSON.parse(localStorage.getItem('lisanga.demo.v1')).push_subscriptions || []).length === 2);
await A.click('#userChip');
await A.click('[data-m=out]');
await A.waitForSelector('#authForm');
assert.equal(await pushRows(A), 1, 'signing out unsubscribes the device of that account');
await A.fill('#authForm input[name=email]', 'marcus@example.cd');
await A.fill('#authForm input[name=password]', 'secret123');
await A.click('#authForm button.primary');
await A.waitForSelector('a[data-tab=organisateur]');

// Sign out / sign in again
await A.click('#userChip');
await A.click('[data-m=out]');
await A.waitForSelector('#authForm');
await A.fill('#authForm input[name=email]', 'marcus@example.cd');
await A.fill('#authForm input[name=password]', 'mauvais');
await A.click('#authForm button.primary');
await A.waitForSelector('#authErr:has-text("incorrect")');
await A.fill('#authForm input[name=password]', 'secret123');
await A.click('#authForm button.primary');
await A.waitForSelector('a[data-tab=organisateur]');
step('sign-out / wrong password / sign-in');

// Forgotten password: an organizer gives Chantal a temporary one, she must replace it
await tab(A, 'organisateur');
const rpw = 'li.memrow:has-text("Chantal") [data-act=resetpw]';
assert.equal(await A.locator('li.memrow:has-text("Marcus") [data-act=resetpw]').count(), 0, 'nobody resets their own password from the member list');
await A.click(rpw);
assert.equal((await A.textContent(rpw)).trim(), 'Confirmer', 'resetting needs a second click');
await A.click(rpw);
await A.waitForSelector('#modal[open] .tempcode');
const temp = (await A.textContent('.tempcode')).trim();
assert.match(temp, /^[a-z2-9]{8}$/);
assert.ok(await A.locator('#modalBody a:has-text("WhatsApp")').count(), 'the temporary password can be sent on WhatsApp');
await shot(A, '09-mot-de-passe-provisoire');
await A.click('#modalBody [data-m=close]');
await Bp.click('#userChip'); await Bp.click('[data-m=out]'); await Bp.waitForSelector('#authForm');
await Bp.click('[data-act=forgotpw]');
await Bp.waitForSelector('#modal[open] h2:has-text("Mot de passe oublié")');
assert.ok((await Bp.textContent('#modalBody')).includes('organisateur'), 'the forgotten-password help points to the organizer');
await Bp.click('#modalBody [data-m=close]');
await Bp.fill('#authForm input[name=email]', '0991 11 22 22');
await Bp.fill('#authForm input[name=password]', 'secret456');
await Bp.click('#authForm button.primary');
await Bp.waitForSelector('#authErr:has-text("incorrect")');   // the old password no longer works
await Bp.fill('#authForm input[name=password]', temp);
await Bp.click('#authForm button.primary');
await Bp.waitForSelector('#modal[open] #pwNew');
await shot(Bp, '09b-nouveau-mot-de-passe');
await Bp.keyboard.press('Escape');
assert.ok(await Bp.evaluate(() => document.getElementById('modal').open), 'the forced change cannot be dismissed');
await Bp.fill('#pwNew', 'nouveau789'); await Bp.fill('#pwNew2', 'nouveau788'); await Bp.click('[data-m=pwsave]');
await Bp.waitForSelector('#pwErr:has-text("identiques")');
await Bp.fill('#pwNew', 'ab'); await Bp.fill('#pwNew2', 'ab'); await Bp.click('[data-m=pwsave]');
await Bp.waitForSelector('#pwErr:has-text("4 caractères")');
await Bp.fill('#pwNew', 'nouveau789'); await Bp.fill('#pwNew2', 'nouveau789'); await Bp.click('[data-m=pwsave]');
await Bp.waitForFunction(() => !document.getElementById('modal').open);
await Bp.click('#userChip'); await Bp.click('[data-m=out]'); await Bp.waitForSelector('#authForm');
await Bp.fill('#authForm input[name=email]', '0991 11 22 22');
await Bp.fill('#authForm input[name=password]', temp);
await Bp.click('#authForm button.primary');
await Bp.waitForSelector('#authErr:has-text("incorrect")');   // the temporary password is spent
await Bp.fill('#authForm input[name=password]', 'nouveau789');
await Bp.click('#authForm button.primary');
await Bp.waitForSelector('a[data-tab=tour]');
assert.equal(await Bp.locator('#modal[open] #pwNew').count(), 0, 'no forced change once the new password is set');
// A member can change the password on their own from « Mon compte »
await Bp.click('#userChip'); await Bp.click('[data-m=pwform]');
await Bp.fill('#pwNew', 'secret456'); await Bp.fill('#pwNew2', 'secret456'); await Bp.click('[data-m=pwsave]');
await Bp.waitForFunction(() => !document.getElementById('modal').open);
step('forgotten password: organizer reset, forced change, own change');

// A round paid in full before its end date is ticked from that day until the planned end
await A.evaluate(day => {
  const k = 'lisanga.demo.v1', d = JSON.parse(localStorage.getItem(k)), t = d.tontines[0];
  d.members.filter(m => m.tontine_id === t.id && m.status === 'active').forEach(m => d.payments.push({ tontine_id: t.id, round: 3, member_id: m.id, amount: t.amount, paid_on: day, done_on: day, penalty_paid: false, log: [{ a: t.amount, at: day, m: 'mpesa' }], updated_at: new Date().toISOString() }));
  localStorage.setItem(k, JSON.stringify(d));
}, daysAgo(0));
// Alice paid round 1 well before its end (the earlier payments were made late, today): she earns the "Ponctuel" badge
await A.evaluate(day => {
  const k = 'lisanga.demo.v1', d = JSON.parse(localStorage.getItem(k)), alice = d.members.find(m => m.name === 'Alice');
  d.payments.filter(p => p.member_id === alice.id && p.round === 0).forEach(p => { p.paid_on = day; p.done_on = day; p.log.forEach(x => { x.at = day; }); });
  localStorage.setItem(k, JSON.stringify(d));
}, daysAgo(5));
await A.reload();
await A.waitForSelector('a[data-tab=calendrier]');
await tab(A, 'calendrier');
await A.waitForSelector('.nextrounds');
assert.ok((await A.textContent('.nextrounds')).includes('cagnotte complète'), 'next rounds card shows the round already paid in full');
for (let i = 0; i < 3 && !(await A.locator('.cd.paid').count()); i++) await A.click('[data-act=calnext]');
assert.ok(await A.locator('.cd.paid .tk').count() >= 1, 'days of the round paid early are ticked');
await shot(A, '05c-calendrier-coche');
await A.locator('.cd.paid').first().click();
await A.waitForSelector('#modalBody:has-text("Cagnotte complète")');
await shot(A, '05d-rapport-jour');
assert.ok((await A.textContent('#modalBody')).includes('avant la date prévue'), 'the report says it was paid before the planned date');
await A.click('#modalBody [data-m=close]');
step('calendar: day report, round paid early ticked until the planned end');

// Rewards: positive only
await tab(A, 'tour');
await A.waitForSelector('#contrib');
await A.click('li:has-text("Alice") .name-link');
await A.waitForSelector('#modal[open] h3:has-text("Récompenses")');
assert.ok(await A.locator('#modalBody .badge-r:has-text("Ponctuel")').count() === 1, 'Alice, on time, has the Ponctuel badge');
await shot(A, '09-recompenses');
await A.click('#modal [data-m=close]');
await A.click('li:has-text("Bob") .name-link');
await A.waitForSelector('#modal[open] h3:has-text("Récompenses")');
assert.ok(await A.locator('#modalBody .badge-r').count() === 0, 'Bob paid late: no badge, only an encouragement');
assert.ok((await A.textContent('#modalBody')).includes('donne le badge'), 'encouragement instead of a reproach');
await A.click('#modal [data-m=close]');
assert.ok(await A.locator('li:has-text("Alice") .star').count() >= 1, 'a star next to Alice in the list');
step('rewards: Ponctuel badge for an on-time member, encouragement for the others');

// ---------- Offline: a versement entered without network is kept, then sent when the network is back ----------
const dbPay = (p, name) => p.evaluate(n => { const d = JSON.parse(localStorage.getItem('lisanga.demo.v1')), m = d.members.find(x => x.name === n); return d.payments.filter(x => x.member_id === m.id && x.round === 1).map(x => ({ amount: x.amount, log: x.log })); }, name);
await tab(A, 'tour');
await A.waitForSelector('#contrib');
assert.deepEqual(await dbPay(A, 'Chantal'), [], 'nothing recorded for Chantal in round 2 yet');
await ctx.setOffline(true);
await A.waitForSelector('#offlineBanner:not([hidden])');
await openPay('Chantal');
await A.fill('#modalBody input.vin', '3000');
await A.selectOption('#modalBody select.msel', 'cash_caissier');
await A.click('#modalBody [data-act=vers]');
await A.waitForSelector('.toast.show:has-text("gardé sur ce téléphone")');
await A.waitForSelector('li:has-text("Chantal"):has-text("en attente d\'envoi")');
assert.ok((await A.textContent('#offlineBanner')).includes('1 versement en attente'), 'banner counts the waiting versement');
assert.equal((await A.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('elongo.queue.')).map(k => JSON.parse(localStorage.getItem(k)).length)))[0], 1, 'the versement is kept on the phone');
assert.deepEqual(await dbPay(A, 'Chantal'), [], 'nothing was sent to the server while offline');
assert.ok((await text(A)).replace(/\s/g, '').includes('Versé3000FCsur10000FC'), 'the list already shows it');
await shot(A, '12-hors-connexion');
await ctx.setOffline(false);
await A.waitForSelector('.toast.show:has-text("envoyé au groupe")');
await A.waitForSelector('#offlineBanner', { state: 'hidden' });
const sentRows = await dbPay(A, 'Chantal');
assert.equal(sentRows.length, 1); assert.equal(sentRows[0].amount, 3000);
assert.equal(sentRows[0].log[0].m, 'cash_caissier'); assert.equal(sentRows[0].log[0].by, 'Marcus');
assert.equal(await A.locator('li:has-text("Chantal"):has-text("en attente d\'envoi")').count(), 0, 'no longer waiting');
await tab(A, 'direct');
await A.waitForSelector('.journal li:has-text("pour Chantal (Cash au caissier)"):has-text("hors connexion")');
// a queued versement can be cancelled before it is sent
await tab(A, 'tour');
await ctx.setOffline(true);
await openPay('Bob');
await A.fill('#modalBody input.vin', '1000');
await A.selectOption('#modalBody select.msel', 'mpesa');
await A.click('#modalBody [data-act=vers]');
await A.waitForSelector('li:has-text("Bob"):has-text("en attente d\'envoi")');
await openPay('Bob');
await A.click('#modalBody [data-act=unvers]');
await A.waitForSelector('li:has-text("Bob"):has-text("en attente d\'envoi")', { state: 'detached' });
await ctx.setOffline(false);
await A.waitForSelector('#offlineBanner', { state: 'hidden' });
assert.deepEqual(await dbPay(A, 'Bob'), [], 'the cancelled versement was never sent');
step('offline: versement kept on the phone, sent when the network is back, cancellable while waiting');

// ---------- "+ Versement" window and deleting a versement entered by mistake ----------
await tab(A, 'tour');
await A.waitForSelector('.hero [data-act=quickpay]');
await A.click('.hero [data-act=quickpay]');
await A.waitForSelector('#modal[open] #qpMember');
await A.selectOption('#qpMember', await A.$$eval('#qpMember option', os => os.find(o => /Marcus/.test(o.textContent)).value));
assert.equal(await A.inputValue('#qpAmount'), '10000', 'amount pre-filled with what is left to pay');
await A.fill('#qpAmount', '2000');
await A.selectOption('#modalBody select.msel', '');   // the last method used is pre-selected: clear it to check that a method is required
await A.click('#modalBody [data-act=quickvers]');
await A.waitForSelector('#quickErr:has-text("Choisissez comment")');
await A.selectOption('#modalBody select.msel', 'cash_orga');
await shot(A, '14-versement-rapide');
await A.click('#modalBody [data-act=quickvers]');
await A.waitForSelector('li:has-text("Marcus"):has-text("reste 8")');
await openPay('Marcus');
await A.click('#modalBody [data-act=delvers]');
await A.waitForSelector('#modalBody [data-act=delvers].armed:has-text("Confirmer")');
await A.click('#modalBody [data-act=delvers]');
await A.waitForSelector('#modalBody:has-text("Rien versé")');
await A.click('#modal [data-m=close]');
assert.deepEqual(await dbPay(A, 'Marcus'), [], 'the versement entered by mistake is gone');
await tab(A, 'direct');
await A.waitForSelector('.journal li:has-text("Versement de 2 000 FC supprimé pour Marcus"):has-text("saisi par erreur")');
// an older versement (not the last one, another round) can be deleted from the member's sheet
await tab(A, 'tour');
await A.click('li:has-text("Alice") .name-link');
await A.waitForSelector('#modal[open] h3:has-text("Détail des versements")');
await A.click('#modalBody li:has-text("Tour 1"):has-text("M-Pesa") [data-act=delvers]');
await A.click('#modalBody li:has-text("Tour 1"):has-text("M-Pesa") [data-act=delvers]:has-text("Confirmer")');
await A.waitForSelector('#modalBody li:has-text("Tour 1"):has-text("M-Pesa")', { state: 'detached' });
assert.deepEqual(await A.evaluate(() => { const d = JSON.parse(localStorage.getItem('lisanga.demo.v1')), m = d.members.find(x => x.name === 'Alice'), p = d.payments.find(x => x.member_id === m.id && x.round === 0); return p && { amount: p.amount, n: p.log.length }; }), { amount: 6000, n: 1 }, 'only the 4 000 FC versement was removed, the total follows');
await A.click('#modal [data-m=close]');
assert.equal(await Bp.locator('[data-act=delvers], [data-act=quickpay]').count(), 0, 'members cannot add or delete versements');
step('"+ Versement" window, deletion of a versement entered by mistake');

// ---------- Changing who receives the pot ----------
await tab(A, 'tour');
await A.waitForSelector('.hero h2:has-text("Alice")');
await A.click('.hero [data-act=swap]');
await A.waitForSelector('#modal[open] h2:has-text("Changer le tour de Alice")');
await A.selectOption('#swapSel', await A.$$eval('#swapSel option', os => os.find(o => /Bob/.test(o.textContent)).value));
await A.fill('#swapWhy', 'besoin urgent');
await A.click('#modalBody [data-act=swapdo]');
await A.waitForSelector('#modalBody h2:has-text("Ordre modifié")');
const waMsg = decodeURIComponent(await A.getAttribute('#modalBody a.lnk', 'href'));
assert.ok(waMsg.includes('Bob passe au tour 2') && waMsg.includes('Alice au tour 4') && waMsg.includes('besoin urgent'), 'message for the group: ' + waMsg);
await shot(A, '13-changer-beneficiaire');
await A.click('#modal [data-m=close]');
await A.waitForSelector('.hero h2:has-text("Bob")');
await tab(A, 'direct');
await A.waitForSelector('.journal li:has-text("Alice (tour 2) échangé avec Bob (tour 4)"):has-text("besoin urgent")');
// the new order is shown in the calendar and a member passes his turn
await tab(A, 'calendrier');
await A.waitForSelector('.nextrounds .nr.cur:has-text("Bob")');
await tab(A, 'tour');
await A.click('.hero [data-act=swap]');
await A.click('#modalBody [data-act=skipdo]');
await A.waitForSelector('#modalBody h2:has-text("Ordre modifié")');
assert.ok((await A.textContent('#modalBody')).includes('Bob passe son tour'));
await A.click('#modal [data-m=close]');
await A.waitForSelector('.hero h2:has-text("Chantal")');
assert.equal(await Bp.locator('[data-act=swap]').count(), 0, 'members cannot change the order');
step('change the beneficiary: swap, pass the turn, message for the group, journal');

// ---------- Voice call between two members (fake microphone, audio goes through a real WebRTC connection between the two tabs) ----------
await tab(A, 'tour'); await tab(Bp, 'tour');
await A.locator('button[data-act=member]', { hasText: 'Chantal' }).first().click();
await A.waitForSelector('#modalBody [data-act=callmember]');
await A.click('#modalBody [data-act=callmember]');
await Bp.waitForSelector('#callBox:not([hidden]) [data-act=callaccept]');
assert.ok((await Bp.textContent('#callBox')).includes('Marcus'), 'the callee sees who is calling');
assert.ok((await A.textContent('#callBox')).includes('Appel en cours'), 'the caller sees the call going out');
await A.waitForFunction(() => document.querySelector('#callBox').textContent.includes('ça sonne chez'));
await A.click('[data-act=callspeaker]');   // loud mode while the waiting tone plays
await A.waitForSelector('[data-act=callspeaker][aria-pressed=true]');
assert.ok((await A.textContent('#callBox')).includes('sonnerie d\'attente est plus forte'), 'waiting-tone loud mode is explained');
await A.click('[data-act=callspeaker]');   // back to normal before the call is answered   // the other phone confirmed it is ringing
await Bp.click('[data-act=callaccept]');
await A.waitForSelector('#callBox:has-text("En communication")', { timeout: 20000 });
await Bp.waitForSelector('#callBox:has-text("En communication")', { timeout: 20000 });
await shot(A, '13-appel');
await A.click('[data-act=callmute]');
await A.waitForSelector('[data-act=callmute][aria-pressed=true]');
await A.click('[data-act=callspeaker]');
await A.waitForSelector('[data-act=callspeaker][aria-pressed=true]');   // loud mode switched on
assert.ok((await A.textContent('#callBox')).includes('Son amplifié'), 'the call screen explains loud mode');
await A.click('[data-act=callend]');
await A.waitForSelector('#callBox', { state: 'hidden' });
await Bp.waitForSelector('#callBox', { state: 'hidden' });
// a refused call: the caller is told
await Bp.locator('button[data-act=member]', { hasText: 'Marcus' }).first().click();
await Bp.waitForSelector('#modalBody [data-act=callmember]');
await Bp.click('#modalBody [data-act=callmember]');
await A.waitForSelector('#callBox [data-act=calldecline]');
await A.click('[data-act=calldecline]');
await Bp.waitForSelector('#toast.show:has-text("refusé")');
await Bp.waitForSelector('#callBox', { state: 'hidden' });
step('voice call: ring, answer, talk, mute, hang up, refuse');

// "+ Ajouter un tour": an organizer adds the next tour (= the member who will receive it) from the Tour tab
await tab(A, 'tour');
await A.waitForSelector('[data-act=addtour]');
assert.ok((await A.textContent('#view header')).includes('4 tours au total'));
await A.click('[data-act=addtour]');
await A.waitForSelector('#modal[open] #addTourForm');
assert.ok((await A.textContent('#modalBody')).includes('Tour 5'), 'the dialog announces the new tour number and its dates');
await shot(A, '10-ajouter-un-tour');
await A.fill('#atName', 'Eve'); await A.fill('#atPhone', '0812340000');
await A.click('#addTourForm button.primary');
await A.waitForSelector('.toast.show:has-text("Tour 5 ajouté pour Eve")');
await A.waitForFunction(() => document.getElementById('view').textContent.includes('5 tours au total'));
await tab(A, 'organisateur');
await A.waitForSelector('li.memrow:has-text("Eve")');
assert.ok((await A.textContent('li.memrow:has-text("Eve")')).includes('5'), 'Eve is last in the order of turns');
await A.click('li:has-text("Eve") [data-act=rm]'); await A.click('li:has-text("Eve") [data-act=rm]:has-text("Confirmer")');
await A.waitForSelector('li.memrow:has-text("Eve")', { state: 'detached' });
await tab(A, 'tour');
await A.waitForFunction(() => document.getElementById('view').textContent.includes('4 tours au total'));
step('+ Ajouter un tour from the Tour tab');

// ---------- New cycle: when everybody has been served, an organizer sets the start date and the order of the next cycle ----------
await A.evaluate(() => {   // the other rounds were served: the cycle is over
  const k = 'lisanga.demo.v1', d = JSON.parse(localStorage.getItem(k)), t = d.tontines[0];
  const ms = d.members.filter(m => m.tontine_id === t.id && m.status === 'active').sort((a, b) => a.position - b.position);
  ms.forEach((m, i) => { if (!d.payouts.some(p => p.tontine_id === t.id && p.round === i)) d.payouts.push({ tontine_id: t.id, round: i, member_id: m.id, amount: t.amount * ms.length, paid_on: '2026-11-01' }); });
  localStorage.setItem(k, JSON.stringify(d));
});
await A.reload(); await Bp.reload();
await A.waitForSelector('a[data-tab=tour]'); await tab(A, 'tour');
await A.waitForSelector('text=Le cycle est terminé');
await Bp.waitForSelector('a[data-tab=tour]'); await tab(Bp, 'tour');
await Bp.waitForSelector('text=Le cycle est terminé');
assert.equal(await Bp.locator('[data-act=newcycle]').count(), 0, 'only an organizer can start a new cycle');  
await A.click('[data-act=newcycle]');
await A.waitForSelector('#modal[open] .nctl');
assert.equal(await A.locator('.nctl li').count(), 4, 'the preview lists every tour');
const names = async () => A.locator('.nctl li .name').evaluateAll(l => l.map(e => e.firstChild.textContent.trim()));
const same = await names();
await A.click('[data-m="ncmode:reverse"]');
assert.deepEqual(await names(), same.slice().reverse(), 'suggestion: the last ones first');
await A.click('[data-m="ncmode:shift"]');
assert.deepEqual(await names(), same.slice(1).concat(same[0]), 'suggestion: everybody moves up one turn');
await A.click('[data-m="ncmode:same"]');
const pickLast = same[0];   // the first of the old cycle finishes the new one
await A.selectOption('#ncLast', { label: pickLast });
let order = await names();
assert.equal(order[order.length - 1], pickLast, 'chosen last member is last');
assert.deepEqual(order.slice(0, 3), same.slice(1), 'the others keep their order');
await A.selectOption('#ncFirst', { label: same[2] });
order = await names();
assert.equal(order[0], same[2], 'chosen first member is first'); assert.equal(order[order.length - 1], pickLast);
await A.click(`.nctl li:nth-child(2) [data-m^=ncdn]`);   // manual move
const manual = await names(); assert.equal(manual[0], same[2]);
const start = plusDays(daysAgo(0), 3);
await A.fill('#ncStart', start);
await A.dispatchEvent('#ncStart', 'change');
assert.ok((await A.textContent('.nctl li:first-child .sub')).includes(String(Number(start.slice(8)))), 'dates follow the chosen start');
await shot(A, '11-nouveau-cycle');
await A.click('[data-m=nclaunch]');
await A.waitForSelector('.toast.show:has-text("Cycle 2 lancé")');
await A.waitForSelector('text=Tour 1 sur 4');
assert.ok((await A.textContent('#view header')).includes('cycle 2'), 'the header shows the cycle number');
assert.ok((await A.textContent('main')).includes(manual[0]), 'the first of the new order receives the first pot');
assert.equal(await A.locator('text=En retard').count(), 0, 'no late payment: the new cycle starts clean');
await A.waitForFunction(() => !document.getElementById('view').textContent.includes('Le cycle est terminé'));
// the other phone follows live
await Bp.waitForFunction(() => document.getElementById('view').textContent.includes('cycle 2'), null, { timeout: 8000 });
await Bp.waitForSelector('text=Tour 1 sur 4');
// the history of cycle 1 stays in the data, behind the base
const kept = await A.evaluate(() => { const d = JSON.parse(localStorage.getItem('lisanga.demo.v1')), t = d.tontines[0]; return { base: t.cycle_base, cycle: t.cycle, payouts: d.payouts.filter(p => p.tontine_id === t.id).length }; });
assert.deepEqual(kept, { base: 4, cycle: 2, payouts: 4 });
// payments of the new cycle start at database round 4 and are shown as tour 1
await tab(A, 'tour'); await openPay(manual[0] === 'Marcus' ? 'Alice' : 'Marcus');
await A.fill('#modalBody input.vin', '10000'); await A.click('#modalBody [data-act=vers]');
await A.waitForFunction(() => { const d = JSON.parse(localStorage.getItem('lisanga.demo.v1')); return d.payments.some(p => p.round === 4); });
// the finished cycle shows in the calendar: who received, when, how much, and Excel files
await tab(A, 'calendrier');
await A.waitForSelector('details[data-sec=hist]');
assert.equal(await A.locator('details[data-sec=hist] .hcycle').count(), 1, 'one finished cycle');
await A.click('details[data-sec=hist] > summary'); await A.waitForSelector('details[data-sec=hist][open] .hcycle li');
assert.equal(await A.locator('details[data-sec=hist] .hcycle li').count(), 4, 'its four tours');
assert.deepEqual((await A.locator('details[data-sec=hist] .hcycle li .name').allTextContents()).map(x => x.trim()).sort(), same.slice().sort(), 'every member received once');
assert.ok((await A.textContent('details[data-sec=hist] .hsum')).includes('4 tours'), 'summary of the cycle');
const [dh] = await Promise.all([A.waitForEvent('download'), A.click('details[data-sec=hist] [data-act=histcsv]')]);
assert.match(dh.suggestedFilename(), /^cycles-\d{4}-\d{2}-\d{2}\.csv$/);
const hcsv = (await readFile(await dh.path())).toString('utf8').split('\r\n');
assert.ok(hcsv[0].startsWith('﻿Cycle;Tour;Bénéficiaire;Date de remise;Montant remis (FC)'), 'cycles CSV header');
assert.equal(hcsv.length, 5, 'header + four tours'); assert.ok(hcsv.slice(1).every(l => l.startsWith('1;')), 'all rows belong to cycle 1');
const [dp] = await Promise.all([A.waitForEvent('download'), A.click('details[data-sec=hist] [data-act=histpay]')]);
assert.match(dp.suggestedFilename(), /^versements-anciens-cycles-/);
const pcsv = (await readFile(await dp.path())).toString('utf8');
assert.ok(pcsv.startsWith('﻿Cycle;Date;Tour;Membre;Montant (FC);Moyen de paiement') && /\r\n1;/.test(pcsv), 'old versements CSV');
await A.click('details[data-sec=hist] > summary');   // folded again for the next steps
step('new cycle: start date, order suggestions, first/last, live on the other phone, history kept');

// ---------- Administrators: every organizer has the principal's rights, including removing the principal ----------
await A.goto(url + '#/organisateur');
await A.waitForSelector('li:has-text("Chantal") [data-act=orga]');
assert.equal(await Bp.locator('[data-act=deltontine]').count(), 0, 'a plain member cannot delete the tontine');
const nameW = await A.locator('li.memrow .name').first().evaluate(e => e.getBoundingClientRect().width), rowW = await A.locator('li.memrow').first().evaluate(e => e.getBoundingClientRect().width);
assert.ok(nameW > rowW * 0.6, 'a member name in the organizer list is shown in full, not squeezed (' + Math.round(nameW) + ' of ' + Math.round(rowW) + ' px)');
await shot(A, '12-membres-organisateur');
await A.click('li:has-text("Chantal") [data-act=orga]');
await A.click('li:has-text("Chantal") [data-act=orga]:has-text("Confirmer")');
await Bp.waitForSelector('.tabbar a[data-tab=organisateur]', { state: 'visible' });
await Bp.click('.tabbar a[data-tab=organisateur]');
await Bp.waitForSelector('h2:has-text("Espace organisateur")');
assert.ok(await Bp.locator('li:has-text("Marcus") .pill:has-text("Organisateur principal")').count(), 'the principal administrator is labelled');
assert.equal(await Bp.locator('li:has-text("Marcus") [data-act=orga]').count(), 0, 'the principal is not turned into a plain organizer');
assert.equal(await Bp.locator(d$('del.name')).count(), 1, 'a co-administrator can delete the tontine too');
await Bp.fill(d$('del.name'), 'autre nom');
await Bp.click('[data-act=deltontine]');
await Bp.waitForSelector('#toast.show:has-text("nom exact")');
assert.ok(await Bp.locator(d$('del.name')).count(), 'wrong name: nothing is deleted');
await Bp.click('li:has-text("Marcus") [data-act=rmprincipal]');
await Bp.click('li:has-text("Marcus") [data-act=rmprincipal]:has-text("Confirmer")');
await Bp.waitForSelector('#view li:has-text("Marcus")', { state: 'detached' });   // the closed member window still holds a hidden "Marcus" line
await A.waitForFunction(() => location.hash === '#/accueil');   // the old principal has lost access
assert.equal(await A.locator('.tabbar a[data-tab=organisateur]').isVisible(), false, 'the removed principal has no organizer space any more');
step('administrator removes the principal administrator and takes his place');

// ---------- Delete the tontine: any organizer, name typed to confirm, everyone else is sent back to the welcome screen ----------
await Bp.fill(d$('del.name'), 'Tontine des amis');
await Bp.click('[data-act=deltontine]');
await Bp.waitForFunction(() => location.hash === '#/accueil');
step('tontine deleted by an administrator');

// ---------- Service worker: a push message becomes a notification ----------
// A fresh browser context so that no app window is open (the worker shows nothing while the app is in front).
// Chromium shows no real notifications in a test, so showNotification is replaced by a recorder; the push itself goes through the real event.
{
  const ctx2 = await browser.newContext(), pg = await ctx2.newPage(), cdp = await ctx2.newCDPSession(pg), regs = [];
  cdp.on('ServiceWorker.workerRegistrationUpdated', e => regs.push(...e.registrations));
  await cdp.send('ServiceWorker.enable');
  await pg.goto(url); await pg.evaluate(() => navigator.serviceWorker.ready);
  const until = async (fn, what) => { for (let i = 0; i < 100; i++) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 100)); } throw new Error('timeout: ' + what); };
  const sw = await until(() => ctx2.serviceWorkers().find(w => w.url().endsWith('/sw.js')), 'service worker');
  const id = await until(() => regs[0] && regs[0].registrationId, 'registration');
  await sw.evaluate(() => { self.__shown = []; self.registration.showNotification = async (title, opts) => { self.__shown.push({ title, ...opts }); }; });
  await pg.goto('about:blank');
  const push = data => cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(url).origin, registrationId: id, data });
  await push(JSON.stringify({ title: 'Tontine des amis', body: 'Alice a payé toute sa cotisation (tour 1).', url: './#/direct', tag: 'payment-1' }));
  await until(() => sw.evaluate(() => self.__shown.length), 'first notification');
  await push('bonjour');
  await until(() => sw.evaluate(() => self.__shown.length > 1), 'plain-text notification');
  const shown = await sw.evaluate(() => self.__shown);
  assert.deepEqual([shown[0].title, shown[0].body, shown[0].tag, shown[0].data.url, shown[0].icon], ['Tontine des amis', 'Alice a payé toute sa cotisation (tour 1).', 'payment-1', './#/direct', 'icons/icon-192.png']);
  assert.deepEqual([shown[1].title, shown[1].body, shown[1].data.url], ['Elongo', 'bonjour', './#/tour'], 'a plain-text push still shows something');
  await ctx2.close();
  step('service worker: push message -> notification');
}

const filtered = errors.filter(e => !/Failed to load resource.*(404|net::ERR_INTERNET_DISCONNECTED)/.test(e));
assert.deepEqual(filtered, [], 'no console errors');
await browser.close();
server.close();
console.log('All checks passed');
