'use strict';
// Tests in een echte browser (Chromium). Draaien: npm install, npx playwright install chromium, npm test
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const KEY = 'welkomterug-v1';
const DAG = 864e5;
let server, browser, ctx, page, base, fouten;

before(async () => {
  server = http.createServer((req, res) => {
    const file = path.join(ROOT, path.basename(req.url.split('?')[0]) || 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    let body = fs.readFileSync(file, 'utf8');
    // Lokaal is er geen https; de rest van de CSP blijft gelijk
    if (file.endsWith('.html')) body = body.replace('; upgrade-insecure-requests', '');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'text/plain' }); res.end(body);
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser.close(); server.close(); });

beforeEach(async () => {
  ctx = await browser.newContext({ locale: 'nl-NL', timezoneId: 'Europe/Amsterdam' });
  page = await ctx.newPage(); fouten = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => fouten.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) fouten.push(m.text()); });
  page.on('dialog', d => d.accept());
  await page.clock.install({ time: new Date('2026-12-24T12:00:00+01:00') });
  await page.goto(base);
  await page.fill('#set-name', 'Café Test');
  await page.fill('#set-pin', '482915'); await page.fill('#set-pin2', '482915');
  await page.click('#set-go');
  await scherm('welcome');
});
afterEach(async () => { await ctx.close(); assert.deepEqual(fouten, [], 'fouten in de pagina'); });

const scherm = naam => page.waitForSelector(`#v-${naam}.active`);
const db = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
const tekst = id => page.textContent('#' + id);

async function vulProfiel(naam, pin, wens = '') {
  await page.click('#w-new');
  await page.fill('#r-name', naam); await page.fill('#r-pin', pin); await page.fill('#r-pin2', pin);
  await page.fill('#r-wish', wens); await page.check('#r-consent');
  await page.click('#r-go');
}
async function profiel(naam, pin, wens) { await vulProfiel(naam, pin, wens); await scherm('menu'); }
async function bestel(...gerechten) {
  for (const g of gerechten) await page.click(`[aria-label="${g} toevoegen"]`);
  await page.click('#m-order'); await scherm('done');
  await page.click('#v-done [data-go]'); await scherm('welcome');
}
async function login(naam, pin) {
  await page.fill('#w-name', naam); await page.fill('#w-pin', pin); await page.click('#w-login');
  await page.waitForFunction(() => !document.getElementById('w-login').disabled);
}
async function personeel(tab) {
  await page.click('#w-staff'); await page.fill('#s-pin', '482915'); await page.click('#s-go');
  await scherm('staff'); await page.click(`.tabs [data-tab="${tab}"]`);
}
// fastForward kan niet meer dan ongeveer 24 dagen tegelijk
async function dagenLater(n) { for (; n > 0; n -= 20) await page.clock.fastForward(Math.min(n, 20) * DAG); }
const foutMelding = async (naam, pin) => { await login(naam, pin); return tekst('w-err'); };

test('profiel maken, bestellen, terugkomen en hetzelfde bestellen', async () => {
  await profiel('Sanne', '7302'); await bestel('Cappuccino', 'Tosti ham-kaas');
  await login('sanne', '7302'); await scherm('back');
  await page.click('#b-repeat'); await scherm('menu');
  assert.equal((await tekst('m-total')).replace(/\s/g, ' '), '€ 8,90');
  await page.click('#m-order'); await scherm('done');
  assert.equal((await db()).queue.length, 2);
});

test('vaste wensen staan bij de bestelling in de keuken', async () => {
  await profiel('Sanne', '7302', 'geen ui'); await bestel('Uitsmijter');
  await personeel('orders');
  assert.match(await tekst('o-list'), /geen ui/);
});

test('inloggen van de ene Jan zet de andere Jan niet op slot', async () => {
  await profiel('Jan', '7302'); await page.click('#m-cancel'); await page.click('#b-out');
  await profiel('Jan', '8514'); await page.click('#m-cancel'); await page.click('#b-out');
  for (let i = 0; i < 6; i++) { await login('Jan', '8514'); await scherm('back'); await page.click('#b-out'); }
  await login('Jan', '7302'); await scherm('back');
});

test('na 5 foute pogingen op slot, ook met de goede pincode', async () => {
  await profiel('Sanne', '7302'); await page.click('#m-cancel'); await page.click('#b-out');
  for (let i = 0; i < 5; i++) await login('Sanne', '9051');
  await login('Sanne', '7302');
  assert.ok(await page.isVisible('#v-welcome'));
  await page.clock.fastForward(16 * 60000);
  await login('Sanne', '7302'); await scherm('back');
});

test('melding verraadt niet of een naam bestaat, ook niet als het profiel op slot zit', async () => {
  await profiel('Sanne', '7302'); await page.click('#m-cancel'); await page.click('#b-out');
  for (let i = 0; i < 7; i++) {
    assert.equal(await foutMelding('Sanne', '9051'), await foutMelding('Bestaatniet', '9051'), `poging ${i + 1}`);
  }
});

