'use strict';
/*
 * Welkom Terug – demo van een persoonlijk menu zonder app.
 * Alles draait in de browser van de tablet. Pincodes worden nooit opgeslagen,
 * alleen een gezouten PBKDF2-hash. Zie SECURITY.md voor de keuzes.
 */

// Clickjacking-bescherming
if (window.top !== window.self) { document.documentElement.hidden = true; try { window.top.location = window.self.location; } catch (e) {} }

(() => {
  const KEY = 'welkomterug-v1';
  const PBKDF2_ROUNDS = 150000;
  const MAX_TRIES = 5;          // foute pogingen voordat een profiel tijdelijk op slot gaat
  const LOCK_MINUTES = 15;
  const IDLE_SECONDS = 90;      // gastscherm gaat na zoveel seconden stilte terug naar het begin
  const STAFF_IDLE_SECONDS = 300;
  const WARN_SECONDS = 15;      // zo lang van tevoren staat er "Ben je er nog?"

  const DEMO_MENU = [
    ['Koffie', 'Warme dranken', 2.9], ['Cappuccino', 'Warme dranken', 3.4], ['Thee', 'Warme dranken', 2.7],
    ['Verse jus d\'orange', 'Koude dranken', 4.2], ['Spa rood', 'Koude dranken', 2.9],
    ['Tosti ham-kaas', 'Lunch', 5.5], ['Uitsmijter', 'Lunch', 9.5], ['Broodje kroket', 'Lunch', 6.5], ['Soep van de dag', 'Lunch', 6.9],
    ['Stamppot van de week', 'Warm', 14.5], ['Appeltaart met slagroom', 'Zoet', 4.9]
  ];

  // ---------- Opslag ----------
  let db;
  let broken = false; // opslag niet te lezen: niets overschrijven tot het personeel kiest
  const blank = () => ({ settings: null, menu: [], guests: [], queue: [], signups: [] });
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const isStr = x => typeof x === 'string' && x !== '';
  const isDate = x => isStr(x) && !Number.isNaN(new Date(x).getTime());
  const isHash = x => isObj(x) && [x.hash, x.salt].every(v => isStr(v) && /^[A-Za-z0-9+/]+=*$/.test(v));
  const isDays = n => Number.isInteger(n) && n >= 1 && n <= 730;
  const okItems = x => Array.isArray(x) && x.every(i => isObj(i) && isStr(i.name) && i.qty > 0);
  const okRow = {
    menu: m => isObj(m) && isStr(m.id) && isStr(m.name) && isStr(m.cat) && Number.isFinite(m.price),
    guests: g => isObj(g) && isStr(g.id) && isStr(g.name) && isStr(g.key) && isHash(g.pin)
      && [g.createdAt, g.consentAt, g.lastVisit].every(isDate) && Array.isArray(g.orders) && g.orders.every(o => isObj(o) && okItems(o.items)),
    queue: o => isObj(o) && isStr(o.id) && isStr(o.guest) && isStr(o.status) && isDate(o.at) && okItems(o.items),
    signups: x => isObj(x) && isStr(x.key) && Number.isFinite(x.at)
  };
  function load() {
    db = blank(); broken = false;
    let d;
    try { const raw = localStorage.getItem(KEY); if (raw === null) return; d = JSON.parse(raw); } catch (e) { broken = true; return; }
    if (!isObj(d)) { broken = true; return; }
    const lists = Object.keys(okRow);
    if (!isObj(d.settings)) { broken = lists.some(k => Array.isArray(d[k]) && d[k].length) || d.settings !== null; return; }
    if (!isStr(d.settings.name) || !isHash(d.settings.staff)) { broken = true; return; }
    if (!isDays(d.settings.retentionDays)) d.settings.retentionDays = 180;
    // Losse beschadigde regels overslaan, zodat de rest blijft werken. Het personeel ziet hoeveel.
    let skipped = 0;
    lists.forEach(k => {
      const all = Array.isArray(d[k]) ? d[k] : [];
      d[k] = all.filter(okRow[k]); skipped += all.length - d[k].length;
    });
    d.guests.forEach(g => { g.key = nameKey(g.name) || g.key; }); // profielen van voor een wijziging in nameKey
    if (skipped) d.skipped = (d.skipped || 0) + skipped;
    db = d;
  }
  // Geeft terug of het gelukt is. Zonder quiet krijgt de gebruiker hier zelf een melding.
  function save(quiet) {
    if (broken) return false;
    const write = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch (e) { return false; } };
    if (write()) return true;
    // Vol: afgehandelde bestellingen zijn niet meer nodig, dus die maken eerst plaats
    db.queue = db.queue.filter(o => o.status !== 'afgehaald');
    if (write()) return true;
    if (!quiet) alert('Opslaan lukt niet op dit apparaat. Deze wijziging is weg zodra de app opnieuw start.');
    return false;
  }

  // ---------- Hulpjes ----------
  const $ = id => document.getElementById(id);
  const val = id => $(id).value.trim();
  const uid = () => { const a = new Uint32Array(2); crypto.getRandomValues(a); return a[0].toString(36) + a[1].toString(36); };
  const euro = n => '€ ' + Number(n).toFixed(2).replace('.', ',');
  const clean = (s, max) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
  // Ook een dubbele spatie of een ander soort aanhalingsteken (het toetsenbord kiest zelf) mag geen verschil maken
  const nameKey = s => clean(s, 40).toLocaleLowerCase('nl-NL').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019\u00b4`]/g, "'").replace(/\s+/g, ' ').trim();
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) Object.entries(props).forEach(([k, v]) => {
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el) el[k] = v; else el.setAttribute(k, v);
    });
    kids.flat().forEach(c => el.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return el;
  }
  // Alleen de tijd is misleidend bij een bestelling die van gisteren is blijven staan
  const fmtOrderTime = iso => {
    const d = new Date(iso), time = d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })} ${time}`;
  };
  const itemList = o => o.items.map(i => `${i.qty}× ${i.name}`).join(', ');
  const fmtDate = iso => new Date(iso).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

  // ---------- Pincodes: PBKDF2 met eigen salt per profiel ----------
  const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function hashPin(pin, saltB64) {
    const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ROUNDS }, key, 256);
    return { hash: b64(bits), salt: b64(salt) };
  }
  function sameHash(a, b) { // vergelijking in constante tijd
    if (a.length !== b.length) return false;
    let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return r === 0;
  }
  async function checkPin(pin, rec) { const { hash } = await hashPin(pin, rec.salt); return sameHash(hash, rec.hash); }
  const isPin = (p, n) => new RegExp(`^\\d{${n}}$`).test(p);
  const weakPin = p => /^(\d)\1+$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);

  // ---------- Schermen ----------
  let guest = null;   // ingelogde gast (of {anon:true})
  let cart = [];
  let staffOpen = false;
  let agreedDays = 180; // bewaartermijn die de nieuwe gast in beeld heeft
  const onView = v => $('v-' + v).classList.contains('active');
  function go(view) {
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'v-' + view));
    document.querySelectorAll('.error, .ok').forEach(e => { e.textContent = ''; });
    const renders = { welcome: renderWelcome, back: renderBack, menu: renderMenu, mydata: renderMyData, staff: renderStaff, register: renderRegister };
    if (renders[view]) renders[view]();
    window.scrollTo(0, 0);
    resetIdle();
  }
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));

  function logout() {
    guest = null; cart = []; staffOpen = false;
    document.querySelectorAll('input').forEach(i => { if (i.type === 'checkbox') i.checked = false; else i.value = ''; });
    go('welcome');
  }

  // Automatisch terug naar het begin, zodat de volgende gast niets van de vorige ziet
  let idleTimer, warnTimer, idleAt = Infinity;
  // Op het beginscherm hoeft alleen iets weg als er iets staat, zoals de naam van iemand die wegliep
  const welcomeUsed = () => ['w-name', 'w-pin'].some(i => $(i).value !== '') || $('w-err').textContent !== '';
  function resetIdle() {
    clearTimeout(idleTimer); clearTimeout(warnTimer); idleAt = Infinity;
    $('idle-warn').hidden = true;
    const active = document.querySelector('.view.active');
    if (!active || ['v-setup', 'v-broken'].includes(active.id)) return;
    if (active.id === 'v-welcome' && !welcomeUsed()) return;
    const secs = staffOpen ? STAFF_IDLE_SECONDS : (active.id === 'v-done' ? 8 : IDLE_SECONDS);
    idleAt = Date.now() + secs * 1000;
    idleTimer = setTimeout(logout, secs * 1000);
    if (!['v-welcome', 'v-done'].includes(active.id)) warnTimer = setTimeout(() => { $('idle-warn').hidden = false; }, (secs - WARN_SECONDS) * 1000);
  }
  // In slaapstand of achter een open vraagvenster staat de timer stil. Daarom ook naar de klok kijken.
  function tooLate() {
    if (Date.now() < idleAt) return false;
    logout(); return true;
  }
  ['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, e => {
    if (tooLate()) { e.preventDefault(); e.stopPropagation(); return; } // deze tik hoorde bij het scherm van de vorige
    // De waarschuwing pas bij de klik weghalen, anders komt de tik op de knop eronder terecht
    if (e.target !== $('idle-warn')) resetIdle();
  }, { capture: true }));
  $('idle-warn').addEventListener('click', resetIdle);
  document.addEventListener('input', resetIdle); // de eerste letter staat er pas na keydown
  document.addEventListener('visibilitychange', tooLate);
  ['pageshow', 'focus'].forEach(ev => window.addEventListener(ev, tooLate));
  // Een antwoord dat pas komt als het scherm al dicht had moeten zijn, telt niet
  const sure = question => { const yes = confirm(question); return !tooLate() && yes; };

  // Enter op het schermtoetsenbord: naar het volgende veld, of versturen vanaf het laatste
  const onEnter = (id, act) => $(id).addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); act(); } });
  function enterFlow(fields, button) {
    fields.forEach((id, i) => onEnter(id, () => { if (i < fields.length - 1 && !$(fields[i + 1]).value) $(fields[i + 1]).focus(); else $(button).click(); }));
  }
  enterFlow(['set-name', 'set-pin', 'set-pin2'], 'set-go');
  enterFlow(['w-name', 'w-pin'], 'w-login');
  enterFlow(['r-name', 'r-pin', 'r-pin2'], 'r-go');
  enterFlow(['r-wish'], 'r-go');
  enterFlow(['s-pin'], 's-go');
  enterFlow(['mm-name', 'mm-cat', 'mm-price'], 'mm-add');
  enterFlow(['cfg-name', 'cfg-ret'], 'cfg-save');

  // ---------- Eerste keer instellen ----------
  $('set-go').addEventListener('click', async () => {
    const name = clean(val('set-name'), 60), p1 = val('set-pin'), p2 = val('set-pin2');
    if (!name) return ($('set-err').textContent = 'Vul de naam van je zaak in.');
    if (!isPin(p1, 6)) return ($('set-err').textContent = 'De pincode moet uit 6 cijfers bestaan.');
    if (weakPin(p1)) return ($('set-err').textContent = 'Kies een minder voorspelbare pincode.');
    if (p1 !== p2) return ($('set-err').textContent = 'De pincodes zijn niet gelijk.');
    $('set-go').disabled = true;
    let pin;
    try { pin = await hashPin(p1); } finally { $('set-go').disabled = false; }
    db.settings = { name, staff: pin, retentionDays: 180, tries: 0, lockedUntil: 0 };
    db.menu = DEMO_MENU.map(([n, c, p]) => ({ id: uid(), name: n, cat: c, price: p, available: true }));
    if (!save(true)) { db = blank(); return ($('set-err').textContent = 'Opslaan lukt niet op dit apparaat. Controleer of de browser opslag toestaat en of er ruimte vrij is.'); }
    logout();
  });

  // ---------- Opslag beschadigd ----------
  $('x-retry').addEventListener('click', start);
  $('x-wipe').addEventListener('click', wipe);

  // ---------- Welkom en inloggen ----------
  function renderWelcome() {
    // privacy: op het beginscherm staat nooit nog iets van de vorige gast
    guest = null; cart = []; staffOpen = false;
    if (purge()) save(true); // een tablet staat weken aan, dus niet alleen bij het opstarten
    document.querySelectorAll('input').forEach(i => { if (i.type === 'checkbox') i.checked = false; else i.value = ''; });
    $('w-place').textContent = db.settings ? db.settings.name : '';
  }

  $('w-login').addEventListener('click', async () => {
    const key = nameKey(val('w-name')), pin = val('w-pin');
    if (!key || !isPin(pin, 4)) return ($('w-err').textContent = 'Vul je voornaam en je pincode van 4 cijfers in.');
    $('w-login').disabled = true;
    try {
      const now = Date.now();
      const candidates = db.guests.filter(g => g.key === key && !(g.lockedUntil > now));
      let match = null;
      for (const g of candidates) if (await checkPin(pin, g.pin)) { match = g; break; }
      if (!onView('welcome')) return; // intussen op iets anders getikt
      match = match && db.guests.find(g => g.id === match.id); // een ander tabblad kan de gegevens ververst hebben
      if (match) {
        match.tries = 0; match.lastVisit = new Date().toISOString(); save(true);
        guest = match; go('back'); return;
      }
      // Pas tellen als niemand past: anders zet de ene Jan de andere Jan op slot
      const ids = candidates.map(g => g.id);
      db.guests.filter(g => ids.includes(g.id)).forEach(g => {
        g.tries = (g.tries || 0) + 1;
        if (g.tries >= MAX_TRIES) { g.lockedUntil = now + LOCK_MINUTES * 60000; g.tries = 0; }
      });
      if (candidates.length) save(true);
      else await hashPin(pin); // even lang rekenen als bij een bekende naam
      // Altijd dezelfde melding: geen hint of de naam bestaat of op slot zit
      $('w-err').textContent = `We herkennen deze combinatie niet. Controleer je voornaam en pincode. Na ${MAX_TRIES} foute pogingen moet je ${LOCK_MINUTES} minuten wachten, of vraag het personeel.`;
    } finally { $('w-login').disabled = false; $('w-pin').value = ''; }
  });
  $('w-new').addEventListener('click', () => go('register'));
  $('w-anon').addEventListener('click', () => { guest = { anon: true }; cart = []; go('menu'); });
  $('w-staff').addEventListener('click', () => go('staff-login'));

  // ---------- Registreren ----------
  function renderRegister() {
    agreedDays = db.settings ? db.settings.retentionDays : 180;
    $('r-consent-txt').textContent = `Ik geef ${db.settings ? db.settings.name : 'deze zaak'} toestemming om mijn voornaam, vaste wensen en bestellingen te bewaren. Ben ik ${agreedDays} dagen niet geweest, dan wordt mijn profiel automatisch verwijderd. Ik kan het altijd zelf inzien en verwijderen.`;
  }
  $('r-go').addEventListener('click', async () => {
    const name = clean(val('r-name'), 40), p1 = val('r-pin'), p2 = val('r-pin2');
    if (!nameKey(name)) return ($('r-err').textContent = 'Vul je voornaam in.');
    if (!isPin(p1, 4)) return ($('r-err').textContent = 'Je pincode moet uit 4 cijfers bestaan.');
    if (weakPin(p1)) return ($('r-err').textContent = 'Kies een minder voorspelbare pincode, dus niet 1111 of 1234.');
    if (p1 !== p2) return ($('r-err').textContent = 'De pincodes zijn niet gelijk.');
    if (!$('r-consent').checked) return ($('r-err').textContent = 'Zonder toestemming kunnen we geen profiel bewaren. Je kunt ook zonder profiel bestellen.');
    const key = nameKey(name);
    $('r-go').disabled = true;
    try {
      // Via dit scherm kun je anders eindeloos pincodes van een ander raden ("Kies een andere pincode" = raak).
      // Daarom per naam hetzelfde maximum als bij inloggen, of de naam nu bestaat of niet.
      purge();
      if (db.signups.filter(s => s.key === key).length >= MAX_TRIES) {
        save(true);
        return ($('r-err').textContent = `Er zijn net te veel profielen met deze naam geprobeerd. Wacht ${LOCK_MINUTES} minuten, of bestel zonder profiel.`);
      }
      db.signups.push({ key, at: Date.now() }); save(true);
      // dezelfde naam + pincode zou inloggen onduidelijk maken
      for (const g of db.guests.filter(g => g.key === key)) {
        if (await checkPin(p1, g.pin)) return ($('r-err').textContent = 'Kies een andere pincode.');
      }
      const pin = await hashPin(p1);
      if (!onView('register')) return; // intussen op Terug getikt: dan geen profiel
      const now = new Date().toISOString();
      guest = { id: uid(), name, key, pin, wishes: clean(val('r-wish'), 120), createdAt: now, lastVisit: now, consentAt: now, consentDays: agreedDays, orders: [], tries: 0, lockedUntil: 0 };
      db.guests.push(guest);
      if (!save(true)) {
        db.guests = db.guests.filter(g => g !== guest); guest = null;
        return ($('r-err').textContent = 'Een profiel maken lukt nu niet, want opslaan op deze tablet gaat niet. Vraag het personeel, of bestel zonder profiel.');
      }
    } finally { $('r-go').disabled = false; }
    cart = []; go('menu');
  });

  // ---------- Terugkerende gast ----------
  function favourites(g) {
    const count = {};
    g.orders.forEach(o => o.items.forEach(i => { count[i.id] = (count[i.id] || 0) + i.qty; }));
    return Object.entries(count).sort((a, b) => b[1] - a[1]).map(([id]) => db.menu.find(m => m.id === id)).filter(m => m && m.available).slice(0, 4);
  }
  function renderBack() {
    if (!guest || guest.anon) return go('welcome');
    $('b-hello').textContent = `${guest.orders.length ? 'Welkom terug' : 'Hallo'}, ${guest.name}!`;
    const last = guest.orders[guest.orders.length - 1];
    $('b-last-card').hidden = !last;
    $('b-last').replaceChildren();
    if (last) {
      last.items.forEach(i => {
        const m = db.menu.find(x => x.id === i.id);
        const label = `${i.qty}× ${m ? m.name : i.name}` + (!m || !m.available ? ' (nu niet beschikbaar)' : '');
        $('b-last').append(h('li', null, h('span', null, label)));
      });
    }
    const favs = favourites(guest);
    $('b-fav-card').hidden = !favs.length;
    $('b-fav').replaceChildren(...favs.map(m => h('button', { class: 'chip', onclick: () => { newCart(); addToCart(m.id); go('menu'); } }, '+ ' + m.name)));
    $('b-wish').textContent = guest.wishes ? `Je vaste wensen: ${guest.wishes}` : '';
  }
  // Nieuwe bestelling: ook de opmerking van een afgebroken bestelling moet weg
  function newCart() { cart = []; $('m-note').value = ''; }
  $('b-repeat').addEventListener('click', () => {
    const last = guest && guest.orders[guest.orders.length - 1];
    const missing = [];
    newCart();
    if (last) last.items.forEach(i => {
      const m = db.menu.find(x => x.id === i.id);
      if (m && m.available) cart.push({ id: m.id, qty: i.qty }); else missing.push(m ? m.name : i.name);
    });
    go('menu');
    if (missing.length) $('m-err').textContent = `Nu niet beschikbaar: ${missing.join(', ')}.`;
    if (last && last.note) $('m-note').value = last.note;
  });
  $('b-menu').addEventListener('click', () => { newCart(); go('menu'); });
  $('b-data').addEventListener('click', () => go('mydata'));
  $('b-out').addEventListener('click', logout);

  // ---------- Menu en winkelwagen ----------
  function addToCart(id) { const c = cart.find(x => x.id === id); if (c) c.qty = Math.min(c.qty + 1, 20); else cart.push({ id, qty: 1 }); }
  function renderMenu() {
    const cats = [...new Set(db.menu.filter(m => m.available).map(m => m.cat))];
    $('m-list').replaceChildren(...cats.map(cat => h('div', { class: 'cat' },
      h('h2', null, cat),
      db.menu.filter(m => m.available && m.cat === cat).map(m => h('div', { class: 'item' },
        h('span', null, m.name),
        h('span', null, h('span', { class: 'price' }, euro(m.price)), h('button', { class: 'add', 'aria-label': m.name + ' toevoegen', onclick: () => { addToCart(m.id); renderCart(); } }, '+')))))));
    if (!cats.length) $('m-list').append(h('p', { class: 'empty' }, 'Er staan nog geen gerechten op het menu.'));
    renderCart();
  }
  function renderCart() {
    cart = cart.filter(c => db.menu.some(m => m.id === c.id && m.available) && c.qty > 0);
    let total = 0;
    $('m-cart').replaceChildren(...cart.map(c => {
      const m = db.menu.find(x => x.id === c.id); total += m.price * c.qty;
      return h('li', null, h('span', null, m.name), h('span', { class: 'qty' },
        h('button', { 'aria-label': m.name + ' minder', onclick: () => { c.qty--; renderCart(); } }, '−'), String(c.qty),
        h('button', { 'aria-label': m.name + ' meer', onclick: () => { c.qty = Math.min(c.qty + 1, 20); renderCart(); } }, '+')));
    }));
    if (!cart.length) $('m-cart').append(h('li', { class: 'empty' }, 'Nog niets gekozen'));
    $('m-total').textContent = euro(total);
  }
  $('m-cancel').addEventListener('click', () => { cart = []; guest && !guest.anon ? go('back') : logout(); });
  $('m-order').addEventListener('click', () => {
    if (!cart.length) return ($('m-err').textContent = 'Kies eerst iets van het menu.');
    const items = cart.map(c => { const m = db.menu.find(x => x.id === c.id); return { id: m.id, name: m.name, qty: c.qty, price: m.price }; });
    const note = clean(val('m-note'), 140);
    const at = new Date().toISOString();
    const known = guest && !guest.anon;
    const order = { id: uid(), guest: known ? guest.name : 'Gast', guestId: known ? guest.id : null, wishes: known ? guest.wishes : '', items, note, at, status: 'nieuw' };
    const before = known && { orders: guest.orders, lastVisit: guest.lastVisit };
    db.queue.push(order);
    if (known) {
      // niet meer bewaren dan nodig
      guest.orders = [...guest.orders, { at, items: items.map(({ id, name, qty }) => ({ id, name, qty })), note }].slice(-30);
      guest.lastVisit = at;
    }
    if (!save(true)) { // nooit Bedankt zeggen als de keuken niets krijgt
      db.queue = db.queue.filter(o => o !== order);
      if (known) Object.assign(guest, before);
      return ($('m-err').textContent = 'Je bestelling is niet doorgegeven, want opslaan op deze tablet lukt niet. Bestel bij het personeel.');
    }
    cart = []; guest = null; go('done');
  });

  // ---------- Inzage en verwijderen ----------
  function renderMyData() {
    if (!guest || guest.anon) return go('welcome');
    const rows = [
      ['Voornaam', guest.name], ['Profiel aangemaakt', fmtDate(guest.createdAt)], ['Toestemming gegeven', fmtDate(guest.consentAt)],
      ['Laatste bezoek', fmtDate(guest.lastVisit)], ['Verwijderd na', `${keepDays(guest)} dagen zonder bezoek`], ['Vaste wensen', guest.wishes || '–'], ['Aantal bewaarde bestellingen', guest.orders.length],
      ['Bestellingen bij de keuken', `${kitchenOrders(guest).length} (met je naam en wensen; een dag na het bestellen weg als ze zijn afgehandeld)`],
      ['Pincode', 'Niet opgeslagen. We bewaren alleen een versleutelde controlewaarde.']
    ];
    $('d-list').replaceChildren(...rows.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, String(v))]));
    $('d-orders').replaceChildren(...guest.orders.slice().reverse().map(o => h('li', null, h('span', null,
      h('strong', null, fmtDate(o.at)), ': ' + itemList(o) + (o.note ? ` (opmerking: ${o.note})` : '')))));
    if (!guest.orders.length) $('d-orders').append(h('li', { class: 'empty' }, 'Nog geen bestellingen'));
    $('d-sure').hidden = true;
  }
  // Wensen die de keuken nog nodig heeft: zonder profiel verdwijnen ze ook daar ("geen noten")
  const pendingWishes = g => (kitchenOrders(g).find(o => (o.status === 'nieuw' || o.status === 'bezig') && o.wishes) || {}).wishes || '';
  const kitchenOrders = g => db.queue.filter(o => o.guestId === g.id);
  // Profiel weg = naam en wensen ook uit de bestellingen. De keuken houdt alleen wat er gemaakt moet worden.
  function anonymise(o) { o.guest = 'Gast'; o.guestId = null; o.wishes = ''; }
  function removeGuest(g) {
    db.guests = db.guests.filter(x => x.id !== g.id);
    db.queue = db.queue.filter(o => o.guestId !== g.id || o.status !== 'afgehaald');
    db.queue.forEach(o => { if (o.guestId === g.id) anonymise(o); });
    // db.signups blijft staan (hooguit een kwartier): anders zet je met verwijderen de raadlimiet terug
    save();
  }
  $('d-download').addEventListener('click', () => {
    const { pin, key, tries, lockedUntil, ...data } = guest;
    const blob = new Blob([JSON.stringify({ ...data, keuken: kitchenOrders(guest) }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    h('a', { href: url, download: 'mijn-gegevens.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  function renderSure() {
    const wishes = pendingWishes(guest);
    $('d-kitchen').hidden = !wishes;
    $('d-kitchen').textContent = wishes ? `Let op: de keuken is nog met je bestelling bezig. Je vaste wensen (${wishes}) verdwijnen daar ook. Geef ze zelf door aan het personeel.` : '';
    $('d-sure').hidden = false;
  }
  // Geen vraagvenster van de browser: dat houdt de automatische uitlog tegen
  $('d-delete').addEventListener('click', () => { renderSure(); $('d-sure').scrollIntoView({ block: 'nearest' }); });
  $('d-no').addEventListener('click', () => { $('d-sure').hidden = true; });
  $('d-yes').addEventListener('click', () => { removeGuest(guest); logout(); });

  // ---------- Personeel ----------
  const lockText = until => { const m = Math.ceil((until - Date.now()) / 60000); return `Te veel foute pogingen. Wacht nog ${m} ${m === 1 ? 'minuut' : 'minuten'}.`; };
  $('s-go').addEventListener('click', async () => {
    const pin = val('s-pin'), now = Date.now();
    $('s-pin').value = '';
    if (db.settings.lockedUntil > now) return ($('s-err').textContent = lockText(db.settings.lockedUntil));
    if (!isPin(pin, 6)) return ($('s-err').textContent = 'Vul de pincode van 6 cijfers in.');
    $('s-go').disabled = true; // dubbel tikken telt niet als extra poging
    let good;
    try { good = await checkPin(pin, db.settings.staff); } finally { $('s-go').disabled = false; }
    const s = db.settings;
    if (!s) return;
    if (good) {
      s.tries = 0; save(true);
      if (onView('staff-login')) { staffOpen = true; handled = null; go('staff'); } // niet als er intussen op Terug is getikt
      return;
    }
    s.tries = (s.tries || 0) + 1;
    if (s.tries >= MAX_TRIES) { s.lockedUntil = now + LOCK_MINUTES * 60000; s.tries = 0; }
    save(true);
    $('s-err').textContent = s.lockedUntil > Date.now() ? lockText(s.lockedUntil) : 'Onjuiste pincode.';
  });
  $('st-out').addEventListener('click', logout);

  let tab = 'orders';
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; renderStaff(); }));
  // Wie in Menu of Instellingen bezig is, ziet zo ook dat er iets binnenkomt
  function renderCount() {
    const n = db.queue.filter(o => o.status === 'nieuw').length;
    $('tab-orders').textContent = 'Bestellingen' + (n ? ` (${n} nieuw)` : '');
  }
  function renderStaff() {
    if (!staffOpen) return go('staff-login');
    renderCount();
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 't-' + tab));
    $('st-notice').hidden = !db.skipped;
    $('st-notice-txt').textContent = db.skipped ? `Bij het openen ${db.skipped === 1 ? 'is 1 beschadigde regel' : `zijn ${db.skipped} beschadigde regels`} in de opslag overgeslagen. Controleer het menu, de gasten en de bestellingen.` : '';
    ({ orders: renderOrders, menu: renderMenuAdmin, guests: renderGuests, settings: renderSettings })[tab]();
  }

  $('st-notice-ok').addEventListener('click', () => { delete db.skipped; save(); renderStaff(); });

  let handled = null; // laatst afgehandelde bestelling, om een verkeerde tik terug te draaien
  // Afgehandelde bestellingen na 24 uur weg. De laatste blijft tot het beheer dicht is, anders is Zet terug er niet bij een oude bestelling.
  const keepOrder = o => o.status !== 'afgehaald' || Date.now() - new Date(o.at) < 864e5 || (staffOpen && !!handled && handled.id === o.id);
  function renderOrders() {
    const undo = handled && db.queue.find(o => o.id === handled.id && o.status === 'afgehaald');
    $('o-undo').replaceChildren(...(undo ? [h('div', { class: 'card' },
      h('p', { class: 'small' }, `Afgehandeld: ${undo.guest}, ${itemList(undo)}`),
      h('button', { class: 'btn small ghost', onclick: () => setOrder(undo, handled.status) }, 'Zet terug'))] : []));
    const open = db.queue.filter(o => o.status !== 'afgehaald').sort((a, b) => a.at.localeCompare(b.at));
    $('o-list').replaceChildren(...open.map(o => h('div', { class: 'order ' + o.status },
      h('header', null, h('span', null, o.guest), h('span', null, fmtOrderTime(o.at) + ' · ' + (o.status === 'bezig' ? 'in bereiding' : o.status))),
      h('ul', null, o.items.map(i => h('li', null, `${i.qty}× ${i.name}`))),
      o.wishes ? h('p', null, h('strong', null, 'Vaste wensen: ' + o.wishes)) : '',
      o.note ? h('p', { class: 'small' }, 'Opmerking: ' + o.note) : '',
      h('div', null,
        o.status === 'nieuw' ? h('button', { class: 'btn small', onclick: () => setOrder(o, 'bezig') }, 'In bereiding') : '',
        o.status !== 'klaar' ? h('button', { class: 'btn small', onclick: () => setOrder(o, 'klaar') }, 'Klaar') : '',
        h('button', { class: 'btn small ghost', onclick: () => setOrder(o, 'afgehaald') }, 'Afgehandeld')))));
    if (!open.length) $('o-list').append(h('p', { class: 'empty' }, 'Geen openstaande bestellingen.'));
  }
  function setOrder(o, status) {
    handled = status === 'afgehaald' ? { id: o.id, status: o.status } : null;
    o.status = status;
    db.queue = db.queue.filter(keepOrder);
    save(); renderCount(); renderOrders();
  }

  // Leeg of onzin is geen prijs. Number('') is 0, dus daar niet op vertrouwen.
  function parsePrice(s) { const t = String(s).replace('€', '').trim(); return /^\d{1,3}([.,]\d{1,2})?$/.test(t) ? Number(t.replace(',', '.')) : null; }
  const PRICE_HINT = 'Vul een geldige prijs in, bijvoorbeeld 4,50.';
  // Zoek het gerecht op het moment van wijzigen op: komt er in een ander tabblad een bestelling binnen,
  // dan is het menu opnieuw ingelezen en hoort een oud object nergens meer bij.
  function editDish(id, change) {
    const m = db.menu.find(x => x.id === id);
    if (m) return change(m);
    renderMenuAdmin();
    $('mm-err').textContent = 'Dit gerecht staat niet meer op het menu. De lijst is bijgewerkt.';
  }
  function renderMenuAdmin() {
    const text = (id, field, max) => e => editDish(id, m => { const v = clean(e.target.value, max); if (v) { m[field] = v; save(); } else e.target.value = m[field]; });
    $('mm-body').replaceChildren(...db.menu.map(({ id, name, cat, price, available }) => h('tr', null,
      h('td', null, h('input', { value: name, maxLength: 50, 'aria-label': 'Naam', onchange: text(id, 'name', 50) })),
      h('td', null, h('input', { value: cat, maxLength: 30, 'aria-label': 'Categorie van ' + name, onchange: text(id, 'cat', 30) })),
      h('td', null, h('input', { value: price.toFixed(2).replace('.', ','), maxLength: 7, 'aria-label': 'Prijs van ' + name, onchange: e => editDish(id, m => { const p = parsePrice(e.target.value); $('mm-err').textContent = p === null ? PRICE_HINT : ''; if (p !== null) { m.price = p; save(); } e.target.value = m.price.toFixed(2).replace('.', ','); }) })),
      h('td', null, h('input', { type: 'checkbox', checked: available, 'aria-label': name + ' beschikbaar', onchange: e => editDish(id, m => { m.available = e.target.checked; save(); }) })),
      h('td', null, h('button', { class: 'btn small ghost', onclick: () => editDish(id, m => { if (!sure(`${m.name} van het menu verwijderen?`)) return; db.menu = db.menu.filter(x => x.id !== id); save(); renderMenuAdmin(); }) }, 'Verwijder')))));
  }
  $('mm-add').addEventListener('click', () => {
    const name = clean(val('mm-name'), 50), cat = clean(val('mm-cat'), 30), price = parsePrice(val('mm-price'));
    if (!name || !cat || price === null) return ($('mm-err').textContent = 'Vul een naam, categorie en geldige prijs in.');
    db.menu.push({ id: uid(), name, cat, price, available: true }); save();
    ['mm-name', 'mm-cat', 'mm-price'].forEach(i => { $(i).value = ''; }); $('mm-err').textContent = '';
    renderMenuAdmin();
  });

  function renderGuests() {
    $('g-ret').textContent = db.settings.retentionDays;
    $('g-body').replaceChildren(...db.guests.slice().sort((a, b) => b.lastVisit.localeCompare(a.lastVisit)).map(g => h('tr', null,
      h('td', null, g.name), h('td', null, fmtDate(g.lastVisit)), h('td', null, String(g.orders.length)),
      h('td', null,
        g.lockedUntil > Date.now() ? h('button', { class: 'btn small', onclick: () => { g.lockedUntil = 0; g.tries = 0; save(); renderGuests(); } }, 'Ontgrendel') : '',
        ' ',
        h('button', { class: 'btn small ghost', onclick: () => { const w = pendingWishes(g); if (sure(`Profiel van ${g.name} verwijderen?` + (w ? ` Er staat nog een bestelling open. De vaste wensen (${w}) verdwijnen daar ook, dus geef ze eerst door aan de keuken.` : ''))) { removeGuest(g); renderGuests(); } } }, 'Verwijder')))));
    if (!db.guests.length) $('g-body').append(h('tr', null, h('td', { colSpan: 4, class: 'empty' }, 'Nog geen gastprofielen.')));
  }

  function renderSettings() { $('cfg-name').value = db.settings.name; $('cfg-ret').value = db.settings.retentionDays; }
  $('cfg-save').addEventListener('click', () => {
    const name = clean(val('cfg-name'), 60), days = /^\d+$/.test(val('cfg-ret')) ? Number(val('cfg-ret')) : 0;
    $('cfg-ok').textContent = ''; $('cfg-err').textContent = '';
    if (!name || !isDays(days)) return ($('cfg-err').textContent = 'Vul een naam en een bewaartermijn tussen 1 en 730 dagen in.');
    const gone = db.guests.filter(g => expired(g, days)).length;
    if (gone && !sure(`Met een bewaartermijn van ${days} dagen ${gone === 1 ? 'wordt 1 gastprofiel' : `worden ${gone} gastprofielen`} nu verwijderd. Dit kan niet ongedaan worden gemaakt. Doorgaan?`)) return;
    db.settings.name = name; db.settings.retentionDays = days; purge();
    if (save()) $('cfg-ok').textContent = 'Opgeslagen.';
  });
  function wipe() {
    if (!sure('Alles wissen? Dit kan niet ongedaan worden gemaakt.')) return;
    try { localStorage.removeItem(KEY); } catch (e) {}
    staffOpen = false; start();
  }
  $('cfg-wipe').addEventListener('click', wipe);

  // ---------- Bewaartermijn bewaken ----------
  // Een gast gaf toestemming voor een bepaalde termijn. Langer mag niet zonder het opnieuw te vragen, korter wel.
  const keepDays = (g, days = db.settings.retentionDays) => isDays(g.consentDays) ? Math.min(g.consentDays, days) : days;
  const expired = (g, days) => new Date(g.lastVisit).getTime() < Date.now() - keepDays(g, days) * 864e5;
  function purge() { // geeft terug of er iets is weggehaald
    if (!db.settings) return false;
    const size = () => db.guests.length + db.queue.length + db.signups.length;
    const before = size(), now = Date.now();
    let renamed = false;
    db.guests = db.guests.filter(g => !expired(g));
    db.queue = db.queue.filter(keepOrder);
    // Bestelling die is blijven openstaan van een gast die er niet meer is: naam en wensen horen ook weg.
    // Pas na een dag: is een profiel net beschadigd geraakt, dan houdt de keuken de wensen bij een verse bestelling.
    db.queue.forEach(o => {
      if (o.guestId && now - new Date(o.at) >= 864e5 && !db.guests.some(g => g.id === o.guestId)) { anonymise(o); renamed = true; }
    });
    db.signups = db.signups.filter(s => now - s.at < LOCK_MINUTES * 60000);
    return renamed || size() !== before;
  }
  setInterval(() => { if (purge()) save(true); }, 60000);

  // ---------- Tweede tabblad (bijvoorbeeld de keuken) ----------
  // Elk tabblad heeft de gegevens in het geheugen. Zonder verversen overschrijven ze elkaars bestellingen.
  window.addEventListener('storage', e => {
    if (e.key !== KEY && e.key !== null) return;
    const id = guest && guest.id;
    const chosen = cart.map(c => db.menu.find(m => m.id === c.id)).filter(Boolean);
    load();
    if (broken) return go('broken');
    if (!db.settings) { staffOpen = false; return go('setup'); }
    if (onView('setup') || onView('broken')) return go('welcome');
    if (id) { guest = db.guests.find(g => g.id === id) || null; if (!guest) return logout(); }
    if (onView('menu')) {
      renderMenu();
      const gone = chosen.filter(c => !cart.some(x => x.id === c.id)).map(c => c.name);
      if (gone.length) $('m-err').textContent = `Nu niet beschikbaar: ${gone.join(', ')}.`;
    }
    if (onView('back')) renderBack();
    if (onView('mydata')) { const asked = !$('d-sure').hidden; renderMyData(); if (asked) renderSure(); }
    if (staffOpen && onView('staff')) renderCount();
    // Menu en instellingen niet verversen: daar kan iemand net aan het typen zijn
    if (staffOpen && onView('staff') && (tab === 'orders' || tab === 'guests')) renderStaff();
  });

  // ---------- Start ----------
  function start() {
    load();
    if (db.settings) { purge(); save(true); }
    go(broken ? 'broken' : db.settings ? 'welcome' : 'setup');
  }
  if (!window.crypto || !crypto.subtle) {
    document.body.replaceChildren(h('main', null, h('h1', null, 'Deze browser wordt niet ondersteund'), h('p', null, 'Open de app via https in een recente browser.')));
    return;
  }
  start();
})();
