(() => {
  'use strict';
  // ---------- Helpers ----------
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const B = window.Backend;
  const pad = n => String(n).padStart(2, '0');
  const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const parse = iso => new Date(iso + 'T00:00:00Z');
  const toISO = d => d.toISOString().slice(0, 10);
  const dayDiff = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);
  const fmtDate = iso => new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(parse(iso));
  const fmtShort = iso => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(parse(iso));
  const fmtTime = ts => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const fmtSize = b => b < 1e3 ? b + ' o' : b < 1e6 ? Math.round(b / 1e3) + ' Ko' : (b / 1e6).toFixed(1).replace('.', ',') + ' Mo';
  const num = n => new Intl.NumberFormat('fr-FR').format(n);
  const money = n => num(n) + ' ' + esc(S.cfg ? S.cfg.currency : '');
  // A round lasts interval_days days: from start_date + round × days to that date + days (5 days from the 10th: 10th to 15th).
  // The next round starts on the day this one ends.
  // The end of the round is its deadline: contributions are due and the pot is handed over by then.
  const plusDays = (iso, n) => { const d = parse(iso); d.setUTCDate(d.getUTCDate() + n); return toISO(d); };
  const roundStart = (c, r) => plusDays(c.start_date, r * c.interval_days);
  const roundEnd = (c, r) => plusDays(c.start_date, (r + 1) * c.interval_days);
  const roundDate = roundEnd;
  const callBtn = m => m.user_id && S.user && m.user_id !== S.user.id && m.status === 'active' && callsSupported() && sig ? `<button type="button" class="callico" data-act="callmember" data-uid="${esc(m.user_id)}" data-name="${esc(m.name)}" aria-label="Appeler ${esc(m.name)} en vocal" title="Appeler en vocal">📞</button>` : '';
  const memberLink = m => `<button type="button" class="name-link" data-act="member" data-id="${esc(m.id)}">${esc(m.name)}</button>`;
  function tourPreview(start, days, n) {
    days = Math.round(Number(days));
    if (!start || !(days >= 1)) return "Indiquez le début du premier tour et sa durée en jours : la date de fin s'affiche ici.";
    const cfg = { start_date: start, interval_days: Math.min(365, days) };
    return `Chaque tour dure ${cfg.interval_days} jour${cfg.interval_days > 1 ? 's' : ''}. Tour 1 : du ${fmtShort(roundStart(cfg, 0))} au ${fmtShort(roundEnd(cfg, 0))}, la cagnotte est remise à la fin du tour.`
      + (n > 1 ? ` Dernier tour (${n}) : jusqu'au ${fmtShort(roundEnd(cfg, n - 1))}.` : '');
  }
  const rel = iso => { const d = dayDiff(iso, todayISO()); return d === 0 ? "aujourd'hui" : d === 1 ? 'demain' : d === -1 ? 'hier' : d > 0 ? 'dans ' + d + ' jours' : 'il y a ' + (-d) + ' jours'; };
  const freqText = c => c.interval_days === 1 ? 'chaque jour' : c.interval_days === 7 ? 'chaque semaine' : 'tous les ' + c.interval_days + ' jours';
  const initials = n => n.trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
  const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };

  // How a payment reached the group. Stored in each entry of payments.log ({ a: amount, at: date, m: key }).
  const METHODS = { mpesa: 'M-Pesa', orange: 'Orange Money', airtel: 'Airtel Money', illico: 'Illico Cash', cash_orga: "Cash à l'organisateur", cash_caissier: 'Cash au caissier' };
  const METHOD_GROUPS = [['Mobile Money', ['mpesa', 'orange', 'airtel']], ['Illico', ['illico']], ['Cash', ['cash_orga', 'cash_caissier']]];
  const methodName = k => METHODS[k] || 'Moyen non précisé';
  const lastMethod = () => { const v = store.get('lisanga.lastmethod'); return METHODS[v] ? v : ''; };
  const methodSelect = (id, sel) => `<select class="msel" data-d="m.${esc(id)}" aria-label="Moyen de paiement"><option value="">Moyen de paiement…</option>${METHOD_GROUPS.map(([label, keys]) => `<optgroup label="${esc(label)}">${keys.map(k => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(METHODS[k])}</option>`).join('')}</optgroup>`).join('')}</select>`;

  // ----- theme: automatic (follows the phone), light, dark or black; the choice is kept on this device -----
  const THEMES = ['auto', 'light', 'dark', 'black'], THEME_NAMES = { auto: 'automatique', light: 'clair', dark: 'sombre', black: 'noir' };
  const THEME_ICONS = {
    auto: '<path d="M12 3a9 9 0 1 0 0 18z" fill="currentColor"/><circle cx="12" cy="12" r="9"/>',
    light: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>',
    dark: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
    black: '<circle cx="12" cy="12" r="9" fill="currentColor"/>' };
  const getTheme = () => { const v = store.get('elongo.theme'); return THEMES.includes(v) ? v : 'auto'; };
  function applyTheme() {
    const t = getTheme(), r = document.documentElement;
    if (t === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', t);
    const dark = t === 'dark' || t === 'black' || (t === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches), meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', t === 'black' ? '#000000' : dark ? '#0b1640' : '#13255b');
    const b = $('themeBtn'); if (b) {
      b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${THEME_ICONS[t]}</svg>`;
      b.setAttribute('aria-label', 'Thème : ' + THEME_NAMES[t] + '. Appuyez pour changer.'); b.title = 'Thème : ' + THEME_NAMES[t];
    }
  }
  function setTheme(t) { store.set('elongo.theme', t); applyTheme(); }
  // ----- animations: automatic (follows the phone), always on, or reduced. Many phones switch animations off in battery saver or
  // "Remove animations", which hides the whole design; « Toujours » lets the person keep them anyway. -----
  const MOTIONS = ['auto', 'on', 'off'];
  const getMotion = () => { const v = store.get('elongo.motion'); return MOTIONS.includes(v) ? v : 'auto'; };
  function applyMotion() { const m = getMotion(), r = document.documentElement; if (m === 'auto') r.removeAttribute('data-motion'); else r.setAttribute('data-motion', m); }
  function setMotion(m) { store.set('elongo.motion', m); applyMotion(); }
  const motionReduced = () => { const m = getMotion(); return m === 'off' || (m === 'auto' && !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)); };
  // ----- economy mode: a modest phone or a slow connection (or the person's choice) drops the heavy effects (animated sky, drifting background,
  // glass blur) and stops downloading photos by itself unless on Wi-Fi. The cheap animations stay. -----
  const ECOS = ['auto', 'on', 'off'];
  const getEco = () => { const v = store.get('elongo.eco'); return ECOS.includes(v) ? v : 'auto'; };
  const lowEnd = () => { const n = navigator, c = n.connection || {}; return !!((n.deviceMemory && n.deviceMemory <= 2) || (n.hardwareConcurrency && n.hardwareConcurrency <= 2) || c.saveData || /^(slow-)?2g$|^3g$/.test(c.effectiveType || '')); };
  const ecoOn = () => { const e = getEco(); return e === 'on' || (e === 'auto' && lowEnd()); };
  const onWifi = () => { const c = navigator.connection; return !!(c && c.type === 'wifi'); };
  function applyEco() { const r = document.documentElement; if (ecoOn()) r.setAttribute('data-eco', '1'); else r.removeAttribute('data-eco'); }
  function setEco(e) { store.set('elongo.eco', e); applyEco(); }
  // ----- foldable sections (organizer space, calendar list, chat help): the open/closed choice is kept on this device -----
  const secState = () => { if (!ui.secs) { try { ui.secs = JSON.parse(store.get('elongo.sec') || '{}') || {}; } catch (e) { ui.secs = {}; } } return ui.secs; };
  const secOpen = (key, def) => { const s = secState(); return s[key] === undefined ? !!def : !!s[key]; };
  // Turns "<div><h3>Title</h3>…</div>" into a foldable section; `count` is a small badge next to the title.
  const fold = (key, def, html, count) => {
    const m = html.match(/^<div><h3>(.*?)<\/h3>([\s\S]*)<\/div>$/); if (!m) return html;
    return `<details class="sec" data-sec="${key}"${secOpen(key, def) ? ' open' : ''}><summary><h3>${m[1]}</h3>${count ? `<b class="cnt">${count}</b>` : ''}</summary><div class="secbody">${m[2]}</div></details>`;
  };
  const phoneSaysReduce = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (window.matchMedia) { const mq = matchMedia('(prefers-color-scheme: dark)'); (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(() => { if (getTheme() === 'auto') applyTheme(); }); }

  // ----- life: vibration and confetti (both skipped when the phone asks for reduced motion) -----
  const reduceMotion = () => motionReduced();
  const buzz = ms => { try { if (navigator.vibrate && !reduceMotion()) navigator.vibrate(ms); } catch (e) {} };
  function celebrate() {
    if (reduceMotion()) return;
    const colors = ['#f4b73f', '#ffd982', '#9db2ff', '#5fcf93', '#f58c7c', '#ffffff'], box = document.createElement('div');
    box.className = 'confetti-box'; box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 44; i++) {
      const c = document.createElement('i'); c.className = 'confetti';
      c.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};--x:${Math.round(Math.random() * 160 - 80)}px;--r:${Math.round(Math.random() * 720 - 360)}deg;--d:${(1.8 + Math.random() * 1.4).toFixed(2)}s;animation-delay:${(Math.random() * .4).toFixed(2)}s`;
      box.appendChild(c);
    }
    document.body.appendChild(box); setTimeout(() => box.remove(), 3800);
  }
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200); }
  // Sign-in id: a phone number turned into a private address (no mailbox needed). An address typed with an @ is still accepted so that accounts created before keep working.
  const PHONE_DOMAIN = '@tel.elongo.app';
  function loginId(raw) {
    const v = String(raw || '').trim();
    if (v.includes('@')) return v;
    let d = v.replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = '243' + d.slice(1);
    return d.length >= 8 ? d + PHONE_DOMAIN : '';
  }
  // Supabase refuses passwords under 6 characters (a project setting): a shorter one is completed with a fixed suffix before it is sent.
  const authPw = p => p.length < 6 ? p + '#elongo' : p;
  const shownId = e => String(e || '').endsWith(PHONE_DOMAIN) ? '+' + e.slice(0, -PHONE_DOMAIN.length) : e;
  function friendly(e) {
    const m = String((e && e.message) || ''), c = e && e.code;
    if (/Invalid login credentials/i.test(m)) return 'Numéro ou mot de passe incorrect.';
    if (/already registered/i.test(m)) return 'Un compte existe déjà avec cet identifiant. Connectez-vous.';
    if (/Email not confirmed/i.test(m)) return "Confirmez d'abord votre e-mail (lien reçu par message), puis connectez-vous.";
    if (/at least \d+ characters/i.test(m)) return 'Le mot de passe doit avoir au moins 4 caractères.';
    if (/invalid.*email|email.*invalid/i.test(m)) return 'Numéro de téléphone invalide.';
    if (/rate limit/i.test(m)) return 'Trop de tentatives. Patientez quelques minutes.';
    if (m === 'invalid_code') return "Code d'invitation inconnu.";
    if (m === 'join_closed') return "Les inscriptions sont fermées pour cette tontine.";
    if (m === 'already_joined') return 'Vous êtes déjà dans cette tontine.';
    if (m === 'name_required') return 'Indiquez votre nom.';
    if (m === 'cycle_not_finished') return "Le cycle n'est pas terminé : tous les membres n'ont pas encore reçu la cagnotte.";
    if (m === 'bad_order') return "L'ordre ne correspond pas aux membres actifs de la tontine. Fermez la fenêtre et recommencez.";
    if (m === 'start_required') return 'Choisissez la date de début du cycle.';
    if (m === 'no_account') return "Ce membre n'a pas encore de compte : il n'a pas de mot de passe à réinitialiser.";
    if (m === 'self') return 'Pour changer votre mot de passe, ouvrez « Mon compte ».';
    if (m === 'forbidden') return 'Seul un organisateur de la tontine peut le faire.';
    if (m === 'not_found') return "Ce membre n'est plus dans la tontine.";
    if (m === 'reset_unavailable') return "La réinitialisation n'est pas disponible pour le moment. Réessayez plus tard.";
    if (/should be different from the old password|same_password/i.test(m + ' ' + (c || ''))) return "Choisissez un mot de passe différent de l'ancien.";
    if (c === '42501' || /row-level security|permission denied/i.test(m)) return "Vous n'avez pas le droit de faire cela.";
    if (c === '23505') return 'Cet élément existe déjà.';
    if (c === 'quota_exceeded') return "L'espace de stockage est plein.";
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Pas de connexion à Internet. Réessayez.';
    return 'Action impossible pour le moment. Réessayez.';
  }

  // ---------- State ----------
  const S = {
    user: null, tontines: [], tid: null, cfg: null, view: '', arg: '',
    allMembers: [], contacts: new Map(), pay: new Map(), out: new Map(), oldPay: [], oldOut: [], topics: [], msgs: [], journal: [], reactions: [],
    loaded: false, members: [], pending: [], preview: null,
  };
  const ui = { counts: {}, ringPct: 0, push: { supported: false, subscribed: false, permission: 'default' }, armed: '', draft: {}, authMode: null, copyText: '', topic: 'general', pending: null, att: new Map(), attBusy: new Set(), chatBusy: false, rec: null, rendered: '', seen: null, known: null };
  const dv = (k, def) => ui.draft[k] != null ? ui.draft[k] : def;
  // The principal administrator is the account in tontines.owner_id; every organizer (isAdmin) has the same rights, including over the principal.
  const isCreator = () => !!(S.cfg && S.user && S.cfg.owner_id === S.user.id);
  const myRow = () => S.user ? S.allMembers.find(m => m.user_id === S.user.id) : null;
  // organizer = creator, or an active member the creator named organizer
  const isAdmin = () => isCreator() || !!(myRow() && myRow().is_organizer && myRow().status === 'active');
  const chatName = () => { const m = myRow(); return m && m.status === 'active' ? m.name : isAdmin() ? 'Organisateur' : ''; };
  const canChat = () => !!S.user && !!chatName();

  // ---------- Push notifications ----------
  // The server (Edge Function "push") sends the alerts; here the device subscribes and the service worker shows them.
  const VAPID = (window.LISANGA_CONFIG || {}).vapidPublicKey || '';
  const pushPossible = () => !!VAPID && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol.startsWith('http');
  const b64ToU8 = b => { const p = '='.repeat((4 - b.length % 4) % 4), r = atob((b + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
  async function currentSub() { const reg = await navigator.serviceWorker.getRegistration(); return reg ? reg.pushManager.getSubscription() : null; }
  async function refreshPush() {
    if (!pushPossible()) { ui.push = { supported: false, subscribed: false, permission: 'default' }; return; }
    let sub = null; try { sub = await currentSub(); } catch (e) {}
    ui.push = { supported: true, subscribed: !!sub && Notification.permission === 'granted', permission: Notification.permission };
    render();
  }
  async function enablePush() {
    if (await Notification.requestPermission() !== 'granted') { toast("Notifications refusées. Autorisez-les dans les réglages du navigateur pour ce site."); await refreshPush(); return; }
    const reg = await navigator.serviceWorker.ready, opts = { userVisibleOnly: true, applicationServerKey: b64ToU8(VAPID) };
    let sub;
    try { sub = await reg.pushManager.subscribe(opts); }
    catch (e) { const old = await reg.pushManager.getSubscription(); if (!old) throw e; await old.unsubscribe(); sub = await reg.pushManager.subscribe(opts); }
    const j = sub.toJSON();
    await B.upsert('push_subscriptions', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, 'user_id,endpoint');
    store.set('lisanga.pushlater', ''); toast('Notifications activées sur cet appareil.');
    await refreshPush();
  }
  async function disablePush() {
    try {
      const sub = await currentSub();
      if (sub) { const endpoint = sub.endpoint; await sub.unsubscribe(); await B.remove('push_subscriptions', { endpoint }); }
    } catch (e) { /* best effort */ }
  }
  const PUSH_FN = (window.LISANGA_CONFIG || {}).pushFunction || 'push';   // slug of the Edge Function (Supabase may force another name)
  const notify = body => { B.invoke(PUSH_FN, body).catch(() => {}); };

  // ---------- Offline ----------
  // Reading: the last data received is kept on the phone, so the app opens without network.
  // Writing: a versement entered without network is kept in a queue (operations, not rows: each one is added to the
  // current server state when sent, so it cannot overwrite what other organizers wrote) and sent as soon as the network is back.
  const isNetErr = e => navigator.onLine === false || /Failed to fetch|NetworkError|Load failed|fetch failed|network/i.test(String((e && e.message) || e));
  const newId = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const cacheKey = (name, tid) => 'elongo.cache.' + (S.user ? S.user.id : '') + '.' + (tid || '') + '.' + name;
  async function selectCached(name, tid, opts) {
    if (B.mode === 'demo') return B.select(name, opts);   // the demo data already lives on the phone
    if (navigator.onLine !== false) {
      try { const rows = await B.select(name, opts); store.set(cacheKey(name, tid), JSON.stringify(rows)); ui.stale = false; return rows; }
      catch (e) { if (!isNetErr(e)) throw e; }
    }
    const raw = store.get(cacheKey(name, tid)); ui.stale = true;
    if (raw == null) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  const qKey = () => 'elongo.queue.' + (S.user ? S.user.id : '');
  function getQueue() { try { const v = JSON.parse(store.get(qKey())); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function setQueue(q) { store.set(qKey(), JSON.stringify(q)); chrome(); }
  const pendingOps = () => getQueue().filter(o => o.tid === S.tid);
  // Cycles: the rounds of a new cycle keep counting after the previous one (tontines.cycle_base rounds are behind us). The screens work
  // with the round of the current cycle (0, 1, 2…): S.pay and S.out hold it, and every write adds the base back.
  const rbOf = tid => { const t = S.tontines.find(x => x.id === tid); return (t && t.cycle_base) || 0; };
  const rb = () => rbOf(S.tid);
  // Shows queued versements as if they were already recorded (marked `pending`) on top of the data received from the server.
  function overlayPending() {
    const c = S.cfg; if (!c) return;
    pendingOps().forEach(op => {
      const key = op.round + '_' + op.member_id, old = S.pay.get(key) || { tontine_id: op.tid, round: op.round, member_id: op.member_id, amount: 0, log: [], penalty_paid: false };
      if ((old.log || []).some(x => x.id === op.id)) return;
      const amount = Number(old.amount) + op.a;
      S.pay.set(key, Object.assign({}, old, { amount, paid_on: op.at, done_on: amount >= c.amount ? op.at : old.done_on || null, log: (old.log || []).concat([{ a: op.a, at: op.at, m: op.m, by: op.by, ts: op.ts, id: op.id, pending: true }]) }));
    });
  }
  // Writes one versement on the server, on top of the row as it is there now. Returns { add, total }, 'full' or 'done'.
  async function commitVersement(op) {
    const rows = await B.select('payments', { eq: { tontine_id: op.tid, round: op.round + rbOf(op.tid), member_id: op.member_id } });
    const rec = rows[0] ? Object.assign({}, rows[0], { amount: Number(rows[0].amount) }) : null, log = (rec && rec.log) || [];
    if (log.some(x => x.id === op.id)) return 'done';   // an earlier attempt already wrote it
    const have = rec ? rec.amount : 0, add = Math.min(op.a, op.due - have);
    if (add <= 0) return 'full';
    const total = have + add;
    await B.upsert('payments', { tontine_id: op.tid, round: op.round + rbOf(op.tid), member_id: op.member_id, amount: total, paid_on: op.at, done_on: total >= op.due ? op.at : null,
      log: log.slice(-19).concat([{ a: add, at: op.at, m: op.m, by: op.by, ts: op.ts, id: op.id }]), penalty_paid: !!(rec && rec.penalty_paid) }, 'tontine_id,round,member_id');
    notify({ kind: 'payment', tontine_id: op.tid, round: op.round + rbOf(op.tid), member_id: op.member_id });
    return { add, total };
  }
  async function auditFor(tid, by, text) {
    try { await B.insert('journal', { tontine_id: tid, by_name: String(by || 'Organisateur').slice(0, 60), text: String(text).slice(0, 300) }); } catch (e) { /* journal unavailable */ }
  }
  let syncing = false;
  async function syncQueue() {
    if (syncing || !S.user || navigator.onLine === false) return;
    const q = getQueue(); if (!q.length) return;
    syncing = true; let done = 0, dropped = 0;
    try {
      for (const op of q) {
        try {
          const r = await commitVersement(op);
          if (r && r.add) { done++; await auditFor(op.tid, op.by, 'Versement de ' + plainMoney(r.add) + ' enregistré pour ' + op.name + ' (' + methodName(op.m) + '), tour ' + (op.round + 1) + (r.total >= op.due ? ', cotisation complète' : '') + ' (saisi hors connexion)'); }
          setQueue(getQueue().filter(x => x.id !== op.id));
        } catch (e) {
          if (isNetErr(e)) break;
          dropped++; setQueue(getQueue().filter(x => x.id !== op.id));
        }
      }
    } finally { syncing = false; }
    if (done || dropped) { try { await Promise.all([loadTable('payments'), loadTable('journal')]); } catch (e) { /* retried by the next refresh */ } render(); }
    if (done) toast(done + ' versement' + (done > 1 ? 's' : '') + ' envoyé' + (done > 1 ? 's' : '') + ' au groupe.');
    if (dropped) toast(dropped + ' versement' + (dropped > 1 ? 's' : '') + ' en attente ' + (dropped > 1 ? "n'ont" : "n'a") + ' pas pu être enregistré' + (dropped > 1 ? 's' : '') + ' : vérifiez vos droits ou la cotisation, puis recommencez.');
  }

  // ---------- Data loading ----------
  const normT = t => Object.assign({}, t, { amount: Number(t.amount), penalty: Number(t.penalty) });
  async function loadTontines() { const rows = await selectCached('tontines', '', { order: [['created_at', true]] }); if (rows) S.tontines = rows.map(normT); else throw { message: 'Pas de connexion à Internet. Réessayez.' }; }
  function pickTontine() {
    const want = store.get('lisanga.tid:' + (S.user ? S.user.id : ''));
    S.tid = (S.tontines.find(t => t.id === want) || S.tontines[0] || {}).id || null;
    S.cfg = S.tontines.find(t => t.id === S.tid) || null;
  }
  async function loadTable(name) {
    const tid = S.tid; if (!tid) return;
    const eq = { tontine_id: tid };
    if (name === 'tontines') { const before = rbOf(tid); await loadTontines(); if (tid === S.tid && rbOf(tid) !== before) await Promise.all([loadTable('members'), loadTable('payments'), loadTable('payouts')]);   // a new cycle was started elsewhere
      if (tid === S.tid) { S.cfg = S.tontines.find(t => t.id === tid) || null; if (!S.cfg) { toast("Vous n'avez plus accès à cette tontine (supprimée, ou vous en avez été retiré)."); await afterTontineGone(); } } return; }
    if (name === 'contacts' && !isAdmin()) return;
    if (name === 'reactions') { try { const rr = await selectCached('reactions', tid, { eq }); if (rr && tid === S.tid) S.reactions = rr; } catch (e) { S.reactions = []; } return; }   // silent when the table does not exist yet
    if (name === 'journal') { try { const jr = await selectCached('journal', tid, { eq, order: [['created_at', false]], limit: 100 }); if (jr) S.journal = jr.map(r => Object.assign({}, r, { ts: Date.parse(r.created_at) })); } catch (e) { S.journal = []; } return; }
    const rows = await selectCached(name, tid, name === 'messages' ? { eq, order: [['created_at', false]], limit: 300 } : name === 'journal' ? { eq, order: [['created_at', false]], limit: 100 } : name === 'topics' ? { eq, order: [['created_at', true]] } : name === 'members' ? { eq, order: [['position', true], ['created_at', true]] } : { eq });
    if (tid !== S.tid || !rows) return;   // no network and nothing kept on this phone: leave what is shown
    if (name === 'members') { S.allMembers = rows; S.members = rows.filter(m => m.status === 'active'); S.pending = rows.filter(m => m.status === 'pending'); }
    else if (name === 'contacts') S.contacts = new Map(rows.map(r => [r.member_id, r.phone]));
    else if (name === 'payments') {
      const base = rbOf(tid);   // earlier cycles stay in the database but are not part of the screens
      S.oldPay = rows.filter(r => r.round < base);   // earlier cycles: kept for the history in the calendar
      const next = new Map(rows.filter(r => r.round >= base).map(r => [(r.round - base) + '_' + r.member_id, Object.assign({}, r, { round: r.round - base, amount: Number(r.amount) })]));
      if (S.loaded && !isAdmin()) next.forEach((v, k) => { const o = S.pay.get(k), n = nameOf(v.member_id); if (n && (!o || o.amount !== v.amount)) toast(v.amount >= S.cfg.amount ? n + ' a payé toute sa cotisation.' : n + ' a versé ' + money(v.amount) + ' sur ' + money(S.cfg.amount) + '.'); });
      S.pay = next; overlayPending();
    } else if (name === 'payouts') {
      const base = rbOf(tid);
      S.oldOut = rows.filter(r => r.round < base);
      const next = new Map(rows.filter(r => r.round >= base).map(r => [r.round - base, Object.assign({}, r, { round: r.round - base, amount: Number(r.amount) })]));
      if (S.loaded && !isAdmin()) next.forEach((v, k) => { if (!S.out.has(k) && nameOf(v.member_id)) toast(nameOf(v.member_id) + ' a reçu la cagnotte.'); });
      S.out = next;
    } else if (name === 'journal') S.journal = rows.map(r => Object.assign({}, r, { ts: Date.parse(r.created_at) }));
    else if (name === 'topics') S.topics = rows;
    else if (name === 'messages') {
      S.msgs = rows.reverse().map(m => Object.assign({}, m, { ts: Date.parse(m.created_at), tp: m.topic_id || 'general' }));
      const now = new Set(S.msgs.map(m => m.id));
      if (ui.known && S.view !== 'discussion') S.msgs.forEach(m => { if (!ui.known.has(m.id) && m.author_id !== S.user.id) toast(m.author_name + ' : ' + (m.body ? m.body.slice(0, 60) : '(pièce jointe)')); });
      ui.known = now;
    }
  }
  const nameOf = id => (S.allMembers.find(m => m.id === id) || {}).name;
  const ALL = ['tontines', 'members', 'contacts', 'payments', 'payouts', 'topics', 'messages', 'journal', 'reactions'];
  let unsub = null, queued = new Set(), timer = 0;
  function queue(table) {
    if (table === '*') ALL.forEach(t => queued.add(t)); else queued.add(table);
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const list = [...queued], tid = S.tid; queued = new Set();
      if (!tid) return;
      try { await Promise.all(list.map(loadTable)); } catch (e) { /* next change or refresh retries */ }
      if (tid === S.tid) route(true);
    }, 120);
  }
  async function openTontine() {
    if (unsub) { unsub(); unsub = null; }
    closeSignal();
    S.loaded = false; ui.known = null; ui.seen = null;
    Object.assign(S, { allMembers: [], members: [], pending: [], contacts: new Map(), pay: new Map(), out: new Map(), topics: [], msgs: [], journal: [], reactions: [] });
    if (!S.tid) return;
    store.set('lisanga.tid:' + S.user.id, S.tid);
    await Promise.all(ALL.map(loadTable));
    S.loaded = true;
    unsub = B.subscribe(S.tid, queue);
    openSignal();
  }
  async function bootstrap() {
    if (!S.user) { if (unsub) unsub(); unsub = null; closeSignal(); Object.assign(S, { tontines: [], tid: null, cfg: null, loaded: false }); route(); return; }
    try { await loadTontines(); pickTontine(); await openTontine(); } catch (e) { toast(friendly(e)); }
    route();
    if (S.user) refreshPush();
  }

  // ---------- Derived ----------
  const paidOf = rec => rec ? rec.amount : 0;
  const isFull = rec => !!rec && !!S.cfg && rec.amount >= S.cfg.amount;
  function derive() {
    const n = S.members.length; let cur = 0; while (S.out.has(cur)) cur++;
    const amt = new Map(S.members.map(m => [m.id, paidOf(S.pay.get(cur + '_' + m.id))]));
    let got = 0; amt.forEach(v => { got += v; });
    const paidIds = new Set(S.members.filter(m => isFull(S.pay.get(cur + '_' + m.id))).map(m => m.id));
    return { n, cur, paidIds, amt, got, benef: S.members[cur] || null };
  }
  // A payment is late when made after the round date, or still missing once that date has passed.
  function penOf(c, D, m) {
    if (!c.penalty) return 0;
    const due = roundDate(c, D.cur), rec = S.pay.get(D.cur + '_' + m.id);
    return (isFull(rec) ? (rec.done_on || rec.paid_on || '') > due : todayISO() > due) ? c.penalty : 0;
  }
  // Local numbers (0…) get the country code; international numbers are kept as typed.
  function waPhone(c, raw) {
    let d = String(raw || '').replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = (c.country_code || '243') + d.slice(1);
    return d;
  }
  function personalText(c, D, m) {
    const due = roundDate(c, D.cur), late = dayDiff(due, todayISO()) < 0, pen = penOf(c, D, m), a = D.amt.get(m.id) || 0;
    const fmt = n => num(n) + ' ' + c.currency;
    return `Bonjour ${m.name}, rappel de la tontine « ${c.name} » (tour ${D.cur + 1}) : `
      + (a > 0 ? `il vous reste ${fmt(c.amount - a)} à verser sur votre cotisation de ${fmt(c.amount)} (échéance : ${fmtDate(due)}).` : `votre cotisation de ${fmt(c.amount)} ${late ? 'était attendue' : 'est attendue'} le ${fmtDate(due)}.`)
      + (pen ? ` Une pénalité de ${fmt(pen)} s'applique.` : '') + ' Merci !';
  }
  function reminderText(c, D) {
    const due = roundDate(c, D.cur), fmt = n => num(n) + ' ' + c.currency;
    const miss = S.members.filter(m => !D.paidIds.has(m.id)).map(m => { const a = D.amt.get(m.id) || 0; return a > 0 ? `${m.name} (reste ${fmt(c.amount - a)})` : m.name; });
    return `Rappel tontine « ${c.name} », tour ${D.cur + 1}/${D.n}\nBénéficiaire : ${D.benef.name}\nFin du tour : ${fmtDate(due)}\nCotisation : ${fmt(c.amount)}`
      + (c.penalty ? `\nPénalité de retard : ${fmt(c.penalty)}` : '') + (miss.length ? `\nReste à payer : ${miss.join(', ')}` : '\nTout le monde a payé, merci !');
  }
  const inviteLink = () => location.origin + location.pathname + '#/rejoindre/' + S.cfg.code;
  const waLink = (phone, text) => 'https://wa.me/' + (phone || '') + '?text=' + encodeURIComponent(text);
  // The journal: every operation of an organizer is written there, readable by all members, never editable.
  // If the table does not exist yet (schema.sql not replayed), operations still work and nothing is written.
  async function audit(text) {
    if (!isAdmin() || !S.tid) return;
    try { await B.insert('journal', { tontine_id: S.tid, by_name: (chatName() || 'Organisateur').slice(0, 60), text: String(text).slice(0, 300) }); await loadTable('journal'); } catch (e) { /* journal unavailable */ }
  }
  const plainMoney = n => pdfNum(n) + ' ' + (S.cfg ? S.cfg.currency : '');
  // Receipt of one versement, ready to send on WhatsApp. `x` = { a, m, round, at, by, cum }.
  function receiptText(c, name, x) {
    const f = n => plainMoney(n), left = c.amount - x.cum;
    return ['🧾 REÇU · ' + c.name, 'Membre : ' + name, 'Montant : ' + f(x.a), 'Moyen : ' + methodName(x.m), 'Tour : ' + (x.round + 1), 'Date : ' + (x.at ? fmtShort(x.at) : '-'),
      'Total versé pour ce tour : ' + f(x.cum) + ' sur ' + f(c.amount) + (left > 0 ? ', reste ' + f(left) : ' (complet ✅)'), x.by ? 'Enregistré par : ' + x.by : ''].filter(Boolean).join('\n');
  }

  // ---------- Voice calls ----------
  // One-to-one voice calls inside a tontine (WebRTC). Signalling goes through a Realtime broadcast channel of the tontine (private:
  // only its active members can join, see supabase/calls.sql); the audio travels straight between the two phones.
  // Without a TURN server (config.js: iceServers) some mobile networks cannot connect: the call then ends with a clear message.
  const ICE_SERVERS = (window.LISANGA_CONFIG && window.LISANGA_CONFIG.iceServers) || [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const callsSupported = () => !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  let sig = null, callSt = null, callTimer = 0, callTick = 0, ringTimer = 0, ringCtx = null;
  const callEnded = new Set();   // ids of finished calls: the caller keeps re-sending its invitation for a while, those repeats are ignored
  function openSignal() { closeSignal(); if (S.tid && S.user && B.signal) sig = B.signal(S.tid, onSignal); }
  function closeSignal() { if (callSt) endCall(true, 'ended'); if (sig) { sig.leave(); sig = null; } }
  const sendSig = (k, extra) => { if (sig && callSt) sig.send(Object.assign({ k, id: callSt.id, to: callSt.peer.uid, from: S.user.id, name: chatName() || 'Un membre' }, extra || {})); };
  function unlockAudio() {   // browsers keep a new AudioContext muted until a tap: create and resume it inside a tap handler
    try { ringCtx = ringCtx || new (window.AudioContext || window.webkitAudioContext)(); if (ringCtx.state !== 'running') ringCtx.resume(); } catch (e) { /* no Web Audio */ }
  }
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  function ringStart() {
    ringStop();
    const beep = () => {
      try { unlockAudio(); const o = ringCtx.createOscillator(), g = ringCtx.createGain(); o.frequency.value = 440; g.gain.value = .3; o.connect(g); g.connect(ringCtx.destination); o.start(); o.stop(ringCtx.currentTime + .35); } catch (e) { /* no sound before a first tap */ }
      buzz([300, 200, 300]);
    };
    beep(); ringTimer = setInterval(beep, 2200);
  }
  const ringStop = () => { clearInterval(ringTimer); ringTimer = 0; };
  function ringbackStart() {   // the caller's own tone: a softer, longer beep than the incoming ring
    ringStop();
    const beep = () => { try { unlockAudio(); const o = ringCtx.createOscillator(), g = ringCtx.createGain(); o.frequency.value = 425; g.gain.value = callSt && callSt.loud ? 1 : .3; o.connect(g); g.connect(ringCtx.destination); o.start(); o.stop(ringCtx.currentTime + 1); } catch (e) { /* no sound before a first tap */ } };
    beep(); ringTimer = setInterval(beep, 3000);
  }
  function setLoud(c, on) {   // loudspeaker mode: the page cannot pick the phone's output, so the remote voice is amplified (with a limiter) instead
    const au = $('callAudio'); unlockAudio(); if (!au || !au.srcObject || !ringCtx) return false;
    try {
      if (on) {
        if (!c.loudNodes) { const src = ringCtx.createMediaStreamSource(au.srcObject), gain = ringCtx.createGain(), lim = ringCtx.createDynamicsCompressor(); gain.gain.value = 3; src.connect(gain); gain.connect(lim); lim.connect(ringCtx.destination); c.loudNodes = [src, gain, lim]; }
        au.muted = true;   // the element stays attached (some browsers need it) but the amplified copy is the one we hear
      } else { stopLoud(c); au.muted = false; au.play().catch(() => {}); }
      return true;
    } catch (e) { stopLoud(c); au.muted = false; return false; }
  }
  const stopLoud = c => { (c.loudNodes || []).forEach(n => { try { n.disconnect(); } catch (e) { /* already detached */ } }); c.loudNodes = null; };
  async function setSpeaker(on) {   // browsers cannot force the loudspeaker: use the output device list where it exists
    const au = $('callAudio'); if (!au || !au.setSinkId || !navigator.mediaDevices.enumerateDevices) return false;
    try {
      const outs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput');
      const d = outs.find(x => (on ? /speaker|haut-parleur/i : /earpiece|ear|couteur/i).test(x.label));
      if (!d) return false; await au.setSinkId(d.deviceId); return true;
    } catch (e) { return false; }
  }
  async function micStream() { return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  async function startCall(uid, name) {
    if (callSt) { toast('Un appel est déjà en cours.'); return; }
    if (!callsSupported()) { toast("Les appels vocaux ne sont pas disponibles sur cet appareil."); return; }
    unlockAudio();   // still inside the tap that started the call
    if (!sig || (sig.ok && !sig.ok())) { toast("Les appels ne sont pas disponibles pour l'instant : réessayez dans un instant."); return; }
    let stream; try { stream = await micStream(); } catch (e) { toast('Autorisez le micro pour appeler.'); return; }
    callSt = { id: rid(), peer: { uid, name }, role: 'out', state: 'calling', stream, pc: null, t0: 0, muted: false, queue: [], tries: 0 };
    const c = callSt, again = () => {   // the invitation is repeated every 3 s for about 40 s, so that a member who opens the app after the notification still gets it
      if (callSt !== c || c.state !== 'calling') return;
      if (c.tries++ >= 14) { endCall(true, 'missed'); return; }
      sendSig('invite'); callTimer = setTimeout(again, 3000);
    };
    again(); notify({ kind: 'call', tontine_id: S.tid, to: uid }); renderCall();
  }
  function makePc(c) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS }); c.pc = pc;
    c.stream.getTracks().forEach(t => pc.addTrack(t, c.stream));
    pc.onicecandidate = e => { if (e.candidate && callSt === c) sendSig('ice', { d: e.candidate.toJSON() }); };
    pc.ontrack = e => { const au = $('callAudio'); if (au) { au.srcObject = e.streams[0]; au.play().catch(() => {}); if (c.loud) setLoud(c, true); } };
    let lost = 0;
    pc.onconnectionstatechange = () => {
      if (callSt !== c) return; const st = pc.connectionState;
      if (st === 'connected') { clearTimeout(lost); clearTimeout(callTimer); if (c.state !== 'active') { c.state = 'active'; c.t0 = Date.now(); callTick = setInterval(renderCallTime, 1000); renderCall(); buzz(30); } }
      else if (st === 'failed') endCall(true, 'failed');
      else if (st === 'disconnected') { clearTimeout(lost); lost = setTimeout(() => { if (callSt === c && pc.connectionState !== 'connected') endCall(true, 'failed'); }, 8000); }
    };
    callTimer = setTimeout(() => { if (callSt === c && c.state !== 'active') endCall(true, 'failed'); }, 25000);   // no audio path after 25 s: give up
    return pc;
  }
  const flushIce = async c => { for (const d of c.queue.splice(0)) { try { await c.pc.addIceCandidate(d); } catch (e) { /* stale candidate */ } } };
  async function onSignal(m) {
    try {
      if (!m || !S.user || m.to !== S.user.id) return;
      const c = callSt;
      if (m.k === 'invite') {
        if (c && c.id === m.id && c.role === 'in' && c.state === 'ringing') sig.send({ k: 'ringing', id: m.id, to: m.from, from: S.user.id });   // repeated invitation: tell the caller again
        if (callEnded.has(m.id) || (c && c.id === m.id)) return;
        if (c || !callsSupported()) { sig.send({ k: 'busy', id: m.id, to: m.from, from: S.user.id }); return; }
        callSt = { id: m.id, peer: { uid: m.from, name: String(m.name || 'Un membre').slice(0, 60) }, role: 'in', state: 'ringing', stream: null, pc: null, t0: 0, muted: false, queue: [] };
        ringStart(); sig.send({ k: 'ringing', id: m.id, to: m.from, from: S.user.id });
        callTimer = setTimeout(() => { if (callSt && callSt.state === 'ringing') endCall(false, 'missed'); }, 50000); renderCall(); return;
      }
      if (!c || c.id !== m.id) return;
      if (m.k === 'ringing' && c.role === 'out' && c.state === 'calling') { if (!c.remoteRings) { c.remoteRings = true; ringbackStart(); renderCall(); } return; }
      if (m.k === 'accept' && c.role === 'out' && c.state === 'calling') {
        ringStop(); clearTimeout(callTimer); c.state = 'connecting'; renderCall();
        const pc = makePc(c), offer = await pc.createOffer(); await pc.setLocalDescription(offer); sendSig('offer', { d: { type: offer.type, sdp: offer.sdp } });
      } else if (m.k === 'offer' && c.role === 'in' && c.pc) {
        await c.pc.setRemoteDescription(m.d); await flushIce(c);
        const ans = await c.pc.createAnswer(); await c.pc.setLocalDescription(ans); sendSig('answer', { d: { type: ans.type, sdp: ans.sdp } });
      } else if (m.k === 'answer' && c.role === 'out' && c.pc) { await c.pc.setRemoteDescription(m.d); await flushIce(c); }
      else if (m.k === 'ice') { if (c.pc && c.pc.remoteDescription) { try { await c.pc.addIceCandidate(m.d); } catch (e) { /* stale candidate */ } } else c.queue.push(m.d); }
      else if (m.k === 'decline') endCall(false, 'declined');
      else if (m.k === 'busy') endCall(false, 'busy');
      else if (m.k === 'end') endCall(false, m.why === 'missed' ? 'missed' : 'ended');
    } catch (e) { endCall(true, 'failed'); }
  }
  async function acceptCall() {
    const c = callSt; if (!c || c.role !== 'in' || c.state !== 'ringing') return;
    ringStop(); clearTimeout(callTimer);
    try { c.stream = await micStream(); } catch (e) { toast('Autorisez le micro pour répondre.'); sendSig('decline'); endCall(false, ''); return; }
    if (callSt !== c) { c.stream.getTracks().forEach(t => t.stop()); return; }
    c.state = 'connecting'; makePc(c); renderCall(); sendSig('accept');
  }
  function endCall(send, why) {
    const c = callSt; if (!c) return;
    if (send) sendSig('end', { why });
    callSt = null; callEnded.add(c.id);
    clearTimeout(callTimer); clearInterval(callTick); ringStop();
    try { c.pc && c.pc.close(); } catch (e) { /* already closed */ }
    try { c.stream && c.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* already stopped */ }
    stopLoud(c); const au = $('callAudio'); if (au) { au.srcObject = null; au.muted = false; }
    renderCall();
    const msg = { missed: c.role === 'in' ? 'Appel manqué de ' + c.peer.name + '.' : 'Pas de réponse de ' + c.peer.name + '.', declined: c.peer.name + ' a refusé l\'appel.', busy: c.peer.name + ' est déjà en ligne.',
      failed: "Connexion impossible : le réseau empêche l'appel direct. Réessayez, ou passez par un autre réseau (Wi-Fi ou données mobiles).", ended: 'Appel terminé.' }[why];
    if (msg) toast(msg);
  }
  function renderCallTime() { const t = $('callTime'), c = callSt; if (!t || !c || c.state !== 'active') return; const s = Math.floor((Date.now() - c.t0) / 1000); t.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function renderCall() {
    const b = $('callBox'); if (!b) return; const c = callSt; b.hidden = !c;
    if (!c) { b.innerHTML = ''; return; }
    const md = $('modal'); if (md && md.open) md.close();   // an open window would stay above the call screen
    const label = c.state === 'ringing' ? 'Appel vocal entrant…' : c.state === 'calling' ? (c.remoteRings ? 'Appel en cours… ça sonne chez ' + c.peer.name : 'Appel en cours… en attente de ' + c.peer.name) : c.state === 'connecting' ? 'Connexion…' : 'En communication';
    b.innerHTML = `<div class="callcard"><span class="av big" style="--h:${hueOf(c.peer.name)}" aria-hidden="true">${esc(initials(c.peer.name))}</span><h2>${esc(c.peer.name)}</h2><p class="sub" id="callState">${label}</p><p class="calltime num" id="callTime"></p>${c.hint ? `<p class="callhint">${esc(c.hint)}</p>` : ''}
      <div class="callbtns">${c.state === 'ringing'
        ? '<button type="button" class="callbtn ok" data-act="callaccept" aria-label="Répondre">📞<span>Répondre</span></button><button type="button" class="callbtn no" data-act="calldecline" aria-label="Refuser">✖<span>Refuser</span></button>'
        : `<button type="button" class="callbtn${c.muted ? ' on' : ''}" data-act="callmute" aria-pressed="${c.muted}" aria-label="Couper le micro">${c.muted ? '🔇' : '🎙️'}<span>${c.muted ? 'Micro coupé' : 'Micro'}</span></button><button type="button" class="callbtn${c.loud ? ' on' : ''}" data-act="callspeaker" aria-pressed="${!!c.loud}" aria-label="Haut-parleur">🔊<span>${c.loud ? 'Son fort' : 'Haut-parleur'}</span></button><button type="button" class="callbtn no" data-act="callend" aria-label="Raccrocher">📵<span>Raccrocher</span></button>`}</div></div>`;
    renderCallTime();
    const f = b.querySelector('button'); if (f && c.state === 'ringing') f.focus();
  }
  window.addEventListener('pagehide', () => { if (callSt) endCall(true, 'ended'); });

  // ---------- Effects: animated sky, progress ring, climbing numbers ----------
  // Decorative only. Skipped when the phone asks for reduced motion (and in automated browsers, so tests read final values).
  const calm = () => motionReduced() || !!navigator.webdriver;
  // One canvas lives behind the hero card: a drifting network of points, twinkling gold stars and a glowing planet on an orbit.
  // It is moved into the new hero after every render, so a live update does not restart the animation.
  const sky = (() => {
    let cv = null, g = null, host = null, W = 0, H = 0, pts = [], raf = 0, last = 0, seen = true, io = null;
    const dpr = () => Math.min(2, window.devicePixelRatio || 1);
    function init() {
      W = host.clientWidth; H = host.clientHeight; if (!W || !H) return;
      cv.width = W * dpr(); cv.height = H * dpr(); g.setTransform(dpr(), 0, 0, dpr(), 0, 0);
      const n = Math.max(14, Math.round(W * H / 6500));
      pts = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .22, vy: (Math.random() - .5) * .22, r: .7 + Math.random() * 1.3, star: Math.random() < .2, ph: Math.random() * 6.28 }));
    }
    function draw(t) {
      g.clearRect(0, 0, W, H); const L = Math.min(105, Math.max(64, W / 4));
      for (const p of pts) { p.x += p.vx; p.y += p.vy; if (p.x < -8) p.x = W + 8; if (p.x > W + 8) p.x = -8; if (p.y < -8) p.y = H + 8; if (p.y > H + 8) p.y = -8; }
      g.lineWidth = .6;
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i], b = pts[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < L) { g.strokeStyle = `rgba(157,178,255,${(.22 * (1 - d / L)).toFixed(3)})`; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
      }
      for (const p of pts) {
        const tw = .55 + .45 * Math.sin(t / 700 + p.ph);
        g.globalAlpha = p.star ? tw : .75; g.fillStyle = p.star ? '#f4b73f' : '#cdd8ff';
        g.beginPath(); g.arc(p.x, p.y, p.star ? p.r + 1 : p.r, 0, 6.2832); g.fill();
      }
      g.globalAlpha = 1;
      const cx = W * .68, cy = H * .5, rx = W * .5, ry = H * .3;   // orbit: a dotted ellipse with a glowing planet
      g.save(); g.translate(cx, cy); g.rotate(-.3); g.setLineDash([2, 7]); g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 1;
      g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 6.2832); g.stroke(); g.setLineDash([]);
      const a = t / 5200, px = Math.cos(a) * rx, py = Math.sin(a) * ry, gr = g.createRadialGradient(px, py, 0, px, py, 13);
      gr.addColorStop(0, 'rgba(255,236,170,.95)'); gr.addColorStop(.35, 'rgba(244,183,63,.55)'); gr.addColorStop(1, 'rgba(244,183,63,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(px, py, 13, 0, 6.2832); g.fill(); g.restore();
    }
    function loop(t) {
      if (!cv || !cv.isConnected) { raf = 0; return; }
      raf = requestAnimationFrame(loop);
      if (!seen || document.hidden || t - last < 33) return;   // about 30 images per second, paused when out of sight
      last = t; draw(t);
    }
    return {
      attach(h) {
        if (!cv) { cv = document.createElement('canvas'); cv.className = 'sky'; cv.setAttribute('aria-hidden', 'true'); g = cv.getContext('2d'); }
        if (!g) return;
        host = h; if (cv.parentNode !== h) h.prepend(cv);
        if (io) io.disconnect();
        if ('IntersectionObserver' in window) { io = new IntersectionObserver(es => { seen = es[0].isIntersecting; }); io.observe(h); }
        if (!pts.length || Math.abs(W - h.clientWidth) > 8 || Math.abs(H - h.clientHeight) > 8) init();
        draw(performance.now());
        if (!calm() && !ecoOn() && !raf) raf = requestAnimationFrame(loop);
      },
    };
  })();
  // Ring: how many members have paid their whole contribution for the round. It grows from its last value.
  function ringHtml(paid, n) {
    const pct = n ? Math.round(100 * paid / n) : 0, R = 31, C = 2 * Math.PI * R, from = ui.ringPct || 0;
    return `<div class="ring" role="img" aria-label="${paid} membre${paid > 1 ? 's' : ''} sur ${n} ${paid > 1 ? 'ont' : 'a'} tout versé"><svg viewBox="0 0 76 76" aria-hidden="true"><circle class="rt" cx="38" cy="38" r="${R}"/>
      <circle class="rv" cx="38" cy="38" r="${R}" data-p="${pct}" data-c="${C.toFixed(1)}" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C * (1 - from / 100)).toFixed(1)}"/></svg><b class="num">${paid}/${n}</b><small>ont payé</small></div>`;
  }
  // Numbers that climb to their value: elements carry data-count (the value) and data-ck (what it is); the markup already holds the final text.
  function countUps() {
    document.querySelectorAll('#view [data-count]').forEach(el => {
      const key = el.dataset.ck || 'n', to = Number(el.dataset.count), from = ui.counts[key] === undefined ? 0 : ui.counts[key]; ui.counts[key] = to;
      if (calm() || from === to) return;
      const t0 = performance.now(), d = 700;
      const plain = el.dataset.plain !== undefined, show = v => plain ? Math.round(v) + el.dataset.plain : money(Math.round(v));
      const step = now => { if (!el.isConnected) return; const k = Math.min(1, (now - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = show(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
      el.textContent = show(from); requestAnimationFrame(step);
    });
  }

  // Evolution table: when it is wider than the screen, scroll so that the current round (gold column) is visible next to the names.
  function liveScroll() {
    const w = document.querySelector('#view .mxwrap'); if (!w) return;
    if (ui.liveLeft === undefined) { const cc = w.querySelector('thead th.cc'), first = w.querySelector('th:first-child'); ui.liveLeft = cc ? Math.max(0, cc.offsetLeft - (first ? first.offsetWidth : 0) - 8) : 0; }
    w.scrollLeft = ui.liveLeft;
    w.addEventListener('scroll', () => { ui.liveLeft = w.scrollLeft; }, { passive: true });   // a live update redraws the table: keep where the person scrolled to
  }
  // Placeholder shown while the data loads: a few blocks that shimmer (the word stays for screen readers).
  const skeleton = () => '<div class="skel" role="status" aria-label="Chargement…"><i></i><i></i><i></i></div>';

  // ---------- Router ----------
  const TABS = ['bord', 'tour', 'calendrier', 'direct', 'discussion', 'organisateur'];
  const go = hash => { if (location.hash === hash) route(); else location.hash = hash; };
  function route(soft) {
    const [, r, arg] = (location.hash || '').split('/');
    let view;
    if (!S.user) { if (r === 'rejoindre' && arg) try { sessionStorage.setItem('lisanga.code', arg); } catch (e) {} view = 'auth'; }
    else if (r === 'rejoindre' && arg) { view = 'join'; S.arg = arg; }
    else if (r === 'accueil' || !S.tid) view = 'welcome';
    else if (myRow() && myRow().status === 'pending' && !isAdmin()) view = 'pending';
    else view = TABS.includes(r) ? r : 'bord';
    if (view === 'organisateur' && !isAdmin()) view = 'bord';
    const changed = S.view !== view;
    if (changed) { ui.armed = ''; ui.copyText = ''; ui.rendered = ''; ui.counts = {}; ui.ringPct = 0; ui.liveLeft = undefined; }
    S.view = view;
    if (soft === true && !changed && ['auth', 'welcome', 'join'].includes(view)) return;   // data changes do not concern these forms
    if (view === 'join' && (changed || !soft)) loadPreview(arg);
    render();
    if (changed) { window.scrollTo(0, 0); const v = $('view'); v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter'); clearTimeout(ui.enterT); ui.enterT = setTimeout(() => v.classList.remove('enter'), 900); }   // cards slide in when the screen changes, not on every live update
  }
  async function loadPreview(code) {
    S.preview = null;
    try { const r = await B.rpc('tontine_preview', { p_code: code }); S.preview = r && r[0] ? r[0] : { missing: true }; } catch (e) { S.preview = { missing: true }; }
    if (S.view === 'join') render();
  }

  // ---------- Render ----------
  // The focused field keeps its text and caret across a re-render, so live updates never interrupt typing.
  const focusKey = el => el.dataset && (el.dataset.d ? 'd:' + el.dataset.d : el.dataset.phone ? 'p:' + el.dataset.phone : el.id ? 'i:' + el.id : '');
  function render() {
    const v = $('view'), a = document.activeElement;
    chrome();
    if (!(B.user && B.user.must)) ui.forcePw = false;
    else if (!ui.forcePw || !$('modal').open) { ui.forcePw = true; pwForm(true); }   // a reset password must be replaced before anything else
    const ready = S.loaded || ['auth', 'welcome', 'join'].includes(S.view);
    if (!ready) { v.innerHTML = skeleton(); ui.rendered = ''; return; }
    if (S.view === 'discussion') { if (ui.rendered !== 'discussion') { v.innerHTML = chatSkeleton(); ui.rendered = 'discussion'; } renderChatParts(); return; }
    let keep = null;
    if (a && v.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && focusKey(a)) keep = { k: focusKey(a), value: a.value, s: a.selectionStart, e: a.selectionEnd };
    const D = S.cfg ? derive() : null;
    const html = ({ auth: viewAuth, welcome: viewWelcome, join: viewJoin, pending: viewPending, bord: () => viewHome(D), tour: () => viewTour(D), calendrier: () => viewCal(D), direct: () => viewLive(D), organisateur: () => viewAdmin(D) })[S.view];
    v.innerHTML = html ? html() : '';
    ui.rendered = S.view;
    requestAnimationFrame(() => {   // the pot bar and the ring grow from their last value
      document.querySelectorAll('#view .bar i[data-w]').forEach(i => { i.style.width = i.dataset.w + '%'; ui.potPct = Number(i.dataset.w); });
      document.querySelectorAll('#view .ring .rv').forEach(c => { c.style.strokeDashoffset = (Number(c.dataset.c) * (1 - Number(c.dataset.p) / 100)).toFixed(1); ui.ringPct = Number(c.dataset.p); });
    });
    v.querySelectorAll('.hero').forEach(sky.attach); countUps(); liveScroll();
    if (keep) {
      const x = [...v.querySelectorAll('input,textarea')].find(el => focusKey(el) === keep.k);
      if (x) { x.focus({ preventScroll: true }); if (x.value !== keep.value && x.type !== 'checkbox') x.value = keep.value; try { x.setSelectionRange(keep.s, keep.e); } catch (e) {} }
    }
  }
  function chrome() {
    const signed = !!S.user;
    $('topbar').hidden = !signed;
    $('demoBanner').hidden = B.mode !== 'demo';
    const nq = S.user ? pendingOps().length : 0, off = navigator.onLine === false, ob = $('offlineBanner');
    ob.hidden = !(S.user && (off || nq || ui.stale));
    ob.innerHTML = (off ? '📴 <b>Hors connexion.</b> ' + (S.tid ? 'Les nouveaux versements sont gardés sur ce téléphone. ' : '') : ui.stale ? '📴 <b>Données de la dernière connexion.</b> ' : '') + (nq ? `⏳ ${nq} versement${nq > 1 ? 's' : ''} en attente d'envoi.` + (off ? '' : ' <button type="button" class="mini" data-act="syncnow">Envoyer maintenant</button>') : '');
    const tabs = signed && S.tid && TABS.includes(S.view);
    $('tabbar').hidden = !tabs;
    document.querySelectorAll('.tabbar a').forEach(a => { a.classList.toggle('on', a.dataset.tab === S.view); a.hidden = a.dataset.role === 'orga' && !isAdmin(); });
    const tb = $('tabbar'), shown = [...tb.querySelectorAll('a')].filter(a => !a.hidden), at = shown.findIndex(a => a.classList.contains('on'));
    tb.style.setProperty('--n', shown.length || 1); tb.style.setProperty('--i', Math.max(0, at)); tb.classList.toggle('has', at >= 0);
    shown.forEach((a, i) => { if (i === at) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (!tb.classList.contains('go')) requestAnimationFrame(() => tb.classList.add('go'));   // the pill only slides once it has been placed
    $('liveDot').hidden = !(signed && S.tid);
    if (signed) { const m = myRow(); $('userChip').textContent = (m ? m.name : shownId(S.user.email)); }
    $('reqBadge').textContent = S.pending.length; $('reqBadge').hidden = !(isAdmin() && S.pending.length);
    const unread = S.loaded ? totalUnread() : 0; $('chatBadge').textContent = unread; $('chatBadge').hidden = !unread;
  }

  // ----- auth & onboarding -----
  function viewAuth() {
    const code = sessionStorage.getItem('lisanga.code'), up = (ui.authMode || (code ? 'up' : 'in')) === 'up';   // an invited person has no account yet
    return `<section class="panel auth"><div class="authhead"><img src="icons/icon-192.png" alt="" width="72" height="72"><div><p class="eyebrow">Tontine</p><h2>Elongo</h2></div></div><p class="hint" style="margin:6px 0 14px">Suivez votre tontine en direct avec le groupe.</p>
      ${code ? '<div class="mine" style="margin-bottom:14px">Vous êtes invité à rejoindre une tontine. Connectez-vous ou créez un compte pour continuer.</div>' : ''}
      <div class="seg"><button type="button" data-act="authmode" data-mode="in" aria-pressed="${!up}">Se connecter</button><button type="button" data-act="authmode" data-mode="up" aria-pressed="${up}">Créer un compte</button></div>
      <form id="authForm"><label class="f">Numéro de téléphone<input type="text" name="email" required autocomplete="tel" inputmode="tel" autocapitalize="none" spellcheck="false" placeholder="Ex. 0812345678"></label>
      <label class="f">Mot de passe${up ? ' (4 caractères minimum, à retenir)' : ''}<span class="pw"><input type="password" name="password" required minlength="4" autocomplete="${up ? 'new-password' : 'current-password'}"><button type="button" class="eye" data-act="showpw" aria-label="Afficher le mot de passe" aria-pressed="false" title="Afficher le mot de passe"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button></span></label>
      <p class="error" id="authErr" role="alert"></p><button class="primary" type="submit">${up ? 'Créer mon compte' : 'Se connecter'}</button></form>${up ? '' : '<p class="hint" style="margin-top:12px;text-align:center"><button type="button" class="mini" data-act="forgotpw">Mot de passe oublié ?</button></p>'}</section>`;
  }
  const createForm = () => `<section class="panel"><h2>Créer ma tontine</h2><form id="createForm" class="grid">
      <label class="f">Nom du groupe<input data-d="c.name" value="${esc(dv('c.name', ''))}" required maxlength="60" placeholder="Ex. Tontine des amis"></label>
      <label class="f">Cotisation par membre<input data-d="c.amount" value="${esc(dv('c.amount', ''))}" type="number" min="1" step="any" required placeholder="10000"></label>
      <label class="f">Monnaie<input data-d="c.cur" value="${esc(dv('c.cur', 'FC'))}" maxlength="8" required></label>
      <label class="f">Durée d'un tour (jours)<input data-d="c.days" value="${esc(dv('c.days', 30))}" type="number" min="1" max="365" step="1" required></label>
      <label class="f">Début du premier tour<input data-d="c.start" value="${esc(dv('c.start', todayISO()))}" type="date" required></label>
      <p class="hint" id="prev-c" style="grid-column:1/-1">${esc(tourPreview(dv('c.start', todayISO()), dv('c.days', 30), 0))}</p>
      <label class="f">Votre nom<input data-d="c.me" value="${esc(dv('c.me', ''))}" required maxlength="40" placeholder="Votre nom dans le groupe"></label>
      <div class="f">Participation<label class="inl"><input type="checkbox" data-d="c.part" ${dv('c.part', true) ? 'checked' : ''}> Je participe aux tours</label></div>
      <div class="mine" id="orgRule" style="grid-column:1/-1"><b>🔑 Mot de passe oublié ?</b> Elongo n'a pas d'e-mail : c'est un <b>organisateur</b> qui réinitialise le mot de passe d'un membre. Si c'est un organisateur qui l'oublie, il faut qu'un <b>autre organisateur</b> le fasse. Après la création, nommez donc au moins un second organisateur (Organisateur → Membres → « Nommer organisateur »). Tous les organisateurs ont les mêmes droits.</div>
      <button class="primary" type="submit">Créer la tontine</button></form></section>`;
  const joinFields = () => `<input data-d="j.name" value="${esc(dv('j.name', ''))}" maxlength="40" placeholder="Votre nom" aria-label="Votre nom" required>
      <input data-d="j.phone" value="${esc(dv('j.phone', S.user && S.user.email.endsWith(PHONE_DOMAIN) ? shownId(S.user.email).slice(1) : ''))}" class="ph" inputmode="tel" placeholder="Téléphone WhatsApp" aria-label="Votre numéro de téléphone">`;
  function viewWelcome() {
    return `<section class="panel empty"><h2>Bienvenue sur Elongo</h2><p class="hint">Créez la tontine de votre groupe, ou rejoignez celle de vos amis avec le code que l'organisateur vous a donné.</p>${S.tid ? '<p style="margin-top:12px"><button type="button" data-act="back">Retour à ma tontine</button></p>' : ''}</section>
      ${createForm()}
      <section class="panel"><h2>Rejoindre une tontine</h2><form id="joinCodeForm" class="addrow" style="margin-top:0">
        <input data-d="j.code" value="${esc(dv('j.code', ''))}" maxlength="20" placeholder="Code d'invitation" aria-label="Code d'invitation" required autocapitalize="none">${joinFields()}
        <button class="primary" type="submit">Demander à rejoindre</button></form>
        <p class="hint" style="margin-top:8px">Votre numéro n'est visible que par l'organisateur.</p></section>`;
  }
  function viewJoin() {
    const p = S.preview;
    if (!p) return skeleton();
    if (p.missing) return `<section class="panel empty"><h2>Code inconnu</h2><p>Ce lien d'invitation n'est pas valide. Demandez-en un nouveau à l'organisateur.</p><button type="button" data-act="back">Retour</button></section>`;
    if (!p.join_open) return `<section class="panel empty"><h2>Inscriptions fermées</h2><p>L'organisateur de « ${esc(p.name)} » n'accepte plus de demandes.</p><button type="button" data-act="back">Retour</button></section>`;
    return `<section class="panel"><p class="eyebrow">Invitation</p><h2>Rejoindre « ${esc(p.name)} »</h2>
      <p class="hint" style="margin:8px 0 0">L'organisateur doit valider votre demande, puis votre nom apparaîtra dans le calendrier.</p>
      <form id="joinCodeForm" class="addrow"><input type="hidden" data-d="j.code" value="${esc(S.arg)}">${joinFields()}<button class="primary" type="submit">Demander à rejoindre</button></form>
      <p class="hint" style="margin-top:8px">Votre numéro n'est visible que par l'organisateur.</p></section>`;
  }
  function viewPending() {
    return `<section class="panel empty"><h2>Demande envoyée</h2><p>L'organisateur de « ${esc(S.cfg.name)} » doit valider votre demande. Cet écran se met à jour tout seul dès que c'est fait.</p>
      <p><button type="button" data-act="cancelreq">Annuler ma demande</button></p></section>`;
  }

  // ----- tour -----
  function viewTour(D) {
    const c = S.cfg;
    const pushBanner = ui.push.supported && !ui.push.subscribed && ui.push.permission !== 'denied' && !store.get('lisanga.pushlater')
      ? `<div class="remind compact" title="Soyez prévenu des versements, des remises de cagnotte et des messages, même appli fermée."><span>🔔 <b>Alertes sur ce téléphone</b></span><span class="versrow"><button class="mini primary" data-act="pushon">Activer</button><button class="mini" data-act="pushlater">Plus tard</button></span></div>` : '';
    const hi = (chatName() || '').split(' ')[0], header = `<header><p class="eyebrow">${hi ? 'Bonjour ' + esc(hi) + ' 👋' : 'Tontine'}</p><h2 style="font-size:1.6rem">${esc(c.name)}</h2>
      <p class="hint" style="margin-top:6px">${money(c.amount)} par membre, ${freqText(c)}. ${D.n} membre${D.n > 1 ? 's' : ''}, ${D.n} tour${D.n > 1 ? 's' : ''} au total${(c.cycle || 1) > 1 ? ' · cycle ' + c.cycle : ''}.</p>${isAdmin() ? '<p style="margin-top:10px"><button type="button" class="mini primary" data-act="addtour">+ Ajouter un tour</button></p>' : ''}</header>` + pushBanner;
    if (!D.n) return header + `<section class="panel empty"><h2>Aucun membre pour l'instant</h2><p>${isAdmin() ? "Ajoutez les membres ou partagez le lien d'invitation dans l'onglet Organisateur." : "L'organisateur va ajouter les membres du groupe."}</p></section>`;
    if (D.cur >= D.n) return header + `<section class="panel empty"><h2>Le cycle est terminé</h2><p>Les ${D.n} membres ont tous reçu la cagnotte.</p>${isAdmin() ? '<p><button type="button" class="primary" data-act="newcycle">+ Nouveau cycle</button></p>' : ''}${isAdmin() && D.cur > 0 ? undoBtn(D, '') : ''}</section>`;
    const due = roundDate(c, D.cur), late = dayDiff(due, todayISO()) < 0, pot = c.amount * D.n, got = D.got, pct = Math.min(100, Math.round(100 * got / pot)), miss = D.n - D.paidIds.size;
    const me = myRow(), mi = me ? S.members.findIndex(m => m.id === me.id) : -1;
    let mine = '', remind = '';
    if (mi >= 0) {
      mine = mi < D.cur ? `<div class="mine">Vous avez déjà reçu votre part (tour ${mi + 1}).</div>`
        : mi === D.cur ? `<div class="mine"><b>C'est votre tour.</b> Cagnotte de ${money(pot)} à remettre le ${esc(fmtDate(due))}.</div>`
        : `<div class="mine">Votre tour : du ${esc(fmtShort(roundStart(c, mi)))} au <b>${esc(fmtDate(roundEnd(c, mi)))}</b> (${esc(rel(roundEnd(c, mi)))}), tour ${mi + 1} sur ${D.n}.</div>`;
      const pu = punctuality(me); if (pu.streak >= 1) mine += `<div class="mine star">⭐ ${pu.streak > 1 ? pu.streak + ' tours payés à temps d\'affilée. Bravo !' : 'Dernier tour payé à temps. Bravo !'}</div>`;
      if (!D.paidIds.has(me.id)) {
        const dd = dayDiff(due, todayISO()), pen = penOf(c, D, me), rest = c.amount - (D.amt.get(me.id) || 0);
        if (dd < 0) remind = `<div class="remind late"><b>Cotisation en retard.</b> Versez ${money(rest)} dès que possible${pen ? `. Pénalité : ${money(pen)}` : ''}.</div>`;
        else if (dd <= c.reminder_days) remind = `<div class="remind"><b>Rappel :</b> il vous reste ${money(rest)} à verser, attendu ${esc(rel(due))} (${esc(fmtShort(due))}).</div>`;
      }
    }
    const act = isAdmin() ? `<div class="actions"><button data-act="payout" class="${ui.armed === 'payout' ? 'armed' : miss ? 'partial' : ''}">${ui.armed === 'payout' ? (got === 0 ? 'Confirmer : rien encaissé' : miss ? `Cagnotte incomplète : il manque ${money(pot - got)}. Confirmer la remise de ${money(got)} ?` : 'Confirmer la remise') : miss ? 'Remettre ' + money(got) + ' sur ' + money(pot) + ' à ' + esc(D.benef.name) : 'Remettre ' + money(got) + ' à ' + esc(D.benef.name)}</button>`
      + `<button type="button" class="primary" data-act="quickpay">➕ Enregistrer un versement</button>`
      + `<button type="button" class="ghost" data-act="swap" data-r="${D.cur}">🔀 Changer de bénéficiaire</button>`
      + (D.cur > 0 ? undoBtn(D, 'ghost') : '') + '</div>' : '';
    const hero = `<section class="hero" aria-live="polite"><div><p class="eyebrow">Tour ${D.cur + 1} sur ${D.n}, bénéficiaire</p><h2>${esc(D.benef.name)}</h2>
      <p class="when">Fin du tour : <b>${esc(fmtDate(due))}</b> · ${esc(rel(due))}</p><p class="when" style="opacity:.75;font-size:.9rem">Tour de ${c.interval_days} jour${c.interval_days > 1 ? 's' : ''}, du ${esc(fmtShort(roundStart(c, D.cur)))} au ${esc(fmtShort(due))}</p><span class="coin${late && got < pot ? ' late' : ''}">${got >= pot ? 'Cagnotte complète' : late ? 'En retard' : 'En cours'}</span></div>
      <div class="pot"><div class="potrow"><div><div class="lbl">Cagnotte du tour</div><div class="big num" data-count="${pot}" data-ck="pot">${money(pot)}</div></div>${ringHtml(D.paidIds.size, D.n)}</div>
      <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i data-w="${pct}" style="width:${ui.potPct == null ? 0 : ui.potPct}%"></i></div>
      <div class="lbl num"><span data-count="${got}" data-ck="got">${money(got)}</span> encaissés sur ${money(pot)}, ${got < pot ? `il reste ${money(pot - got)} à encaisser` : 'cagnotte complète, prête à être remise'}</div></div>${mine}${remind}${act}</section>`;
    return header + hero + contribPanel(c, D);
  }
  // Takes back the last payout (the beneficiary goes back to "not served yet"); asks twice so it cannot happen by accident.
  const undoBtn = (D, cls) => { const n = S.members[D.cur - 1], armed = ui.armed === 'undo'; return `<button type="button" class="${cls}${armed ? ' armed' : ''}" data-act="undo">${armed ? 'Confirmer : annuler la remise' : 'Annuler la remise de ' + esc(n ? n.name : 'ce tour')}</button>`; };
  function contribPanel(c, D) {
    const owed = S.members.reduce((t, m) => { const r = S.pay.get(D.cur + '_' + m.id); return t + (r && r.penalty_paid ? 0 : penOf(c, D, m)); }, 0);
    const adm = isAdmin(), me = myRow(), owing = S.members.filter(m => !D.paidIds.has(m.id));
    return `<section class="panel" id="contrib"><div class="chead"><h2>Cotisations du tour ${D.cur + 1}</h2>${adm ? `<span><a class="lnk" target="_blank" rel="noopener noreferrer" href="${esc(waLink('', reminderText(c, D)))}">Rappel au groupe (WhatsApp)</a> <button class="mini" data-act="copy">Copier</button>${owing.length ? ` <button class="mini${ui.armed === 'remind' ? ' armed' : ''}" data-act="remind">${ui.armed === 'remind' ? 'Confirmer : prévenir ' + owing.length + ' membre' + (owing.length > 1 ? 's' : '') : '🔔 Rappeler (' + owing.length + ')'}</button>` : ''}</span>` : ''}</div>`
      + (ui.copyText ? `<textarea class="copybox" id="copyBox" readonly aria-label="Message de rappel">${esc(ui.copyText)}</textarea>` : '')
      + (owed ? `<p class="pen" style="margin:0 0 8px">Pénalités à percevoir : ${money(owed)}</p>` : '')
      + '<ul class="list">' + S.members.map((m, i) => {
        const paid = D.paidIds.has(m.id), rec = S.pay.get(D.cur + '_' + m.id), a = D.amt.get(m.id) || 0, rest = Math.max(0, c.amount - a), pen = penOf(c, D, m), settled = !!(rec && rec.penalty_paid), pct = Math.min(100, Math.round(100 * a / c.amount));
        return `<li class="row crow${me && m.id === me.id ? ' is-me' : ''}"><span class="av" style="--h:${hueOf(m.name)}" aria-hidden="true">${esc(initials(m.name))}</span><div class="grow"><div class="name">${memberLink(m)}${punctuality(m).streak >= 1 ? ` <span class="star" title="${punctuality(m).streak} tour${punctuality(m).streak > 1 ? 's' : ''} payé${punctuality(m).streak > 1 ? 's' : ''} à temps d'affilée">⭐${punctuality(m).streak > 1 ? punctuality(m).streak : ''}</span>` : ''}${i === D.cur ? ' <span class="pill now">Bénéficiaire</span>' : ''}</div>
          <div class="sub num">${paid ? 'Complet : ' + money(c.amount) + (rec && (rec.done_on || rec.paid_on) ? ' le ' + esc(fmtShort(rec.done_on || rec.paid_on)) : '') : a > 0 ? `Versé ${money(a)} sur ${money(c.amount)}, reste ${money(rest)}` : `Rien versé, ${money(c.amount)} attendus`}${rec && (rec.log || []).some(x => x.pending) ? ' <span class="pill wait">⏳ en attente d\'envoi</span>' : ''}</div>
          <div class="mbar${paid ? ' full' : ''}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Cotisation de ${esc(m.name)}"><i style="width:${pct}%"></i></div>${pen ? `<div class="pen${settled ? ' settled' : ''}">Pénalité ${money(pen)}${settled ? ' réglée' : ''}</div>` : ''}</div>
          <div class="side">${callBtn(m)}<span class="pill ${paid ? 'ok' : a > 0 ? 'part' : 'wait'}">${paid ? 'Complet' : a > 0 ? pct + '%' : 'En attente'}</span>${adm ? `<button class="mini" data-act="manage" data-id="${esc(m.id)}" aria-label="Gérer la cotisation de ${esc(m.name)}">${paid ? 'Détail' : 'Verser'}</button>` : ''}</div></li>`;
      }).join('') + '</ul></section>';
  }
  // Changing who receives the pot: swap two members who are not served yet, or send one to the end of the order.
  const turnDates = (c, r) => 'du ' + fmtShort(roundStart(c, r)) + ' au ' + fmtShort(roundEnd(c, r));
  // ---------- New cycle ----------
  // When every member has received the pot, an organizer starts the next cycle: the start date and the order of the turns (who is
  // first, who is last, suggestions for the rest). The server call (new_cycle) changes the order, the start date and the round base at once.
  const NC_MODES = [['same', 'Même ordre'], ['reverse', 'Les derniers d\'abord'], ['shift', 'Décalé d\'un cran'], ['draw', '🎲 Tirage au sort']];
  function ncBase(mode) {
    const ids = S.members.map(m => m.id);
    if (mode === 'reverse') return ids.slice().reverse();                    // those who waited longest are served first
    if (mode === 'shift') return ids.slice(1).concat(ids.slice(0, 1));      // everybody moves up one turn, the first goes last
    if (mode === 'draw') { const r = new Uint32Array(ids.length); crypto.getRandomValues(r); return ids.map((id, i) => [r[i], id]).sort((a, b) => a[0] - b[0]).map(x => x[1]); }
    return ids;
  }
  // puts the chosen first and last members where they were asked to be, the others keep their relative order
  function ncApply() {
    const nc = ui.nc; let o = nc.order.slice();
    if (nc.pinLast && o.includes(nc.pinLast)) o = o.filter(x => x !== nc.pinLast).concat(nc.pinLast);
    if (nc.pinFirst && o.includes(nc.pinFirst) && nc.pinFirst !== nc.pinLast) o = [nc.pinFirst].concat(o.filter(x => x !== nc.pinFirst));
    nc.order = o;
  }
  function newCycleDialog() {
    const c = S.cfg; if (!isAdmin() || !c || !S.members.length) return;
    const end = roundEnd(c, S.members.length - 1), today = todayISO();
    ui.nc = { mode: 'same', pinFirst: '', pinLast: '', order: ncBase('same'), start: end > today ? end : today };
    ui.dlgFn = null; ncRender();
    if (!$('modal').open) $('modal').showModal();
  }
  function ncRender() {
    const nc = ui.nc, c = S.cfg, n = nc.order.length, cc = Object.assign({}, c, { start_date: nc.start }), first = nc.order[0], last = nc.order[n - 1];
    const opts = sel => nc.order.length ? S.members.map(m => `<option value="${esc(m.id)}"${m.id === sel ? ' selected' : ''}>${esc(m.name)}</option>`).join('') : '';
    $('modalBody').innerHTML = `<h2>Nouveau cycle</h2>
      <p class="sub">Cycle ${(c.cycle || 1) + 1} · ${n} tours · cagnotte de ${money(c.amount * n)} par tour</p>
      <label class="f">Début du premier tour<input id="ncStart" type="date" value="${esc(nc.start)}" required></label>
      <h3 style="margin-top:14px">Ordre des tours</h3>
      <div class="chips" role="group" aria-label="Suggestions d'ordre">${NC_MODES.map(([k, l]) => `<button type="button" class="chip" data-m="ncmode:${k}" aria-pressed="${nc.mode === k}">${l}</button>`).join('')}</div>
      <div class="grid" style="margin-top:10px"><label class="f">On commence par<select id="ncFirst">${opts(first)}</select></label>
      <label class="f">On finit par<select id="ncLast">${opts(last)}</select></label></div>
      <ol class="nctl" aria-label="Aperçu du cycle">${nc.order.map((id, i) => `<li class="${i === 0 ? 'first' : i === n - 1 ? 'last' : ''}" style="--i:${i}"><span class="dot num">${i + 1}</span>
        <div class="grow"><div class="name">${esc(nameOf(id))}${i === 0 ? ' <span class="pill now">Premier</span>' : i === n - 1 ? ' <span class="pill done">Dernier</span>' : ''}</div>
        <div class="sub">${esc(fmtShort(roundStart(cc, i)))} → ${esc(fmtShort(roundEnd(cc, i)))}</div></div>
        <span class="mv"><button type="button" class="mini" data-m="ncup:${esc(id)}" aria-label="Monter ${esc(nameOf(id))}"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" class="mini" data-m="ncdn:${esc(id)}" aria-label="Descendre ${esc(nameOf(id))}"${i === n - 1 ? ' disabled' : ''}>↓</button></span></li>`).join('')}</ol>
      <p class="hint">Le cycle dure jusqu'au ${esc(fmtDate(roundEnd(cc, n - 1)))}. L'historique du cycle précédent est conservé.</p>
      <p class="error" id="ncErr" role="alert"></p>
      <div class="dlg-actions"><button class="primary" data-m="nclaunch">Lancer le cycle ${(c.cycle || 1) + 1}</button><button type="button" data-m="close">Annuler</button></div>`;
  }
  async function ncAction(m) {
    const nc = ui.nc; if (!nc) return;
    if (m.startsWith('ncmode:')) { nc.mode = m.slice(7); nc.order = ncBase(nc.mode); ncApply(); ncRender(); return; }
    if (m.startsWith('ncup:') || m.startsWith('ncdn:')) {
      const id = m.slice(5), i = nc.order.indexOf(id), j = m.startsWith('ncup:') ? i - 1 : i + 1; if (i < 0 || j < 0 || j >= nc.order.length) return;
      [nc.order[i], nc.order[j]] = [nc.order[j], nc.order[i]]; nc.pinFirst = nc.pinLast = ''; nc.mode = 'manual'; ncRender(); return;
    }
    if (m !== 'nclaunch' || !isAdmin()) return;
    const btn = $('modalBody').querySelector('[data-m=nclaunch]'); if (btn.disabled) return; btn.disabled = true;
    const cycle = (S.cfg.cycle || 1) + 1;
    try { await B.rpc('new_cycle', { p_tontine: S.tid, p_start: nc.start, p_order: nc.order }); }
    catch (e) { $('ncErr').textContent = friendly(e); btn.disabled = false; return; }
    const first = nameOf(nc.order[0]), last = nameOf(nc.order[nc.order.length - 1]), start = nc.start;
    await loadTable('tontines');   // also reloads members, payments and payouts: the base changed
    audit('Cycle ' + cycle + ' lancé : ' + first + ' en premier, ' + last + ' en dernier, début le ' + fmtDate(start));
    ui.nc = null; $('modal').close(); render(); celebrate(); toast('Cycle ' + cycle + ' lancé : ' + first + ' ouvre le bal.');
  }

  // A tour is the turn of one member: every member receives the pot once. Adding a tour = adding the member who will receive the next one.
  function addTourDialog() {
    if (!isAdmin() || !S.cfg) return;
    const c = S.cfg, n = S.members.length;
    ui.dlgFn = null;
    $('modalBody').innerHTML = `<h2>Ajouter un tour</h2>
      <p class="sub">Tour ${n + 1} : du ${esc(fmtShort(roundStart(c, n)))} au ${esc(fmtDate(roundEnd(c, n)))}</p>
      <p class="hint">Chaque tour est celui d'un membre. Indiquez la personne qui recevra la cagnotte à ce tour : elle rejoint la tontine à la fin de l'ordre de passage.</p>
      <form id="addTourForm" class="grid"><label class="f">Nom du membre<input id="atName" maxlength="40" required autocomplete="off" placeholder="Ex. Alice"></label>
      <label class="f">Téléphone (facultatif)<input id="atPhone" inputmode="tel" autocomplete="off" placeholder="Pour les rappels WhatsApp"></label>
      <p class="error" id="atErr" role="alert"></p>
      <div class="dlg-actions"><button class="primary" type="submit">Ajouter le tour ${n + 1}</button><button type="button" data-m="close">Annuler</button></div></form>`;
    if (!$('modal').open) $('modal').showModal();
    $('atName').focus();
  }
  function swapDialog(r) {
    const c = S.cfg, D = derive(), m = S.members[r];
    if (!c || !m || r < D.cur || S.out.has(r)) return;
    const others = S.members.map((x, i) => ({ x, i })).filter(o => o.i !== r && o.i >= D.cur && !S.out.has(o.i));
    $('modalBody').innerHTML = `<h2>Changer le tour de ${esc(m.name)}</h2><p class="sub">Tour ${r + 1} · ${esc(turnDates(c, r))}</p>
      ${others.length ? `<h3 style="margin-top:12px">Échanger avec</h3><select id="swapSel" aria-label="Échanger avec">${others.map(o => `<option value="${esc(o.x.id)}">${esc(o.x.name)} (tour ${o.i + 1}, ${esc(turnDates(c, o.i))})</option>`).join('')}</select>` : '<p class="hint">Personne d\'autre à échanger : tous les autres membres ont déjà été servis.</p>'}
      <label class="f" style="margin-top:10px">Raison (facultatif)<input id="swapWhy" maxlength="80" placeholder="Ex. besoin urgent, voyage"></label>
      <p class="lock-err" id="swapErr" role="alert"></p>
      <div class="dlg-actions">${others.length ? `<button class="primary" data-act="swapdo" data-r="${r}">Échanger les deux tours</button>` : ''}${r < S.members.length - 1 ? `<button data-act="skipdo" data-r="${r}">${esc(m.name)} passe son tour (mis à la fin)</button>` : ''}<button data-m="close">Fermer</button></div>`;
    $('modal').showModal();
  }
  // Renumbers every member 1..n in the given order (only the ones whose number changes are written).
  async function saveOrder(order) {
    for (let k = 0; k < order.length; k++) if (order[k].position !== k + 1) await B.update('members', { position: k + 1 }, { id: order[k].id });
    await loadTable('members');
  }
  async function turnChanged(r, text, why, wa) {
    audit(text + (why ? ' (' + why + ')' : ''));
    const c = S.cfg, D = derive(), b = S.members[D.cur];
    $('modalBody').innerHTML = `<h2>Ordre modifié</h2><p>${esc(text)}.</p>${b ? `<p class="sub">Bénéficiaire du tour ${D.cur + 1} : <b>${esc(b.name)}</b> (${esc(turnDates(c, D.cur))}).</p>` : ''}
      <p><a class="lnk" target="_blank" rel="noopener noreferrer" href="${esc(waLink('', wa))}">Prévenir le groupe sur WhatsApp</a></p><div class="dlg-actions"><button data-m="close">Fermer</button></div>`;
  }
  // Records a versement of `v` for member `id` in the current round (shared by the member's sheet and the quick "+ Versement" window).
  async function recordVersement(id, v, method) {
    const c = S.cfg, D = derive(), rec = S.pay.get(D.cur + '_' + id), have = paidOf(rec);
    const say = t => { const e = ($('modal').open && ($('payErr') || $('quickErr'))); if (e) e.textContent = t; else toast(t); };   // the window hides the toast, so errors show inside it
    if (!nameOf(id)) { say('Choisissez un membre.'); return; }
    if (!(v > 0)) { say('Entrez un montant supérieur à 0.'); return; }
    if (!METHODS[method]) { say("Choisissez comment l'argent a été envoyé : M-Pesa, Orange Money, Airtel Money, Illico ou cash."); return; }
    store.set('lisanga.lastmethod', method);
    const add = Math.min(v, c.amount - have); if (add <= 0) { say('Cette cotisation est déjà complète.'); return; }
    const op = { id: newId(), tid: S.tid, round: D.cur, member_id: id, a: add, m: method, at: todayISO(), ts: new Date().toISOString(), by: chatName() || 'Organisateur', due: c.amount, name: nameOf(id) };
    let res = null;
    if (navigator.onLine !== false) { try { res = await commitVersement(op); } catch (e) { if (!isNetErr(e)) throw e; } }
    if (res === 'full' || res === 'done') { say('Cette cotisation est déjà complète.'); await loadTable('payments'); return; }
    if (!res) {   // no network: keep the versement on this phone, it is sent when the network is back
      setQueue(getQueue().concat([op])); overlayPending();
      delete ui.draft['v.' + id]; if ($('modal').open) $('modal').close(); render();
      toast("Versement gardé sur ce téléphone : il partira dès que le réseau revient."); buzz(25); return;
    }
    const total = res.total;
    audit('Versement de ' + plainMoney(res.add) + ' enregistré pour ' + nameOf(id) + ' (' + methodName(method) + '), tour ' + (D.cur + 1) + (total >= c.amount ? ', cotisation complète' : ''));
    delete ui.draft['v.' + id]; await loadTable('payments'); if ($('modal').open) $('modal').close();
    toast(total >= c.amount ? 'Cotisation complète : ' + money(total) + '.' : 'Versement de ' + money(res.add) + ' enregistré, reste ' + money(c.amount - total) + '.');
    buzz(25); if (total >= c.amount && S.members.length && derive().paidIds.size === S.members.length) { toast('Tout le monde a versé : la cagnotte du tour est complète !'); celebrate(); }
  }
  // "+ Versement": one window to pick the member, type the amount and the way it was sent.
  function quickPayDialog() {
    const c = S.cfg, D = derive(); if (!c || D.cur >= D.n) return;
    const rest = m => Math.max(0, c.amount - (D.amt.get(m.id) || 0)), list = S.members.filter(m => rest(m) > 0);
    if (!list.length) { toast('Tout le monde a déjà versé sa cotisation de ce tour.'); return; }
    $('modalBody').innerHTML = `<h2>Enregistrer un versement</h2><p class="sub">Tour ${D.cur + 1} · cotisation de ${money(c.amount)}</p>
      <label class="f" style="margin-top:10px">Membre<select id="qpMember">${list.map(m => `<option value="${esc(m.id)}" data-rest="${rest(m)}">${esc(m.name)} : reste ${money(rest(m))}</option>`).join('')}</select></label>
      <label class="f" style="margin-top:8px">Montant reçu<input id="qpAmount" type="number" min="1" step="any" inputmode="decimal" value="${rest(list[0])}"></label>
      <label class="f" style="margin-top:8px">Comment l'argent est arrivé${methodSelect('qp', lastMethod())}</label>
      <p class="lock-err" id="quickErr" role="alert"></p>
      <div class="dlg-actions"><button class="primary" data-act="quickvers">Verser</button><button data-m="close">Annuler</button></div>`;
    $('modal').showModal();
  }
  // Deletes one versement entered by mistake (any entry, not only the last), whatever its round. Totals are recomputed.
  async function removeVersement(mid, round, idx) {
    const c = S.cfg, rec = S.pay.get(round + '_' + mid), name = nameOf(mid); if (!c || !rec) return;
    const full = Array.isArray(rec.log) ? rec.log : [], gone = idx >= 0 ? full[idx] : null;
    if (gone && gone.pending) { setQueue(getQueue().filter(x => x.id !== gone.id)); await loadTable('payments'); toast('Versement en attente supprimé.'); return; }
    const real = full.filter((x, k) => k !== idx && !x.pending), pendingSum = full.filter(x => x.pending).reduce((t, x) => t + Number(x.a), 0);
    const removed = gone ? Number(gone.a) : Number(rec.amount) - pendingSum, base = Number(rec.amount) - pendingSum, amount = Math.max(0, base - removed);
    const eq = { tontine_id: S.tid, round: round + rb(), member_id: mid };
    if (!real.length && !rec.penalty_paid) await B.remove('payments', eq);
    else await B.upsert('payments', Object.assign({}, eq, { amount, paid_on: real.length ? real[real.length - 1].at : rec.paid_on, done_on: amount >= c.amount ? (real.length ? real[real.length - 1].at : rec.done_on) : null, log: real, penalty_paid: !!rec.penalty_paid }), 'tontine_id,round,member_id');
    audit('Versement de ' + plainMoney(removed) + ' supprimé pour ' + name + ' (' + (gone ? methodName(gone.m) + ', ' : '') + 'tour ' + (round + 1) + (gone && gone.at ? ', ' + fmtShort(gone.at) : '') + ') : saisi par erreur');
    await loadTable('payments'); toast('Versement supprimé : ' + money(removed) + ' pour ' + name + '.');
  }
  // Result of a manual reminder: who was reached, and who must be reminded another way (WhatsApp)
  function remindResultDialog(r) {
    const c = S.cfg, D = derive(), un = (r.unreachable || []).map(n => S.members.find(m => m.name === n)).filter(Boolean);
    $('modalBody').innerHTML = `<h2>Rappel envoyé</h2><p>${r.notified} membre${r.notified > 1 ? 's' : ''} prévenu${r.notified > 1 ? 's' : ''} par notification (${r.owing} n'ont pas tout versé).</p>
      ${un.length ? `<h3 style="margin-top:12px">À relancer autrement</h3><p class="hint">Ces membres n'ont pas de compte ou pas de notification active. Relancez-les par WhatsApp.</p><ul class="list">${un.map(m => { const ph = waPhone(c, S.contacts.get(m.id)); return `<li class="row"><div class="grow name">${esc(m.name)}</div>${ph ? `<a class="lnk" target="_blank" rel="noopener noreferrer" href="${esc(waLink(ph, personalText(c, D, m)))}">WhatsApp</a>` : '<span class="sub">Sans numéro</span>'}</li>`; }).join('')}</ul>` : ''}
      <div class="dlg-actions"><button data-m="close">Fermer</button></div>`;
    $('modal').showModal();
  }
  // One member's contribution for the current round, in a sheet: history, penalty, new versement, undo, WhatsApp reminder.
  function payDialog(id) {
    const c = S.cfg, D = derive(), m = S.members.find(x => x.id === id); if (!c || !m || D.cur >= D.n) return;
    ui.dlgFn = () => payDialog(id);
    const rec = S.pay.get(D.cur + '_' + id), a = D.amt.get(id) || 0, rest = Math.max(0, c.amount - a), paid = D.paidIds.has(id), pen = penOf(c, D, m), settled = !!(rec && rec.penalty_paid), pct = Math.min(100, Math.round(100 * a / c.amount));
    const hist = rec && rec.log && rec.log.length ? '<h3 style="margin-top:12px">Versements de ce tour</h3><ul class="list">' + (() => { let run = 0; return rec.log.map((x, k) => { run += Number(x.a); return Object.assign({ cum: run, k }, x); }); })().reverse().map(x => `<li class="row"><div class="grow"><div class="name num">${money(x.a)}</div><div class="sub">${esc(fmtShort(x.at))}${x.m ? ' · ' + esc(methodName(x.m)) : ''}${x.by ? ' · par ' + esc(x.by) : ''}${x.pending ? ' · <b>⏳ en attente d\'envoi</b>' : ''}</div></div><a class="lnk" target="_blank" rel="noopener noreferrer" href="${esc(waLink(waPhone(c, S.contacts.get(id)), receiptText(c, m.name, { a: Number(x.a), m: x.m || '', round: D.cur, at: x.at, by: x.by || '', cum: x.cum })))}">Reçu</a><button class="mini danger${ui.armed === 'dv:' + id + ':' + D.cur + ':' + x.k ? ' armed' : ''}" data-act="delvers" data-id="${esc(id)}" data-round="${D.cur}" data-i="${x.k}" aria-label="Supprimer ce versement saisi par erreur">${ui.armed === 'dv:' + id + ':' + D.cur + ':' + x.k ? 'Confirmer' : 'Supprimer'}</button></li>`).join('') + '</ul>' : '';
    const penLine = pen ? `<div class="pen${settled ? ' settled' : ''}" style="margin-top:8px">Pénalité ${money(pen)}${settled ? ' réglée' : ''} <button class="mini" data-act="pen" data-id="${esc(id)}" aria-pressed="${settled}"${rec ? '' : ' disabled'}>${settled ? 'Annuler' : 'Marquer réglée'}</button></div>` : '';
    const ph = !paid ? waPhone(c, S.contacts.get(id)) : '';
    $('modalBody').innerHTML = `<h2>${esc(m.name)}</h2><p class="sub">Tour ${D.cur + 1} · cotisation de ${money(c.amount)}</p>
      <div class="mbar${paid ? ' full' : ''}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" style="margin:10px 0 4px"><i style="width:${pct}%"></i></div>
      <p class="sub num">${paid ? 'Complet' : a > 0 ? `Versé ${money(a)}, reste ${money(rest)}` : `Rien versé, ${money(c.amount)} attendus`}</p>${penLine}
      ${rest > 0 ? `<h3 style="margin-top:12px">Enregistrer un versement</h3><div class="versrow"><input class="vin" type="number" min="1" step="any" max="${rest}" data-d="v.${esc(id)}" value="${esc(dv('v.' + id, rest))}" aria-label="Montant versé par ${esc(m.name)}">${methodSelect(id, dv('m.' + id, lastMethod()))}<button class="mini primary" data-act="vers" data-id="${esc(id)}">Verser</button></div>` : ''}
      <p class="lock-err" id="payErr" role="alert"></p>${hist}
      <div class="versrow" style="margin-top:12px">${a > 0 ? `<button class="mini" data-act="unvers" data-id="${esc(id)}">Annuler le dernier</button>` : ''}${ph ? `<a class="lnk" target="_blank" rel="noopener noreferrer" href="${esc(waLink(ph, personalText(c, D, m)))}">Relancer sur WhatsApp</a>` : ''}</div>
      <div class="dlg-actions"><button data-m="close">Fermer</button></div>`;
    $('modal').showModal();
  }

  // ----- calendar -----
  // Date on which every member had paid a round in full (null while someone is missing): the calendar ticks the days from then until the planned end.
  function roundDone(c, r, rows) {
    if (!S.members.length) return null;
    let last = '';
    for (const m of S.members) {
      let sum = 0, on = null;
      rows.forEach(x => { if (x.round === r && x.id === m.id) { sum += x.a; if (on === null && sum >= c.amount) on = x.at; } });
      if (on === null) return null;
      if (on > last) last = on;
    }
    return last || roundStart(c, r);
  }
  // Report of one day: what was paid that day, and who has paid (or not) in the rounds concerned.
  function dayDialog(iso) {
    const c = S.cfg, D = derive(), today = todayISO(), rows = paymentRows(), eff = iso < today ? iso : today;
    const roundIdx = Math.floor(dayDiff(iso, c.start_date) / c.interval_days);
    const ends = []; for (let k = 0; k < D.n; k++) if (roundEnd(c, k) === iso) ends.push(k);
    const paidToday = rows.filter(x => x.at === iso);
    const shown = [...new Set([...ends, ...paidToday.map(x => x.round), ...(roundIdx >= 0 && roundIdx < D.n ? [roundIdx] : [])])].sort((x, y) => x - y);   // ended that day, paid that day, running that day
    const day = `<h3 style="margin-top:14px">Versements enregistrés ce jour</h3>` + (paidToday.length ? '<ul class="list">' + paidToday.map(x => `<li class="row"><div class="grow"><div class="name">${esc(x.name)}</div><div class="sub">Tour ${x.round + 1} · ${esc(methodName(x.m))}</div></div><div class="num">${money(x.a)}</div></li>`).join('') + '</ul>' : '<p class="hint">Aucun versement enregistré ce jour.</p>');
    const blocks = shown.map(k => {
      const ben = S.members[k], start = roundStart(c, k), end = roundEnd(c, k), out = S.out.get(k), done = roundDone(c, k, rows);
      let head = `<h3 style="margin-top:14px">Tour ${k + 1} · ${esc(ben ? ben.name : '')}</h3><p class="sub">Du ${esc(fmtShort(start))} au ${esc(fmtShort(end))}</p>`;
      if (ends.includes(k)) head += `<p><b>Jour de remise</b> · ${out ? `cagnotte remise à ${esc(ben.name)}${out.paid_on ? ' le ' + esc(fmtShort(out.paid_on)) : ''}` : iso <= today ? 'cagnotte pas encore remise' : 'remise prévue ce jour-là'}</p>`;
      if (done) head += `<p class="okline">✓ Cagnotte complète${done < end ? ` depuis le ${esc(fmtShort(done))}, avant la date prévue (${esc(fmtShort(end))})` : ''}</p>`;
      if (eff < start) return head + '<p class="hint">Ce tour n\'a pas encore commencé.</p>';
      const st = S.members.map(m => { const cum = rows.reduce((t, x) => t + (x.round === k && x.id === m.id && x.at <= eff ? x.a : 0), 0); return { m, cum, full: cum >= c.amount }; });
      const nFull = st.filter(x => x.full).length, nPart = st.filter(x => !x.full && x.cum > 0).length, nNone = st.length - nFull - nPart;
      return head + `<p class="hint">${iso > today ? 'Jour à venir : situation à ce jour' : 'Situation à la fin de ce jour'} · ${nFull} complet${nFull > 1 ? 's' : ''}, ${nPart} partiel${nPart > 1 ? 's' : ''}, ${nNone} sans versement</p><ul class="list">` + st.map(x => `<li class="row"><div class="grow name">${esc(x.m.name)}</div>${x.full ? '<span class="pill ok">Complet</span>' : x.cum > 0 ? `<span class="pill now">Partiel</span><span class="sub num">${money(x.cum)} / ${money(c.amount)}</span>` : '<span class="pill warn">Non versé</span>'}</li>`).join('') + '</ul>';
    }).join('');
    $('modalBody').innerHTML = `<h2>${esc(fmtDate(iso))}</h2>${shown.length ? '' : '<p class="sub">Aucun tour ce jour-là.</p>'}${blocks}${day}<div class="dlg-actions"><button data-m="close">Fermer</button></div>`;
    $('modal').showModal();
  }

  // Month grid: every day of a round is tinted, the day a round ends (the payout day) carries a badge "T<n>", and the next rounds are listed below.
  const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const monthKey = iso => iso.slice(0, 7);
  const shiftMonth = (key, n) => { const d = new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1 + n, 1)); return toISO(d).slice(0, 7); };
  function calGrid(D) {
    const c = S.cfg, today = todayISO(), first = monthKey(c.start_date), last = monthKey(roundEnd(c, D.n - 1));
    let key = ui.calMonth || monthKey(today); if (key < first) key = first; if (key > last) key = last; ui.calMonth = key;
    const y = +key.slice(0, 4), m0 = +key.slice(5, 7) - 1, lead = (new Date(Date.UTC(y, m0, 1)).getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
    const roundOf = iso => { const k = Math.floor(dayDiff(iso, c.start_date) / c.interval_days); return k >= 0 && k < D.n ? k : -1; };
    const endsOn = new Map(); for (let r = 0; r < D.n; r++) endsOn.set(roundEnd(c, r), r);
    const rows = paymentRows(), doneOn = []; for (let r = 0; r < D.n; r++) doneOn.push(roundDone(c, r, rows));
    const hasPay = new Set(rows.map(x => x.at));
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<div class="cd out" aria-hidden="true"></div>');
    for (let d = 1; d <= days; d++) {
      const iso = key + '-' + pad(d), r = roundOf(iso), e = endsOn.get(iso), cls = ['cd'];
      if (r >= 0) { cls.push('r' + (r % 3)); if (S.out.has(r)) cls.push('served'); else if (r === D.cur) cls.push('cur'); }
      if (iso === today) cls.push('today');
      const ticked = r >= 0 && doneOn[r] !== null && iso >= doneOn[r]; if (ticked) cls.push('paid');
      if (hasPay.has(iso)) cls.push('haspay');
      let label = d + ' ' + MONTHS[m0];
      if (r >= 0) label += ', tour ' + (r + 1) + ' de ' + (S.members[r] ? S.members[r].name : '');
      if (ticked) label += ', cagnotte complète';
      let badge = '';
      if (e !== undefined) { cls.push('end'); const got = S.out.has(e); badge = `<b class="cb${got ? ' got' : ''}">${got ? '✓' : ''}T${e + 1}</b>`; label += ', remise du tour ' + (e + 1) + (S.members[e] ? ' à ' + S.members[e].name : '') + (got ? ' (faite)' : ''); }
      cells.push(`<button type="button" class="${cls.join(' ')}" data-act="calday" data-date="${iso}" title="${esc(label)} : voir le rapport du jour" aria-label="${esc(label)} : voir le rapport du jour"><span>${d}${ticked ? ' <i class="tk">✓</i>' : ''}</span>${badge}</button>`);
    }
    const nav = (act, dis, txt, aria) => `<button type="button" class="mini" data-act="${act}" aria-label="${aria}"${dis ? ' disabled' : ''}>${txt}</button>`;
    return `<div class="calhead">${nav('calprev', key <= first, '‹', 'Mois précédent')}<h3>${MONTHS[m0]} ${y}</h3>${nav('calnext', key >= last, '›', 'Mois suivant')}${key === monthKey(today) ? '' : '<button type="button" class="mini" data-act="caltoday">Aujourd\'hui</button>'}</div>
      <div class="calgrid" role="group" aria-label="Calendrier de ${MONTHS[m0]} ${y}">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(w => `<div class="cw" aria-hidden="true">${w}</div>`).join('')}${cells.join('')}</div>
      <p class="hint" style="margin:10px 0 0">Touchez un jour pour voir son rapport : qui a versé et qui n'a pas versé.</p>
      <p class="calkey"><span><i class="tk">✓</i>Tour entièrement payé</span><span><i class="k cur"></i>Tour en cours</span><span><i class="k r0"></i>Tours à venir</span><span><i class="k served"></i>Remise faite</span><span><b class="cb">T2</b>Jour de remise</span></p>`;
  }
  // ----- history of the finished cycles (calendar) -----
  // Rounds of earlier cycles stay in the database (round < cycle_base). A cycle is rebuilt from the pots handed over, in order: every member
  // receives once per cycle, so a member receiving a second time starts the next cycle. Members removed since are gone with their rows.
  function cycleHistory() {
    const outs = S.oldOut.slice().sort((x, y) => x.round - y.round), cycles = []; let cur = null, seen = new Set();
    for (const o of outs) {
      if (!cur || seen.has(o.member_id)) { cur = { n: cycles.length + 1, from: o.round, rounds: [] }; cycles.push(cur); seen = new Set(); }
      seen.add(o.member_id); cur.rounds.push(o);
    }
    cycles.forEach(cy => {
      cy.to = cy.rounds[cy.rounds.length - 1].round;
      cy.out = cy.rounds.reduce((t, o) => t + Number(o.amount), 0);
      cy.pays = S.oldPay.filter(p => p.round >= cy.from && p.round <= cy.to);
      cy.in = cy.pays.reduce((t, p) => t + Number(p.amount), 0);
      cy.start = cy.rounds[0].paid_on; cy.end = cy.rounds[cy.rounds.length - 1].paid_on;
    });
    return cycles;
  }
  function historyHtml(cycles) {
    const roundIn = (cy, r) => cy.pays.filter(p => p.round === r).reduce((t, p) => t + Number(p.amount), 0);
    const blocks = cycles.slice().reverse().map(cy => `<div class="hcycle"><div class="chead"><h4>Cycle ${cy.n}</h4><span class="sub">${esc(fmtShort(cy.start))} au ${esc(fmtShort(cy.end))}</span></div>
      <p class="hint hsum"><b>${cy.rounds.length}</b> tour${cy.rounds.length > 1 ? 's' : ''} · cagnottes remises <b class="num">${money(cy.out)}</b> · cotisations encaissées <b class="num">${money(cy.in)}</b></p>
      <ul class="list">${cy.rounds.map((o, i) => `<li class="row"><span class="rn num">${o.round - cy.from + 1}</span><div class="grow"><div class="name">${esc(nameOf(o.member_id) || 'Ancien membre')}</div><div class="sub">Remise le ${esc(fmtShort(o.paid_on))} · encaissé ${money(roundIn(cy, o.round))}</div></div><span class="pill done num">${money(Number(o.amount))}</span></li>`).join('')}</ul></div>`).join('');
    return `<div><h3>Cycles précédents</h3>${blocks}<p class="hrow"><button type="button" class="mini" data-act="histcsv">Les cycles (Excel)</button> <button type="button" class="mini" data-act="histpay">Tous les versements (Excel)</button></p></div>`;
  }
  function downloadCsv(name, rows, toastMsg) {
    const cell = v => { const s = String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };   // ';' separator and BOM: opens correctly in French Excel
    const blob = new Blob(['\ufeff' + rows.map(l => l.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), el = document.createElement('a');
    el.href = URL.createObjectURL(blob); el.download = name + '-' + todayISO() + '.csv'; document.body.appendChild(el); el.click(); el.remove();
    setTimeout(() => URL.revokeObjectURL(el.href), 2000); toast(toastMsg);
  }
  function exportHistory(kind) {
    const c = S.cfg, cycles = cycleHistory(); if (!c || !cycles.length) { toast('Aucun cycle terminé à exporter.'); return; }
    if (kind === 'cycles') {
      const rows = [['Cycle', 'Tour', 'Bénéficiaire', 'Date de remise', 'Montant remis (' + c.currency + ')', 'Cotisations encaissées (' + c.currency + ')']];
      cycles.forEach(cy => cy.rounds.forEach(o => rows.push([cy.n, o.round - cy.from + 1, nameOf(o.member_id) || 'Ancien membre', o.paid_on, Number(o.amount), cy.pays.filter(p => p.round === o.round).reduce((t, p) => t + Number(p.amount), 0)])));
      downloadCsv('cycles', rows, 'Fichier des cycles enregistré.');
    } else {
      const rows = [['Cycle', 'Date', 'Tour', 'Membre', 'Montant (' + c.currency + ')', 'Moyen de paiement']];
      cycles.forEach(cy => cy.pays.forEach(p => {
        const log = Array.isArray(p.log) && p.log.length ? p.log : [{ a: p.amount, at: p.paid_on || '', m: '' }];
        log.filter(e => !e.pending).forEach(e => rows.push([cy.n, e.at, p.round - cy.from + 1, nameOf(p.member_id) || 'Ancien membre', e.a, methodName(e.m)]));
      }));
      downloadCsv('versements-anciens-cycles', rows, 'Fichier des versements des anciens cycles enregistré.');
    }
  }
  function viewCal(D) {
    const c = S.cfg, me = myRow();
    if (!D.n) return '<section class="panel"><h2>Calendrier des tours</h2><p class="empty">Le calendrier apparaîtra quand les membres seront ajoutés.</p></section>';
    const next = [], allRows = paymentRows();
    for (let r = D.cur; r < D.n && next.length < 3; r++) next.push(r);
    const nextCards = next.length ? `<div class="nextrounds"><h3>${D.cur < D.n ? 'Prochains tours' : ''}</h3>${next.map(r => {
      const m = S.members[r], end = roundEnd(c, r), cur = r === D.cur;
      return `<div class="nr${cur ? ' cur' : ''}${me && m.id === me.id ? ' is-me' : ''}"><div class="nrn num">T${r + 1}</div><div class="grow"><div class="name">${esc(m.name)}${me && m.id === me.id ? ' (vous)' : ''}</div><div class="sub">Du <b>${esc(fmtShort(roundStart(c, r)))}</b> au <b>${esc(fmtShort(end))}</b> · remise ${esc(rel(end))}${roundDone(c, r, allRows) !== null ? ' · <b class="okline">✓ cagnotte complète</b>' : ''}</div></div><span class="pill ${cur ? 'now' : ''}">${cur ? 'En cours' : 'À venir'}</span></div>`;
    }).join('')}</div>` : '';
    const list = '<ul class="list">' + S.members.map((m, r) => {
      const ov = S.out.get(r), isCur = r === D.cur, amtv = ov ? ov.amount : c.amount * D.n;
      const pill = ov ? '<span class="pill done">Reçu</span>' : isCur ? '<span class="pill now">En cours</span>' : '<span class="pill">À venir</span>';
      return `<li class="row wrap calrow${isCur ? ' cur' : ''}${me && m.id === me.id ? ' is-me' : ''}"><span class="rn num">${r + 1}</span><div class="grow"><div class="name">${memberLink(m)}</div><div class="sub">Du ${esc(fmtShort(roundStart(c, r)))} au ${esc(fmtShort(roundEnd(c, r)))} · ${money(amtv)}</div></div>${pill}${!ov && isAdmin() ? `<button class="mini" data-act="swap" data-r="${r}" aria-label="Changer le bénéficiaire du tour ${r + 1}" title="Changer le bénéficiaire">🔀</button>` : ''}${ov && isAdmin() ? `<button class="mini danger${ui.armed === 'unserve:' + m.id ? ' armed' : ''}" data-act="unserve" data-id="${esc(m.id)}">${ui.armed === 'unserve:' + m.id ? 'Confirmer' : '↩ Annuler'}</button>` : ''}</li>`;
    }).join('') + '</ul>';
    return `<section class="panel calx"><h2>Calendrier des tours</h2>${nextCards}${calGrid(D)}</section><section class="panel" style="margin-top:14px">${fold('calall', false, '<div><h3>Tous les tours</h3>' + list + '</div>', D.n)}</section>${(() => { const h = cycleHistory(); return h.length ? `<section class="panel hist" style="margin-top:14px">${fold('hist', false, historyHtml(h), h.length)}</section>` : ''; })()}`;
  }

  // ----- live matrix -----
  // Journal of operations: who did what and when, for everyone to see
  function journalPanel() {
    const all = !!ui.journalAll, list = S.journal.slice(0, all ? 60 : 8), more = S.journal.length > 8;
    return `<div class="journal"><h3>Journal des opérations</h3><p class="hint" style="margin-top:4px">Chaque versement, annulation et remise est inscrit ici par l'organisateur. Personne ne peut le modifier.</p>${list.length ? '<ul class="list" style="margin-top:6px">' + list.map(r => `<li class="row"><span class="evic" aria-hidden="true">🧾</span><div class="grow"><div>${esc(r.text)}</div><div class="sub">${esc(r.by_name)} · ${esc(dayLabel(r.ts))} à ${esc(clock(r.ts))}</div></div></li>`).join('') + '</ul>' : '<p class="hint" style="margin-top:8px">Aucune opération enregistrée pour l\'instant.</p>'}${more ? `<p style="margin:8px 0 0"><button type="button" class="mini" data-act="journalmore">${all ? 'Réduire' : 'Voir tout (' + Math.min(S.journal.length, 60) + ')'}</button></p>` : ''}</div>`;
  }
  // Payments and payouts as a list of events, most recent first (live board and home screen).
  function activityEvents(c) {
    const ev = [];
    S.pay.forEach(v => { const n = nameOf(v.member_id); if (!n) return; ev.push({ ts: Date.parse(v.updated_at) || 0, at: v.paid_on, ic: v.amount >= c.amount ? '✅' : '💸', t: v.amount >= c.amount ? `${n} a payé toute sa cotisation du tour ${v.round + 1} (${money(v.amount)})` : `${n} a versé ${money(v.amount)} sur ${money(c.amount)} (tour ${v.round + 1})` }); });
    S.out.forEach(v => { const n = nameOf(v.member_id); if (n) ev.push({ ts: Date.parse(v.created_at) || 0, at: v.paid_on, ic: '🎁', t: `${n} a reçu la cagnotte (tour ${v.round + 1})` }); });
    ev.sort((a, b) => (b.ts - a.ts) || String(b.at).localeCompare(String(a.at)));
    return ev;
  }
  function viewLive(D) {
    const c = S.cfg;
    if (!D.n) return '<section class="panel"><h2>Évolution en direct</h2><p class="empty">Rien à suivre pour le moment.</p></section>';
    const head = S.members.map((m, r) => `<th class="${r === D.cur ? 'cc' : ''}" title="${esc(m.name)}">${r + 1}</th>`).join('');
    const rows = S.members.map(m => {
      let got = 0;
      const cells = S.members.map((_, r) => {
        const a = paidOf(S.pay.get(r + '_' + m.id)), paid = a >= c.amount, part = !paid && a > 0; if (paid) got++;
        const cls = paid ? 'y' : part && r >= D.cur ? 'p' : r < D.cur ? 'n' : 'w', txt = paid ? '✓' : part ? Math.round(100 * a / c.amount) + '%' : r < D.cur ? '✗' : r === D.cur ? '·' : '';
        return `<td class="${cls}${r === D.cur ? ' cc' : ''}">${txt}</td>`;
      }).join('');
      return `<tr><td>${memberLink(m)}</td>${cells}<td class="num">${got}/${Math.min(D.cur + 1, D.n)}</td></tr>`;
    }).join('');
    const ev = activityEvents(c);
    return `<section class="panel" id="live"><div class="livehead"><span class="dot" aria-hidden="true"></span><h2>Évolution en direct</h2></div>
      <div class="mxwrap"><table class="mx"><thead><tr><th>Membre</th>${head}<th>Payé</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="hint" style="margin-top:8px">Chaque colonne est un tour. ✓ payé en entier, un pourcentage = versement partiel, ✗ non payé, · en attente.</p>
      <div class="feed"><h3>Dernières nouvelles</h3>${ev.length ? '<ul class="list">' + ev.slice(0, 8).map(e => `<li class="row"><span class="evic" aria-hidden="true">${e.ic}</span><div class="grow">${esc(e.t)}</div><span class="sub" title="${e.at ? esc(fmtDate(e.at)) : ''}">${e.at ? (Math.abs(dayDiff(e.at, todayISO())) <= 6 ? esc(rel(e.at)) : esc(fmtShort(e.at))) : ''}</span></li>`).join('') + '</ul>' : '<p class="hint">Rien pour l\'instant.</p>'}</div>${journalPanel()}</section>`;
  }

  // ----- home: a summary of everything going on in the tontine -----
  // ----- first steps for organizers: a short checklist at the top of the home screen. Steps are ticked by what really exists (members, accounts,
  // versements...), never by a click; the whole card can be hidden, and it disappears by itself once everything is done. -----
  function startSteps() {
    const c = S.cfg, orgs = new Set([c.owner_id, ...S.members.filter(m => m.is_organizer && m.user_id && m.status === 'active').map(m => m.user_id)]);
    let paid = false; S.pay.forEach(v => { if (Number(v.amount) > 0) paid = true; });
    const members = S.members.length >= 2;
    const steps = [
      { k: 'members', ic: '👥', t: 'Ajouter les membres', sub: "Les personnes qui cotisent, dans l'ordre de passage.", done: members, btn: 'Ajouter' },
      { k: 'invite', ic: '🔗', t: "Inviter les membres sur l'appli", sub: 'Par WhatsApp : chacun suit la tontine sur son téléphone.', done: S.members.some(m => m.user_id && m.user_id !== c.owner_id) || S.pending.length > 0, btn: 'Inviter' },
      { k: 'orga', ic: '🛡️', t: 'Nommer un second organisateur', sub: 'Pour réinitialiser votre mot de passe si vous l\'oubliez.', done: orgs.size >= 2, btn: 'Nommer' },
      { k: 'pay', ic: '💸', t: 'Enregistrer le premier versement', sub: 'Le montant reçu d\'un membre, avec le moyen de paiement.', done: paid, btn: members ? 'Enregistrer' : '' },
    ];
    if (ui.push.supported && ui.push.permission !== 'denied') steps.push({ k: 'push', ic: '🔔', t: 'Activer les notifications', sub: 'Versements, remises et messages, même appli fermée.', done: ui.push.subscribed, btn: 'Activer' });
    return steps;
  }
  function startCard() {
    if (!isAdmin() || !S.cfg || store.get('elongo.start.' + S.tid) === '1') return '';
    const steps = startSteps(), done = steps.filter(s => s.done).length;
    if (done === steps.length) return '';
    return `<section class="panel start" aria-label="Premiers pas"><div class="chead"><h2>Premiers pas</h2><span class="pill">${done}/${steps.length}</span></div>
      <div class="mbar" aria-hidden="true"><i style="width:${Math.round(100 * done / steps.length)}%"></i></div>
      <ul class="list">${steps.map(s => `<li class="row wrap${s.done ? ' done' : ''}" data-step="${s.k}"><span class="chk" aria-hidden="true">${s.done ? '✓' : s.ic}</span><div class="grow"><div class="name">${s.t}</div>${s.done ? '' : `<div class="sub">${s.sub}</div>`}</div>${s.done ? '<span class="pill ok">Fait</span>' : s.btn ? `<button type="button" class="mini primary" data-act="chk" data-id="${s.k}">${s.btn}</button>` : ''}</li>`).join('')}</ul>
      <p style="margin:10px 0 0"><button type="button" class="mini" data-act="startoff">Masquer ce guide</button></p></section>`;
  }
  async function startGo(k) {
    const open = key => { const s = secState(); s[key] = true; store.set('elongo.sec', JSON.stringify(s)); };
    const look = sel => setTimeout(() => { const el = document.querySelector(sel); if (el) { el.scrollIntoView({ block: 'center', behavior: motionReduced() ? 'auto' : 'smooth' }); const i = el.matches('input') ? el : el.querySelector('input'); if (i) i.focus({ preventScroll: true }); } }, 350);
    if (k === 'members') { open('mem'); go('#/organisateur'); look('#addForm'); }
    else if (k === 'invite') { open('invite'); go('#/organisateur'); look('.invite-code'); }
    else if (k === 'orga') { open('mem'); go('#/organisateur'); look('#orgAlone, #addForm'); }
    else if (k === 'pay') quickPayDialog();
    else if (k === 'push') { try { await enablePush(); } catch (e) { toast("Impossible d'activer les notifications sur cet appareil."); } render(); }
  }
  function viewHome(D) {
    const c = S.cfg, hi = (chatName() || '').split(' ')[0], me = myRow(), mi = me ? S.members.findIndex(m => m.id === me.id) : -1;
    const header = `<header><p class="eyebrow">${hi ? 'Bonjour ' + esc(hi) + ' 👋' : 'Tontine'}</p><h2 style="font-size:1.6rem">${esc(c.name)}</h2>
      <p class="hint" style="margin-top:6px">${money(c.amount)} par membre, ${freqText(c)}. ${D.n} membre${D.n > 1 ? 's' : ''}.</p></header>`;
    if (!D.n) return header + startCard() + `<section class="panel empty"><h2>Aucun membre pour l'instant</h2><p>${isAdmin() ? "Ajoutez les membres ou partagez le lien d'invitation dans l'onglet Organisateur." : "L'organisateur va ajouter les membres du groupe."}</p></section>`;
    const pot = c.amount * D.n, done = Math.min(D.cur, D.n), cycle = Math.round(100 * done / D.n);
    let total = 0; S.pay.forEach(v => { total += Number(v.amount) || 0; });
    let given = 0; S.out.forEach(() => { given += pot; });
    const tile = (ic, label, val, sub) => `<div class="kpi"><span class="kic" aria-hidden="true">${ic}</span><div class="klbl">${label}</div><div class="kval num">${val}</div>${sub ? `<div class="ksub">${sub}</div>` : ''}</div>`;
    const over = D.cur >= D.n;
    let now = '';
    if (over) now = `<section class="panel"><h2>Le cycle est terminé</h2><p class="hint" style="margin-top:6px">Les ${D.n} membres ont tous reçu la cagnotte. Total remis : ${money(given)}.</p></section>`;
    else {
      const due = roundDate(c, D.cur), got = D.got, pct = Math.min(100, Math.round(100 * got / pot)), late = dayDiff(due, todayISO()) < 0, left = D.n - D.paidIds.size;
      const status = got >= pot ? 'Cagnotte complète' : late ? 'En retard' : 'En cours';
      const alerts = [];
      if (isAdmin()) {
        if (S.pending.length) alerts.push(`<a class="alert" href="#/organisateur">👋 <b>${S.pending.length}</b> demande${S.pending.length > 1 ? 's' : ''} d'inscription à valider</a>`);
        if (left && late) alerts.push(`<a class="alert warn" href="#/tour">⏰ <b>${left}</b> cotisation${left > 1 ? 's' : ''} en retard (${money(pot - got)} à encaisser)</a>`);
        else if (left) alerts.push(`<a class="alert" href="#/tour">💸 <b>${left}</b> membre${left > 1 ? 's' : ''} n'${left > 1 ? 'ont' : 'a'} pas encore tout versé</a>`);
        else if (got >= pot) alerts.push(`<a class="alert ok" href="#/tour">🎁 Cagnotte complète : prête à être remise à ${esc(D.benef.name)}</a>`);
      }
      let mine = '';
      if (mi >= 0) {
        const rest = c.amount - (D.amt.get(me.id) || 0), pu = punctuality(me);
        mine = mi < D.cur ? `Vous avez reçu votre part au tour ${mi + 1}.`
          : mi === D.cur ? `<b>C'est votre tour</b> : ${money(pot)} à recevoir le ${esc(fmtDate(due))}.`
          : `Votre tour : <b>${esc(fmtShort(roundEnd(c, mi)))}</b> (${esc(rel(roundEnd(c, mi)))}), tour ${mi + 1} sur ${D.n}.`;
        mine += D.paidIds.has(me.id) ? ' Votre cotisation de ce tour est payée ✅' : ` Il vous reste <b>${money(rest)}</b> à verser${late ? ' (en retard)' : ''}.`;
        if (pu.streak >= 1) mine += ` ⭐ ${pu.streak} tour${pu.streak > 1 ? 's' : ''} payé${pu.streak > 1 ? 's' : ''} à temps d'affilée.`;
        mine = `<div class="mine${D.paidIds.has(me.id) ? '' : late ? ' late' : ''}">${mine}</div>`;
      }
      now = `<section class="hero home-now"><div><p class="eyebrow">Tour ${D.cur + 1} sur ${D.n}, bénéficiaire</p><h2>${esc(D.benef.name)}</h2>
        <p class="when">Fin du tour : <b>${esc(fmtDate(due))}</b> · ${esc(rel(due))}</p><span class="coin${late && got < pot ? ' late' : ''}">${status}</span></div>
        <div class="pot"><div class="potrow"><div><div class="lbl">Cagnotte du tour</div><div class="big num" data-count="${pot}" data-ck="pot">${money(pot)}</div></div>${ringHtml(D.paidIds.size, D.n)}</div>
        <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i data-w="${pct}" style="width:${ui.potPct == null ? 0 : ui.potPct}%"></i></div>
        <div class="lbl num"><span data-count="${got}" data-ck="got">${money(got)}</span> encaissés · ${D.paidIds.size}/${D.n} membres ont tout versé</div></div>${mine}</section>${alerts.length ? '<div class="alerts">' + alerts.join('') + '</div>' : ''}`;
    }
    const kpis = `<section class="kpis" aria-label="Chiffres clés">${tile('💰', 'Total encaissé', `<span data-count="${total}" data-ck="total">${money(total)}</span>`, 'depuis le début')}
      ${tile('🎁', 'Cagnottes remises', `<span data-count="${done}" data-ck="kdone" data-plain="/${D.n}">${done}/${D.n}</span>`, given ? money(given) + ' remis' : 'aucune pour l\'instant')}
      ${tile('👥', 'Membres', `<span data-count="${D.n}" data-ck="kmem" data-plain="">${D.n}</span>`, isAdmin() && S.pending.length ? S.pending.length + ' en attente' : 'actifs')}
      ${tile('📅', 'Cycle', `<span data-count="${cycle}" data-ck="kcyc" data-plain=" %">${cycle} %</span>`, over ? 'terminé' : (D.n - D.cur) + ' tour' + (D.n - D.cur > 1 ? 's' : '') + ' restant' + (D.n - D.cur > 1 ? 's' : ''))}</section>`;
    const next = over ? '' : `<section class="panel"><div class="chead"><h2>Prochains tours</h2><a class="lnk" href="#/calendrier">Calendrier</a></div><ul class="list">${S.members.slice(D.cur + 1, D.cur + 4).map((m, k) => {
      const r = D.cur + 1 + k; return `<li class="row"><span class="rn num">${r + 1}</span><div class="grow"><div class="name">${memberLink(m)}${me && m.id === me.id ? ' <span class="pill ok">Vous</span>' : ''}</div><div class="sub">${esc(turnDates(c, r))}</div></div><span class="sub">${esc(rel(roundEnd(c, r)))}</span></li>`; }).join('') || '<li class="hint">Aucun tour après celui-ci.</li>'}</ul></section>`;
    const ev = activityEvents(c).slice(0, 6);
    const feed = `<section class="panel"><div class="chead"><h2>Activité récente</h2><a class="lnk" href="#/direct">Tout voir</a></div>${ev.length ? '<ul class="list">' + ev.map(e => `<li class="row"><span class="evic" aria-hidden="true">${e.ic}</span><div class="grow">${esc(e.t)}</div><span class="sub">${e.at ? (Math.abs(dayDiff(e.at, todayISO())) <= 6 ? esc(rel(e.at)) : esc(fmtShort(e.at))) : ''}</span></li>`).join('') + '</ul>' : '<p class="hint">Rien pour le moment : les versements et les remises apparaîtront ici.</p>'}</section>`;
    const unread = totalUnread();
    const shortcuts = `<nav class="shortcuts" aria-label="Raccourcis">${isAdmin() && !over ? '<button type="button" class="primary" data-act="quickpay">➕ Enregistrer un versement</button>' : ''}<a class="btn" href="#/tour">Voir le tour</a><a class="btn" href="#/discussion">💬 Discussion${unread ? ` <b class="cnt">${unread}</b>` : ''}</a></nav>`;
    return header + startCard() + now + shortcuts + kpis + next + feed;
  }
  // ----- admin -----
  function viewAdmin(D) {
    const c = S.cfg;
    const invite = `<div><h3>Inviter des membres</h3><p class="hint" style="margin:6px 0 10px">Envoyez ce lien : la personne crée son compte et vous demande à rejoindre, vous validez ensuite sa demande.</p>
      <div class="invite-code" aria-label="Code d'invitation">${esc(c.code)}</div>
      <p style="margin:10px 0 0"><a class="lnk" target="_blank" rel="noopener noreferrer" href="${esc(waLink('', "Rejoignez notre tontine « " + c.name + " » sur Elongo : " + inviteLink()))}">Envoyer l'invitation sur WhatsApp</a> <button class="mini" data-act="copylink">Copier le lien</button></p>
      ${c.join_open ? '' : '<p class="hint" style="margin-top:8px">Les inscriptions sont fermées : réactivez-les dans les réglages.</p>'}</div>`;
    const D0 = derive();
    const exp = `<div><h3>Export</h3><p class="hint" style="margin:6px 0 10px">Un PDF avec la cagnotte, le calendrier, les cotisations du tour, le récapitulatif par membre, l'historique des versements et le tableau des paiements. Le fichier Excel (CSV) liste tous les versements avec leur date, leur tour et leur moyen de paiement.</p><div class="versrow"><button class="primary" id="pdfBtn" type="button" data-act="exportpdf">Exporter en PDF</button><button id="csvBtn" type="button" data-act="exportcsv">Exporter les versements (Excel)</button></div>
      <h3 style="margin-top:16px">Rapport de fin de tour</h3><p class="hint" style="margin:6px 0 10px">Une page PDF pour un tour : bénéficiaire, cagnotte, qui a payé quoi et quand, pénalités, ce qui reste à payer et espaces de signature.</p>
      <div class="versrow"><select data-d="rp.r" id="rpSel" aria-label="Tour">${S.members.slice(0, Math.min(D0.cur, D0.n - 1) + 1).map((m, r) => `<option value="${r}"${String(dv('rp.r', Math.max(0, Math.min(D0.cur - 1, D0.n - 1)))) === String(r) ? ' selected' : ''}>Tour ${r + 1} - ${esc(m.name)}${S.out.has(r) ? '' : ' (en cours)'}</option>`).join('')}</select><button class="primary" id="rpBtn" type="button" data-act="roundpdf">Rapport du tour (PDF)</button></div></div>`;
    const cfg = `<div><h3>Réglages de la tontine</h3><form class="grid" id="cfgForm" style="margin-top:12px">
      <label class="f">Nom du groupe<input data-d="s.name" value="${esc(dv('s.name', c.name))}" required maxlength="60"></label>
      <label class="f">Cotisation par membre<input data-d="s.amount" value="${esc(dv('s.amount', c.amount))}" type="number" min="1" step="any" required></label>
      <label class="f">Monnaie<input data-d="s.cur" value="${esc(dv('s.cur', c.currency))}" maxlength="8" required></label>
      <label class="f">Durée d'un tour (jours)<input data-d="s.days" value="${esc(dv('s.days', c.interval_days))}" type="number" min="1" max="365" step="1" required list="dayChoices"><datalist id="dayChoices"><option value="7"><option value="14"><option value="15"><option value="30"></datalist></label>
      <label class="f">Début du premier tour<input data-d="s.start" value="${esc(dv('s.start', c.start_date))}" type="date" required></label>
      <p class="hint" id="prev-s" style="grid-column:1/-1">${esc(tourPreview(dv('s.start', c.start_date), dv('s.days', c.interval_days), S.members.length))}</p>
      <label class="f">Pénalité de retard (0 = aucune)<input data-d="s.pen" value="${esc(dv('s.pen', c.penalty))}" type="number" min="0" step="any"></label>
      <label class="f">Rappel (jours avant la date)<input data-d="s.rem" value="${esc(dv('s.rem', c.reminder_days))}" type="number" min="0" max="30" step="1"></label>
      <div class="f" style="grid-column:1/-1">Rappels automatiques<label class="inl"><input type="checkbox" data-d="s.auto" ${dv('s.auto', c.auto_remind !== false) ? 'checked' : ''}> Prévenir chaque matin ceux qui n'ont pas versé</label></div>
      <div class="f">Inscriptions<label class="inl"><input type="checkbox" data-d="s.join" ${dv('s.join', c.join_open) ? 'checked' : ''}> Autoriser les demandes</label></div>
      <label class="f">Indicatif pays (WhatsApp)<input data-d="s.cc" value="${esc(dv('s.cc', c.country_code))}" inputmode="numeric" maxlength="4"></label>
      <button class="primary" type="submit">Enregistrer</button></form></div>`;
    const del = isAdmin() ? `<div><h3>Supprimer la tontine</h3><p class="hint" style="margin:6px 0 10px">Efface définitivement « ${esc(c.name)} » pour tout le monde : membres, versements, calendrier, discussion et journal. Pensez à exporter le PDF ou le fichier Excel avant. Tous les organisateurs peuvent le faire.</p>
      <div class="grid"><label class="f">Pour confirmer, écrivez le nom exact de la tontine<input data-d="del.name" value="${esc(dv('del.name', ''))}" autocomplete="off" maxlength="60" placeholder="${esc(c.name)}"></label>
      <button class="danger" type="button" data-act="deltontine">Supprimer définitivement</button></div></div>` : '';
    const reqs = `<div><h3>Demandes d'inscription</h3><ul class="list" style="margin-top:8px">${S.pending.length ? S.pending.map(r => `<li class="row wrap memrow"><div class="grow"><div class="name">${esc(r.name)}</div><div class="sub">${esc(S.contacts.get(r.id) || 'Sans numéro')}</div></div>
      ${S.members.some(m => !m.user_id) ? `<select class="msel" data-d="l.${esc(r.id)}" aria-label="Relier à un membre déjà dans la liste"><option value="">Nouveau membre</option>${S.members.filter(m => !m.user_id).map(m => `<option value="${esc(m.id)}"${dv('l.' + r.id, '') === m.id ? ' selected' : ''}>C'est : ${esc(m.name)}</option>`).join('')}</select>` : ''}
      <button class="mini primary" data-act="accept" data-id="${esc(r.id)}">Accepter</button><button class="mini danger" data-act="reject" data-id="${esc(r.id)}">Refuser</button></li>`).join('') : '<li class="hint">Aucune demande pour le moment.</li>'}</ul></div>`;
    const orgAlone = new Set([c.owner_id, ...S.members.filter(m => m.is_organizer && m.user_id && m.status === 'active').map(m => m.user_id)]).size < 2;
    const mem = `<div><h3>Membres et ordre de passage</h3><p class="hint" style="margin-top:6px">Les membres déjà servis ne peuvent plus être déplacés. Servi par erreur ? Cliquez sur « Pas encore servi ». Chaque membre cotise à chaque tour, y compris le bénéficiaire.</p>
      ${S.members.some(m => !m.user_id) ? `<p class="hint" style="margin-top:6px">Les membres « sans compte » ont été ajoutés à la main. Pour pouvoir en nommer un organisateur, il doit rejoindre la tontine avec le lien d'invitation et créer son compte. Quand vous acceptez sa demande, choisissez « C'est : » suivi de son nom pour relier son compte à sa ligne, au lieu de créer un doublon.</p>` : ''}
      ${orgAlone ? `<div class="mine" id="orgAlone" style="margin-top:8px">⚠️ <b>Vous êtes le seul organisateur.</b> Si vous oubliez votre mot de passe, personne ne pourra le réinitialiser dans l'appli. Nommez un second organisateur : un membre qui a un compte, puis « Nommer organisateur » en face de son nom.</div>` : ''}
      <ul class="list" style="margin-top:8px">${S.members.length ? S.members.map((m, i) => {
        const served = S.out.has(i), ov = S.out.get(i);
        return `<li class="row wrap memrow"><span class="rn num">${i + 1}</span><div class="grow name">${memberLink(m)}${m.user_id && m.user_id === c.owner_id ? ' <span class="pill ok">Organisateur principal</span>' : m.is_organizer ? ' <span class="pill ok">Organisateur</span>' : ''}${m.user_id ? '' : ' <span class="sub">(sans compte)</span>'}</div>
          ${isAdmin() && m.user_id && m.user_id !== S.user.id ? `<button class="mini${ui.armed === 'rpw:' + m.id ? ' armed' : ''}" data-act="resetpw" data-id="${esc(m.id)}" title="Donne un mot de passe provisoire à ce membre">${ui.armed === 'rpw:' + m.id ? 'Confirmer' : '🔑 Mot de passe'}</button>` : ''}
          ${isAdmin() && m.user_id && m.user_id !== S.user.id && m.user_id !== c.owner_id ? `<button class="mini${ui.armed === 'orga:' + m.id ? ' armed' : ''}" data-act="orga" data-id="${esc(m.id)}">${ui.armed === 'orga:' + m.id ? 'Confirmer' : m.is_organizer ? "Retirer l'organisateur" : 'Nommer organisateur'}</button>` : ''}
          ${m.user_id && m.user_id === c.owner_id && m.user_id !== S.user.id ? `<button class="mini danger${ui.armed === 'rmp:' + m.id ? ' armed' : ''}" data-act="rmprincipal" data-id="${esc(m.id)}">${ui.armed === 'rmp:' + m.id ? "Confirmer : prendre sa place" : "Retirer l'organisateur principal"}</button>` : ''}
          <input class="ph" data-phone="${esc(m.id)}" value="${esc(S.contacts.get(m.id) || '')}" inputmode="tel" placeholder="Téléphone" aria-label="Téléphone de ${esc(m.name)}">
          ${served ? `<span class="pill done">Servi${ov && ov.paid_on ? ' le ' + esc(fmtShort(ov.paid_on)) : ''}</span><button class="mini danger${ui.armed === 'unserve:' + m.id ? ' armed' : ''}" data-act="unserve" data-id="${esc(m.id)}">${ui.armed === 'unserve:' + m.id ? 'Confirmer' : 'Pas encore servi'}</button>` : `<button class="mini" data-act="up" data-id="${esc(m.id)}" aria-label="Monter ${esc(m.name)}"${i <= D.cur || S.out.has(i - 1) ? ' disabled' : ''}>↑</button>
          <button class="mini" data-act="down" data-id="${esc(m.id)}" aria-label="Descendre ${esc(m.name)}"${i >= D.n - 1 || S.out.has(i + 1) ? ' disabled' : ''}>↓</button>
          <button class="mini danger${ui.armed === 'rm:' + m.id ? ' armed' : ''}" data-act="rm" data-id="${esc(m.id)}">${ui.armed === 'rm:' + m.id ? 'Confirmer' : 'Retirer'}</button>`}</li>`;
      }).join('') : '<li class="hint">Aucun membre. Ajoutez le premier ci-dessous.</li>'}</ul>
      <form class="addrow" id="addForm"><input data-d="a.name" value="${esc(dv('a.name', ''))}" maxlength="40" placeholder="Nom du nouveau membre" aria-label="Nom du nouveau membre" required>
      <input data-d="a.phone" value="${esc(dv('a.phone', ''))}" class="ph" inputmode="tel" placeholder="Téléphone (facultatif)" aria-label="Téléphone du nouveau membre"><button class="primary" type="submit">Ajouter</button></form></div>`;
    return `<section class="panel"><h2>Espace organisateur</h2><div class="adm">${fold('invite', true, invite)}${fold('reqs', S.pending.length > 0, reqs, S.pending.length)}${fold('mem', true, mem, S.members.length)}${fold('cfg', false, cfg)}${fold('exp', false, exp)}${fold('del', false, del)}</div></section>`;
  }

  // ---------- Group chat ----------
  const EXT = { m4a: 'audio/mp4', mp3: 'audio/mpeg', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', webm: 'audio/webm', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', '3gp': 'video/3gpp', pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
  function allTopics() {
    const m = new Map([['general', { id: 'general', title: 'Général', author_id: null }]]);
    S.topics.forEach(t => m.set(t.id, t)); return m;
  }
  const seenKey = () => 'lisanga.seen.' + S.user.id + '.' + S.tid;
  function seenLoad() {
    if (ui.seen) return ui.seen;
    let v = null; try { v = JSON.parse(store.get(seenKey())); } catch (e) {}
    ui.seen = v && typeof v === 'object' ? v : { base: 0, t: {} }; if (!ui.seen.t) ui.seen.t = {};
    if (!ui.seen.base) { ui.seen.base = S.msgs.length ? S.msgs[S.msgs.length - 1].ts : Date.now(); store.set(seenKey(), JSON.stringify(ui.seen)); }
    return ui.seen;
  }
  const seenFor = tp => { const s = seenLoad(); return Math.max(s.base || 0, s.t[tp] || 0); };
  const unreadOf = tp => S.msgs.filter(m => m.tp === tp && m.author_id !== S.user.id && m.ts > seenFor(tp)).length;
  function totalUnread() { if (!S.tid || !S.user) return 0; seenLoad(); let n = 0; allTopics().forEach((_, id) => { n += unreadOf(id); }); return n; }
  const chatSkeleton = () => `<section class="panel chat-panel"><div class="livehead"><span class="dot" aria-hidden="true"></span><h2>Discussion du groupe</h2></div>
    <div id="topicBar" class="topics"></div>
    <form id="topicForm" class="addrow" style="margin:0" hidden><input id="topicIn" list="topicNames" maxlength="50" autocomplete="off" placeholder="Titre du sujet (ex. Retard de mars)" aria-label="Titre du nouveau sujet"><datalist id="topicNames"></datalist><button type="submit">Créer</button></form>
    <div id="topicHead" class="topichead"></div>
    <div id="chatlog" class="chatlog" role="log" aria-live="polite" tabindex="0"></div>
    <div id="replyBox" class="pendbox replybox" hidden></div>
    <div id="pendingBox" class="pendbox" hidden></div>
    <form id="chatForm" class="composer"><span class="plus"><button type="button" class="ico" data-act="plus" id="plusBtn" aria-label="Joindre une photo, une vidéo ou un document" aria-expanded="false" title="Joindre">＋</button>
        <span class="plusmenu" id="plusMenu" hidden><button type="button" data-act="pickphoto">📷 Photo ou vidéo</button><button type="button" data-act="pickfile">📎 Document ou audio</button></span></span>
      <input id="chatIn" maxlength="1000" autocomplete="off" placeholder="Écrire un message" aria-label="Votre message">
      <button type="button" class="ico" id="recBtn" data-act="voice" aria-label="Enregistrer un vocal" title="Vocal">🎤</button><button class="ico send" type="submit" id="chatSend" aria-label="Envoyer" title="Envoyer">➤</button></form>
    <input id="photoIn" type="file" accept="image/*,video/*" hidden><input id="fileIn" type="file" accept="image/*,audio/*,application/pdf" hidden><input id="voiceIn" type="file" accept="audio/*" capture hidden>
    <p class="hint" id="chatNote" hidden></p>
    <details class="sec slim" data-sec="chathelp"${secOpen('chathelp', false) ? ' open' : ''}><summary>Aide : photos, vidéos et vocaux</summary><p class="hint">Bouton ＋ : photo ou vidéo (vidéo jusqu'à ${fmtSize(B.maxVideo)}, clips courts de préférence) ou document PDF / audio. Bouton 🎤 : message vocal. Jusqu'à ${fmtSize(B.maxFile)} par fichier. Les photos sont réduites avant l'envoi et s'affichent dans la discussion ; touchez-en une pour l'agrandir.</p></details></section>`;
  const dayLabel = ts => { const d = new Date(ts), t = new Date(), y = new Date(); y.setDate(t.getDate() - 1); const same = (a, b) => a.toDateString() === b.toDateString();
    return same(d, t) ? "Aujourd'hui" : same(d, y) ? 'Hier' : d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); };
  const clock = ts => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const hueOf = n => { let h = 0; for (const c of String(n)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  // WhatsApp-style reply: the quoted message is copied into the reply (author and a short excerpt), so it survives a deletion.
  const attLabel = a => a.kind === 'audio' ? '🎤 Vocal' : a.kind === 'image' ? '📷 Photo' : a.kind === 'video' ? '🎬 Vidéo' : '📄 ' + a.name;
  const snippet = m => (m.body ? m.body : m.att ? attLabel(m.att) : '').replace(/\s+/g, ' ').slice(0, 100);
  function renderReply() {
    const b = $('replyBox'); if (!b) return; const r = ui.replyTo, cur = allTopics().get(ui.topic); b.hidden = !r || !!(cur && cur.closed);
    if (r) b.innerHTML = `<div class="rq"><b>${esc(r.name)}</b><span>${esc(r.text)}</span></div><button type="button" class="mini" data-act="cancelreply" aria-label="Annuler la réponse">✕</button>`;
  }
  function startReply(mid) {
    const m = S.msgs.find(x => x.id === mid); if (!m || !canChat()) return;
    ui.replyTo = { id: m.id, name: m.author_name, text: snippet(m) }; renderReply();
    const i = $('chatIn'); if (i) i.focus();
  }
  // Emoji reactions: one per person and message; tapping your own emoji again removes it, tapping another replaces it.
  const REACTS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
  function reactionsHtml(m) {
    const groups = new Map(); S.reactions.filter(r => r.message_id === m.id).forEach(r => { const g = groups.get(r.emoji) || { n: 0, mine: false, names: [] }; g.n++; g.names.push(r.user_name); if (r.user_id === S.user.id) g.mine = true; groups.set(r.emoji, g); });
    const can = canChat();
    const chips = [...groups].map(([e, g]) => `<button type="button" class="rchip${g.mine ? ' mine' : ''}" data-act="react" data-mid="${esc(m.id)}" data-e="${esc(e)}" title="${esc(g.names.join(', '))}" aria-pressed="${g.mine}"${can ? '' : ' disabled'}>${esc(e)} <span>${g.n}</span></button>`).join('');
    const pick = can && ui.reactFor === m.id ? `<div class="rpick" role="group" aria-label="Choisir une réaction">${REACTS.map(e => `<button type="button" data-act="react" data-mid="${esc(m.id)}" data-e="${esc(e)}" aria-label="Réagir avec ${esc(e)}">${esc(e)}</button>`).join('')}</div>` : '';
    return (chips ? `<div class="rx">${chips}</div>` : '') + pick;
  }
  function msgHtml(m, prev) {
    const mine = m.author_id === S.user.id, a = m.att, newDay = !prev || new Date(prev.ts).toDateString() !== new Date(m.ts).toDateString();
    const grouped = !newDay && prev.author_id === m.author_id && m.ts - prev.ts < 5 * 60000;   // same author within 5 minutes: no repeated name or avatar
    let att = '';
    if (a) {
      const v = ui.att.get(a.path);
      const body = v ? (a.kind === 'image' ? `<button type="button" class="aimgbtn" data-act="zoomimg" data-mid="${esc(m.id)}" aria-label="Agrandir la photo"><img class="aimg" src="${v.url}" alt="${esc(a.name)}"></button>` : a.kind === 'audio' ? `<audio controls src="${v.url}"></audio>` : a.kind === 'video' ? `<video controls playsinline preload="metadata" src="${v.url}"></video>` : `<a class="lnk" href="${v.url}" download="${esc(a.name)}">Enregistrer le document</a>`)
        : `<button type="button" class="mini" data-act="showatt" data-mid="${esc(m.id)}">${a.kind === 'audio' ? 'Écouter le vocal' : a.kind === 'image' ? 'Afficher la photo' : a.kind === 'video' ? '▶ Voir la vidéo' : 'Ouvrir le document'} (${esc(fmtSize(a.size))})</button>`;
      att = `<div class="att"><span class="sub">${esc(a.name)}</span><br>${body}</div>`;
    }
    const rp = m.reply && m.reply.name ? `<button type="button" class="quote" data-act="gotomsg" data-mid="${esc(m.reply.id || '')}" aria-label="Voir le message cité"><b>${esc(m.reply.name)}</b><span>${esc(m.reply.text || '')}</span></button>` : '';
    return (newDay ? `<div class="dsep"><span>${esc(dayLabel(m.ts))}</span></div>` : '') + `<div class="mrow${mine ? ' me' : ''}${grouped ? ' grouped' : ''}" id="m-${esc(m.id)}" data-mid="${esc(m.id)}">${mine ? '' : grouped ? '<span class="av sm ghost" aria-hidden="true"></span>' : `<span class="av sm" aria-hidden="true" style="--h:${hueOf(m.author_name)}">${esc(initials(m.author_name))}</span>`}<div class="msg${mine ? ' me' : ''}" title="${esc(fmtTime(m.ts))}">${mine || grouped ? '' : `<b>${esc(m.author_name)}</b>`}${rp}${m.body ? `<div class="t">${esc(m.body)}</div>` : ''}${att}${reactionsHtml(m)}<div class="meta"><span class="ts">${esc(clock(m.ts))}</span>${canChat() ? `<button class="link" data-act="reactpick" data-mid="${esc(m.id)}" aria-label="Réagir à ce message" title="Réagir" aria-expanded="${ui.reactFor === m.id}">☺ Réagir</button><button class="link" data-act="reply" data-mid="${esc(m.id)}" aria-label="Répondre à ce message" title="Répondre">↩ Répondre</button>` : ''}${mine || isAdmin() ? `<button class="link" data-act="delmsg" data-mid="${esc(m.id)}" aria-label="Supprimer ce message" title="Supprimer">🗑</button>` : ''}</div></div></div>`;
  }
  function renderPending() {
    const b = $('pendingBox'); if (!b) return; const p = ui.pending; b.hidden = !p;
    if (p) b.innerHTML = `<span>Pièce jointe : ${esc(p.name)} (${esc(fmtSize(p.size))})</span><button type="button" class="mini" data-act="rmpending">Retirer</button>`;
  }
  function renderChatParts() {
    const topics = allTopics(); if (!topics.has(ui.topic)) ui.topic = 'general';
    const sn = seenLoad(), cur = topics.get(ui.topic), inCur = S.msgs.filter(m => m.tp === ui.topic);
    if (inCur.length) { const last = inCur[inCur.length - 1].ts; if ((sn.t[ui.topic] || 0) < last) { sn.t[ui.topic] = last; store.set(seenKey(), JSON.stringify(sn)); } }
    const act = id => S.msgs.reduce((x, m) => m.tp === id ? Math.max(x, m.ts) : x, 0);
    const list = [...topics.values()].sort((a, b) => a.id === 'general' ? -1 : b.id === 'general' ? 1 : (act(b.id) || Date.parse(b.created_at)) - (act(a.id) || Date.parse(a.created_at)));
    $('topicBar').innerHTML = list.map(t => { const u = unreadOf(t.id); return `<button type="button" class="chip${t.id === ui.topic ? ' on' : ''}${t.closed ? ' closed' : ''}" data-act="topic" data-id="${esc(t.id)}" aria-pressed="${t.id === ui.topic}">${esc(t.title)}${u ? ` <span class="pill now">${u}</span>` : ''}</button>`; }).join('') + (canChat() ? `<button type="button" class="chip add" data-act="newtopic" aria-expanded="${!!ui.newTopic}">+ Sujet</button>` : '');
    $('topicNames').innerHTML = S.members.map(m => `<option value="${esc(m.name)}">`).join('');
    const canClose = cur.id !== 'general' && (cur.author_id === S.user.id || isAdmin());
    $('topicHead').innerHTML = `<h3>${esc(cur.title)}</h3><span class="sub">${cur.id === 'general' ? 'Discussion libre pour tout le groupe' : 'Sujet ouvert par ' + esc(cur.author_name) + (cur.closed ? ', clos' : '')}</span>${canClose ? `<button type="button" class="mini" data-act="closetopic" data-id="${esc(cur.id)}">${cur.closed ? 'Rouvrir le sujet' : 'Clore le sujet'}</button>` : ''}`;
    const log = $('chatlog'), keep = log.scrollTop, near = log.scrollHeight - log.scrollTop - log.clientHeight < 60, first = !log.dataset.drawn || log.dataset.topic !== ui.topic;
    const shown = inCur.slice(-100);
    log.innerHTML = shown.length ? shown.map((m, i) => msgHtml(m, shown[i - 1])).join('') : '<p class="hint" style="margin:8px">Aucun message dans ce sujet. Écrivez le premier ! 💬</p>';
    if (!first && ui.chatIds && !motionReduced() && !navigator.webdriver) log.querySelectorAll('.mrow[data-mid]').forEach(r => { if (!ui.chatIds.has(r.dataset.mid)) r.classList.add('fresh'); });
    ui.chatIds = new Set(shown.map(m => m.id));
    log.dataset.drawn = '1'; log.dataset.topic = ui.topic;
    log.scrollTop = first || near ? log.scrollHeight : keep;
    const can = canChat(), open = !cur.closed;
    $('chatForm').hidden = !(can && open); $('topicForm').hidden = !(can && ui.newTopic);
    $('chatNote').hidden = can && open;
    $('chatNote').textContent = !can ? 'Rejoignez la tontine pour participer à la discussion.' : 'Ce sujet est clos. Rouvrez-le pour y écrire.';
    renderPending(); renderReply(); updateRecBtn();
    chrome(); autoLoadPhotos();
  }
  // Images are shrunk before upload; every attachment must end up under the size limit.
  async function shrinkImage(file) {
    const bmp = await createImageBitmap(file);
    for (const [side, q] of [[1280, .72], [1000, .55], [720, .5]]) {
      const k = Math.min(1, side / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', q));
      if (blob && blob.size <= B.maxFile) return blob;
    }
    throw { msg: 'Image trop lourde, même réduite.' };
  }
  async function attach(file) {
    try {
      let type = file.type || EXT[(file.name.split('.').pop() || '').toLowerCase()] || '';
      const kind = type.startsWith('image/') ? 'image' : type.startsWith('audio/') ? 'audio' : type.startsWith('video/') ? 'video' : type === 'application/pdf' ? 'file' : '';
      if (!kind) throw { msg: 'Type non pris en charge. Choisissez une photo, une vidéo, un audio ou un PDF.' };
      let blob = file, name = file.name;
      if (kind === 'image' && type !== 'image/gif') { blob = await shrinkImage(file); type = 'image/jpeg'; name = name.replace(/\.[^.]+$/, '') + '.jpg'; }
      const lim = kind === 'video' ? B.maxVideo : B.maxFile;
      if (blob.size > lim) throw { msg: (kind === 'video' ? 'Vidéo trop lourde. Maximum ' + fmtSize(lim) + ' : filmez un clip plus court ou baissez la qualité de la caméra.' : 'Fichier trop lourd. Maximum ' + fmtSize(lim) + '.') };
      ui.pending = { blob, type, size: blob.size, name, kind }; renderPending();
    } catch (e) { toast(e && e.msg ? e.msg : 'Ce fichier ne peut pas être joint (format non lisible).'); }
  }
  function updateRecBtn() { const b = $('recBtn'); if (b) { b.textContent = ui.rec ? '⏹' : '🎤'; b.setAttribute('aria-label', ui.rec ? 'Arrêter l\'enregistrement' : 'Enregistrer un vocal'); b.classList.toggle('rec', !!ui.rec); } }
  async function toggleRec() {
    if (ui.rec) { ui.rec.stop(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { $('voiceIn').click(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), mr = new MediaRecorder(stream), chunks = [];
      mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      mr.onstop = () => {
        stream.getTracks().forEach(t => t.stop()); clearTimeout(ui.recT); ui.rec = null; updateRecBtn();
        const type = (mr.mimeType || 'audio/webm').split(';')[0], ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm', d = new Date();
        if (chunks.length) attach(new File(chunks, 'vocal-' + pad(d.getHours()) + 'h' + pad(d.getMinutes()) + '.' + ext, { type }));
      };
      mr.start(); ui.rec = mr; ui.recT = setTimeout(() => { if (mr.state === 'recording') mr.stop(); }, 180000); updateRecBtn();
    } catch (e) { toast("Micro indisponible : choisissez un fichier audio."); $('voiceIn').click(); }
  }
  // Photos of the open topic are fetched as soon as they are in the list (latest 12, one by one), so they show up without a tap.
  function autoLoadPhotos() {
    if (ecoOn() && !onWifi()) return;   // economy mode: the "Afficher la photo" button stays
    const todo = S.msgs.filter(m => m.tp === ui.topic && m.att && m.att.kind === 'image' && !ui.att.has(m.att.path) && !ui.attBusy.has(m.att.path)).slice(-12);
    if (!todo.length) return;
    todo.forEach(m => ui.attBusy.add(m.att.path));   // a failed download is not retried in a loop: the "Afficher la photo" button stays
    (async () => { for (const m of todo) { try { await loadAtt(m.att); } catch (e) { /* offline or removed */ } } if (S.view === 'discussion') renderChatParts(); })();
  }
  async function loadAtt(a) {
    if (ui.att.has(a.path)) return ui.att.get(a.path);
    const blob = await B.getFile(a.path), v = { url: URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: a.type })), blob };
    ui.att.set(a.path, v); return v;
  }

  // ---------- PDF export ----------
  // jsPDF's built-in font has no narrow no-break space, so numbers are rewritten with plain spaces.
  const pdfNum = n => num(n).replace(/[  ]/g, ' ');
  function exportPdf() {
    const c = S.cfg, D = derive();
    if (!c || !D.n) { toast('Rien à exporter pour le moment.'); return; }
    if (!(window.jspdf && window.jspdf.jsPDF)) { toast("Le module PDF ne s'est pas chargé. Rechargez la page."); return; }
    const m$ = n => pdfNum(n) + ' ' + c.currency, doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' }), teal = [19, 37, 91], M = { left: 40, right: 40 };
    let y = 50;
    doc.setFontSize(20); doc.text(c.name, 40, y); doc.setFontSize(10); y += 18;
    doc.text(`Cotisation ${m$(c.amount)} par membre, ${freqText(c)}. ${D.n} membres. Édité le ${fmtShort(todayISO())}.`, 40, y);
    const section = (title, opts) => {
      y = (doc.lastAutoTable ? doc.lastAutoTable.finalY : y) + 26;
      if (y > 760) { doc.addPage(); y = 50; }
      doc.setFontSize(13); doc.text(title, 40, y);
      doc.autoTable(Object.assign({ startY: y + 8, margin: M, styles: { fontSize: 9 }, headStyles: { fillColor: teal } }, opts));
    };
    const open = D.cur < D.n;
    if (open) {
      const pot = c.amount * D.n, got = D.got; let due = 0, settled = 0;
      S.members.forEach(m => { const r = S.pay.get(D.cur + '_' + m.id), p = penOf(c, D, m); if (p) { due += p; if (r && r.penalty_paid) settled += p; } });
      section(`Cagnotte du tour ${D.cur + 1} - ${D.benef.name}`, { head: [['Élément', 'Montant']], body: [
        ['Cagnotte attendue', m$(pot)], ['Déjà encaissé (' + D.paidIds.size + ' cotisations complètes sur ' + D.n + ')', m$(got)], ['Reste à encaisser', m$(pot - got)],
        ['Fin du tour', fmtDate(roundEnd(c, D.cur))], ...(c.penalty ? [['Pénalités dues', m$(due)], ['Pénalités réglées', m$(settled)]] : [])] });
    }
    section('Calendrier des tours', { head: [['Tour', 'Début', 'Fin', 'Bénéficiaire', 'Cagnotte', 'Statut']], body: S.members.map((m, r) => {
      const ov = S.out.get(r);
      return [r + 1, fmtShort(roundStart(c, r)), fmtShort(roundEnd(c, r)), m.name, m$(ov ? ov.amount : c.amount * D.n), ov ? 'Reçu le ' + fmtShort(ov.paid_on) : r === D.cur ? 'En cours' : 'À venir'];
    }) });
    if (open) section(`Cotisations du tour ${D.cur + 1}`, { head: [['Membre', 'Versé', 'Reste', 'Statut', 'Dernier versement', 'Moyen', 'Pénalité']], body: S.members.map(m => {
      const r = S.pay.get(D.cur + '_' + m.id), p = penOf(c, D, m), a = D.amt.get(m.id) || 0;
      return [m.name, m$(a), m$(Math.max(0, c.amount - a)), a >= c.amount ? 'Complet' : a > 0 ? 'Partiel' : 'Non payé', r && r.paid_on ? fmtShort(r.paid_on) : '-', r && r.log && r.log.length && r.log[r.log.length - 1].m ? methodName(r.log[r.log.length - 1].m) : '-', p ? m$(p) + (r && r.penalty_paid ? ' (réglée)' : '') : '-'];
    }) });
    const hist = paymentRows();
    if (hist.length) {
      const per = new Map(S.members.map(m => [m.id, { n: 0, sum: 0, by: new Map() }]));
      hist.forEach(r => { const o = per.get(r.id); if (!o) return; o.n++; o.sum += r.a; o.by.set(r.m, (o.by.get(r.m) || 0) + 1); });
      section('Récapitulatif par membre', { head: [['Membre', 'Versements', 'Total versé', 'Moyens de paiement']], body: S.members.map(m => { const o = per.get(m.id); return [m.name, o.n, m$(o.sum), o.n ? [...o.by].map(([k, n]) => methodName(k) + ' (' + n + ')').join(', ') : '-']; }) });
      section('Historique des versements', { head: [['Date', 'Tour', 'Membre', 'Montant', 'Moyen']], body: hist.map(r => [r.at ? fmtShort(r.at) : '-', r.round + 1, r.name, m$(r.a), methodName(r.m)]) });
    }
    section('Paiements par tour', { head: [['Membre', ...S.members.map((_, r) => String(r + 1))]], styles: { fontSize: 8, halign: 'center' }, columnStyles: { 0: { halign: 'left' } },
      body: S.members.map(m => [m.name, ...S.members.map((_, r) => { const a = paidOf(S.pay.get(r + '_' + m.id)); return a >= c.amount ? 'Payé' : a > 0 ? Math.round(100 * a / c.amount) + '%' : r < D.cur ? 'Non' : ''; })]) });
    const slug = c.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'tontine';
    doc.save('tontine-' + slug + '.pdf'); toast('PDF enregistré.');
  }

  // ---------- Round report (one A4 page for a round: who paid, penalties, payout, signatures) ----------
  const penOfRound = (c, r, m) => {
    if (!c.penalty) return 0;
    const due = roundDate(c, r), rec = S.pay.get(r + '_' + m.id);
    return (isFull(rec) ? (rec.done_on || rec.paid_on || '') > due : todayISO() > due) ? c.penalty : 0;
  };
  function exportRoundPdf(r) {
    const c = S.cfg, D = derive();
    if (!c || !D.n || !(r >= 0 && r < D.n)) { toast('Choisissez un tour.'); return; }
    if (!(window.jspdf && window.jspdf.jsPDF)) { toast("Le module PDF ne s'est pas chargé. Rechargez la page."); return; }
    const m$ = n => pdfNum(n) + ' ' + c.currency, doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' }), navy = [19, 37, 91], W = 595;
    const benef = S.members[r], out = S.out.get(r), cur = r === D.cur, pot = c.amount * D.n;
    const rows = S.members.map(m => {
      const rec = S.pay.get(r + '_' + m.id), a = paidOf(rec), pen = penOfRound(c, r, m), meths = [...new Set(((rec && rec.log) || []).map(x => x.m).filter(Boolean))].map(methodName).join(', ');
      return { m, rec, a, rest: Math.max(0, c.amount - a), full: a >= c.amount, pen, penPaid: !!(rec && rec.penalty_paid), when: rec && (rec.done_on || rec.paid_on) || '', meths };
    });
    const got = rows.reduce((t, x) => t + x.a, 0), nFull = rows.filter(x => x.full).length, penDue = rows.reduce((t, x) => t + x.pen, 0), penSettled = rows.reduce((t, x) => t + (x.penPaid ? x.pen : 0), 0);
    // header band
    doc.setFillColor(...navy); doc.rect(0, 0, W, 86, 'F');
    doc.setTextColor(255); doc.setFontSize(11); doc.text('RAPPORT DE FIN DE TOUR', 40, 32);
    doc.setFontSize(22); doc.text(c.name, 40, 60);
    doc.setFontSize(10); doc.text('Tour ' + (r + 1) + ' sur ' + D.n, W - 40, 32, { align: 'right' });
    doc.text('Édité le ' + fmtShort(todayISO()), W - 40, 60, { align: 'right' });
    doc.setTextColor(30);
    // summary tiles
    const status = out ? 'Cagnotte remise le ' + fmtShort(out.paid_on) : cur ? 'Tour en cours' : r > D.cur ? 'Tour à venir' : 'Remise non enregistrée';
    const tiles = [['Bénéficiaire', benef ? benef.name : '-'], ['Période', fmtShort(roundStart(c, r)) + ' au ' + fmtShort(roundEnd(c, r))], ['Statut', status],
      ['Cagnotte attendue', m$(pot)], ['Encaissé', m$(got) + ' (' + Math.round(100 * got / pot) + ' %)'], ['Cotisations complètes', nFull + ' sur ' + D.n]];
    tiles.forEach((t, i) => {
      const x = 40 + (i % 3) * 178, y = 106 + Math.floor(i / 3) * 60;
      doc.setFillColor(243, 245, 250); doc.roundedRect(x, y, 168, 52, 6, 6, 'F');
      doc.setFontSize(8); doc.setTextColor(110); doc.text(t[0].toUpperCase(), x + 10, y + 16);
      doc.setFontSize(11); doc.setTextColor(30); doc.text(doc.splitTextToSize(String(t[1]), 150).slice(0, 2), x + 10, y + 32);
    });
    let y = 252;
    if (c.penalty) { doc.setFontSize(9); doc.setTextColor(90); doc.text(`Pénalité de retard : ${m$(c.penalty)}. Dues : ${m$(penDue)}, réglées : ${m$(penSettled)}.`, 40, y - 10); doc.setTextColor(30); y += 12; }
    doc.setFontSize(13); doc.text('Cotisations de chaque membre', 40, y);
    doc.autoTable({ startY: y + 8, margin: { left: 40, right: 40 }, styles: { fontSize: 9 }, headStyles: { fillColor: navy },
      head: [['Membre', 'Versé', 'Reste', 'Statut', 'Complète le', 'Moyen', 'Pénalité']],
      body: rows.map(x => [x.m.name, m$(x.a), m$(x.rest), x.full ? 'Complet' : x.a > 0 ? 'Partiel' : 'Non payé', x.full && x.when ? fmtShort(x.when) : '-', x.meths || '-', x.pen ? m$(x.pen) + (x.penPaid ? ' (réglée)' : '') : '-']),
      didParseCell: d => { if (d.section === 'body' && d.column.index === 3) { const t = d.cell.raw; d.cell.styles.textColor = t === 'Complet' ? [20, 120, 60] : t === 'Partiel' ? [190, 110, 0] : [190, 40, 40]; d.cell.styles.fontStyle = 'bold'; } } });
    y = doc.lastAutoTable.finalY + 22;
    // payment methods used during this round
    const byM = new Map(); paymentRows().filter(x => x.round === r).forEach(x => { const o = byM.get(x.m) || { n: 0, sum: 0 }; o.n++; o.sum += x.a; byM.set(x.m, o); });
    if (byM.size) {
      if (y > 640) { doc.addPage(); y = 50; }
      doc.setFontSize(13); doc.text('Moyens de paiement', 40, y);
      doc.autoTable({ startY: y + 8, margin: { left: 40, right: 40 }, styles: { fontSize: 9 }, headStyles: { fillColor: navy }, head: [['Moyen', 'Versements', 'Total']], body: [...byM].map(([k, o]) => [methodName(k), o.n, m$(o.sum)]) });
      y = doc.lastAutoTable.finalY + 22;
    }
    // who still owes
    const owing = rows.filter(x => !x.full);
    if (owing.length) { if (y > 700) { doc.addPage(); y = 50; } doc.setFontSize(11); doc.text('Reste à payer : ' + owing.map(x => x.m.name + ' (' + m$(x.rest) + ')').join(', '), 40, y, { maxWidth: W - 80 }); y += 16 + 12 * Math.floor(owing.length / 4); }
    // signatures
    if (y > 700) { doc.addPage(); y = 50; }
    y = Math.max(y + 24, 710);
    doc.setDrawColor(150); doc.setFontSize(9); doc.setTextColor(90);
    doc.line(40, y, 230, y); doc.text('Organisateur (nom et signature)', 40, y + 12);
    doc.line(W - 230, y, W - 40, y); doc.text('Bénéficiaire (nom et signature)', W - 230, y + 12);
    doc.setFontSize(8); doc.text('Document généré par Elongo', W / 2, 820, { align: 'center' });
    const slug = c.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'tontine';
    doc.save('rapport-tour-' + (r + 1) + '-' + slug + '.pdf'); toast('Rapport du tour ' + (r + 1) + ' enregistré.');
  }

  // ----- every versement of the tontine, oldest first (PDF history and CSV export) -----
  function paymentRows() {
    const rows = [];
    S.pay.forEach(rec => {
      const m = S.allMembers.find(x => x.id === rec.member_id); if (!m) return;
      (Array.isArray(rec.log) && rec.log.length ? rec.log : [{ a: rec.amount, at: rec.paid_on }]).forEach(x => rows.push({ round: rec.round, name: m.name, id: m.id, a: Number(x.a), at: String(x.at || ''), m: x.m || '' }));
    });
    return rows.sort((a, b) => a.at.localeCompare(b.at) || a.round - b.round);
  }
  function exportCsv() {
    const c = S.cfg, rows = paymentRows();
    if (!c || !rows.length) { toast('Aucun versement à exporter.'); return; }
    const cell = v => { const s = String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };   // ';' separator and BOM: opens correctly in French Excel
    const lines = [['Date', 'Tour', 'Membre', 'Montant (' + c.currency + ')', 'Moyen de paiement'], ...rows.map(r => [r.at, r.round + 1, r.name, r.a, methodName(r.m)])].map(l => l.map(cell).join(';'));
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'versements-' + todayISO() + '.csv'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('Fichier des versements enregistré.');
  }

  // ----- punctuality: positive rewards only (no ranking, no list of late payers) -----
  // A round is "on time" when the member had paid it in full by its end date. Rounds still running, or not started, are not judged yet.
  function punctuality(m) {
    const c = S.cfg, today = todayISO(), rows = paymentRows(), states = [];
    for (let r = 0; c && r < S.members.length; r++) {
      const start = roundStart(c, r), end = roundEnd(c, r);
      if (start > today) break;
      let sum = 0, on = null;
      rows.forEach(x => { if (x.round === r && x.id === m.id) { sum += x.a; if (on === null && sum >= c.amount) on = x.at || start; } });
      if (on !== null) states.push(on <= end ? 'ok' : 'late'); else if (end < today) states.push('missed');
    }
    let streak = 0; for (let i = states.length - 1; i >= 0 && states[i] === 'ok'; i--) streak++;
    const ok = states.filter(x => x === 'ok').length;
    return { streak, ok, total: states.length, perfect: states.length >= 3 && ok === states.length };
  }
  const badgesHtml = pu => [pu.streak >= 1 ? '<span class="badge-r">⭐ Ponctuel</span>' : '', pu.streak >= 2 ? `<span class="badge-r">🔥 ${pu.streak} tours d'affilée</span>` : '', pu.perfect ? '<span class="badge-r gold">🏆 Sans faute</span>' : ''].join('');

  // ----- member detail: number of payments, money paid, how it was sent -----
  function memberStats(id) {
    const rows = []; let total = 0;
    S.pay.forEach(rec => {
      if (rec.member_id !== id) return;
      total += rec.amount;
      let run = 0;
      (Array.isArray(rec.log) && rec.log.length ? rec.log : [{ a: rec.amount, at: rec.paid_on }]).forEach((x, k) => { run += Number(x.a); rows.push({ round: rec.round, a: Number(x.a), at: x.at, m: x.m || '', by: x.by || '', cum: run, idx: Array.isArray(rec.log) && rec.log.length ? k : -1 }); });
    });
    rows.sort((a, b) => String(b.at).localeCompare(String(a.at)) || b.round - a.round);
    const by = new Map();
    rows.forEach(r => { const o = by.get(r.m) || { n: 0, sum: 0 }; o.n++; o.sum += r.a; by.set(r.m, o); });
    return { rows, total, by };
  }
  function memberDialog(id) {
    const m = S.allMembers.find(x => x.id === id); if (!m || !S.cfg) return;
    const st = memberStats(id), idx = S.members.findIndex(x => x.id === id), D = derive(), n = st.rows.length;
    ui.dlgFn = () => memberDialog(id);
    const me0 = myRow(), canReceipt = isAdmin() || (me0 && me0.id === id), rph = isAdmin() ? waPhone(S.cfg, S.contacts.get(id)) : '';
    const where = idx < 0 ? '' : S.out.has(idx) ? `A reçu la cagnotte (tour ${idx + 1}).` : `Passe au tour ${idx + 1} sur ${D.n}.`;
    const canCall = m.user_id && S.user && m.user_id !== S.user.id && m.status === 'active' && callsSupported() && sig;
    $('modalBody').innerHTML = `<h2>${esc(m.name)}</h2><p class="sub">${esc(where)}</p>${canCall ? `<p><button type="button" class="callme" data-act="callmember" data-uid="${esc(m.user_id)}" data-name="${esc(m.name)}">📞 Appeler en vocal</button></p>` : ''}
      <div class="statgrid"><div><div class="big num">${n}</div><div class="sub">versement${n > 1 ? 's' : ''}</div></div><div><div class="big num">${money(st.total)}</div><div class="sub">versé en tout</div></div></div>
      <h3>Récompenses</h3>${(() => { const pu = punctuality(m), b = badgesHtml(pu); return b ? `<p class="badges">${b}</p><p class="hint">${pu.streak > 1 ? pu.streak + ' tours payés à temps d\'affilée. Bravo !' : 'Dernier tour payé avant la date de fin. Bravo !'}</p>` : '<p class="hint">Payer sa cotisation avant la fin du tour donne le badge ⭐ Ponctuel.</p>'; })()}
      <h3 style="margin-top:14px">Moyens de paiement</h3>${n ? '<ul class="list">' + [...st.by].map(([k, o]) => `<li class="row"><div class="grow name">${esc(methodName(k))}</div><div class="sub num">${o.n} fois · ${money(o.sum)}</div></li>`).join('') + '</ul>' : '<p class="hint">Aucun versement pour l\'instant.</p>'}
      ${n ? '<h3 style="margin-top:14px">Détail des versements</h3><ul class="list">' + st.rows.map(r => `<li class="row"><div class="grow"><div class="name num">${money(r.a)}</div><div class="sub">${esc(r.at ? fmtShort(r.at) : '')} · Tour ${r.round + 1} · ${esc(methodName(r.m))}${r.by ? ' · par ' + esc(r.by) : ''}</div></div>${canReceipt ? `<a class="lnk" target="_blank" rel="noopener noreferrer" href="${esc(waLink(rph, receiptText(S.cfg, m.name, r)))}">Reçu</a>` : ''}${isAdmin() ? `<button class="mini danger${ui.armed === 'dv:' + id + ':' + r.round + ':' + r.idx ? ' armed' : ''}" data-act="delvers" data-id="${esc(id)}" data-round="${r.round}" data-i="${r.idx}" aria-label="Supprimer ce versement saisi par erreur">${ui.armed === 'dv:' + id + ':' + r.round + ':' + r.idx ? 'Confirmer' : 'Supprimer'}</button>` : ''}</li>`).join('') + '</ul>' : ''}
      <div class="dlg-actions"><button data-m="close">Fermer</button></div>`;
    $('modal').showModal();
  }

  // ---------- Actions ----------
  const eqPay = (round, member_id) => ({ tontine_id: S.tid, round: round + rb(), member_id });
  document.addEventListener('click', ev => {
    const sm = ev.target.closest('details[data-sec] > summary'); if (!sm) return;
    const d = sm.parentNode, s = secState(); s[d.dataset.sec] = !d.open;   // the click is about to toggle it
    store.set('elongo.sec', JSON.stringify(s));
  });
  document.addEventListener('click', async ev => {
    const pm = $('plusMenu'); if (pm && !pm.hidden && !ev.target.closest('.plus')) { pm.hidden = true; $('plusBtn').setAttribute('aria-expanded', 'false'); }
    const b = ev.target.closest('button[data-act]'); if (!b) return;
    const act = b.dataset.act, id = b.dataset.id;
    try {
      if (act === 'authmode') { ui.authMode = b.dataset.mode; render(); return; }
      if (act === 'forgotpw') { forgotDialog(); return; }
      if (act === 'addtour') { addTourDialog(); return; }
      if (act === 'newcycle') { newCycleDialog(); return; }
      if (act === 'back') { go('#/tour'); return; }
      if (act === 'calprev' || act === 'calnext') { ui.calMonth = shiftMonth(ui.calMonth || monthKey(todayISO()), act === 'calnext' ? 1 : -1); render(); return; }
      if (act === 'caltoday') { ui.calMonth = ''; render(); return; }
      if (act === 'calday') { dayDialog(b.dataset.date); return; }
      if (act === 'topic') { ui.topic = id; ui.replyTo = null; ui.reactFor = null; renderChatParts(); return; }
      if (act === 'reactpick') { ui.reactFor = ui.reactFor === b.dataset.mid ? null : b.dataset.mid; renderChatParts(); return; }
      if (act === 'react') {
        const mid = b.dataset.mid, e = b.dataset.e, n = chatName(); ui.reactFor = null; if (!n || !mid || !e) return;
        const mine = S.reactions.find(r => r.message_id === mid && r.user_id === S.user.id), key = { message_id: mid, user_id: S.user.id };
        if (mine && mine.emoji === e) await B.remove('reactions', key);
        else if (mine) await B.update('reactions', { emoji: e }, key);
        else await B.insert('reactions', { tontine_id: S.tid, message_id: mid, user_name: n.slice(0, 60), emoji: e });
        buzz(10); await loadTable('reactions'); renderChatParts(); return;
      }
      if (act === 'reply') { startReply(b.dataset.mid); return; }
      if (act === 'cancelreply') { ui.replyTo = null; renderReply(); return; }
      if (act === 'gotomsg') {
        const el = b.dataset.mid ? document.getElementById('m-' + b.dataset.mid) : null;
        if (!el) { toast('Ce message est plus ancien ou a été supprimé.'); return; }
        el.scrollIntoView({ block: 'center', behavior: motionReduced() ? 'auto' : 'smooth' });
        el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); return;
      }
      if (act === 'syncnow') { await syncQueue(); return; }
      if (act === 'journalmore') { ui.journalAll = !ui.journalAll; render(); return; }
      if (act === 'showpw') { const i = document.querySelector('#authForm input[name=password]'), show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.setAttribute('aria-pressed', String(show)); b.setAttribute('aria-label', show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'); b.classList.toggle('on', show); return; }
      if (act === 'newtopic') { ui.newTopic = !ui.newTopic; renderChatParts(); if (ui.newTopic) $('topicIn').focus(); return; }
      if (act === 'plus') { const m = $('plusMenu'); m.hidden = !m.hidden; $('plusBtn').setAttribute('aria-expanded', String(!m.hidden)); return; }
      if (act === 'pickfile') { $('plusMenu').hidden = true; $('fileIn').click(); return; }
      if (act === 'zoomimg') {
        const m = S.msgs.find(x => x.id === b.dataset.mid), v = m && m.att && ui.att.get(m.att.path); if (!v) return;
        $('modalBody').innerHTML = `<h2>Photo de ${esc(m.author_name)}</h2><p class="sub">${esc(fmtTime(m.ts))}</p><img class="zoomimg" src="${v.url}" alt="${esc(m.att.name)}"><div class="dlg-actions"><a class="lnk" href="${v.url}" download="${esc(m.att.name)}">Enregistrer la photo</a><button type="button" data-m="close">Fermer</button></div>`;
        $('modal').showModal(); return;
      }
      if (act === 'callmember') { $('modal').close(); startCall(b.dataset.uid, b.dataset.name); return; }
      if (act === 'callaccept') { acceptCall(); return; }
      if (act === 'calldecline') { sendSig('decline'); endCall(false, ''); return; }
      if (act === 'callend') { endCall(true, 'ended'); return; }
      if (act === 'callspeaker') {
        const c = callSt; if (!c) return; c.loud = !c.loud; setSpeaker(c.loud);
        if (c.state === 'calling') {   // waiting tone: louder at once
          if (c.remoteRings) ringbackStart();
          c.hint = c.loud ? 'Haut-parleur activé : la sonnerie d\'attente est plus forte. La voix de l\'autre sera amplifiée dès qu\'il répond.' : '';
        } else if (setLoud(c, c.loud)) c.hint = c.loud ? "Son amplifié. Si ce n'est pas assez, montez le volume du téléphone." : '';
        else c.hint = '';
        renderCall(); return;
      }
      if (act === 'callmute') { const c = callSt; if (c && c.stream) { c.muted = !c.muted; c.stream.getAudioTracks().forEach(t => { t.enabled = !c.muted; }); renderCall(); } return; }
      if (act === 'pickphoto') { $('plusMenu').hidden = true; $('photoIn').click(); return; }
      if (act === 'member') { memberDialog(id); return; }
      if (act === 'pushon') { await enablePush(); return; }
      if (act === 'pushlater') { store.set('lisanga.pushlater', '1'); render(); return; }
      if (act === 'voice') { toggleRec(); return; }
      if (act === 'rmpending') { ui.pending = null; renderPending(); return; }
      if (act === 'exportpdf') { exportPdf(); return; }
      if (act === 'roundpdf') { exportRoundPdf(Number(($('rpSel') || {}).value)); return; }
      if (act === 'exportcsv') { exportCsv(); return; }
      if (act === 'histcsv') { exportHistory('cycles'); return; }
      if (act === 'histpay') { exportHistory('pays'); return; }
      if (act === 'cancelreq') { const r = myRow(); if (r) await B.remove('members', { id: r.id }); await bootstrap(); go('#/accueil'); return; }
      const D = derive();
      if (act === 'delmsg') {
        const m = S.msgs.find(x => x.id === b.dataset.mid); if (!m) return;
        await B.remove('messages', { id: m.id }); if (m.att) await B.removeFiles([m.att.path]).catch(() => {});
        await loadTable('messages');
      } else if (act === 'closetopic') {
        const t = S.topics.find(x => x.id === id); if (!t) return;
        await B.update('topics', { closed: !t.closed }, { id }); await loadTable('topics');
      } else if (act === 'showatt') {
        const m = S.msgs.find(x => x.id === b.dataset.mid); if (!m || !m.att) return;
        toast('Chargement…'); await loadAtt(m.att);
      } else if (act === 'accept') {
        const r = S.pending.find(x => x.id === id); if (!r) return;
        const lsel = document.querySelector('select[data-d="l.' + id + '"]'), target = lsel ? S.members.find(m => m.id === lsel.value && !m.user_id) : null;
        if (target) {   // the person is already in the list (added by hand): give that line the new account, keep its place and payments
          const phone = S.contacts.get(id);
          await B.remove('members', { id }); await B.update('members', { user_id: r.user_id }, { id: target.id });
          if (phone && !S.contacts.get(target.id)) await B.upsert('contacts', { member_id: target.id, tontine_id: S.tid, phone }, 'member_id');
          delete ui.draft['l.' + id]; await loadTable('members'); await loadTable('contacts');
          toast(target.name + ' est maintenant relié à son compte.'); return;
        }
        await B.update('members', { status: 'active', position: S.members.reduce((x, m) => Math.max(x, m.position), 0) + 1 }, { id });
        await loadTable('members'); audit(r.name + ' accepté dans la tontine'); toast(r.name + " a été ajouté à la fin de l'ordre de passage.");
      } else if (act === 'resetpw') {
        const m = S.members.find(x => x.id === id); if (!m || !isAdmin() || !m.user_id || m.user_id === S.user.id) return;
        if (ui.armed !== 'rpw:' + id) { ui.armed = 'rpw:' + id; render(); return; }
        ui.armed = ''; render();
        const pw = await B.resetPassword(S.tid, id);
        audit('Mot de passe réinitialisé pour ' + m.name);
        resetPwDialog(m, pw);
      } else if (act === 'orga') {
        const m = S.members.find(x => x.id === id); if (!m || !isAdmin() || m.user_id === S.cfg.owner_id) return;
        if (ui.armed !== 'orga:' + id) { ui.armed = 'orga:' + id; render(); return; }
        ui.armed = ''; await B.update('members', { is_organizer: !m.is_organizer }, { id }); await loadTable('members');
        audit(m.name + (m.is_organizer ? " n'est plus organisateur" : ' nommé organisateur'));
        toast(m.is_organizer ? m.name + " n'est plus organisateur." : m.name + ' est maintenant organisateur.');
      } else if (act === 'rmprincipal') {
        // Removing the principal administrator: the acting organizer takes the ownership, then the old principal's member row goes.
        const m = S.members.find(x => x.id === id); if (!m || !isAdmin() || !m.user_id || m.user_id !== S.cfg.owner_id || m.user_id === S.user.id) return;
        if (ui.armed !== 'rmp:' + id) { ui.armed = 'rmp:' + id; render(); return; }
        ui.armed = ''; const gone = m.name;
        await B.update('tontines', { owner_id: S.user.id }, { id: S.tid });
        await B.remove('members', { id });
        await loadTable('tontines'); await loadTable('members'); await loadTable('payments'); audit(gone + ' retiré : organisateur principal remplacé');
        toast(gone + " n'est plus dans la tontine. Vous êtes l'organisateur principal.");
      } else if (act === 'reject') { await B.remove('members', { id }); await loadTable('members');
      } else if (act === 'copy') {
        ui.copyText = reminderText(S.cfg, D);
        try { await navigator.clipboard.writeText(ui.copyText); toast('Rappel copié. Collez-le dans votre groupe.'); ui.copyText = ''; }
        catch (e) { toast('Copie automatique impossible. Copiez le texte affiché.'); }
      } else if (act === 'copylink') {
        try { await navigator.clipboard.writeText(inviteLink()); toast("Lien d'invitation copié."); } catch (e) { toast(inviteLink()); }
      } else if (act === 'manage') { payDialog(id); return;
      } else if (act === 'remind') {
        const owing = S.members.filter(m => !D.paidIds.has(m.id)); if (!owing.length) return;
        if (ui.armed !== 'remind') { ui.armed = 'remind'; render(); return; }
        ui.armed = '';
        const key = 'lisanga.remind:' + S.tid;
        if (Date.now() - Number(store.get(key) || 0) < 3 * 3600e3) { toast('Un rappel est déjà parti il y a moins de 3 heures.'); render(); return; }
        toast('Envoi du rappel…');
        const r = await B.invoke(PUSH_FN, { kind: 'remind', tontine_id: S.tid });
        if (!r) { toast(B.mode === 'demo' ? "Mode démonstration : aucune notification réelle n'est envoyée." : "Le rappel n'a pas pu partir (un rappel est peut-être déjà parti il y a moins de 3 heures). Essayez WhatsApp."); render(); return; }
        if (!r.owing) { toast('Tout le monde a versé : personne à rappeler.'); render(); return; }
        store.set(key, String(Date.now()));
        audit('Rappel envoyé : ' + r.notified + ' membre' + (r.notified > 1 ? 's' : '') + ' prévenu' + (r.notified > 1 ? 's' : '') + ' par notification' + (r.unreachable && r.unreachable.length ? ', ' + r.unreachable.length + ' à relancer par WhatsApp' : '') + ' (tour ' + (D.cur + 1) + ')');
        render(); remindResultDialog(r); return;
      } else if (act === 'pen') {
        ui.armed = ''; const rec = S.pay.get(D.cur + '_' + id);
        if (rec) { await B.update('payments', { penalty_paid: !rec.penalty_paid }, eqPay(D.cur, id)); await loadTable('payments'); audit('Pénalité de ' + nameOf(id) + (rec.penalty_paid ? ' remise en attente' : ' marquée réglée') + ', tour ' + (D.cur + 1)); payDialog(id); }
      } else if (act === 'vers') {
        ui.armed = ''; const rec0 = S.pay.get(D.cur + '_' + id), inp = document.querySelector('input[data-d="v.' + id + '"]'), msel = document.querySelector('select[data-d="m.' + id + '"]');
        await recordVersement(id, Number(inp ? inp.value : S.cfg.amount - paidOf(rec0)), msel ? msel.value : '');
      } else if (act === 'chk') { await startGo(id); return;
      } else if (act === 'startoff') { store.set('elongo.start.' + S.tid, '1'); render(); return;
      } else if (act === 'quickpay') { quickPayDialog(); return;
      } else if (act === 'quickvers') {
        const mid = ($('qpMember') || {}).value, msel = document.querySelector('select[data-d="m.qp"]');
        await recordVersement(mid, Number(($('qpAmount') || {}).value), msel ? msel.value : '');
      } else if (act === 'delvers') {
        const round = Number(b.dataset.round), i = Number(b.dataset.i), key = 'dv:' + id + ':' + round + ':' + i;
        if (ui.armed !== key) { ui.armed = key; if (ui.dlgFn) ui.dlgFn(); return; }
        ui.armed = ''; await removeVersement(id, round, i); if (ui.dlgFn) ui.dlgFn(); return;
      } else if (act === 'unvers') {
        ui.armed = ''; const rec = S.pay.get(D.cur + '_' + id); if (!rec) return;
        const lastE = (rec.log || [])[(rec.log || []).length - 1];
        if (lastE && lastE.pending) {   // still on this phone: nothing was sent, just forget it
          setQueue(getQueue().filter(x => x.id !== lastE.id)); await loadTable('payments'); if ($('modal').open) $('modal').close(); render(); toast('Versement en attente annulé.'); return;
        }
        const log = (rec.log || []).slice(0, -1), lastAmt = (rec.log || []).length ? rec.log[rec.log.length - 1].a : rec.amount;
        audit('Dernier versement de ' + plainMoney(lastAmt) + ' annulé pour ' + nameOf(id) + ', tour ' + (D.cur + 1));
        if (!log.length) await B.remove('payments', eqPay(D.cur, id));
        else await B.upsert('payments', Object.assign(eqPay(D.cur, id), { amount: log.reduce((t, x) => t + x.a, 0), paid_on: log[log.length - 1].at, done_on: null, log, penalty_paid: rec.penalty_paid }), 'tontine_id,round,member_id');
        delete ui.draft['v.' + id]; await loadTable('payments'); if ($('modal').open) $('modal').close(); toast('Dernier versement annulé.');
      } else if (act === 'payout') {
        if (ui.armed !== 'payout') { ui.armed = 'payout'; render(); return; }
        ui.armed = ''; await B.upsert('payouts', { tontine_id: S.tid, round: D.cur + rb(), member_id: D.benef.id, amount: D.got, paid_on: todayISO() }, 'tontine_id,round');
        notify({ kind: 'payout', tontine_id: S.tid, round: D.cur + rb() });
        await loadTable('payouts'); toast('Cagnotte remise à ' + D.benef.name + '.');
        audit('Cagnotte du tour ' + (D.cur + 1) + ' remise à ' + D.benef.name + ' (' + plainMoney(D.got) + ')');
        buzz([30, 40, 60]); celebrate();
      } else if (act === 'undo') {
        if (D.cur < 1) return;
        if (ui.armed !== 'undo') { ui.armed = 'undo'; render(); return; }
        const who = S.members[D.cur - 1];
        audit('Remise du tour ' + D.cur + ' à ' + (who ? who.name : '?') + ' annulée');
        ui.armed = ''; await B.remove('payouts', { tontine_id: S.tid, round: D.cur - 1 + rb() }); await loadTable('payouts'); toast('La remise à ' + (who ? who.name : 'ce membre') + ' est annulée : son tour est de nouveau en cours.');
      } else if (act === 'unserve') {
        const i = S.members.findIndex(m => m.id === id); if (i < 0 || !S.out.has(i)) return;
        if (ui.armed !== 'unserve:' + id) { ui.armed = 'unserve:' + id; render(); return; }
        audit('Remise du tour ' + (i + 1) + ' à ' + S.members[i].name + ' annulée');
        ui.armed = ''; await B.remove('payouts', { tontine_id: S.tid, round: i + rb() }); await loadTable('payouts');
        toast('La remise à ' + S.members[i].name + ' est annulée : il n\'est plus marqué comme servi.');
      } else if (act === 'swap') { swapDialog(Number(b.dataset.r)); return;
      } else if (act === 'swapdo' || act === 'skipdo') {
        const r = Number(b.dataset.r), m = S.members[r], c = S.cfg, why = ($('swapWhy') ? $('swapWhy').value.trim() : '').slice(0, 80);
        if (!m || r < D.cur || S.out.has(r)) return;
        const order = S.members.slice();
        if (act === 'swapdo') {
          const j = S.members.findIndex(x => x.id === ($('swapSel') || {}).value);
          if (j < 0 || j === r || j < D.cur || S.out.has(j)) { $('swapErr').textContent = 'Choisissez avec qui échanger.'; return; }
          const o = S.members[j]; order[r] = o; order[j] = m;
          await saveOrder(order);
          turnChanged(r, m.name + ' (tour ' + (r + 1) + ') échangé avec ' + o.name + ' (tour ' + (j + 1) + ')', why,
            `Changement dans la tontine « ${c.name} » : ${o.name} passe au tour ${r + 1} (${turnDates(c, r)}) et ${m.name} au tour ${j + 1} (${turnDates(c, j)}).${why ? ' Raison : ' + why + '.' : ''}`);
        } else {
          order.splice(r, 1); order.push(m);
          await saveOrder(order);
          turnChanged(r, m.name + ' passe son tour (mis à la fin, tour ' + order.length + ')', why,
            `Changement dans la tontine « ${c.name} » : ${m.name} passe son tour et reçoit la cagnotte en dernier (${turnDates(c, order.length - 1)}). Tous les tours suivants avancent d'une place.${why ? ' Raison : ' + why + '.' : ''}`);
        }
        buzz(25); return;
      } else if (act === 'up' || act === 'down') {
        ui.armed = ''; const i = S.members.findIndex(m => m.id === id), j = act === 'up' ? i - 1 : i + 1;
        if (j < D.cur || j < 0 || j >= D.n || S.out.has(i) || S.out.has(j)) return;
        const a = S.members[i], o = S.members[j], pa = a.position === o.position ? a.position + 1 : a.position;
        await B.update('members', { position: o.position }, { id: a.id }); await B.update('members', { position: pa }, { id: o.id });
        if (a.position === o.position) await B.update('members', { position: o.position }, { id: a.id });
        await loadTable('members');
      } else if (act === 'deltontine') {
        const typed = ((document.querySelector('input[data-d="del.name"]') || {}).value || '').trim();
        if (!isAdmin() || typed !== S.cfg.name) { toast('Écrivez le nom exact de la tontine pour confirmer.'); return; }
        const gone = S.tid, files = S.msgs.filter(m => m.att).map(m => m.att.path);
        const rows = await B.remove('tontines', { id: gone });
        if (!rows || !rows.length) { toast('Suppression refusée : seul le créateur peut supprimer la tontine.'); return; }
        if (files.length) await B.removeFiles(files).catch(() => {});
        ui.draft = {}; ui.armed = ''; await afterTontineGone(); toast('Tontine supprimée.');
      } else if (act === 'rm') {
        if (ui.armed !== 'rm:' + id) { ui.armed = 'rm:' + id; render(); return; }
        const gone = nameOf(id); ui.armed = ''; await B.remove('members', { id }); await loadTable('members'); await loadTable('payments'); audit((gone || 'Un membre') + ' retiré de la tontine');
      }
    } catch (e) { toast(friendly(e)); }
    render();
  });

  // Read form values from the DOM (autofill may not fire input events).
  const fv = f => { const o = {}; f.querySelectorAll('[data-d]').forEach(i => { o[i.dataset.d] = i.type === 'checkbox' ? i.checked : i.value; }); return o; };
  const clearDraft = prefix => Object.keys(ui.draft).forEach(k => { if (k.startsWith(prefix)) delete ui.draft[k]; });
  // The open tontine no longer exists (deleted by its creator): go to another one, or to the welcome screen.
  async function afterTontineGone() {
    await loadTontines(); pickTontine(); ui.topic = 'general'; ui.rendered = ''; ui.draft = {}; await openTontine();
    go(S.tid ? '#/bord' : '#/accueil');
  }
  async function pickAfterJoin(tid) {
    await loadTontines(); S.tid = tid; S.cfg = S.tontines.find(t => t.id === tid) || null;
    if (!S.cfg) pickTontine(); await openTontine(); try { sessionStorage.removeItem('lisanga.code'); } catch (e) {}
    go(isAdmin() ? '#/organisateur' : '#/tour');
  }
  // Swipe a message to the right to reply, as on WhatsApp.
  (() => {
    let x0 = 0, y0 = 0, row = null;
    document.addEventListener('touchstart', ev => { row = ev.target.closest && ev.target.closest('#chatlog .mrow'); if (row && ev.touches.length === 1) { x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; } else row = null; }, { passive: true });
    document.addEventListener('touchend', ev => {
      if (!row) return; const t = ev.changedTouches[0], dx = t.clientX - x0, dy = Math.abs(t.clientY - y0), r = row; row = null;
      if (dx > 70 && dy < 30) { startReply(r.dataset.mid); buzz(15); }
    }, { passive: true });
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && ev.target && ev.target.id === 'chatIn' && ui.replyTo) { ui.replyTo = null; renderReply(); } });
  })();
  document.addEventListener('submit', async ev => {
    const f = ev.target; ev.preventDefault();
    try {
      if (f.id === 'authForm') {
        const email = loginId(f.email.value), password = authPw(f.password.value), err = $('authErr'); err.textContent = '';
        if (!email) { err.textContent = 'Entrez votre numéro de téléphone (ex. 0812345678).'; return; }
        const btn = f.querySelector('button.primary'), label = btn.textContent, slow = setTimeout(() => { err.textContent = 'La connexion est lente, patientez un instant…'; }, 6000);
        if (btn.disabled) return;
        btn.disabled = true; btn.textContent = label.startsWith('Créer') ? 'Création…' : 'Connexion…';
        try {
          if (label.startsWith('Créer')) { const r = await B.signUp(email, password); if (r.needsConfirm) { err.textContent = 'Compte créé. Il doit être confirmé par l\'administrateur de l\'application avant la première connexion.'; ui.authMode = 'in'; } }
          else await B.signIn(email, password);
        } catch (e) { err.textContent = friendly(e) + (/Invalid login credentials/i.test(String(e && e.message)) ? " Pas encore de compte ? Appuyez sur « Créer un compte », en haut." : ''); } finally { clearTimeout(slow); if (btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
      } else if (f.id === 'createForm') {
        const v = fv(f), cfg = { name: v['c.name'].trim(), amount: Number(v['c.amount']), currency: (v['c.cur'] || 'FC').trim(), interval_days: Math.min(365, Math.max(1, Math.round(Number(v['c.days'])) || 30)), start_date: v['c.start'] || todayISO(), penalty: 0, reminder_days: 3, country_code: '243', join_open: true };
        const me = (v['c.me'] || '').trim();
        if (!cfg.name || !(cfg.amount > 0) || !me) { toast('Remplissez le nom du groupe, la cotisation et votre nom.'); return; }
        const [t] = await B.insert('tontines', cfg);
        if (v['c.part']) await B.insert('members', { tontine_id: t.id, user_id: S.user.id, name: me.slice(0, 40), position: 1, status: 'active' });
        clearDraft('c.'); await pickAfterJoin(t.id); toast('Tontine créée. Invitez maintenant les membres.');
      } else if (f.id === 'joinCodeForm') {
        const v = fv(f), code = (v['j.code'] || S.arg || '').trim(), name = (v['j.name'] || '').trim(); if (!code || !name) return;
        await B.rpc('join_tontine', { p_code: code, p_name: name, p_phone: (v['j.phone'] || '').trim() });
        await loadTontines(); const t = S.tontines.find(x => x.code === code.toLowerCase()) || S.tontines[S.tontines.length - 1];
        clearDraft('j.'); await pickAfterJoin(t.id); toast('Demande envoyée.');
      } else if (f.id === 'addForm') {
        const v = fv(f), name = (v['a.name'] || '').trim(), phone = (v['a.phone'] || '').trim(); if (!name) return;
        const [m] = await B.insert('members', { tontine_id: S.tid, name, position: S.members.reduce((x, k) => Math.max(x, k.position), 0) + 1, status: 'active' });
        if (phone) await B.upsert('contacts', { member_id: m.id, tontine_id: S.tid, phone: phone.slice(0, 30) }, 'member_id');
        clearDraft('a.'); await Promise.all([loadTable('members'), loadTable('contacts')]); render();
        const n = $('addForm') && $('addForm').querySelector('input'); if (n) n.focus();
      } else if (f.id === 'addTourForm') {
        const name = $('atName').value.trim(), phone = $('atPhone').value.trim(); if (!name || !isAdmin()) return;
        const n = S.members.length, btn = f.querySelector('button.primary'); if (btn.disabled) return; btn.disabled = true;
        try {
          const [m] = await B.insert('members', { tontine_id: S.tid, name, position: S.members.reduce((x, k) => Math.max(x, k.position), 0) + 1, status: 'active' });
          if (phone) await B.upsert('contacts', { member_id: m.id, tontine_id: S.tid, phone: phone.slice(0, 30) }, 'member_id');
          await Promise.all([loadTable('members'), loadTable('contacts')]);
          audit('Tour ' + (n + 1) + ' ajouté : ' + name);
          $('modal').close(); render(); toast('Tour ' + (n + 1) + ' ajouté pour ' + name + '.');
        } catch (e) { $('atErr').textContent = friendly(e); btn.disabled = false; }
      } else if (f.id === 'cfgForm') {
        const v = fv(f), g = k => v['s.' + k], c = S.cfg;
        const patch = { name: String(g('name')).trim(), amount: Number(g('amount')), currency: String(g('cur')).trim(), interval_days: Math.min(365, Math.max(1, Math.round(Number(g('days'))) || 30)), start_date: g('start'), penalty: Math.max(0, Number(g('pen')) || 0), reminder_days: Math.min(30, Math.max(0, Math.round(Number(g('rem'))) || 0)), country_code: String(g('cc')).replace(/\D/g, '') || '243', join_open: !!g('join'), auto_remind: !!g('auto') };
        if (!patch.name || !(patch.amount > 0) || !patch.start_date) return;
        await B.update('tontines', patch, { id: S.tid }); clearDraft('s.'); await loadTable('tontines'); render(); toast('Réglages enregistrés.');
      } else if (f.id === 'topicForm') {
        const title = $('topicIn').value.trim().slice(0, 50), n = chatName(); if (!title || !n) return;
        const ex = [...allTopics().values()].find(t => t.title.toLowerCase() === title.toLowerCase());
        if (ex) { ui.topic = ex.id; $('topicIn').value = ''; ui.newTopic = false; renderChatParts(); return; }
        const [t] = await B.insert('topics', { tontine_id: S.tid, title, author_name: n });
        await loadTable('topics'); ui.topic = t.id; $('topicIn').value = ''; ui.newTopic = false; renderChatParts(); $('chatIn').focus();
      } else if (f.id === 'chatForm') {
        const text = $('chatIn').value.trim(), n = chatName(), pend = ui.pending;
        if ((!text && !pend) || !n || ui.chatBusy) return;
        const cur = allTopics().get(ui.topic); if (cur && cur.closed) { toast('Ce sujet est clos.'); return; }
        ui.chatBusy = true; $('chatSend').disabled = true;
        try {
          let att = null;
          if (pend) {
            toast(pend.kind === 'video' ? 'Envoi de la vidéo… cela peut prendre un moment.' : 'Envoi du fichier…');
            const ext = (pend.name.split('.').pop() || 'bin').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'bin', path = S.tid + '/' + S.user.id + '/' + rid() + '.' + ext;
            await B.putFile(path, pend.blob, pend.type); att = { path, name: pend.name, type: pend.type, size: pend.size, kind: pend.kind };
          }
          try { const [row] = await B.insert('messages', { tontine_id: S.tid, topic_id: ui.topic === 'general' ? null : ui.topic, author_name: n, body: text, att, reply: ui.replyTo || null }); notify({ kind: 'message', message_id: row.id }); }
          catch (e) { if (att) await B.removeFiles([att.path]).catch(() => {}); throw e; }
          $('chatIn').value = ''; ui.pending = null; ui.replyTo = null; await loadTable('messages'); renderChatParts();
        } finally { ui.chatBusy = false; const s = $('chatSend'); if (s) s.disabled = false; const i = $('chatIn'); if (i) i.focus(); }
      }
    } catch (e) { toast(f.id === 'chatForm' && e && e.msg ? e.msg : friendly(e)); }
  });
  document.addEventListener('input', ev => {
    const i = ev.target; if (i && i.closest && i.closest('#modalBody')) { const er = $('quickErr') || $('payErr'); if (er) er.textContent = ''; }
    if (!i || !i.dataset || !i.dataset.d) return;
    ui.draft[i.dataset.d] = i.type === 'checkbox' ? i.checked : i.value;
    const m = /^([cs])\.(days|start)$/.exec(i.dataset.d), out = m && $('prev-' + m[1]);
    if (out) out.textContent = tourPreview(document.querySelector(`[data-d="${m[1]}.start"]`).value, document.querySelector(`[data-d="${m[1]}.days"]`).value, m[1] === 's' ? S.members.length : 0);
  });
  document.addEventListener('change', async ev => {
    const i = ev.target;
    if (i && i.closest && i.closest('#modalBody')) { const er = $('quickErr') || $('payErr'); if (er) er.textContent = ''; }   // a correction clears the previous error
    if (i && i.id === 'qpMember') { const o = i.selectedOptions[0]; if (o && $('qpAmount')) $('qpAmount').value = o.dataset.rest; return; }
    if (i && (i.id === 'fileIn' || i.id === 'voiceIn' || i.id === 'photoIn')) { const f = i.files[0]; i.value = ''; if (f) attach(f); return; }
    if (i && i.dataset && i.dataset.d && i.type === 'checkbox') ui.draft[i.dataset.d] = i.checked;
    const p = i && i.closest && i.closest('input[data-phone]'); if (!p) return;
    const phone = p.value.trim().slice(0, 30);
    try {
      if (phone) await B.upsert('contacts', { member_id: p.dataset.phone, tontine_id: S.tid, phone }, 'member_id'); else await B.remove('contacts', { member_id: p.dataset.phone });
      await loadTable('contacts'); toast('Numéro enregistré.');
    } catch (e) { toast(friendly(e)); }
  });
  $('themeBtn').addEventListener('click', () => { const t = THEMES[(THEMES.indexOf(getTheme()) + 1) % THEMES.length]; setTheme(t); toast('Thème ' + THEME_NAMES[t] + '.'); });
  applyTheme(); applyMotion(); applyEco();
  $('userChip').addEventListener('click', () => {
    const m = $('modal'), body = $('modalBody');
    body.innerHTML = `<h2>Mon compte</h2><p class="sub">${esc(shownId(S.user.email))}</p>
      ${S.tontines.length > 1 ? '<h3 style="margin-top:12px">Mes tontines</h3><ul class="list">' + S.tontines.map(t => `<li class="row"><div class="grow name">${esc(t.name)}</div>${t.id === S.tid ? '<span class="pill ok">Ouverte</span>' : `<button class="mini" data-m="open" data-id="${esc(t.id)}">Ouvrir</button>`}</li>`).join('') + '</ul>' : ''}
      ${ui.push.supported ? `<h3 style="margin-top:12px">Notifications</h3><p class="hint">${ui.push.subscribed ? 'Activées sur cet appareil : versements, remises de cagnotte et messages.' : ui.push.permission === 'denied' ? 'Bloquées par le navigateur. Autorisez-les dans les réglages du site.' : 'Désactivées sur cet appareil.'}</p>${ui.push.permission === 'denied' ? '' : ui.push.subscribed ? '<p><button class="mini" data-m="pushoff">Désactiver sur cet appareil</button></p>' : '<p><button class="mini primary" data-m="pushon">Activer les notifications</button></p>'}` : ''}
      <h3 style="margin-top:12px">Apparence</h3><div class="seg" role="group" aria-label="Thème">${THEMES.map(t => `<button type="button" data-m="theme:${t}" aria-pressed="${getTheme() === t}">${t === 'auto' ? 'Automatique' : t === 'light' ? '☀️ Clair' : t === 'dark' ? '🌙 Sombre' : '⚫ Noir'}</button>`).join('')}</div>
      <h3 style="margin-top:12px">Animations</h3><div class="seg" role="group" aria-label="Animations">${MOTIONS.map(m => `<button type="button" data-m="motion:${m}" aria-pressed="${getMotion() === m}">${m === 'auto' ? 'Automatique' : m === 'on' ? '✨ Toujours' : '⏸ Réduites'}</button>`).join('')}</div>
      <h3 style="margin-top:12px">Économie de données</h3><div class="seg" role="group" aria-label="Économie de données">${ECOS.map(m => `<button type="button" data-m="eco:${m}" aria-pressed="${getEco() === m}">${m === 'auto' ? 'Automatique' : m === 'on' ? '🌿 Activée' : 'Désactivée'}</button>`).join('')}</div>
      <p class="hint">${getEco() === 'on' ? 'Activée : fond animé, effet verre et ciel coupés, photos téléchargées seulement sur Wi-Fi (sinon, touchez « Afficher la photo »).' : getEco() === 'off' ? 'Désactivée : tous les effets et le téléchargement automatique des photos.' : (lowEnd() ? 'Votre appareil ou votre connexion est jugé économe : le mode est actif.' : 'Le mode s\'active tout seul sur un téléphone modeste ou une connexion lente.')}</p>
      <p class="hint" id="motionHint">${phoneSaysReduce() && getMotion() === 'auto' ? 'Votre téléphone demande de réduire les animations (réglage « Supprimer les animations » ou économiseur de batterie) : Elongo les coupe. Choisissez « Toujours » pour les voir quand même.' : 'Automatique suit le réglage de votre téléphone.'}</p>
      ${pwSection()}
      ${lockSection()}
      <div class="dlg-actions"><button data-m="new">Créer ou rejoindre une autre tontine</button><button class="danger" data-m="out">Se déconnecter</button><button data-m="close">Fermer</button></div>`;
    m.showModal();
  });
  $('modal').addEventListener('click', async ev => {
    const b = ev.target.closest('button[data-m]'); if (!b) { if (ev.target === $('modal') && !ui.forcePw) $('modal').close(); return; }
    if (b.dataset.m.startsWith('theme:')) { setTheme(b.dataset.m.slice(6)); document.querySelectorAll('#modalBody [data-m^="theme:"]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.m === 'theme:' + getTheme()))); return; }
    if (b.dataset.m.startsWith('eco:')) { setEco(b.dataset.m.slice(4)); document.querySelectorAll('#modalBody [data-m^="eco:"]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.m === 'eco:' + getEco()))); render(true); return; }
    if (b.dataset.m.startsWith('motion:')) { setMotion(b.dataset.m.slice(7)); document.querySelectorAll('#modalBody [data-m^="motion:"]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.m === 'motion:' + getMotion()))); render(true); return; }
    if (b.dataset.m.startsWith('nc')) { await ncAction(b.dataset.m); return; }
    if (b.dataset.m === 'pwform') { pwForm(false); return; }
    if (b.dataset.m === 'pwsave') { await pwAction(); return; }
    if (b.dataset.m === 'copypw') { try { await navigator.clipboard.writeText(b.dataset.pw); toast('Mot de passe copié.'); } catch (e) { toast(b.dataset.pw); } return; }
    if (b.dataset.m === 'pinform') { pinForm(); return; }
    if (b.dataset.m.startsWith('pinflow:')) { pinStep(b.dataset.m.slice(8)); return; }
    $('modal').close();
    if (b.dataset.m === 'out') { ui.forcePw = false; await disablePush(); await B.signOut(); }
    else if (b.dataset.m === 'pushon') { try { await enablePush(); } catch (e) { toast('Impossible d\'activer les notifications sur cet appareil.'); } }
    else if (b.dataset.m === 'pushoff') { await disablePush(); await refreshPush(); toast('Notifications désactivées sur cet appareil.'); }
    else if (b.dataset.m === 'new') go('#/accueil');
    else if (b.dataset.m === 'open') { S.tid = b.dataset.id; S.cfg = S.tontines.find(t => t.id === S.tid); ui.topic = 'general'; ui.rendered = ''; ui.draft = {}; await openTontine(); go('#/tour'); }
  });
  $('modal').addEventListener('change', ev => {
    const nc = ui.nc, id = ev.target.id; if (!nc || !$('modal').open) return;
    if (id === 'ncStart') { nc.start = ev.target.value || nc.start; ncRender(); }
    else if (id === 'ncFirst') { nc.pinFirst = ev.target.value; ncApply(); ncRender(); }
    else if (id === 'ncLast') { nc.pinLast = ev.target.value; ncApply(); ncRender(); }
  });
  $('modal').addEventListener('cancel', ev => { if (ui.forcePw) ev.preventDefault(); });   // the forced password change cannot be dismissed with Esc
  window.addEventListener('hashchange', () => route());
  window.addEventListener('offline', () => { $('liveDot').classList.add('off'); chrome(); toast('Hors connexion : les données ne se mettent plus à jour.'); });
  window.addEventListener('online', () => { $('liveDot').classList.remove('off'); chrome(); syncQueue().then(() => { if (S.tid) queue('*'); }); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { syncQueue(); if (S.tid && S.loaded) queue('*'); } });
  setInterval(() => { if (!document.hidden && S.tid && S.loaded && navigator.onLine !== false) { syncQueue(); queue('*'); } }, 60000);

  // ---------- Password ----------
  // Accounts have no e-mail, so a forgotten password is reset by an organizer (Edge Function « account »): he reads a temporary
  // password to the member, who must choose a new one at the next sign-in (B.user.must, set by the reset).
  function forgotDialog() {
    $('modalBody').innerHTML = `<h2>Mot de passe oublié ?</h2>
      <p class="hint">Elongo n'a pas votre adresse e-mail : aucun lien ne peut vous être envoyé.</p>
      <ol class="small"><li>Demandez à l'organisateur de votre tontine de vous réinitialiser : dans <b>Organisateur</b>, il appuie sur <b>🔑 Mot de passe</b> en face de votre nom.</li>
      <li>Il vous donne un mot de passe provisoire (par WhatsApp ou de vive voix).</li>
      <li>Connectez-vous avec votre numéro et ce mot de passe : l'appli vous demandera d'en choisir un nouveau.</li></ol>
      <p class="hint">Vous êtes vous-même organisateur ? Un autre organisateur de la tontine vous réinitialise de la même façon. S'il n'y en a pas d'autre, contactez l'administrateur de l'application.</p>
      <div class="dlg-actions"><button data-m="close">Fermer</button></div>`;
    if (!$('modal').open) $('modal').showModal();
  }
  function resetPwDialog(m, pw) {
    const c = S.cfg, link = location.href.split('#')[0], text = `Bonjour ${m.name}, voici votre mot de passe provisoire pour Elongo : ${pw}\nConnectez-vous avec votre numéro de téléphone, puis choisissez un nouveau mot de passe.\n${link}`;
    ui.dlgFn = null;
    $('modalBody').innerHTML = `<h2>Mot de passe de ${esc(m.name)}</h2><p class="sub">Mot de passe provisoire</p>
      <p class="tempcode num" style="font-size:2rem;letter-spacing:.12em;text-align:center;margin:12px 0">${esc(pw)}</p>
      <p class="hint">Donnez-le à ${esc(m.name)}. Il ne sera plus affiché. À sa prochaine connexion, ${esc(m.name)} devra choisir un nouveau mot de passe ; l'ancien ne marche plus.</p>
      <div class="dlg-actions"><a class="lnk" target="_blank" rel="noopener noreferrer" href="${esc(waLink(waPhone(c, S.contacts.get(m.id)), text))}">Envoyer par WhatsApp</a><button data-m="copypw" data-pw="${esc(pw)}">Copier</button><button class="primary" data-m="close">Terminé</button></div>`;
    if (!$('modal').open) $('modal').showModal();
  }
  const pwSection = () => `<h3 style="margin-top:12px">Mot de passe</h3><p><button class="mini" data-m="pwform">Changer mon mot de passe</button></p>`;
  function pwForm(forced) {
    const f = (id, label) => `<label class="f">${label}<input id="${id}" type="password" autocomplete="new-password" minlength="4"></label>`;
    ui.dlgFn = null;
    $('modalBody').innerHTML = `<h2>${forced ? 'Choisissez votre mot de passe' : 'Changer mon mot de passe'}</h2>
      <p class="sub">${forced ? 'Votre mot de passe a été réinitialisé par un organisateur. Choisissez-en un nouveau, que vous retiendrez.' : '4 caractères minimum.'}</p>
      ${f('pwNew', 'Nouveau mot de passe')}${f('pwNew2', 'Confirmer le mot de passe')}
      <p class="lock-err" id="pwErr" role="alert"></p>
      <div class="dlg-actions"><button class="primary" data-m="pwsave">Enregistrer</button>${forced ? '<button class="danger" data-m="out">Se déconnecter</button>' : '<button data-m="close">Annuler</button>'}</div>`;
    if (!$('modal').open) $('modal').showModal();
  }
  async function pwAction() {
    const err = t => { $('pwErr').textContent = t; }, a = $('pwNew').value;
    if (a.length < 4) return err('Le mot de passe doit avoir au moins 4 caractères.');
    if (a !== $('pwNew2').value) return err('Les deux mots de passe ne sont pas identiques.');
    try { await B.updatePassword(authPw(a)); } catch (e) { return err(friendly(e)); }
    ui.forcePw = false; $('modal').close(); toast('Mot de passe enregistré.');
  }

  // ---------- Unlock code ----------
  // Optional screen lock: each member can set a 4-digit code on this device, typed on a round keypad (same family as CISPOLstore Manager:
  // dots that fill, shake on error). Only a salted hash is kept, in localStorage. A code of another length (older versions allowed 4 to 6) is retired.
  const PIN_LEN = 4;
  const lockKey = uid => 'elongo.lock.' + uid;
  const getLock = () => {
    if (!S.user) return null;
    try {
      const v = JSON.parse(store.get(lockKey(S.user.id)));
      if (v && v.hash && v.len !== PIN_LEN) { clearLock(); setTimeout(() => toast('Votre ancien code a été supprimé : le code fait maintenant 4 chiffres. Définissez-en un dans Mon compte.'), 900); return null; }
      return v && v.hash ? v : null;
    } catch (e) { return null; }
  };
  async function hashPin(pin, salt) {
    const txt = salt + ':' + pin;
    try { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)); return [...new Uint8Array(d)].map(b => pad(b.toString(16))).join(''); }
    catch (e) { let h = 2166136261; for (const c of txt) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return 'f' + (h >>> 0).toString(16); }   // insecure context fallback
  }
  const newSalt = () => { try { return [...crypto.getRandomValues(new Uint8Array(8))].map(b => pad(b.toString(16))).join(''); } catch (e) { return String(Math.random()).slice(2); } };
  async function setLock(pin) { const salt = newSalt(); store.set(lockKey(S.user.id), JSON.stringify({ salt, hash: await hashPin(pin, salt), len: PIN_LEN })); }
  const clearLock = () => { try { localStorage.removeItem(lockKey(S.user.id)); } catch (e) {} };
  const lockState = { fails: 0, until: 0, hiddenAt: 0 };
  // The keypad: dots that fill, round keys, a hidden input so that a physical keyboard (and the tests) keep working. `onFull(code)` runs at the 4th digit.
  const padHtml = () => `<div class="pdots" id="pdots" aria-hidden="true">${'<i></i>'.repeat(PIN_LEN)}</div>
    <input id="pinTxt" class="ptxt" type="password" inputmode="none" autocomplete="off" maxlength="${PIN_LEN}" tabindex="-1" aria-label="Code à ${PIN_LEN} chiffres">
    <div class="keypad" role="group" aria-label="Clavier numérique">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-pk="${n}" aria-label="${n}">${n}</button>`).join('')}<span aria-hidden="true"></span><button type="button" data-pk="0" aria-label="0">0</button><button type="button" data-pk="x" aria-label="Effacer">⌫</button></div>`;
  let padLive = null;
  function bindPad(root, onFull) {
    const inp = root.querySelector('#pinTxt'), dots = root.querySelector('#pdots');
    const paint = () => dots.querySelectorAll('i').forEach((d, k) => d.classList.toggle('f', k < inp.value.length));
    const full = () => { if (inp.value.length === PIN_LEN) onFull(inp.value); };
    const push = k => { if (k === 'x') inp.value = inp.value.slice(0, -1); else if (inp.value.length < PIN_LEN) inp.value += k; paint(); full(); };
    root.onclick = ev => { const b = ev.target.closest('[data-pk]'); if (b) { buzz(8); push(b.dataset.pk); } };
    inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, PIN_LEN); paint(); full(); });
    const ctl = { root, push, clear() { inp.value = ''; paint(); }, shake() { dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake'); buzz(60); } };
    padLive = ctl; return ctl;
  }
  document.addEventListener('keydown', ev => {   // digits and Backspace from a physical keyboard drive the visible keypad
    if (!padLive || !padLive.root.isConnected || padLive.root.closest('[hidden]') || (padLive.root.id === 'modalBody' && !$('modal').open)) return;
    if (document.activeElement === padLive.root.querySelector('#pinTxt')) return;   // the hidden input already types by itself
    if (/^\d$/.test(ev.key)) padLive.push(ev.key); else if (ev.key === 'Backspace') padLive.push('x');
  });
  function showLock() {
    const l = getLock(); if (!l) return;
    let el = $('lockScreen');
    if (!el) { el = document.createElement('div'); el.id = 'lockScreen'; el.className = 'lockscreen'; document.body.appendChild(el); }
    el.innerHTML = `<div class="lockbox"><img src="icons/icon-192.png" alt="" width="64" height="64"><h1>Elongo</h1><p class="sub">Entrez votre code</p>${padHtml()}
      <p class="lock-err" id="lockErr" role="alert"></p><button type="button" class="lk" id="lockForgot">Code oublié ?</button></div>`;
    el.hidden = false; document.body.classList.add('locked');
    const err = t => { $('lockErr').textContent = t; };
    const pd = bindPad(el, async v => {
      const wait = Math.ceil((lockState.until - Date.now()) / 1000);
      if (wait > 0) { pd.clear(); return err(`Trop d'essais. Réessayez dans ${wait} s.`); }
      const cur = getLock(); if (!cur) return hideLock();
      if (await hashPin(v, cur.salt) === cur.hash) { lockState.fails = 0; hideLock(); return; }
      pd.clear(); pd.shake();
      if (++lockState.fails >= 5) { lockState.fails = 0; lockState.until = Date.now() + 30000; err('Code incorrect 5 fois. Patientez 30 secondes.'); } else err('Code incorrect.');
    });
    $('lockForgot').onclick = async () => {
      if (!confirm('Pour retrouver l\'accès, vous allez être déconnecté puis vous reconnecter avec votre numéro de téléphone et votre mot de passe. Continuer ?')) return;
      clearLock(); hideLock(); await disablePush(); await B.signOut();
    };
  }
  function hideLock() { const el = $('lockScreen'); if (el) { el.hidden = true; el.innerHTML = ''; } document.body.classList.remove('locked'); if (padLive && padLive.root === el) padLive = null; }
  const isLocked = () => document.body.classList.contains('locked');
  function lockSection() {
    const has = !!getLock();
    return `<h3 style="margin-top:12px">Code de déverrouillage</h3>
      <p class="hint">${has ? 'Activé sur cet appareil : le code à 4 chiffres est demandé à l\'ouverture et après une absence.' : 'Protégez l\'appli sur cet appareil avec un code de 4 chiffres que vous choisissez.'}</p>
      <p><button class="mini ${has ? '' : 'primary'}" data-m="pinform">${has ? 'Changer ou supprimer le code' : 'Définir un code'}</button></p>`;
  }
  // Code dialog, one step at a time on the keypad: [current code] → new code → confirmation. `mode` is set / change / del.
  function pinForm() {
    if (!getLock()) { pinStep('set'); return; }
    $('modalBody').innerHTML = `<h2>Code de déverrouillage</h2><p class="sub">Un code à 4 chiffres protège l'appli sur cet appareil.</p>
      <div class="dlg-actions"><button class="primary" data-m="pinflow:change">Changer le code</button><button class="danger" data-m="pinflow:del">Supprimer le code</button><button data-m="close">Fermer</button></div>`;
  }
  function pinStep(mode, step, first, msg) {
    step = step || (getLock() ? 'old' : 'new');
    const title = { old: 'Code actuel', new: mode === 'change' ? 'Nouveau code' : 'Choisissez un code', confirm: 'Confirmez le code' }[step];
    $('modalBody').innerHTML = `<div class="pindlg"><h2>Code de déverrouillage</h2><p class="sub">${title}</p>${padHtml()}<p class="lock-err" id="pinErr" role="alert">${esc(msg || '')}</p>
      <div class="dlg-actions"><button data-m="close">Annuler</button></div></div>`;
    const err = t => { $('pinErr').textContent = t; };
    const pd = bindPad($('modalBody'), async v => {
      if (step === 'old') {
        const cur = getLock();
        if (!cur || await hashPin(v, cur.salt) !== cur.hash) { pd.clear(); pd.shake(); return err('Le code actuel est incorrect.'); }
        if (mode === 'del') { clearLock(); $('modal').close(); toast('Code supprimé.'); return; }
        return pinStep(mode, 'new');
      }
      if (step === 'new') return pinStep(mode, 'confirm', v);
      if (v !== first) { pd.shake(); return pinStep(mode, 'new', null, 'Les deux codes ne sont pas identiques. Recommencez.'); }
      await setLock(v); $('modal').close(); toast('Code enregistré.');
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) lockState.hiddenAt = Date.now();
    else if (lockState.hiddenAt && Date.now() - lockState.hiddenAt > 60000 && getLock() && !isLocked()) { if ($('modal').open) $('modal').close(); showLock(); }
  });

  // ---------- Boot ----------
  (async () => {
    try { await B.init(); } catch (e) { toast(friendly(e)); }
    S.user = B.user;
    if (S.user && getLock()) showLock();
    B.onAuthChange(u => { if (!u || (isLocked() && (!S.user || u.id !== S.user.id))) hideLock(); S.user = u; ui.draft = {}; ui.authMode = null; bootstrap(); });
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
    await bootstrap();
    syncQueue();   // versements kept on this phone from an earlier session
    window.__lisanga = { S, ui };   // handy for debugging in the console
  })();
})();