test('een pincode raden via een nieuw profiel stopt na 5 pogingen', async () => {
  await profiel('Sanne', '7302'); await page.click('#m-cancel'); await page.click('#b-out');
  await page.clock.fastForward(16 * 60000);
  for (const p of ['7401', '7402', '7403', '7404', '7405']) {
    await profiel('Sanne', p); await page.click('#m-cancel'); await page.click('#b-out');
  }
  await vulProfiel('Sanne', '7302');
  await page.waitForFunction(() => document.getElementById('r-err').textContent);
  assert.doesNotMatch(await tekst('r-err'), /andere pincode/);
  await page.click('#v-register [data-go]');
  await profiel('Kees', '7302'); // een andere naam kan gewoon door
  await page.click('#m-cancel'); await page.click('#b-out');
  await page.clock.fastForward(16 * 60000);
  await profiel('Sanne', '7406');
});

test('je eigen profiel verwijderen zet de raadlimiet niet terug', async () => {
  for (const p of ['7401', '7402', '7403', '7404', '7405']) {
    await profiel('Sanne', p); await page.click('#m-cancel'); await page.click('#b-data'); await page.click('#d-delete'); await page.click('#d-yes'); await scherm('welcome');
  }
  await vulProfiel('Sanne', '7406');
  await page.waitForFunction(() => document.getElementById('r-err').textContent);
  assert.match(await tekst('r-err'), /te veel profielen/);
});

test('twee keer snel tikken maakt maar een profiel', async () => {
  await page.click('#w-new');
  await page.fill('#r-name', 'Sanne'); await page.fill('#r-pin', '7302'); await page.fill('#r-pin2', '7302'); await page.check('#r-consent');
  await page.evaluate(() => { const b = document.getElementById('r-go'); b.click(); b.click(); });
  await scherm('menu'); await page.waitForTimeout(600);
  assert.equal((await db()).guests.length, 1);
});

test('bewaartermijn werkt ook als de tablet nooit opnieuw start', async () => {
  await profiel('Sanne', '7302'); await bestel('Koffie');
  await dagenLater(181);
  assert.equal((await db()).guests.length, 0);
});

test('inloggen telt als bezoek voor de bewaartermijn', async () => {
  await profiel('Sanne', '7302'); await bestel('Koffie');
  await dagenLater(170);
  await login('Sanne', '7302'); await scherm('back'); await page.click('#b-out');
  await dagenLater(20);
  assert.equal((await db()).guests.length, 1);
});

test('profiel verwijderen haalt de naam ook uit de bestellingen', async () => {
  await profiel('Sanne', '7302', 'geen ui'); await bestel('Koffie');
  await login('Sanne', '7302'); await scherm('back');
  await page.click('#b-data'); await page.click('#d-delete'); await page.click('#d-yes'); await scherm('welcome');
  const d = await db();
  assert.equal(d.queue.length, 1, 'de keuken houdt de bestelling');
  assert.doesNotMatch(JSON.stringify([d.guests, d.queue]), /sanne/i);
  await page.clock.fastForward(16 * 60000); // de raadlimiet onthoudt de naam een kwartier
  assert.doesNotMatch(JSON.stringify(await db()), /sanne/i);
});

test('personeel verwijdert een profiel: naam ook uit de bestellingen', async () => {
  await profiel('Sanne', '7302'); await bestel('Koffie');
  await personeel('guests'); await page.click('#g-body button');
  const d = await db();
  assert.doesNotMatch(JSON.stringify([d.guests, d.queue]), /sanne/i);
});

test('gerecht niet beschikbaar: dat staat erbij, ook na opnieuw bestellen', async () => {
  await profiel('Sanne', '7302'); await bestel('Koffie', 'Uitsmijter');
  await personeel('menu');
  await page.locator('#mm-body tr', { has: page.locator('input[type=checkbox]') }).nth(6).locator('input[type=checkbox]').uncheck();
  await page.locator('#mm-body tr').nth(0).locator('button').click(); // Koffie helemaal van het menu
  await page.click('#st-out');
  await login('Sanne', '7302'); await scherm('back');
  const vorige = await tekst('b-last');
  assert.match(vorige, /Koffie \(nu niet beschikbaar\)/); assert.match(vorige, /Uitsmijter \(nu niet beschikbaar\)/);
  await page.click('#b-repeat');
  assert.match(await tekst('m-err'), /Koffie.*Uitsmijter/);
});

test('personeel: na 5 foute pincodes staat er meteen dat het op slot zit', async () => {
  await page.click('#w-staff');
  for (let i = 0; i < 5; i++) {
    await page.fill('#s-pin', '111222'); await page.evaluate(() => { document.getElementById('s-err').textContent = ''; });
    await page.click('#s-go'); await page.waitForFunction(() => document.getElementById('s-err').textContent);
  }
  assert.match(await tekst('s-err'), /15 minuten/);
});

test('instellingen: foute invoer staat in het rood, goede in het groen', async () => {
  await personeel('settings');
  await page.fill('#cfg-ret', '0'); await page.click('#cfg-save');
  assert.match(await tekst('cfg-err'), /1 en 730/); assert.equal(await tekst('cfg-ok'), '');
  await page.fill('#cfg-ret', '90'); await page.click('#cfg-save');
  assert.equal(await tekst('cfg-err'), ''); assert.equal(await tekst('cfg-ok'), 'Opgeslagen.');
});

test('gegevens van een oudere versie blijven werken', async () => {
  await profiel('Sanne', '7302'); await bestel('Koffie');
  await page.evaluate(k => {
    const d = JSON.parse(localStorage.getItem(k)); delete d.signups;
    d.queue.forEach(o => { delete o.guestId; delete o.wishes; }); localStorage.setItem(k, JSON.stringify(d));
  }, KEY);
  await page.reload(); await scherm('welcome');
  await personeel('orders'); assert.match(await tekst('o-list'), /Koffie/);
});

test('na 90 seconden stilte terug naar het begin, zonder resten van de gast', async () => {
  await profiel('Sanne', '7302'); await page.click('#m-cancel');
  await page.clock.fastForward(91000); await scherm('welcome');
  assert.equal(await page.inputValue('#w-name'), '');
});

test('telefoonformaat: geen scherm loopt buiten beeld', async () => {
  await page.setViewportSize({ width: 375, height: 700 });
  await profiel('Sanne', '7302'); await bestel('Koffie');
  await personeel('orders');
  for (const t of ['orders', 'menu', 'guests', 'settings']) {
    await page.click(`.tabs [data-tab="${t}"]`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 0, `${t}: ${over}px te breed`);
  }
});

// ---------- Opslag die beschadigd, vol of gedeeld is ----------
const zetOpslag = (tekst) => page.evaluate(([k, t]) => localStorage.setItem(k, t), [KEY, tekst]);
// Doet alsof de opslag vol is: schrijven mislukt, lezen gaat door
const opslagVol = () => page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('vol', 'QuotaExceededError'); }; });

test('beschadigde opslag: melding, en niets wordt overschreven', async () => {
  await profiel('Sanne', '7302'); await bestel('Koffie');
  const heel = JSON.stringify(await db());
  for (const kapot of [heel.slice(0, 200), '[]', '"x"', '{"settings":null,"menu":[],"guests":[{"name":"Sanne"}],"queue":[]}', '{"settings":{"name":"X"},"menu":[]}']) {
    await zetOpslag(kapot);
    await page.reload(); await scherm('broken');
    await page.clock.fastForward(5 * 60000);
    assert.ok(await page.isVisible('#v-broken'));
    assert.equal(await page.evaluate(k => localStorage.getItem(k), KEY), kapot);
  }
  await zetOpslag(heel); await page.click('#x-retry'); await scherm('welcome');
  await login('Sanne', '7302'); await scherm('back');
});

test('beschadigde opslag: wissen en opnieuw instellen kan', async () => {
  await zetOpslag('{kapot'); await page.reload(); await scherm('broken');
  await page.click('#x-wipe'); await scherm('setup');
});

test('een paar beschadigde regels: de rest blijft werken en het personeel ziet het', async () => {
  await profiel('Sanne', '7302'); await bestel('Koffie');
  const d = await db();
  d.guests.push({ name: 'Kapot' }, null); d.queue.push({ id: 'x' }); d.menu.push({ id: 'y', name: 'Zonder prijs' });
  await zetOpslag(JSON.stringify(d)); await page.reload(); await scherm('welcome');
  await personeel('orders');
  assert.match(await tekst('st-notice-txt'), /4 beschadigde regels/);
  for (const t of ['menu', 'guests', 'settings', 'orders']) await page.click(`.tabs [data-tab="${t}"]`);
  await page.click('#st-notice-ok');
  assert.ok(!(await page.isVisible('#st-notice')));
  await page.reload(); await scherm('welcome'); await personeel('orders');
  assert.ok(!(await page.isVisible('#st-notice')));
  await page.click('#st-out'); await login('Sanne', '7302'); await scherm('back');
});

test('opslag vol: geen Bedankt, en de bestelling blijft staan om opnieuw te proberen', async () => {
  await profiel('Sanne', '7302'); await page.click('[aria-label="Koffie toevoegen"]');
  await opslagVol(); await page.click('#m-order');
  assert.ok(await page.isVisible('#v-menu'));
  assert.match(await tekst('m-err'), /niet doorgegeven/);
  assert.match(await tekst('m-cart'), /Koffie/);
  await page.click('#m-cancel'); await scherm('back');
  assert.ok(!(await page.isVisible('#b-last-card')), 'mislukte bestelling telt niet als vorige bestelling');
});

test('opslag vol: geen half profiel', async () => {
  await opslagVol(); await vulProfiel('Sanne', '7302');
  await page.waitForFunction(() => document.getElementById('r-err').textContent);
  assert.match(await tekst('r-err'), /lukt nu niet/);
  await page.click('#v-register [data-go]');
  assert.match(await foutMelding('Sanne', '7302'), /herkennen deze combinatie niet/);
});

test('opslag vol door afgehandelde bestellingen: die maken plaats', async () => {
  await page.click('#w-anon'); await bestel('Koffie');
  await personeel('orders'); await page.click('#o-list button:has-text("Afgehandeld")'); await page.click('#st-out');
  await page.evaluate(() => {
    const echt = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (v.includes('afgehaald')) throw new DOMException('vol', 'QuotaExceededError'); return echt.call(this, k, v); };
  });
  await page.click('#w-anon'); await bestel('Thee');
  assert.deepEqual((await db()).queue.map(o => o.items[0].name), ['Thee']);
});

test('bewaartermijn korter: eerst vragen hoeveel profielen er weg gaan', async () => {
  await profiel('Sanne', '7302'); await bestel('Koffie');
  await dagenLater(40);
  await personeel('settings');
  page.removeAllListeners('dialog');
  let vraag = '';
  page.once('dialog', d => { vraag = d.message(); d.dismiss(); });
  await page.fill('#cfg-ret', '30'); await page.click('#cfg-save');
  assert.match(vraag, /1 gastprofiel/);
  let d = await db();
  assert.equal(d.guests.length, 1); assert.equal(d.settings.retentionDays, 180); assert.equal(await tekst('cfg-ok'), '');
  page.once('dialog', x => x.accept());
  await page.click('#cfg-save');
  d = await db();
  assert.equal(d.guests.length, 0); assert.equal(d.settings.retentionDays, 30);
});

test('bewaartermijn langer: geldt niet voor gasten die voor korter toestemming gaven', async () => {
  await profiel('Sanne', '7302'); await bestel('Koffie');
  await personeel('settings'); await page.fill('#cfg-ret', '700'); await page.click('#cfg-save'); await page.click('#st-out');
  await profiel('Kees', '7302'); await bestel('Koffie');
  await dagenLater(181);
  assert.deepEqual((await db()).guests.map(g => g.name), ['Kees']);
});

test('bewaartermijn: onzin wordt geweigerd', async () => {
  await personeel('settings');
  for (const x of ['90x', '1,5', '', '731']) {
    await page.fill('#cfg-ret', x); await page.click('#cfg-save');
    assert.match(await tekst('cfg-err'), /1 en 730/, x);
  }
  assert.equal((await db()).settings.retentionDays, 180);
});

test('een lege of ongeldige prijs wordt nooit 0 euro', async () => {
  await personeel('menu');
  await page.fill('#mm-name', 'Pannenkoek'); await page.fill('#mm-cat', 'Lunch'); await page.click('#mm-add');
  assert.match(await tekst('mm-err'), /geldige prijs/);
  const prijs = page.locator('#mm-body tr').nth(0).locator('input').nth(2);
  for (const x of ['', 'abc', '1e2', '-3']) {
    await prijs.fill(x); await prijs.blur();
    assert.equal((await db()).menu[0].price, 2.9, x); assert.equal(await prijs.inputValue(), '2,90');
    assert.match(await tekst('mm-err'), /geldige prijs/);
  }
  await prijs.fill('€ 3,10'); await prijs.blur();
  assert.equal((await db()).menu[0].price, 3.1); assert.equal(await tekst('mm-err'), '');
  assert.equal((await db()).menu.length, 11);
});

test('personeel: leeg veld of dubbel tikken telt niet als foute poging', async () => {
  await page.click('#w-staff');
  for (let i = 0; i < 6; i++) await page.click('#s-go');
  assert.match(await tekst('s-err'), /6 cijfers/);
  await page.fill('#s-pin', '482915');
  await page.evaluate(() => { const b = document.getElementById('s-go'); b.click(); b.click(); });
  await scherm('staff');
  assert.equal((await db()).settings.tries, 0);
});

test('weggetikt tijdens het controleren: je komt niet alsnog in het beheer of in een profiel', async () => {
  await page.click('#w-staff'); await page.fill('#s-pin', '482915');
  await page.evaluate(() => { document.getElementById('s-go').click(); document.querySelector('#v-staff-login [data-go]').click(); });
  await page.waitForTimeout(600); assert.ok(await page.isVisible('#v-welcome'));
  await page.click('#w-new');
  await page.fill('#r-name', 'Sanne'); await page.fill('#r-pin', '7302'); await page.fill('#r-pin2', '7302'); await page.check('#r-consent');
  await page.evaluate(() => { document.getElementById('r-go').click(); document.querySelector('#v-register [data-go]').click(); });
  await page.waitForTimeout(600); assert.ok(await page.isVisible('#v-welcome'));
  assert.equal((await db()).guests.length, 0);
});

test('keuken in een tweede tabblad: bestellingen komen binnen en er gaat niets verloren', async () => {
  const gast = page;
  const keuken = await ctx.newPage(); keuken.on('dialog', d => d.accept());
  await keuken.goto(base); await keuken.click('#w-staff'); await keuken.fill('#s-pin', '482915'); await keuken.click('#s-go');
  await keuken.waitForSelector('#v-staff.active');
  await gast.click('#w-anon'); await bestel('Koffie');
  await keuken.waitForSelector('#o-list .order');
  await keuken.click('#o-list button:has-text("In bereiding")');
  await gast.waitForTimeout(200);
  await gast.click('#w-anon'); await bestel('Thee');
  const q = (await db()).queue;
  assert.deepEqual(q.map(o => o.items[0].name + ':' + o.status), ['Koffie:bezig', 'Thee:nieuw']);
});

// Een tweede tabblad op dezelfde tablet, met de gewone testinstellingen
async function tweedeTabblad() {
  const p = await ctx.newPage(); p.setDefaultTimeout(5000);
  p.on('pageerror', e => fouten.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(base); await p.waitForSelector('#v-welcome.active');
  return p;
}
async function bestelIn(p, gerecht) {
  await p.click('#w-anon'); await p.click(`[aria-label="${gerecht} toevoegen"]`);
  await p.click('#m-order'); await p.waitForSelector('#v-done.active');
}
const rij = n => `#mm-body tr:nth-child(${n})`;

test('menu wijzigen terwijl er een bestelling binnenkomt: de wijziging blijft bewaard', async () => {
  const gast = await tweedeTabblad();
  await personeel('menu');
  await bestelIn(gast, 'Thee');
  await page.waitForTimeout(200);
  await page.fill(`${rij(1)} td:nth-child(3) input`, '3,10'); await page.press(`${rij(1)} td:nth-child(3) input`, 'Tab');
  await page.uncheck(`${rij(2)} input[type=checkbox]`);
  await page.fill(`${rij(4)} td:nth-child(1) input`, 'Verse jus'); await page.press(`${rij(4)} td:nth-child(1) input`, 'Tab');
  await page.fill(`${rij(5)} td:nth-child(2) input`, 'Fris'); await page.press(`${rij(5)} td:nth-child(2) input`, 'Tab');
  await page.click(`${rij(11)} button`);
  const d = await db();
  assert.equal(d.menu[0].price, 3.1, 'prijs');
  assert.equal(d.menu[1].available, false, 'beschikbaar');
  assert.equal(d.menu[3].name, 'Verse jus', 'naam');
  assert.equal(d.menu[4].cat, 'Fris', 'categorie');
  assert.equal(d.menu.length, 10, 'verwijderd gerecht');
  assert.equal(d.queue.length, 1, 'de bestelling is er nog');
});

test('gerecht in een ander tabblad verwijderd: wijzigen geeft uitleg in plaats van niets', async () => {
  const ander = await tweedeTabblad();
  await personeel('menu');
  await ander.evaluate(k => { const d = JSON.parse(localStorage.getItem(k)); d.menu.shift(); localStorage.setItem(k, JSON.stringify(d)); }, KEY);
  await page.waitForTimeout(200);
  await page.click(`${rij(1)} input[type=checkbox]`); // geen uncheck: die klikt opnieuw als de rij ververst
  assert.match(await tekst('mm-err'), /staat niet meer op het menu/);
  assert.equal(await page.locator('#mm-body tr').count(), 10);
  assert.ok((await db()).menu.every(m => m.available), 'geen ander gerecht aangepast');
});

test('gerecht raakt op terwijl de gast kiest: de gast ziet dat het weg is', async () => {
  const keuken = await tweedeTabblad();
  await page.click('#w-anon');
  await page.click('[aria-label="Thee toevoegen"]'); await page.click('[aria-label="Koffie toevoegen"]');
  await page.fill('#m-note', 'zonder suiker');
  await keuken.evaluate(k => { const d = JSON.parse(localStorage.getItem(k)); d.menu.find(m => m.name === 'Thee').available = false; localStorage.setItem(k, JSON.stringify(d)); }, KEY);
  await page.waitForFunction(() => /Thee/.test(document.getElementById('m-err').textContent));
  assert.match(await tekst('m-err'), /Nu niet beschikbaar: Thee/);
  assert.equal(await page.inputValue('#m-note'), 'zonder suiker');
  assert.equal((await tekst('m-cart')).includes('Koffie'), true);
});

test('verlopen profiel: naam en wensen ook uit een bestelling die nog openstaat', async () => {
  await profiel('Sanne', '7302', 'geen ui'); await bestel('Koffie');
  await dagenLater(185);
  const d = await db();
  assert.equal(d.guests.length, 0);
  assert.equal(d.queue.length, 1, 'de bestelling zelf blijft staan');
  assert.doesNotMatch(JSON.stringify(d), /Sanne|sanne|geen ui/);
});

test('naam van een al eerder verlopen profiel verdwijnt bij het opstarten', async () => {
  await profiel('Sanne', '7302', 'geen ui'); await bestel('Koffie');
  await dagenLater(2);
  await page.evaluate(k => { const d = JSON.parse(localStorage.getItem(k)); d.guests = []; localStorage.setItem(k, JSON.stringify(d)); }, KEY);
  await page.reload(); await scherm('welcome');
  assert.doesNotMatch(JSON.stringify(await db()), /Sanne|geen ui/);
});

test('oude opmerking gaat niet mee met een nieuwe bestelling', async () => {
  await profiel('Sanne', '7302');
  await page.fill('#m-note', 'zonder boter'); await bestel('Tosti ham-kaas');
  await login('Sanne', '7302'); await scherm('back');
  await page.click('#b-repeat'); await scherm('menu');
  assert.equal(await page.inputValue('#m-note'), 'zonder boter');
  await page.click('#m-cancel'); await scherm('back');
  await page.click('#b-menu'); await scherm('menu');
  assert.equal(await page.inputValue('#m-note'), '');
  await page.click('#m-cancel'); await page.click('#b-repeat'); await page.click('#m-cancel');
  await page.click('#b-fav .chip'); await scherm('menu');
  assert.equal(await page.inputValue('#m-note'), '');
});

test('bestelling van een eerdere dag staat er met de datum bij', async () => {
  await page.click('#w-anon'); await bestel('Koffie');
  await personeel('orders');
  assert.doesNotMatch(await tekst('o-list'), /dec/);
  await page.click('#st-out'); await dagenLater(1);
  await personeel('orders');
  assert.match(await tekst('o-list'), /24 dec/);
});

// ---------- Gedeeld scherm: slaapstand en openstaande vragen ----------
// In slaapstand staan timers stil, maar de klok loopt door
const slaap = async minuten => page.clock.setSystemTime(new Date(await page.evaluate(() => Date.now()) + minuten * 60000));

test('tablet komt uit slaapstand: de vorige gast staat er niet meer', async () => {
  await profiel('Sanne', '7302'); await page.click('#m-cancel'); await scherm('back');
  await slaap(10);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.ok(await page.isVisible('#v-welcome'));
  assert.equal(await page.inputValue('#w-name'), '');
});

test('eerste tik na slaapstand: terug naar het begin in plaats van langer ingelogd', async () => {
  await profiel('Sanne', '7302'); await page.click('#m-cancel'); await scherm('back');
  await slaap(10);
  const { x, y } = await page.locator('#b-data').boundingBox();
  await page.mouse.click(x + 5, y + 5);
  assert.ok(await page.isVisible('#v-welcome'));
});

test('eerste toets na slaapstand opent niets in het beheer', async () => {
  await personeel('orders'); await page.focus('.tabs [data-tab="guests"]');
  await slaap(10);
  await page.keyboard.press('Enter');
  assert.ok(await page.isVisible('#v-welcome'));
});

test('kort in slaapstand: de gast kan gewoon verder', async () => {
  await profiel('Sanne', '7302'); await page.click('#m-cancel'); await scherm('back');
  await slaap(1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.click('#b-data'); await scherm('mydata');
});

test('profiel verwijderen: de vraag houdt het scherm niet open voor de volgende gast', async () => {
  await profiel('Sanne', '7302'); await page.click('#m-cancel'); await page.click('#b-data');
  await page.click('#d-delete');
  assert.ok(await page.isVisible('#d-sure'));
  await page.click('#d-no');
  assert.ok(!await page.isVisible('#d-sure'));
  await page.click('#d-delete');
  await page.clock.fastForward(91000); await scherm('welcome');
  assert.equal((await db()).guests.length, 1);
  await login('Sanne', '7302'); await scherm('back'); await page.click('#b-data');
  assert.ok(!await page.isVisible('#d-sure'), 'de vraag van daarnet staat er niet meer');
});

test('personeel: te laat antwoord op een vraag wist niets', async () => {
  await personeel('settings');
  // De vraag blijft 10 minuten openstaan en iemand anders tikt op OK
  await page.evaluate(() => { window.confirm = () => { const t = Date.now() + 10 * 60000; Date.now = () => t; return true; }; });
  await page.click('#cfg-wipe');
  assert.ok(await page.isVisible('#v-welcome'));
  assert.equal((await db()).settings.name, 'Café Test');
});

// ---------- Inzage en keuken ----------
test('Mijn gegevens toont ook de bestellingen zelf, met opmerking', async () => {
  await profiel('Sanne', '7302', 'geen ui');
  await page.click('[aria-label="Uitsmijter toevoegen"]'); await page.click('[aria-label="Uitsmijter toevoegen"]');
  await page.fill('#m-note', 'eieren goed gebakken');
  await page.click('#m-order'); await scherm('done'); await page.click('#v-done [data-go]');
  await login('Sanne', '7302'); await scherm('back'); await page.click('#b-data');
  assert.match(await tekst('d-orders'), /24 december 2026.*2× Uitsmijter.*eieren goed gebakken/s);
  assert.match(await tekst('d-list'), /keuken/);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#d-download')]);
  const bestand = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  assert.equal(bestand.keuken.length, 1);
  assert.equal(bestand.orders[0].note, 'eieren goed gebakken');
  assert.equal(bestand.pin, undefined);
});

test('per ongeluk Afgehandeld: de bestelling is terug te zetten', async () => {
  await page.click('#w-anon'); await bestel('Koffie');
  await page.click('#w-anon'); await bestel('Thee');
  await personeel('orders');
  await page.locator('.order', { hasText: 'Koffie' }).getByText('In bereiding', { exact: true }).click();
  await page.locator('.order', { hasText: 'Koffie' }).getByText('Afgehandeld').click();
  assert.doesNotMatch(await page.locator('.order').allTextContents().then(x => x.join()), /Koffie/);
  assert.match(await tekst('o-undo'), /1× Koffie/);
  await page.click('#o-undo button');
  assert.match(await page.locator('.order', { hasText: 'Koffie' }).textContent(), /in bereiding/);
  assert.equal(await page.locator('#o-undo button').count(), 0);
  assert.deepEqual((await db()).queue.map(o => o.status).sort(), ['bezig', 'nieuw']);
});

// ---------- Beginscherm en volgende gast ----------
test('beginscherm: een ingetypte naam blijft niet staan voor de volgende gast', async () => {
  await profiel('Sanne', '7302'); await page.click('#m-cancel'); await page.click('#b-out');
  await login('Sanne', '9051'); // mislukt, gast loopt weg
  assert.notEqual(await tekst('w-err'), '');
  await page.clock.fastForward(91000);
  assert.equal(await page.inputValue('#w-name'), '');
  assert.equal(await tekst('w-err'), '');
  // Ook alleen getypt, zonder ergens op te tikken
  await page.focus('#w-name'); await page.keyboard.type('S');
  await page.clock.fastForward(91000);
  assert.equal(await page.inputValue('#w-name'), '');
});

test('beginscherm: wie nog bezig is raakt niets kwijt, en op een leeg scherm telt de eerste tik', async () => {
  await page.fill('#w-name', 'Sanne');
  await page.clock.fastForward(60000);
  await page.click('#w-pin'); await page.keyboard.type('73');
  await page.clock.fastForward(60000);
  assert.equal(await page.inputValue('#w-name'), 'Sanne');
  await page.clock.fastForward(40000);
  assert.equal(await page.inputValue('#w-name'), '');
  await page.evaluate(() => { const t = Date.now() + 3600000; Date.now = () => t; }); // slaapstand
  await page.click('#w-anon');
  await scherm('menu');
});

test('de browser onthoudt niets wat een gast intypt', async () => {
  const open = await page.$$eval('#v-welcome input, #v-register input, #v-menu input, #v-staff-login input',
    els => els.filter(e => e.type !== 'checkbox' && e.autocomplete !== 'off').map(e => e.id));
  assert.deepEqual(open, []);
});

test('waarschuwing voordat het scherm teruggaat, en een tik houdt de bestelling vast', async () => {
  await page.click('#w-anon'); await page.click('[aria-label="Koffie toevoegen"]');
  await page.clock.fastForward(60000);
  assert.ok(!await page.isVisible('#idle-warn'));
  await page.clock.fastForward(16000);
  assert.ok(await page.isVisible('#idle-warn'));
  await page.click('#idle-warn');
  assert.ok(!await page.isVisible('#idle-warn'));
  await page.clock.fastForward(60000);
  await scherm('menu'); assert.match(await tekst('m-cart'), /Koffie/);
  await page.clock.fastForward(31000);
  await scherm('welcome'); assert.ok(!await page.isVisible('#idle-warn'));
});

test('profiel verwijderen met een bestelling bij de keuken: de gast leest dat zijn wensen daar ook weggaan', async () => {
  await profiel('Sanne', '7302', 'geen noten'); await page.click('#m-cancel');
  await page.click('#b-data'); await page.click('#d-delete');
  assert.ok(!await page.isVisible('#d-kitchen')); // nog niets besteld
  await page.click('#d-no'); await page.click('#v-mydata [data-go]'); await page.click('#b-menu'); await bestel('Uitsmijter');
  await login('Sanne', '7302'); await scherm('back'); await page.click('#b-data'); await page.click('#d-delete');
  assert.match(await tekst('d-kitchen'), /geen noten/);
  assert.ok(await page.isVisible('#d-kitchen'));
});

test('personeel verwijdert een profiel met een open bestelling: de vraag noemt de wensen', async () => {
  await profiel('Sanne', '7302', 'geen noten'); await bestel('Uitsmijter');
  await personeel('guests');
  const vraag = page.waitForEvent('dialog').then(d => d.message());
  await page.click('#g-body button');
  assert.match(await vraag, /geen noten/);
});

test('Enter op het toetsenbord werkt in elk formulier', async () => {
  await page.click('#w-new');
  await page.fill('#r-name', 'Sanne'); await page.fill('#r-pin', '7302'); await page.fill('#r-pin2', '7302'); await page.check('#r-consent');
  await page.press('#r-pin2', 'Enter'); await scherm('menu');
  await page.click('#m-cancel'); await page.click('#b-out');
  await page.fill('#w-name', 'Sanne'); await page.press('#w-name', 'Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'w-pin');
  await personeel('menu');
  await page.fill('#mm-name', 'Wafel'); await page.fill('#mm-cat', 'Zoet'); await page.fill('#mm-price', '4,50');
  await page.press('#mm-price', 'Enter');
  assert.ok((await db()).menu.some(m => m.name === 'Wafel'));
});

test('Enter maakt niet twee profielen', async () => {
  await page.click('#w-new');
  await page.fill('#r-name', 'Sanne'); await page.fill('#r-pin', '7302'); await page.fill('#r-pin2', '7302'); await page.check('#r-consent');
  await page.focus('#r-pin2'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  await scherm('menu');
  assert.equal((await db()).guests.length, 1);
});

test('tik op de waarschuwing raakt niet de knop die eronder ligt', async () => {
  const touch = await browser.newContext({ locale: 'nl-NL', hasTouch: true, viewport: { width: 390, height: 700 } });
  try {
    const p = await touch.newPage(); p.setDefaultTimeout(5000);
    await p.clock.install({ time: new Date('2026-12-24T12:00:00+01:00') });
    await p.goto(base);
    await p.fill('#set-name', 'Café Test'); await p.fill('#set-pin', '482915'); await p.fill('#set-pin2', '482915');
    await p.click('#set-go'); await p.click('#w-anon'); await p.click('[aria-label="Koffie toevoegen"]');
    await p.clock.fastForward(76000);
    // Schuif Bestelling plaatsen precies onder de waarschuwing
    await p.evaluate(() => {
      const b = document.getElementById('m-order'), w = document.getElementById('idle-warn').getBoundingClientRect();
      Object.assign(b.style, { position: 'fixed', left: w.left + 'px', top: w.top + 'px', width: w.width + 'px', height: w.height + 'px', margin: 0 });
    });
    await p.tap('#idle-warn');
    await p.waitForTimeout(100);
    assert.ok(await p.isVisible('#v-menu'));
    assert.ok(!await p.isVisible('#idle-warn'));
    assert.equal((await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY)).queue.length, 0);
  } finally { await touch.close(); }
});

// ---------- 1 januari ----------
const keuken = async () => {
  const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on('dialog', d => d.accept()); p.on('pageerror', e => fouten.push(e.message));
  await p.clock.install({ time: new Date('2026-12-24T12:00:00+01:00') });
  await p.goto(base);
  await p.click('#w-staff'); await p.fill('#s-pin', '482915'); await p.click('#s-go'); await p.waitForSelector('#v-staff.active');
  return p;
};
const wachtOp = (p, id, re) => p.waitForFunction(([i, r]) => new RegExp(r).test(document.getElementById(i).textContent), [id, re.source]);

test('verkeerde tik op Afgehandeld bij een bestelling van gisteren is terug te draaien', async () => {
  await profiel('Sanne', '7302', 'geen noten'); await bestel('Uitsmijter');
  await page.clock.fastForward(30 * 36e5);
  await personeel('orders');
  await page.click('#o-list button:text-is("Afgehandeld")');
  await page.clock.fastForward(61000); // het opruimen per minuut mag hem ook niet weghalen
  await page.click('#o-undo button');
  assert.match(await tekst('o-list'), /Uitsmijter/);
  assert.match(await tekst('o-list'), /geen noten/);
  assert.equal((await db()).queue[0].status, 'nieuw');
});

test('oude afgehandelde bestelling verdwijnt zodra het beheer dicht is', async () => {
  await profiel('Sanne', '7302'); await bestel('Uitsmijter');
  await page.clock.fastForward(30 * 36e5);
  await personeel('orders'); await page.click('#o-list button:text-is("Afgehandeld")');
  await page.click('#st-out'); await scherm('welcome');
  assert.equal((await db()).queue.length, 0);
});

test('nieuwe bestelling is ook te zien als het personeel op een ander tabblad van Beheer staat', async () => {
  const p = await keuken();
  await p.click('.tabs [data-tab="menu"]');
  await p.fill('#mm-name', 'Wafel'); // half ingevuld: mag niet verdwijnen
  await page.click('#w-anon'); await bestel('Koffie');
  await wachtOp(p, 'tab-orders', /1 nieuw/);
  assert.equal(await p.inputValue('#mm-name'), 'Wafel');
  await p.click('.tabs [data-tab="orders"]'); await p.click('#o-list button:text-is("In bereiding")');
  assert.equal(await p.textContent('#tab-orders'), 'Bestellingen');
});

test('favoriet die intussen op is, verdwijnt ook van het scherm Welkom terug', async () => {
  await profiel('Sanne', '7302'); await bestel('Koffie', 'Thee');
  await login('Sanne', '7302'); await scherm('back');
  const p = await keuken();
  await p.click('.tabs [data-tab="menu"]'); await p.uncheck('[aria-label="Thee beschikbaar"]');
  await wachtOp(page, 'b-last', /Thee \(nu niet beschikbaar\)/);
  assert.doesNotMatch(await tekst('b-fav'), /Thee/);
});

test('Mijn gegevens loopt mee, en een open vraag over verwijderen blijft staan', async () => {
  await profiel('Sanne', '7302', 'geen noten'); await bestel('Koffie');
  await login('Sanne', '7302'); await scherm('back'); await page.click('#b-data'); await page.click('#d-delete');
  const p = await keuken();
  await p.click('#o-list button:text-is("Klaar")');
  await page.waitForFunction(() => document.getElementById('d-kitchen').hidden); // de keuken is klaar, dus die waarschuwing klopt niet meer
  assert.ok(await page.isVisible('#d-sure'));
});

test('beheer op slot: de melding noemt hoe lang het nog echt duurt', async () => {
  await page.click('#w-staff');
  for (let i = 0; i < 5; i++) { await page.fill('#s-pin', '739154'); await page.click('#s-go'); await page.waitForFunction(() => !document.getElementById('s-go').disabled); }
  assert.match(await tekst('s-err'), /Wacht nog 15 minuten/);
  await page.clock.fastForward(14.5 * 6e4); await scherm('welcome');
  await page.click('#w-staff'); await page.fill('#s-pin', '482915'); await page.click('#s-go');
  assert.match(await tekst('s-err'), /Wacht nog 1 minuut\./);
});

test('wie net een profiel maakte en nog niets bestelde, leest geen Welkom terug', async () => {
  await profiel('Sanne', '7302'); await page.click('#m-cancel'); await scherm('back');
  assert.equal(await tekst('b-hello'), 'Hallo, Sanne!');
});

test('dubbele spatie of ander aanhalingsteken in de naam: inloggen lukt gewoon', async () => {
  await profiel("Anne  d'Arc", '7302'); await bestel('Koffie');
  await login('anne d\u2019arc', '7302'); await scherm('back');
});

test('profiel van voor deze versie met een dubbele spatie werkt ook', async () => {
  await profiel('Anne Marie', '7302'); await bestel('Koffie');
  await page.evaluate(k => { const d = JSON.parse(localStorage.getItem(k)); d.guests[0].name = 'Anne  Marie'; d.guests[0].key = 'anne  marie'; localStorage.setItem(k, JSON.stringify(d)); }, KEY);
  await page.reload(); await login('Anne Marie', '7302'); await scherm('back');
});

test('een naam zonder letters geeft een melding, geen profiel waar je nooit meer in komt', async () => {
  await vulProfiel('\u0301', '7302');
  assert.match(await tekst('r-err'), /voornaam/);
  assert.equal((await db()).guests.length, 0);
});
