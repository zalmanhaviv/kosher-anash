// End-to-end tests of the built app (dist/) in local Chrome, fully offline.
// Run: python3 scripts/build.py && node --test --test-concurrency=1 tests/e2e/app.e2e.mjs
// Clock frozen: Tuesday 1.12.2026 12:30 / 23:30 and Friday 27.11.2026 12:00 (Israel).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { launch, open, mapReady, vendorPresent, DATA, META, CITIES, L, il, TUE, FRI, TUE_NIGHT, wall, km, cityLL, LLof, nPl, ORIGIN, APPLIED_HEADERS } from './harness.mjs';

const PHONE = { width: 390, height: 844 }, DESK = { width: 1280, height: 800 };
const HC = { chabad: 'חב״ד', eda: 'העדה החרדית', landa: 'לנדא', products: 'מוצרי העדה/לנדא' };
const hay = p => L.normText([p.n, p.s, p.c, p.h, p.f, p.tt, HC[p.hc]].join(' '));
const restaurants = DATA.filter(p => p.k.startsWith('מסעדה'));
// with the Shabbat window of the place's town, as the app (S4-6): town centre, else the place's own point
const st = (p, t) => { const w = wall(t); return L.statusAt(p, w, false, L.shabbatCtx(p.c, cityLL(p.c) || LLof(p), w)); };
// data date as the app writes it ("5 בדצמבר 2026"), from data/meta.json – so a data update does not break the tests (S4-3)
const HEB_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const UPDATED = `${+META.updated.slice(8)} ב${HEB_MONTHS[+META.updated.slice(5, 7) - 1]} ${META.updated.slice(0, 4)}`;
const search = q => { const terms = L.normText(q).split(' ').filter(Boolean); return restaurants.filter(p => terms.every(t => hay(p).includes(t))); };
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

let B; const opened = [];
before(async () => { B = await launch(); });
after(async () => { await B.close(); });
async function go(path, opts) { const r = await open(B, path, opts); opened.push(r); return r; }
async function done(r, { allowNetErrors = false } = {}) {
  const errs = r.log.errors.filter(e => !(allowNetErrors && /Failed to load resource/.test(e)));
  assert.deepEqual(errs, [], 'console/page errors');
  assert.deepEqual(r.log.external, [], 'requests to hosts other than the app, OpenFreeMap and GitHub raw');
  await r.ctx.close();
}
const sub = page => page.textContent('#sSub');
const title = page => page.textContent('#sTitle');
const names = page => page.$$eval('#sbody .item .nm', a => a.map(x => x.textContent));
async function typeQ(page, q) { const before = await sub(page); await page.fill('#q', q); await page.waitForFunction(b => document.getElementById('sSub').textContent !== b || true, before); await page.waitForTimeout(350); }
// a tap on the grabber moves the phone sheet from peek to half, so rows are on screen
const halfSheet = page => page.click('#shead', { position: { x: 195, y: 10 } });

// ---------- layout / a11y probes (run inside the page) ----------
const overflowProbe = () => {
  const out = [], vw = innerWidth;
  const se = document.scrollingElement; if (se.scrollWidth > vw + 1) out.push('document scrollWidth ' + se.scrollWidth + ' > ' + vw);
  for (const root of [document.getElementById('sbody'), document.getElementById('dlg'), document.querySelector('.sbar')]) {
    if (!root || root.getBoundingClientRect().width === 0) continue;
    if (root.scrollWidth > root.clientWidth + 1) out.push((root.id || root.className) + ' scrollWidth ' + root.scrollWidth + ' > ' + root.clientWidth);
    const rr = root.getBoundingClientRect();
    for (const el of root.querySelectorAll('*')) {
      if (el.closest('.recent,.chips') && el !== root) continue; // deliberate side scrollers
      const r = el.getBoundingClientRect(); if (!r.width) continue;
      if (r.right > rr.right + 1 || r.left < rr.left - 1) out.push((el.className || el.tagName) + ' [' + Math.round(r.left) + ',' + Math.round(r.right) + '] outside ' + (root.id || root.className));
    }
  }
  return [...new Set(out)].slice(0, 15);
};
const tapProbe = () => {
  const out = [];
  for (const el of document.querySelectorAll('button, a[href], input, select, [role=button], [tabindex]:not([tabindex="-1"])')) {
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue; // off screen
    // what a finger hits: the element unless it is covered at its centre
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!hit || !(el === hit || el.contains(hit))) continue;
    if (r.width < 43.5 || r.height < 43.5) out.push({ el: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : ''), text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height), inAttr: !!el.closest('.attr') });
  }
  return out;
};

// ================= load =================
describe('load', () => {
  test('phone light: list, counts, map, no errors, CSP applied', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    const { page } = r;
    assert.ok(APPLIED_HEADERS['Content-Security-Policy'], 'CSP from dist/_headers applied in the harness');
    assert.equal(await title(page), 'מקומות כשרים');
    assert.equal(await sub(page), nPl(restaurants.length));
    assert.equal(await page.locator('#sbody .item').count(), 40, 'first page of 40 rows');
    assert.match(await page.textContent('#more'), /עוד 40 מקומות/);
    assert.ok(await page.isVisible('#ctaGps') && await page.isVisible('#ctaCity'), 'near-me / town card');
    const mode = await mapReady(page);
    assert.equal(mode, vendorPresent() ? 'gl' : 'svg');
    assert.match(await page.textContent('.foot'), new RegExp('עודכן לאחרונה ב־' + UPDATED));
    await page.click('#more'); assert.equal(await page.locator('#sbody .item').count(), 80);
    await done(r);
  });
  test('desktop 1280: side panel, list visible', async () => {
    const r = await go('/', { viewport: DESK, time: TUE });
    const box = await r.page.locator('#sheet').boundingBox();
    assert.ok(box.width <= 410 && box.x > 800, 'panel on the right: ' + JSON.stringify(box));
    assert.ok(await r.page.isVisible('#sbody .item'));
    await mapReady(r.page);
    await done(r);
  });
  test('device time zone does not change statuses (New York phone)', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE, tz: 'America/New_York' });
    const n = restaurants.filter(p => /[ys]/.test(st(p, TUE).s)).length;
    assert.equal(await r.page.textContent('#cOpenT'), 'פתוח עכשיו · ' + n);
    await done(r);
  });
});

// ================= search =================
describe('search (normText)', () => {
  const cases = [['פיצה', 'פיצא'], ['שווארמה', 'שוורמה'], ['פיצה', 'pizza'], ['פלאפל', 'falafel'], ['שלום', 'שלומ'], ['מטעמים', 'מטעמימ'], ['ביגל', 'בייגל']];
  test('Hebrew spelling variants, final letters and English give the same results as normText', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    for (const [a, b] of cases) {
      const exp = search(a);
      assert.ok(exp.length > 0, 'data has results for ' + a);
      assert.equal(search(b).length, exp.length, `normText: ${b} = ${a}`);
      await typeQ(r.page, b);
      assert.equal(await sub(r.page), nPl(exp.length), `UI count for "${b}"`);
    }
    await typeQ(r.page, 'קקקזזז');
    assert.match(await r.page.textContent('#sbody'), /לא נמצאו מקומות/);
    await r.page.click('#clr'); assert.equal(await r.page.inputValue('#q'), '');
    assert.equal(await sub(r.page), nPl(restaurants.length));
    await done(r);
  });
  test('multi-word search across name and town', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    const exp = search('פיצה צפת'); assert.ok(exp.length > 0);
    await typeQ(r.page, 'פיצה צפת');
    assert.equal(await sub(r.page), nPl(exp.length));
    for (const n of await names(r.page)) assert.ok(exp.some(p => p.n === n), n);
    await done(r);
  });
});

// ================= chips =================
describe('chips', () => {
  for (const [label, t] of [['Tuesday 12:30', TUE], ['Friday 12:00', FRI]]) {
    test('פתוח עכשיו count and filter – ' + label, async () => {
      const r = await go('/', { viewport: PHONE, mobile: true, time: t });
      const openN = restaurants.filter(p => /[ys]/.test(st(p, t).s)).length;
      assert.equal(await r.page.textContent('#cOpenT'), 'פתוח עכשיו · ' + openN);
      await r.page.click('#cOpen');
      assert.equal(await r.page.getAttribute('#cOpen', 'aria-pressed'), 'true');
      const shown = restaurants.filter(p => !/[nx]/.test(st(p, t).s)), noInfo = shown.filter(p => st(p, t).s === 'u').length;
      // the header says how many are open (the same number as the chip) and how many have no hours (S2-1, P1-10)
      assert.equal(await sub(r.page), `${openN} פתוחים` + (noInfo ? ` · ${noInfo} בלי מידע על שעות` : ''));
      assert.equal(openN + noInfo, shown.length);
      // open places first (r=0), then 'opens soon', then no-info
      const first = await r.page.$$eval('#sbody .item .l3 [class^="st-"]', a => a.slice(0, 5).map(x => x.className));
      assert.ok(first.every(c => /st-[ys]/.test(c)), first.join());
      await done(r);
    });
  }
  test('פתוח בשישי: hidden on Tuesday, on Friday lists Friday hours, latest close first', async () => {
    const r1 = await go('/', { viewport: PHONE, time: TUE });
    assert.equal(await r1.page.isVisible('#cFri'), false); await done(r1);
    const r = await go('/', { viewport: PHONE, mobile: true, time: FRI });
    assert.ok(await r.page.isVisible('#cFri'));
    await r.page.click('#cFri');
    assert.equal(await title(r.page), 'פתוח בשישי');
    // S3-0: places with Friday hours (or Shabbat food), and places with no published hours at all after them
    const exp = restaurants.filter(p => st(p, FRI).s !== 'x' && (L.friRanges(p).length || p.f === 'אוכל לשבת' || p.k === 'אוכל לשבת'));
    const noH = restaurants.filter(p => st(p, FRI).s !== 'x' && !L.friRanges(p).length && !(p.f === 'אוכל לשבת' || p.k === 'אוכל לשבת') && !(p.g && p.g.periods && p.g.periods.length) && !(p.src && p.src.periods && p.src.periods.length));
    const fr = exp.filter(p => L.friRanges(p).length).length;
    assert.equal(await sub(r.page), `${fr} פתוחים בשישי` + (exp.length + noH.length - fr ? ` · ${exp.length + noH.length - fr} בלי מידע על שעות` : ''));
    const sts = await r.page.$$eval('#sbody .item .l3 [class^="st-"]', a => a.map(x => x.textContent));
    assert.match(sts[0], /^בשישי /);
    assert.equal(await r.page.getAttribute('#cOpen', 'aria-pressed'), 'false');
    await done(r);
  });
  test('food type and meat/dairy chips', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    await r.page.click('.chip[data-f="פיצה"]');
    assert.equal(await sub(r.page), nPl(restaurants.filter(p => p.f === 'פיצה').length));
    await r.page.click('.chip[data-t="חלבי"]');
    assert.equal(await sub(r.page), nPl(restaurants.filter(p => p.f === 'פיצה' && p.t.includes('חלבי')).length));
    await r.page.click('.chip[data-f="פיצה"]'); await r.page.click('.chip[data-t="חלבי"]');
    await r.page.click('.chip[data-t="בשרי"]');
    assert.equal(await sub(r.page), nPl(restaurants.filter(p => p.t.includes('בשרי')).length));
    assert.equal(await r.page.getAttribute('.chip[data-t="בשרי"]', 'aria-pressed'), 'true');
    await done(r);
  });
  test('kashrut sheet: options, count on the button, badge, Esc returns focus', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    await r.page.focus('#fBtn'); await r.page.keyboard.press('Enter');
    await r.page.waitForSelector('#dlg.on');
    assert.equal(await r.page.evaluate(() => document.activeElement.tagName), 'H3', 'focus moves into the sheet');
    await r.page.keyboard.press('Escape');
    assert.equal(await r.page.evaluate(() => document.activeElement.id), 'fBtn', 'Esc without a choice returns focus');
    await r.page.click('#fBtn'); await r.page.waitForSelector('#dlg.on');
    const opts = await r.page.$$eval('#dlg [data-hc]', a => a.map(x => x.textContent.trim()));
    assert.deepEqual(opts, Object.values(HC));
    await r.page.click('#dlg [data-hc="chabad"]');
    const n = restaurants.filter(p => p.hc === 'chabad').length;
    assert.equal((await r.page.textContent('#fOk')).trim(), `הצגת ${n} מקומות`);
    assert.equal(await r.page.textContent('#fN'), '1');
    // every row shows the kashrut text exactly as in the source list
    for (const k of await r.page.$$eval('#sbody .item .kh', a => a.map(x => x.textContent))) assert.ok(DATA.some(p => p.hc === 'chabad' && p.h === k), k);
    await r.page.click('#fOk');
    assert.equal(await r.page.evaluate(() => document.getElementById('dlg').classList.contains('on')), false);
    assert.equal(await sub(r.page), nPl(n));
    await done(r);
  });
});

// ================= fixed stage-1 bugs (docs/qa/stage1.md, REVIEW-stage1) – regression guards (S1-9) =================
describe('stage 1 fixes', () => {
  // the sheet title / card back button must be what a finger hits at full height, on a common and a small phone
  for (const vp of [PHONE, { width: 360, height: 640 }]) {
    test(`QA1-1 ${vp.width}x${vp.height}, sheet at full height: title and "חזרה לרשימה" are not under the search/chips bar`, async () => {
      const r = await go('/', { viewport: vp, mobile: true, time: TUE });
      const { page } = r;
      const hitOk = sel => page.evaluate(s => { const e = document.querySelector(s), t = e.getBoundingClientRect(); const h = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2); return { ok: !!h && (h === e || e.contains(h)), top: Math.round(t.top), bar: Math.round(document.querySelector('.topbar').getBoundingClientRect().bottom) }; }, sel);
      await page.evaluate(() => { document.getElementById('sbody').scrollTop = 10; }); await page.waitForTimeout(500); // the app snaps to full
      const t = await hitOk('#sTitle'); assert.ok(t.ok && t.top >= t.bar, 'title ' + JSON.stringify(t));
      await page.click('#sbody .item'); await page.waitForSelector('.det');
      await page.evaluate(() => { document.getElementById('sbody').scrollTop = 10; }); await page.waitForTimeout(500);
      const b = await hitOk('#back'); assert.ok(b.ok && b.top >= b.bar, 'back ' + JSON.stringify(b));
      await page.click('#back'); await page.waitForSelector('#sbody .item');
      await done(r);
    });
  }
  test('QA1-1 offline bar makes the top bar taller: full sheet still starts below it', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    const { page } = r;
    await r.ctx.setOffline(true); await page.waitForSelector('#offl:not([hidden])');
    await page.evaluate(() => { document.getElementById('sbody').scrollTop = 10; }); await page.waitForTimeout(500);
    const g = await page.evaluate(() => ({ sheet: document.getElementById('sheet').getBoundingClientRect().top, bar: document.querySelector('.topbar').getBoundingClientRect().bottom }));
    assert.ok(g.sheet >= g.bar, JSON.stringify(g));
    await r.ctx.setOffline(false);
    await done(r, { allowNetErrors: true });
  });
  test('QA1-2 filter sheet: focus returns to the filter button after a choice (Esc and "הצגה")', async () => {
    const r = await go('/', { viewport: DESK, time: TUE });
    const { page } = r;
    await page.focus('#fBtn'); await page.keyboard.press('Enter'); await page.waitForSelector('#dlg.on');
    await page.focus('#dlg [data-hc="chabad"]'); await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.hc), 'chabad', 'focus stays on the chosen option after the re-render');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'fBtn', 'after Esc');
    await page.keyboard.press('Enter'); await page.waitForSelector('#dlg.on');
    await page.focus('#dlg [data-hc="chabad"]'); await page.keyboard.press('Enter');
    await page.focus('#fOk'); await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'fBtn', 'after "הצגה"');
    await done(r);
  });
  test('QA1-3 open sheet keeps focus inside (aria-modal); closed sheet is inert', async () => {
    const r = await go('/', { viewport: DESK, time: TUE });
    const { page } = r;
    assert.equal(await page.evaluate(() => document.getElementById('dlg').inert), true, 'inert before the first opening');
    await page.focus('#fBtn'); await page.keyboard.press('Enter'); await page.waitForSelector('#dlg.on');
    await page.keyboard.press('Shift+Tab'); // from the heading, backwards
    assert.ok(await page.evaluate(() => !!document.activeElement.closest('#dlg')), 'Shift+Tab stays in the dialog');
    for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => !!document.activeElement.closest('#dlg')), 'Tab cycles inside the dialog');
    await page.keyboard.press('Escape');
    const hidden = await page.evaluate(() => [...document.querySelectorAll('#dlg button, #dlg select')].filter(e => !e.disabled && !e.closest('[inert]') && getComputedStyle(e).visibility !== 'hidden').length);
    assert.equal(hidden, 0, 'no focusable controls in the closed dialog');
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => !document.activeElement.closest('#dlg')), 'Tab after closing does not land in the dialog');
    await done(r);
  });
  test('QA1-4 every dialog is named by its own heading', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    const { page } = r;
    const name = () => page.evaluate(() => { const d = document.getElementById('dlg'); return d.getAttribute('aria-label') || (document.getElementById(d.getAttribute('aria-labelledby')) || {}).textContent; });
    for (const [open, exp] of [['#fBtn', 'סינון'], ['#cWhen', 'מתי רוצים להגיע?'], ['#ctaCity', 'באיזה ישוב?']]) {
      await page.click(open); await page.waitForSelector('#dlg.on');
      assert.equal(await name(), exp);
      await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.getElementById('dlg').classList.contains('on'));
    }
    await done(r);
  });
  test('QA1-5 closing a card right after the map loads throws no error', { skip: !vendorPresent() && 'needs the GL map' }, async () => {
    const r = await go('/?p=347ac19', { viewport: PHONE, time: TUE });
    const { page } = r;
    // the first marker is drawn inside the map 'load' handler, which also schedules panTo(PLACES[sel]) 50 ms later
    await page.evaluate(() => new Promise(res => { const o = new MutationObserver(() => { if (document.querySelector('#map .maplibregl-marker')) { o.disconnect(); document.getElementById('back').click(); res(); } }); o.observe(document.getElementById('map'), { childList: true, subtree: true }); }));
    await page.waitForTimeout(300);
    await done(r);
  });
  test('QA1-6 footer e-mail link is at least 44px tall', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    const h = await r.page.evaluate(() => document.querySelector('.foot a').getBoundingClientRect().height);
    assert.ok(h >= 44, 'height ' + h);
    await done(r);
  });
  for (const vp of [PHONE, DESK]) {
    test(`QA1-7 ${vp.width}px, country zoom: town clusters do not overlap`, { skip: !vendorPresent() && 'needs the GL map' }, async () => {
      const r = await go('/', { viewport: vp, mobile: vp === PHONE, time: TUE });
      await mapReady(r.page); await r.page.waitForTimeout(300);
      const res = await r.page.evaluate(() => {
        const bs = [...document.querySelectorAll('#map .cl')].map(e => ({ r: e.getBoundingClientRect(), n: +e.textContent }));
        const hits = [];
        for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const a = bs[i].r, b = bs[j].r; if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) hits.push([bs[i].n, bs[j].n]); }
        return { n: bs.length, total: bs.reduce((s, b) => s + b.n, 0), hits };
      });
      assert.ok(res.n > 3, 'clusters drawn: ' + res.n);
      assert.deepEqual(res.hits, [], 'overlapping clusters');
      assert.equal(res.total, DATA.filter(p => p.k.startsWith('מסעדה') && CITIES[p.c] && L.statusAt(p, wall(TUE), false).s !== 'x').length, 'merged clusters keep every place');
      await done(r);
    });
  }
  test('REVIEW-2 list rows show the kashrut text in full (wraps, never cut)', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    await halfSheet(r.page); await r.page.click('#more'); await r.page.click('#more');
    const cut = await r.page.$$eval('#sbody .item .kh', a => a.filter(k => k.scrollWidth > k.clientWidth + 1 || getComputedStyle(k).textOverflow === 'ellipsis').map(k => k.textContent));
    assert.deepEqual(cut, []);
    await done(r);
  });
  test('REVIEW-3 SVG fallback map follows the dark tokens (and switches live)', async () => {
    const r = await go('/', { viewport: PHONE, dark: true, time: TUE });
    await r.ctx.route('**/vendor/maplibre-gl.mjs', x => x.fulfill({ status: 404, body: '' }));
    await r.page.reload(); await r.page.waitForSelector('#sbody .item');
    await r.page.waitForFunction(() => !document.getElementById('svgmap').hasAttribute('hidden'), null, { timeout: 15000 });
    const col = () => r.page.evaluate(() => { const t = n => { const d = document.createElement('div'); d.style.color = `var(${n})`; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; };
      return { land: getComputedStyle(document.querySelector('#svgmap polygon')).fill, mapBg: t('--map-bg'), dot: getComputedStyle(document.querySelector('#svgmap circle')).fill, brand: t('--brand'), raw: document.getElementById('svgmap').innerHTML.match(/#[0-9a-f]{3,6}\b|Assistant/gi) }; });
    const d = await col();
    assert.equal(d.land, d.mapBg); assert.equal(d.dot, d.brand); assert.equal(d.raw, null, 'no hard-coded colours or old font');
    await r.page.emulateMedia({ colorScheme: 'light' });
    const l = await col();
    assert.equal(l.land, l.mapBg); assert.notEqual(l.land, d.land, 'light differs from dark');
    await done(r, { allowNetErrors: true });
  });
  test('REVIEW-3 GL map: style switches live with the system colour scheme', { skip: !vendorPresent() && 'needs the GL map' }, async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    await mapReady(r.page);
    assert.ok(r.log.req.some(u => u.endsWith('/map-style/light.json')));
    assert.ok(!r.log.req.some(u => u.endsWith('/map-style/dark.json')));
    await r.page.emulateMedia({ colorScheme: 'dark' });
    await r.page.waitForFunction(() => document.querySelector('#map .maplibregl-marker'), null, { timeout: 5000 });
    await r.page.waitForTimeout(800);
    assert.ok(r.log.req.some(u => u.endsWith('/map-style/dark.json')), 'dark style requested after the switch');
    await done(r);
  });
  test('theme-color: light and dark values by media query; no inline Assistant font', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    const m = await r.page.$$eval('meta[name="theme-color"]', a => a.map(x => [x.getAttribute('media'), x.content]));
    assert.deepEqual(m, [['(prefers-color-scheme: light)', '#F6F7F9'], ['(prefers-color-scheme: dark)', '#0F1114']]);
    await r.page.click('#sbody .item'); await r.page.waitForSelector('.det');
    assert.equal(await r.page.$$eval('[style*="Assistant"]', a => a.length), 0);
    await done(r);
  });
  test('list row second line is "type · address"', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    await typeQ(r.page, 'כמיסה');
    const id = await r.page.$eval('#sbody .item', e => +e.dataset.id);
    const l2 = await r.page.$eval('#sbody .item .l2', e => e.textContent);
    const nm = await r.page.$eval('#sbody .item .nm', e => e.textContent);
    const place = DATA.find(x => x.n === nm);
    assert.equal(l2, [place.f, [place.s, place.c].filter(Boolean).join(', ')].filter(Boolean).join(' · '), 'row ' + id);
    await done(r);
  });
});

// ================= town / near =================
describe('town and near', () => {
  test('town from the card: same-town first, then within 12 km; kept after reload', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    await r.page.click('#ctaCity'); await r.page.selectOption('#cSel', 'צפת'); await r.page.click('#cOk');
    assert.equal(await title(r.page), 'צפת והסביבה');
    const c = cityLL('צפת');
    const exp = restaurants.filter(p => p.c === 'צפת' || (LLof(p) && km(c, LLof(p)) <= 12));
    assert.equal(await sub(r.page), nPl(exp.length));
    const heads = await r.page.$$eval('#sbody .sec-h', a => a.map(x => x.textContent));
    assert.equal(heads[0], 'בצפת');
    if (exp.some(p => p.c !== 'צפת')) assert.ok(heads.includes('בסביבה · המרחק ממרכז צפת'), heads.join('|'));
    await r.page.reload(); await r.page.waitForSelector('#sbody .item');
    assert.equal(await title(r.page), 'צפת והסביבה', 'town kept');
    await done(r);
  });
  test('near me (permission granted): sorted by distance, bands, position never stored', async () => {
    const geo = { latitude: 32.0805, longitude: 34.8338 }; // Bnei Brak
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE, geo });
    await r.page.waitForFunction(() => document.getElementById('sTitle').textContent === 'קרוב אליך');
    const heads = await r.page.$$eval('#sbody .sec-h', a => a.map(x => x.textContent));
    assert.ok(heads.includes('במרחק הליכה'), heads.join('|'));
    const ds = await r.page.$$eval('#sbody .item', a => a.map(x => +x.dataset.id));
    assert.ok(ds.length > 5);
    const ls = await r.page.evaluate(() => JSON.stringify(localStorage));
    assert.ok(!ls.includes('32.08') && !ls.includes('34.83'), 'no coordinates in localStorage');
    await done(r);
  });
  test('?near=1 without permission: list still works and a message explains', async () => {
    const r = await go('/?near=1', { viewport: PHONE, time: TUE });
    await r.page.waitForFunction(() => /אין הרשאת מיקום|לא הצלחנו לאתר מיקום/.test(document.getElementById('toast').textContent), null, { timeout: 12000 });
    assert.equal(await title(r.page), 'מקומות כשרים');
    assert.equal(await r.page.evaluate(() => location.search), '', 'query string cleared');
    await done(r);
  });
});

// ================= list -> card -> back, favourites, recent =================
describe('card, favourites, recent', () => {
  test('list -> card -> back, Esc closes, favourite and recent persist', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    const { page } = r; await mapReady(page);
    await typeQ(page, 'כמיסה');
    const nm = (await names(page))[0];
    await page.click('#sbody .item');
    await page.waitForSelector('.det');
    assert.equal(await page.textContent('.det h3'), nm);
    assert.equal(await page.getAttribute('#fav', 'aria-pressed'), 'false');
    await page.click('#fav');
    assert.equal(await page.getAttribute('#fav', 'aria-pressed'), 'true');
    assert.match(await page.textContent('#toast'), /נשמר ברשימה שלי/);
    await page.click('#back');
    await page.waitForSelector('#sbody .item');
    await page.fill('#q', ''); await page.waitForTimeout(350);
    const heads = await page.$$eval('#sbody .sec-h', a => a.map(x => x.textContent));
    assert.deepEqual(heads.slice(0, 1), ['הרשימה שלי']);
    assert.equal(await page.textContent('#sbody .item .nm'), nm, 'favourite first');
    // a second place -> recent chips (favourites are not repeated there)
    await page.click('#sbody .sec-h:has-text("כל המקומות") ~ .rows .item >> nth=0');
    await page.waitForSelector('.det'); const second = await page.textContent('.det h3');
    await page.keyboard.press('Escape'); await page.waitForSelector('#sbody .item');
    assert.deepEqual(await page.$$eval('[data-rec]', a => a.map(x => x.textContent)), [second]);
    await page.reload(); await page.waitForSelector('#sbody .item');
    assert.equal(await page.textContent('#sbody .item .nm'), nm, 'favourite kept after reload');
    await page.click('[data-rec]'); await page.waitForSelector('.det');
    assert.equal(await page.textContent('.det h3'), second);
    await done(r);
  });
  test('card actions: navigation links, phone, kashrut as in the list', async () => {
    const p = DATA.find(x => x.u === '565847f');
    const r = await go('/?p=565847f', { viewport: PHONE, mobile: true, time: TUE });
    const { page } = r;
    assert.equal(await page.textContent('.det h3'), p.n);
    assert.equal(await page.textContent('.kbox .kn'), p.h);
    assert.match(await page.getAttribute('.acts a.pri', 'href'), /^https:\/\/waze\.com\/ul\?ll=33\.028978,35\.477659/);
    assert.equal(await page.getAttribute('.acts a[href^="tel:"]', 'href'), 'tel:' + p.g.phone.replace(/[^\d+]/g, ''));
    assert.equal(await page.evaluate(() => location.search), '');
    await done(r);
  });
});

// ================= deep links =================
describe('deep links', () => {
  test('?p=<u> opens the card; unknown id falls back to the list', async () => {
    const r = await go('/?p=347ac19', { viewport: DESK, time: TUE });
    assert.equal(await r.page.textContent('.det h3'), DATA.find(p => p.u === '347ac19').n);
    await done(r);
    const r2 = await go('/?p=deadbee', { viewport: PHONE, time: TUE });
    assert.ok(await r2.page.isVisible('#sbody .item'));
    await done(r2);
  });
  test('S4-11 merged duplicates: the removed id (aka) opens the kept card; Google "closed permanently" reads as unverified', async () => {
    // owner decisions 6.12 (group 15): מטעמים 2009c5f -> 946fa84, פיצה מילוס c2368502 -> c236850
    for (const [old, keep] of [['2009c5f', '946fa84'], ['c2368502', 'c236850']]) {
      assert.ok(!DATA.some(p => p.u === old) && DATA.find(p => p.u === keep).aka.includes(old), 'data: ' + old + ' merged into ' + keep);
      const r = await go('/?p=' + old, { viewport: PHONE, time: TUE });
      assert.equal(await r.page.textContent('.det h3'), DATA.find(p => p.u === keep).n);
      if (keep === 'c236850') {
        assert.equal(await r.page.textContent('.det .row .st-x'), 'לפי גוגל המקום נסגר – לא אומת');
        assert.doesNotMatch(await r.page.textContent('.det'), /נסגר לצמיתות/);
      }
      await done(r);
    }
  });
  test('S4-12 owner note (p.warn): muted line in the card and the row, shown as written and escaped; status unchanged', async () => {
    // owner decision 6.12: גלי תמר (87bc533) carries 'ייתכן שהמקום סגור – לא אומת' until it is verified by phone
    const gt = DATA.find(p => p.u === '87bc533');
    assert.equal(gt.warn, 'ייתכן שהמקום סגור – לא אומת');
    const r = await go('/?p=87bc533', { viewport: PHONE, time: TUE });
    assert.equal(await r.page.textContent('.det .pwarn'), gt.warn);
    assert.equal(await r.page.textContent('.det .row [class^="st-"]'), st(gt, TUE).t, 'status as without the note');
    await done(r);
    // through the live-data path (the gate ignores the field's content; the app escapes it): a restaurant with a note
    const places = structuredClone(DATA), x = places.find(p => p.u === '347ac19');
    x.warn = '<img src=x onerror="window.__xss=1"> הערה';
    const r2 = await go('/', { viewport: PHONE, time: TUE_NIGHT, waitLive: true, liveData: { places, meta: { ...META, rev: META.rev + 1 } } });
    await typeQ(r2.page, 'חלב חיטים מירון');
    assert.equal(await r2.page.textContent('#sbody .item .pwarn'), x.warn);
    assert.equal(await r2.page.textContent('#sbody .item .l3 [class^="st-"]'), st(DATA.find(p => p.u === '347ac19'), TUE_NIGHT).t);
    await r2.page.click('#sbody .item'); await r2.page.waitForSelector('.det');
    assert.equal(await r2.page.textContent('.det .pwarn'), x.warn);
    assert.equal(await r2.page.evaluate(() => window.__xss), undefined, 'the note is escaped');
    await done(r2);
  });
  test('?open=1 turns on פתוח עכשיו', async () => {
    const r = await go('/?open=1', { viewport: PHONE, time: TUE });
    assert.equal(await r.page.getAttribute('#cOpen', 'aria-pressed'), 'true');
    await done(r);
  });
});

// ================= hours spot-check =================
describe('hours in the UI', () => {
  test('24/7 place at 23:30 shows "פתוח 24 שעות" (synthetic place through the live-data path)', async () => {
    // the real data has no place open around the clock all week (kosher places close on Shabbat), so one is injected
    const places = structuredClone(DATA); const p = places.find(x => x.u === '565847f');
    p.g.periods = [0, 1, 2, 3, 4, 5, 6].map(d => [d, 0, 0, (d + 1) % 7, 0, 0]);
    const r = await go('/', { viewport: PHONE, time: TUE_NIGHT, waitLive: true, liveData: { places, meta: { ...META, rev: META.rev + 1 } } });
    await typeQ(r.page, p.n);
    assert.equal(await r.page.textContent('#sbody .item .l3 .st-y'), 'פתוח 24 שעות');
    await done(r);
  });
  test('Google "24h" places at 23:30: real close time; doubt note only while g.q has hours-24h', async () => {
    // 347ac19: the owner confirmed its 24h hours (6.12, data/reviewed.json decision 'ok') – no hours-24h in g.q, no note
    assert.ok(!(DATA.find(p => p.u === '347ac19').g.q || []).includes('hours-24h'));
    const r = await go('/?p=347ac19', { viewport: PHONE, time: TUE_NIGHT });
    await mapReady(r.page); await r.page.waitForTimeout(200); 
    assert.equal(await r.page.textContent('.det .row [class^="st-"]'), 'פתוח עד יום חמישי בלילה ב־00:00');
    assert.doesNotMatch(await r.page.textContent('.det .dl'), /נראה שהמידע אינו מדוייק/);
    await done(r);
    // the same place with the flag (as before the owner's check), through the live-data path: note in list and card
    const places = structuredClone(DATA); places.find(p => p.u === '347ac19').g.q = ['hours-24h'];
    const r2 = await go('/', { viewport: PHONE, time: TUE_NIGHT, waitLive: true, liveData: { places, meta: { ...META, rev: META.rev + 1 } } });
    await typeQ(r2.page, 'חלב חיטים מירון');
    assert.match(await r2.page.textContent('#sbody .item'), /נראה שהמידע אינו מדוייק/);
    await r2.page.click('#sbody .item'); await r2.page.waitForSelector('.det');
    assert.equal(await r2.page.textContent('.det .row [class^="st-"]'), 'פתוח עד יום חמישי בלילה ב־00:00');
    assert.match(await r2.page.textContent('.det .dl'), /נראה שהמידע אינו מדוייק/);
    await done(r2);
  });
  test('no hours -> "אין מידע על שעות הפעילות"; Thursday-night only -> the source wording', async () => {
    const r = await go('/?p=8fdcf99', { viewport: PHONE, time: TUE });
    assert.equal(await r.page.textContent('.det .row .st-u'), 'אין מידע על שעות הפעילות');
    assert.match(await r.page.textContent('.det .dl'), /אין מידע על שעות הפעילות/);
    await done(r);
    const fri = DATA.find(p => p.fri && !(p.g && p.g.periods));
    const r2 = await go('/?p=' + fri.u, { viewport: PHONE, time: TUE });
    assert.match(await r2.page.textContent('.det'), /פתוח בליל שישי \(לפי המאגר\), השעות לא ידועות/);
    await done(r2);
  });
  test('no "(מנהג חב״ד)" anywhere; Friday candle-lighting line present', async () => {
    const r = await go('/?p=565847f', { viewport: PHONE, time: FRI });
    await mapReady(r.page); await r.page.waitForTimeout(200);
    let txt = await r.page.textContent('body');
    assert.match(txt, /הדלקת נרות בדלתון ביום שישי: \d\d:\d\d/);
    await r.page.click('#back'); await r.page.click('#ctaCity'); await r.page.selectOption('#cSel', 'ירושלים'); await r.page.click('#cOk');
    txt += await r.page.textContent('body');
    assert.match(txt, /הדלקת נרות בירושלים היום: \d\d:\d\d/);
    const html = await r.page.content();
    assert.ok(!/מנהג/.test(txt) && !/מנהג/.test(html), 'no minhag text');
    await done(r);
  });
});

// ================= offline / install =================
describe('offline and install', () => {
  test('offline bar appears when the connection drops and goes when it returns', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    assert.equal(await r.page.isVisible('#offl'), false);
    await r.ctx.setOffline(true);
    await r.page.waitForSelector('#offl', { state: 'visible' });
    assert.match(await r.page.textContent('#offl'), new RegExp('אין חיבור\\. מוצג המידע השמור מ־' + UPDATED));
    await r.ctx.setOffline(false);
    await r.page.waitForSelector('#offl', { state: 'hidden' });
    await done(r);
  });
  test('install card: not on the first day, shown on the second with a prompt, "לא" hides it for good', async () => {
    const fire = page => page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__prompted = (window.__prompted || 0) + 1; }; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); dispatchEvent(e); });
    const r1 = await go('/', { viewport: PHONE, time: TUE });
    await fire(r1.page);
    assert.equal(await r1.page.isVisible('.instc'), false, 'first day: no card');
    assert.ok(await r1.page.isVisible('#inst'), 'list-end install button when the browser offers it');
    await done(r1);
    const r = await go('/', { viewport: PHONE, time: TUE, ls: { kl3_v: JSON.stringify({ n: 1, d: 'Mon Nov 30 2026' }) } });
    assert.equal(await r.page.isVisible('.instc'), false, 'no card without a browser prompt (not iOS)');
    await fire(r.page);
    await r.page.waitForSelector('.instc');
    await r.page.click('#instY');
    assert.equal(await r.page.evaluate(() => window.__prompted), 1);
    await fire(r.page); await r.page.waitForSelector('.instc');
    await r.page.click('#instN');
    assert.equal(await r.page.isVisible('.instc'), false);
    await r.page.reload(); await r.page.waitForSelector('#sbody .item'); await fire(r.page);
    assert.equal(await r.page.isVisible('.instc'), false, 'declined: never again');
    await done(r);
  });
  test('install card on iPhone Safari from the second day (no browser prompt)', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, ua: IPHONE_UA, time: TUE, ls: { kl3_v: JSON.stringify({ n: 1, d: 'Mon Nov 30 2026' }) } });
    assert.ok(await r.page.isVisible('.instc'));
    await r.page.click('#instY');
    // an illustrated guide in a sheet that stays until closed, not a 2-second toast (S2-1, P2-4)
    await r.page.waitForSelector('#dlg.on');
    assert.equal(await r.page.textContent('#dlgT'), 'הוספה למסך הבית');
    assert.match(await r.page.textContent('#dlg'), /כפתור השיתוף[\s\S]*לוחצים קודם על ⋯[\s\S]*הוספה למסך הבית/, 'iOS 26: Share may be under ⋯');
    assert.ok(await r.page.locator('#dlg svg').count() >= 2, 'icons for the steps');
    await r.page.waitForTimeout(2600); assert.ok(await r.page.isVisible('#dlg.on'), 'still open');
    await r.page.click('#iosOk'); await r.page.waitForFunction(() => !document.getElementById('dlg').classList.contains('on'));
    // the list-end button opens the same guide
    await r.page.click('#inst'); await r.page.waitForSelector('#dlg.on');
    assert.equal(await r.page.textContent('#dlgT'), 'הוספה למסך הבית');
    await done(r);
  });
});

// ================= live data =================
describe('live data from GitHub', () => {
  const live = (mut, metaMut) => { const places = structuredClone(DATA); const meta = { ...META, rev: META.rev + 1, updated: '2026-11-30' }; mut && mut(places); metaMut && metaMut(meta); return { places, meta }; };
  const NEW = 'מקום בדיקה חי';
  const rename = a => { a[0].n = NEW; };
  async function applied(liveData) {
    const r = await go('/', { viewport: PHONE, time: TUE, waitLive: true, liveData });
    await typeQ(r.page, NEW);
    const n = await r.page.locator('#sbody .item').count();
    const foot = await r.page.textContent('.foot');
    return { r, n, foot };
  }
  test('newer rev and valid -> replaces the built-in copy', async () => {
    const { r, n, foot } = await applied(live(a => { rename(a); a[1].n = '<img src=x onerror="window.__xss=1">'; }));
    assert.equal(n, 1); assert.match(foot, /30 בנובמבר 2026/);
    await typeQ(r.page, 'img src');
    assert.equal(await r.page.evaluate(() => window.__xss), undefined, 'names are escaped');
    assert.match(await r.page.textContent('#sbody .item .nm'), /<img/);
    await done(r);
  });
  for (const [why, data] of [
    ['same rev', live(rename, m => { m.rev = META.rev; })],
    ['older rev', live(rename, m => { m.rev = META.rev - 1; })],
    ['one row with an unknown kashrut group', live(a => { rename(a); a[5].hc = 'other'; })],
    ['one row with a bad hours period', live(a => { rename(a); a.find(p => p.g && p.g.periods).g.periods.push([7, 0, 0, 1, 0, 0]); })],
    ['duplicate ids', live(a => { rename(a); a[3].u = a[4].u; })],
    ['too few rows', live(a => { rename(a); a.length = 50; })],
    ['meta.rev as text', live(rename, m => { m.rev = String(META.rev + 1); })],
    ['meta.updated malformed', live(rename, m => { m.updated = '30.11.2026'; })],
    ['places not JSON', { places: '<html>rate limited</html>', meta: { ...META, rev: META.rev + 1 } }],
  ]) test('rejected: ' + why, async () => {
    const { r, n, foot } = await applied(data);
    assert.equal(n, 0, 'built-in copy kept'); assert.match(foot, new RegExp(UPDATED));
    await done(r, { allowNetErrors: true });
  });
  test('GitHub unreachable -> built-in copy, no page errors', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE, liveData: null });
    await r.page.waitForTimeout(500);
    assert.equal(await sub(r.page), nPl(restaurants.length));
    await done(r, { allowNetErrors: true });
  });
});

// ================= map style =================
describe('map style', () => {
  for (const name of ['light', 'dark']) test(name + '.json loads in MapLibre with every layer resolved', { skip: !vendorPresent() && 'dist/vendor missing (scripts/fetch_vendor.sh)' }, async () => {
    const r = await go('/', { blank: true });
    const res = await r.page.evaluate(async name => {
      const ml = await import('/vendor/maplibre-gl.mjs');
      const style = await (await fetch('/map-style/' + name + '.json')).json();
      const errors = [];
      const map = new ml.Map({ container: 'm', style: '/map-style/' + name + '.json', center: [34.8, 32.08], zoom: 13, attributionControl: false });
      map.on('error', e => errors.push(String(e.error && e.error.message || e)));
      await new Promise(res => { map.on('load', res); setTimeout(res, 10000); });
      const got = map.getStyle();
      const srcs = Object.keys(got.sources || {});
      const unresolved = style.layers.filter(l => l.source && !srcs.includes(l.source)).map(l => l.id);
      const missing = style.layers.map(l => l.id).filter(id => !map.getLayer(id));
      return { loaded: map.isStyleLoaded(), n: style.layers.length, got: got.layers.length, unresolved, missing, errors };
    }, name);
    assert.deepEqual(res.errors, []); assert.deepEqual(res.unresolved, []); assert.deepEqual(res.missing, []);
    assert.equal(res.got, res.n); assert.ok(res.loaded);
    await done(r);
  });
  test('app picks the dark style in dark mode', { skip: !vendorPresent() && 'dist/vendor missing' }, async () => {
    const r = await go('/', { viewport: PHONE, dark: true, time: TUE });
    await mapReady(r.page);
    assert.ok(r.log.req.some(u => u.endsWith('/map-style/dark.json')) && !r.log.req.some(u => u.endsWith('/map-style/light.json')));
    await done(r);
  });
});

// ================= layout, tap targets, focus, motion =================
describe('layout and accessibility', () => {
  for (const [label, o] of [['phone light', { viewport: PHONE, mobile: true }], ['phone dark', { viewport: PHONE, mobile: true, dark: true }], ['desktop', { viewport: DESK }]]) {
    test('no horizontal overflow – ' + label + ' (list, card, filter sheet, Friday)', async () => {
      const r = await go('/', { ...o, time: FRI });
      const { page } = r; const found = []; await mapReady(page);
      if (o.mobile) await halfSheet(page);
      found.push(...(await page.evaluate(overflowProbe)).map(x => 'list: ' + x));
      await page.click('#cFri'); found.push(...(await page.evaluate(overflowProbe)).map(x => 'friday: ' + x)); await page.click('#cFri');
      // a card with the longest kashrut text
      const longest = DATA.filter(p => p.k.startsWith('מסעדה')).sort((a, b) => b.h.length - a.h.length)[0];
      await typeQ(page, longest.n); await page.click('#sbody .item');
      await page.waitForSelector('.det'); found.push(...(await page.evaluate(overflowProbe)).map(x => 'card: ' + x));
      await page.click('#back'); await page.click('#fBtn'); await page.waitForSelector('#dlg.on'); await page.waitForTimeout(300);
      found.push(...(await page.evaluate(overflowProbe)).map(x => 'filter: ' + x));
      assert.deepEqual(found, []);
      await done(r);
    });
  }
  for (const [label, o] of [['phone', { viewport: PHONE, mobile: true }], ['desktop', { viewport: DESK }]]) {
    test('tap targets >= 44px – ' + label, async () => {
      const r = await go('/', { ...o, time: FRI });
      const { page } = r; await mapReady(page);
      if (o.mobile) await halfSheet(page);
      await page.waitForTimeout(400);
      let small = await page.evaluate(tapProbe);
      await page.click('#sbody .item'); await page.waitForSelector('.det'); await page.waitForTimeout(400);
      small = small.concat(await page.evaluate(tapProbe));
      await page.click('#back'); await page.click('#fBtn'); await page.waitForSelector('#dlg.on'); await page.waitForTimeout(400);
      small = small.concat(await page.evaluate(tapProbe));
      // map attribution links are inline text (WCAG 2.5.8 inline exception); reported separately in docs/qa
      const real = small.filter(x => !x.inAttr);
      assert.deepEqual([...new Map(real.map(x => [x.el + x.text, x])).values()], []);
      await done(r);
    });
  }
  test('keyboard: every tab stop shows a visible focus indicator (desktop)', async () => {
    const r = await go('/', { viewport: DESK, time: TUE });
    const { page } = r; await mapReady(page);
    const bad = [];
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate(() => {
        const el = document.activeElement; if (!el || el === document.body) return null;
        const cs = getComputedStyle(el), ring = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2;
        const within = el.closest('.sbar') && /0px 0px 0px 2px/.test(getComputedStyle(el.closest('.sbar')).boxShadow);
        return { ok: ring || within, el: el.tagName + (el.id ? '#' + el.id : '') + '.' + (typeof el.className === 'string' ? el.className : ''), text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 25) };
      });
      if (f && !f.ok) bad.push(f);
    }
    assert.deepEqual(bad, []);
    await done(r);
  });
  test('reduced motion: no sheet/dialog transitions', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, reduced: true, time: TUE });
    const d = await r.page.evaluate(() => ['sheet', 'dlg', 'toast'].map(id => getComputedStyle(document.getElementById(id)).transitionDuration));
    assert.ok(d.every(x => x.split(',').every(v => parseFloat(v) === 0)), d.join('|'));
    await done(r);
  });
});

// ================= stage 2, map-ux (S2-1): AUDIT P1-8…P1-16, P2-3/4/6 =================
describe('S2-1 map-ux', () => {
  const back = async (page, until) => { await page.evaluate(() => history.back()); await page.waitForFunction(until); await page.waitForTimeout(150); };
  const isCard = () => !!document.querySelector('#sbody .det'), isList = () => !!document.querySelector('#sbody .item') && !document.querySelector('#sbody .det');
  const exactP = p => !!(p.g && p.g.loc) && p.g.prec !== 'street' && !(p.g.q || []).includes('approx-loc');

  test('P1-8 Back closes the card, not the app; repeated open/close adds no entries', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    const { page } = r; const len0 = await page.evaluate(() => history.length);
    await halfSheet(page);
    await page.click('#sbody .item'); await page.waitForSelector('.det');
    assert.equal(await page.evaluate(() => history.length), len0 + 1, 'one entry for the card');
    await back(page, () => !document.querySelector('#sbody .det'));
    assert.ok(await page.evaluate(isList), 'list shown again');
    assert.equal(await page.evaluate(() => location.href), ORIGIN + '/', 'still in the app');
    for (let i = 0; i < 4; i++) { await page.click('#sbody .item'); await page.waitForSelector('.det'); await page.click('#back'); await page.waitForSelector('#sbody .item'); await page.waitForTimeout(80); }
    await page.click('#sbody .item'); await page.waitForSelector('.det'); await page.keyboard.press('Escape'); await page.waitForSelector('#sbody .item'); await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => history.length), len0 + 1, 'no history spam');
    assert.equal(await page.evaluate(() => (history.state && history.state.kd) | 0), 0, 'back on the base entry');
    await done(r);
  });
  test('P1-8 Back closes a dialog first, then the card under it; forward reopens the card', async () => {
    const r = await go('/', { viewport: DESK, time: TUE });
    const { page } = r;
    await page.click('#sbody .item'); await page.waitForSelector('.det'); const nm = await page.textContent('.det h3');
    await page.click('#cWhen'); await page.waitForSelector('#dlg.on');
    await back(page, () => !document.getElementById('dlg').classList.contains('on'));
    assert.ok(await page.evaluate(isCard), 'card still open under the closed dialog');
    await back(page, () => !document.querySelector('#sbody .det'));
    await page.evaluate(() => history.forward()); await page.waitForSelector('.det');
    assert.equal(await page.textContent('.det h3'), nm, 'forward = the same card');
    await done(r);
  });
  test('P1-8 a filter change inside the dialog closes the card: both entries go away', async () => {
    const r = await go('/', { viewport: DESK, time: TUE });
    const { page } = r; const len0 = await page.evaluate(() => history.length);
    await page.click('#sbody .item'); await page.waitForSelector('.det');
    await page.click('#fBtn'); await page.waitForSelector('#dlg.on');
    await page.click('#dlg [data-hc="chabad"]'); await page.click('#fOk');
    await page.waitForSelector('#sbody .item'); await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => (history.state && history.state.kd) | 0), 0);
    assert.ok(await page.evaluate(() => history.length) <= len0 + 2);
    await done(r);
  });
  test('P1-8 shared link ?p=: Back goes to the list (address stays clean)', async () => {
    const r = await go('/?p=347ac19', { viewport: PHONE, mobile: true, time: TUE });
    const { page } = r;
    assert.ok(await page.evaluate(isCard));
    await back(page, () => !document.querySelector('#sbody .det'));
    assert.ok(await page.evaluate(isList));
    assert.equal(await page.evaluate(() => location.pathname + location.search), '/');
    await done(r);
  });
  test('P1-8 phone sheet at full height: Back lowers it', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    const { page } = r;
    const ty = () => page.evaluate(() => document.getElementById('sheet').style.transform);
    await page.evaluate(() => { document.getElementById('sbody').scrollTop = 10; }); await page.waitForTimeout(400);
    assert.equal(await ty(), 'translateY(0px)', 'full');
    await back(page, () => document.getElementById('sheet').style.transform !== 'translateY(0px)');
    assert.equal(await page.evaluate(() => location.href), ORIGIN + '/');
    await done(r);
  });

  test('P1-9 chosen town (no GPS): no walking time, town rows without distance, others whole km from the centre', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    const { page } = r;
    await page.click('#ctaCity'); await page.selectOption('#cSel', 'צפת'); await page.click('#cOk');
    const rows = await page.$$eval('#sbody .item', a => a.map(x => ({ u: x.dataset.u, ds: x.querySelector('.ds').textContent })));
    assert.ok(rows.length > 10);
    for (const x of rows) {
      const p = DATA.find(q => q.u === x.u);
      assert.ok(!/הליכה/.test(x.ds), 'no walking time from a town centre: ' + x.ds);
      if (p.c === 'צפת') assert.equal(x.ds, '', p.n); else assert.match(x.ds, /^\d+ ק״מ$/, p.n);
    }
    await done(r);
  });
  test('S2 review #5: distance from a town centre says "ממרכז <ישוב>" wherever no heading says it (card, name sort, Friday)', async () => {
    const cityRow = /^\d+ ק״מ ממרכז צפת$/;
    // name sort: no section headings
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE, ls: { kl3_f: JSON.stringify({ city: 'צפת', sort: 'name' }) } });
    const rows = await r.page.$$eval('#sbody .item', a => a.map(x => ({ u: x.dataset.u, ds: x.querySelector('.ds').innerText.replace(/\s+/g, ' ').trim() })));
    assert.equal(await r.page.$$eval('#sbody .sec-h:has-text("ממרכז")', a => a.length), 0);
    let outside = rows.filter(x => DATA.find(q => q.u === x.u).c !== 'צפת');
    assert.ok(outside.length > 0);
    for (const x of outside) assert.match(x.ds, cityRow, x.u);
    // card of a place around the town
    await r.page.click(`#sbody .item[data-u="${outside[0].u}"]`); await r.page.waitForSelector('.det');
    assert.match(await r.page.textContent('.det .row'), /\d+ ק״מ ממרכז צפת/);
    await done(r);
    // Friday mode: no headings either
    const r2 = await go('/', { viewport: PHONE, mobile: true, time: FRI, ls: { kl3_f: JSON.stringify({ city: 'צפת' }) } });
    await r2.page.click('#cFri'); await r2.page.waitForFunction(() => document.getElementById('sTitle').textContent === 'פתוח בשישי');
    const fr = await r2.page.$$eval('#sbody .item', a => a.map(x => ({ u: x.dataset.u, ds: x.querySelector('.ds').innerText.replace(/\s+/g, ' ').trim() })));
    outside = fr.filter(x => x.ds && DATA.find(q => q.u === x.u).c !== 'צפת');
    assert.ok(outside.length > 0);
    for (const x of outside) assert.match(x.ds, cityRow, x.u);
    await done(r2);
  });
  test('P1-9 near me: approximate places say "בערך" (or the town) and come after exact ones in their band', async () => {
    const geo = { latitude: 31.7525, longitude: 34.7712 }; // Kiryat Malachi: two places there have only the town
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE, geo });
    const { page } = r;
    await page.waitForFunction(() => document.getElementById('sTitle').textContent === 'קרוב אליך');
    await page.click('#more'); await page.click('#more');
    const secs = await page.evaluate(() => { const out = []; let cur = null; for (const el of document.querySelectorAll('#sbody .sec-h, #sbody .item')) { if (el.classList.contains('sec-h')) { cur = { h: el.textContent, rows: [] }; out.push(cur); } else if (el.classList.contains('item') && cur) cur.rows.push({ u: el.dataset.u, ds: el.querySelector('.ds').textContent }); } return out; });
    let approxSeen = 0;
    for (const s of secs.filter(s => /הליכה|ק״מ|רחוק/.test(s.h))) {
      let afterApprox = false;
      for (const x of s.rows) {
        const p = DATA.find(q => q.u === x.u);
        if (exactP(p)) { assert.ok(!afterApprox, `exact ${p.n} after an approximate place in "${s.h}"`); assert.ok(!/בערך/.test(x.ds), x.ds); }
        else { afterApprox = true; approxSeen++; assert.match(x.ds, /^(בערך [\d.]+ ק״מ|ב.+)$/, p.n + ': ' + x.ds); assert.ok(!/הליכה/.test(x.ds)); }
      }
      if (s.h === 'במרחק הליכה') assert.ok(s.rows.every(x => exactP(DATA.find(q => q.u === x.u))), 'walking band: exact places only');
    }
    assert.ok(approxSeen >= 2, 'approximate places checked: ' + approxSeen);
    await done(r);
  });
  test('P1-9 card: approximate location said at the top; no street -> "אין כתובת במאגר"', async () => {
    const r = await go('/?p=d5c9ab7', { viewport: PHONE, mobile: true, time: TUE }); // town only, has a street
    assert.match(await r.page.textContent('.det .addr + .src'), /המיקום במפה משוער \(לפי מרכז הישוב\)/);
    await done(r);
    const noStreet = DATA.find(p => !p.s && !(p.g && p.g.loc));
    const r2 = await go('/?p=' + noStreet.u, { viewport: PHONE, mobile: true, time: TUE });
    assert.equal(await r2.page.textContent('.det .addr'), noStreet.c + ' · אין כתובת במאגר');
    await done(r2);
    const street = DATA.find(p => p.g && p.g.prec === 'street');
    const r3 = await go('/?p=' + street.u, { viewport: PHONE, mobile: true, time: TUE });
    assert.match(await r3.page.textContent('.det .addr + .src'), /המיקום במפה משוער \(ברמת הרחוב\)/);
    await done(r3);
  });

  test('P1-10 open-now count follows the town view and matches the list header', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    const { page } = r;
    await page.click('#ctaCity'); await page.selectOption('#cSel', 'צפת'); await page.click('#cOk');
    const c = cityLL('צפת'), view = restaurants.filter(p => p.c === 'צפת' || (LLof(p) && km(c, LLof(p)) <= 12));
    const openN = view.filter(p => /[ys]/.test(st(p, TUE).s)).length;
    assert.ok(openN < restaurants.filter(p => /[ys]/.test(st(p, TUE).s)).length);
    assert.equal(await page.textContent('#cOpenT'), 'פתוח עכשיו · ' + openN);
    await page.click('#cOpen');
    assert.match(await sub(page), new RegExp('^' + openN + ' פתוחים'));
    assert.equal(await page.textContent('#cOpenT'), 'פתוח עכשיו · ' + openN, 'same number with the chip on');
    await typeQ(page, 'פיצה');
    const pz = view.filter(p => /[ys]/.test(st(p, TUE).s) && hay(p).includes(L.normText('פיצה'))).length;
    assert.equal(await page.textContent('#cOpenT'), 'פתוח עכשיו · ' + pz, 'and the search');
    await done(r);
  });

  test('P1-11 periodic refresh keeps focus and list scroll', async () => {
    const r = await go('/', { viewport: DESK, time: TUE, clockInstall: true });
    const { page } = r;
    await page.evaluate(() => { const sb = document.getElementById('sbody'); sb.querySelectorAll('.item')[6].focus(); sb.scrollTop = 300; });
    const foc = () => page.evaluate(() => document.activeElement.classList.contains('item') ? document.activeElement.querySelector('.nm').textContent + '|' + document.activeElement.dataset.id : 'not an item: ' + document.activeElement.tagName);
    const u = await foc(), y = await page.evaluate(() => document.getElementById('sbody').scrollTop);
    assert.match(u, /\|\d+$/);
    const marker = await page.evaluate(() => { document.querySelector('#sbody .item').__old = 1; return 1; });
    await page.clock.runFor(61000);
    assert.equal(await page.evaluate(() => !!document.querySelector('#sbody .item').__old), false, 'the list was rendered again');
    assert.equal(await foc(), u, 'focus on the same place');
    assert.equal(await page.evaluate(() => document.getElementById('sbody').scrollTop), y, 'scroll kept');
    assert.ok(marker);
    await done(r);
  });
  test('P1-11 refresh with an open card and with the search caret', async () => {
    const r = await go('/', { viewport: DESK, time: TUE, clockInstall: true });
    const { page } = r;
    await page.click('#sbody .item'); await page.waitForSelector('.det'); const nm = await page.textContent('.det h3');
    await page.focus('#share');
    await page.evaluate(() => document.querySelector('.det').__old = 1);
    await page.clock.runFor(61000);
    assert.equal(await page.evaluate(() => !!document.querySelector('.det').__old), false, 'the card was refreshed');
    assert.equal(await page.textContent('.det h3'), nm, 'card stays open');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'share');
    await page.click('#back'); await page.waitForSelector('#sbody .item');
    await page.focus('#q'); await page.keyboard.type('פיצה צפת'); await page.clock.runFor(300);
    await page.evaluate(() => document.getElementById('q').setSelectionRange(2, 4));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // returning to the app refreshes too
    await page.clock.runFor(61000);
    assert.deepEqual(await page.evaluate(() => [document.activeElement.id, document.getElementById('q').selectionStart, document.getElementById('q').selectionEnd]), ['q', 2, 4]);
    await done(r);
  });

  test('search typos: one-letter mistakes and sound-alike letters, with a note; exact words stay exact', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    const { page } = r;
    const pizza = search('פיצה').length;
    for (const q of ['פציה', 'פיזה']) {
      await typeQ(page, q);
      assert.match(await page.textContent('#sbody .note'), /לא נמצאה התאמה מדוייקת ל״.+״\. מוצגות תוצאות דומות\./);
      const fs = await page.$$eval('#sbody .item', a => a.slice(0, 20).map(x => x.dataset.u));
      assert.ok(fs.every(u => hay(DATA.find(p => p.u === u)).includes('פיצה')), q + ': closest (pizza) first');
      assert.ok(+((await sub(page)).match(/\d+/) || [0])[0] >= pizza, q);
    }
    await typeQ(page, 'שושי'); // ס/ש sound alike
    const su = await page.$$eval('#sbody .item', a => a.map(x => x.dataset.u));
    assert.ok(su.length >= search('סושי').length);
    assert.ok(su.slice(0, search('סושי').length).every(u => hay(DATA.find(p => p.u === u)).includes('סושי')), 'sushi first');
    await typeQ(page, 'פיצה');
    assert.equal(await page.locator('#sbody .note:has-text("התאמה מדוייקת")').count(), 0, 'no note for an exact word');
    assert.equal(await sub(page), nPl(pizza));
    await typeQ(page, 'פיתה'); // found exactly somewhere: never widened to 'פיצה'
    assert.equal(await sub(page), nPl(search('פיתה').length));
    await done(r);
  });

  test('empty list offers ways out with real counts (no dead buttons)', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    const { page } = r;
    await page.click('#ctaCity'); await page.selectOption('#cSel', 'צפת'); await page.click('#cOk');
    const far = restaurants.find(p => p.c === 'אשדוד' && search(p.n).every(q => q.c !== 'צפת' && km(cityLL('צפת'), LLof(q) || cityLL(q.c)) > 12));
    await typeQ(page, far.n);
    assert.match(await page.textContent('#sbody .empty'), /לא נמצאו מקומות/);
    const btns = await page.$$eval('#sbody [data-widen]', a => a.map(x => x.textContent));
    assert.ok(btns.some(t => /^חיפוש בכל הארץ · \d+$/.test(t)), btns.join('|'));
    const n = +btns.find(t => t.startsWith('חיפוש בכל הארץ')).match(/\d+$/)[0];
    await page.click('#sbody [data-widen]:has-text("חיפוש בכל הארץ")');
    assert.equal(await sub(page), nPl(n)); assert.equal(await title(page), 'מקומות כשרים');
    await typeQ(page, 'קקקזזז');
    for (const b of await page.$$eval('#sbody [data-widen]', a => a.map(x => x.textContent))) assert.match(b, / · [1-9]\d*$/, 'every offer has results');
    assert.ok(await page.isVisible('#clr'));
    await done(r);
  });
  test('S2 review wording: the meat/dairy reset says "כל הסוגים (בשרי, חלבי ופרווה)"', async () => {
    // a dairy-only place searched by name with only "בשרי" on: the way out resets the type filter
    const p = restaurants.find(x => x.t.length === 1 && x.t[0] === 'חלבי' && search(x.n).every(q => !q.t.includes('בשרי')));
    const r = await go('/', { viewport: PHONE, time: TUE, ls: { kl3_f: JSON.stringify({ t: ['בשרי'] }) } });
    await typeQ(r.page, p.n);
    const btns = await r.page.$$eval('#sbody [data-widen]', a => a.map(x => x.textContent));
    assert.ok(btns.some(t => /^כל הסוגים \(בשרי, חלבי ופרווה\) · \d+$/.test(t)), btns.join('|'));
    await done(r);
  });

  test('"מתי?" quick picks: never in the past, none on Friday evening', async () => {
    const picks = async t => { const r = await go('/', { viewport: PHONE, time: t }); await r.page.click('#cWhen'); await r.page.waitForSelector('#dlg.on'); const a = await r.page.$$eval('#dlg [data-at], #dlg [data-now]', x => x.map(b => b.textContent)); await done(r); return a; };
    assert.deepEqual(await picks(TUE), ['עכשיו', 'שישי בבוקר 09:00', 'שישי בצהריים 12:00', 'היום בערב 19:00']);
    assert.deepEqual(await picks(TUE_NIGHT), ['עכשיו', 'שישי בבוקר 09:00', 'שישי בצהריים 12:00']);
    assert.deepEqual(await picks(FRI), ['עכשיו'], 'Friday 12:00: the morning has passed, no Friday evening');
    assert.deepEqual(await picks(il(2026, 11, 27, 8, 0)), ['עכשיו', 'היום בבוקר 09:00', 'היום בצהריים 12:00']);
  });
  test('P1-13 one name per thing: kind "מקומות אוכל", food type labels as on the chips', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    await r.page.click('#fBtn'); await r.page.waitForSelector('#dlg.on');
    assert.equal((await r.page.textContent('#dlg [data-kind="מסעדה"]')).trim(), 'מקומות אוכל');
    for (const [f, label] of [['מסעדה', 'מסעדות'], ['מאפייה וקונדיטוריה', 'מאפיות'], ['המבורגר וגריל', 'בשרים וגריל']]) {
      assert.equal((await r.page.textContent(`#dlg [data-food="${f}"]`)).trim(), label);
      assert.equal((await r.page.textContent(`.chip[data-f="${f}"]`)).trim(), label);
    }
    await done(r);
  });

  test('P2-3 hours table: 07:00 format, whole day = "פתוח 24 שעות", today line on top', async () => {
    const p = DATA.find(x => x.u === '347ac19');
    assert.ok(p.g.week.some(w => /0:00–24:00/.test(w)));
    const r = await go('/?p=347ac19', { viewport: PHONE, mobile: true, time: TUE });
    const hrs = await r.page.textContent('.det .hrs');
    assert.match(hrs, /פתוח 24 שעות/); assert.ok(!/(^|[^\d])\d:\d\d/.test(hrs), hrs);
    assert.match(await r.page.textContent('.det .dl h4'), /^שעות פתיחה · היום: /);
    await done(r);
  });
  test('P2-6 privacy line in the footer', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    assert.match(await r.page.textContent('.foot'), /המיקום שלך משמש רק במכשיר, לחישוב המרחק\. הוא לא נשלח ולא נשמר\. אריחי המפה של האזור שבמסך נטענים מ-OpenFreeMap, והנתונים מ-GitHub\. אין מעקב ואין פרסומות\./);
    await done(r);
  });

  test('live data: meta first, places only when rev went up; a new town from cities.json gets its centre; aka keeps old links', async () => {
    const r0 = await go('/', { viewport: PHONE, time: TUE, waitLive: true });
    assert.ok(!r0.log.req.some(u => u.endsWith('/places.json')), 'same rev: places.json not downloaded');
    await done(r0);
    const places = structuredClone(DATA), cities = { ...CITIES, 'ישוב בדיקה': [32.5, 35.0] };
    const old = places[2].u; places[2].u = 'abcdef12'; places[2].aka = [old]; places[2].c = 'ישוב בדיקה'; places[2].n = 'מקום אוחד';
    const live = { places, cities, meta: { ...META, rev: META.rev + 1, updated: '2026-11-30' } };
    const r = await go('/?p=' + old, { viewport: PHONE, time: TUE, waitLive: true, liveData: live, ls: { kl3_fav: JSON.stringify([old]) } });
    const { page } = r;
    await page.waitForFunction(() => document.querySelector('.det h3') && document.querySelector('.det h3').textContent === 'מקום אוחד');
    assert.equal(await page.getAttribute('#fav', 'aria-pressed'), 'true', 'favourite under the old id is still a favourite');
    assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('kl3_fav'))), ['abcdef12'], 'stored id migrated');
    await page.click('#back'); await page.click('#ctaCity'); await page.selectOption('#cSel', 'ישוב בדיקה'); await page.click('#cOk');
    assert.equal(await title(page), 'ישוב בדיקה והסביבה');
    assert.ok((await names(page)).includes('מקום אוחד'));
    await done(r);
  });

  test('P1-12 map: places with only a town are one badge per town; markers survive a map move; list hover lifts the marker', { skip: !vendorPresent() && 'needs the GL map' }, async () => {
    const r = await go('/', { viewport: DESK, time: TUE, reduced: true });
    const { page } = r; await mapReady(page);
    await page.click('#fBtn'); await page.waitForSelector('#dlg.on'); await page.selectOption('#fCity', 'קריית מלאכי'); await page.keyboard.press('Escape');
    const townOnly = DATA.filter(p => p.c === 'קריית מלאכי' && !(p.g && p.g.loc) && p.k.startsWith('מסעדה'));
    const nTown = String(townOnly.length); assert.ok(townOnly.length >= 2, 'the data has town-only places in קריית מלאכי');
    await page.waitForFunction(n => [...document.querySelectorAll('#map .mk.ap')].some(e => e.textContent.trim() === n), nTown, { timeout: 8000 });
    const lbl = await page.$$eval('#map .mkw', a => a.map(x => x.textContent));
    assert.ok(lbl.some(t => t.includes(nTown + ' מקומות בקריית מלאכי')), 'town badge label');
    assert.deepEqual(await page.$$eval('#map .mkw.tw', a => a.map(w => [getComputedStyle(w).zIndex, getComputedStyle(w.querySelector('.mkl')).backgroundColor !== 'rgba(0, 0, 0, 0)'])), [['4', true]], 'S4-1: the town label sits above nearby markers, on a backing');
    await page.evaluate(() => document.querySelectorAll('#map .maplibregl-marker').forEach(m => { m.__keep = 1; }));
    await page.focus('#map canvas'); await page.keyboard.press('ArrowUp'); await page.waitForTimeout(600);
    const kept = await page.evaluate(() => { const a = [...document.querySelectorAll('#map .maplibregl-marker')]; return [a.filter(m => m.__keep).length, a.length]; });
    assert.ok(kept[0] > 0 && kept[0] >= kept[1] - 3, 'markers reused after a move: ' + kept);
    const p = DATA.find(x => x.c === 'קריית מלאכי' && exactP(x) && x.k.startsWith('מסעדה') && st(x, TUE).s !== 'x');
    await page.hover(`#sbody .item[data-u="${p.u}"]`);
    await page.waitForFunction(() => document.querySelector('#map .mkw.hov'), null, { timeout: 3000 });
    assert.equal(await page.$$eval('#map .mkw.hov', a => a.length), 1, 'hovered row lifts one marker');
    assert.deepEqual(await page.$eval('#map .mkw.hov .mk', m => [getComputedStyle(m).scale, m.style.scale]), ['1.3', ''], 'S4-1: enlarged by CSS (.mkw.hov .mk, --mk-hov), no inline scale');
    await page.mouse.move(5, 790); await page.waitForFunction(() => !document.querySelector('#map .mkw.hov'));
    await done(r);
  });
});

// ================= stage 2 QA (docs/qa/stage2.md) =================
// Known bugs are `todo`: they run and report, but do not fail CI. When a bug is fixed, remove its `todo`.
// QA2-2 … QA2-8 were fixed in S2-6: their tests guard now.
describe('stage 2 QA', () => {
  const PHONE360 = { width: 360, height: 640 };
  const SAT_NIGHT = il(2026, 11, 28, 20, 0), FRI_EVE = il(2026, 11, 27, 17, 0);
  const ae = page => page.evaluate(() => { const a = document.activeElement; return { body: !a || a === document.body, inCard: !!(a && a.closest && a.closest('.det')), u: a && a.dataset ? a.dataset.u || '' : '' }; });

  test('QA2-2 keyboard: opening a card moves focus into it', async () => {
    const r = await go('/', { viewport: DESK, time: TUE });
    const { page } = r;
    await page.focus('#sbody .item'); await page.keyboard.press('Enter'); await page.waitForSelector('.det'); await page.waitForTimeout(150);
    const f = await ae(page);
    assert.ok(f.inCard, 'focus is on the card (heading or "חזרה לרשימה"), not lost on <body>');
    await done(r);
  });
  test('QA2-2 keyboard: closing a card (Esc or "חזרה לרשימה") returns focus to its row', async () => {
    const r = await go('/', { viewport: DESK, time: TUE });
    const { page } = r;
    await page.focus('#sbody .rows > li:nth-of-type(3) .item'); const u = await page.evaluate(() => document.activeElement.dataset.u);
    await page.keyboard.press('Enter'); await page.waitForSelector('.det');
    await page.keyboard.press('Escape'); await page.waitForSelector('#sbody .item'); await page.waitForTimeout(150);
    assert.equal((await ae(page)).u, u, 'Esc: focus back on the row');
    await page.focus(`#sbody .item[data-u="${u}"]`); await page.keyboard.press('Enter'); await page.waitForSelector('.det');
    await page.focus('#back'); await page.keyboard.press('Enter'); await page.waitForSelector('#sbody .item'); await page.waitForTimeout(150);
    assert.equal((await ae(page)).u, u, '"חזרה לרשימה": focus back on the row');
    await done(r);
  });
  test('QA2-3 "מתי?" day + hour: no hour that has passed today, no Friday hour from 14:00 (Shabbat)', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE_NIGHT });
    const { page } = r;
    await page.click('#cWhen'); await page.waitForSelector('#dlg.on');
    const enabled = () => page.$$eval('#wTime option', o => o.filter(x => !x.disabled).map(x => +x.value));
    const today = await enabled();
    assert.ok(today.every(m => m >= 23 * 60 + 30), 'Tuesday 23:30, today: offered ' + today.slice(0, 3).map(m => m / 60));
    await page.click('#dlg [data-day]:text-is("שישי")');
    const fri = await enabled();
    assert.ok(fri.every(m => m < 14 * 60), 'Friday: no hour from 14:00, offered up to ' + Math.max(...fri) / 60);
    await done(r);
  });
  test('QA2-4 Back after a reload with a card and a dialog open does not open a card', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    const { page } = r;
    await halfSheet(page);
    await page.click('#sbody .item'); await page.waitForSelector('.det');
    await page.click('#cWhen'); await page.waitForSelector('#dlg.on');
    await page.reload(); await page.waitForSelector('#sbody .item'); await page.waitForTimeout(300);
    await page.evaluate(() => history.back()); await page.waitForTimeout(600);
    assert.ok(!(await page.evaluate(() => !!document.querySelector('#sbody .det'))), 'Back after the reload opened a card');
    await done(r);
  });
  test('QA2-5 open-now header never says "0 פתוחים"', async () => {
    const r = await go('/', { viewport: PHONE, time: il(2026, 12, 1, 3, 0) });
    const { page } = r;
    await page.click('#cOpen'); await typeQ(page, 'סושי');
    const s = await sub(page);
    assert.ok(!/^0 /.test(s), 'header: ' + s);
    await done(r);
  });
  test('QA2-6 "מתי?": the day "הצגה" will use is marked; on Motzei Shabbat "היום" is offered', async () => {
    for (const t of [TUE, SAT_NIGHT]) {
      const r = await go('/', { viewport: PHONE, time: t });
      const { page } = r;
      await page.click('#cWhen'); await page.waitForSelector('#dlg.on');
      const on = await page.$$eval('#dlg [data-day].on', a => a.map(x => x.textContent));
      assert.deepEqual(on, ['היום'], 'marked day at ' + t.toISOString());
      await done(r);
    }
  });
  test('QA2-7 search: the spelling "ירושלם" finds the Jerusalem places', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    await typeQ(r.page, 'ירושלם');
    const n = restaurants.filter(p => p.c === 'ירושלים').length;
    assert.ok((await r.page.locator('#sbody .item').count()) >= 40 && n > 40, 'expected the ' + n + ' Jerusalem places, got: ' + await sub(r.page));
    await done(r);
  });

  test('QA2-8 360px: the search placeholder is not cut ("…אוכל או רו")', async () => {
    const r = await go('/', { viewport: PHONE360, mobile: true, time: TUE });
    const fit = await r.page.evaluate(() => { const q = document.getElementById('q'), cs = getComputedStyle(q), c = document.createElement('canvas').getContext('2d');
      const ph = getComputedStyle(q, '::placeholder'); c.font = ph.fontWeight + ' ' + ph.fontSize + ' ' + ph.fontFamily; const w = c.measureText(q.placeholder).width;
      return { w: Math.ceil(w), box: Math.floor(q.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) }; });
    assert.ok(fit.w <= fit.box, 'placeholder ' + fit.w + 'px in a ' + fit.box + 'px field');
    await done(r);
  });

  // passing checks from the stage 2 sweep, kept as regression tests
  for (const dark of [false, true]) {
    test('360×640 ' + (dark ? 'dark' : 'light') + ': no overflow, tap targets >= 44px (list, "מתי?", town, filter, longest card)', async () => {
      const r = await go('/', { viewport: PHONE360, mobile: true, dark, time: FRI });
      const { page } = r; await mapReady(page); await halfSheet(page); await page.waitForTimeout(300);
      const found = [];
      const probe = async label => { found.push(...(await page.evaluate(overflowProbe)).map(x => label + ': ' + x)); found.push(...(await page.evaluate(tapProbe)).filter(x => !x.inAttr).map(x => label + ': small ' + x.el + ' ' + x.text + ' ' + x.w + 'x' + x.h)); };
      await probe('list');
      for (const [btn, label] of [['#cWhen', 'when'], ['#ctaCity', 'town'], ['#fBtn', 'filter']]) { await page.click(btn); await page.waitForSelector('#dlg.on'); await page.waitForTimeout(300); await probe(label); await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
      const longest = restaurants.slice().sort((a, b) => b.h.length - a.h.length)[0];
      await typeQ(page, longest.n); await page.click('#sbody .item'); await page.waitForSelector('.det'); await page.waitForTimeout(300); await probe('card');
      assert.deepEqual([...new Set(found)], []);
      await done(r);
    });
  }
  test('Friday after candle lighting and Motzei Shabbat: no candle banner, statuses from published hours, no errors', async () => {
    const r = await go('/', { viewport: PHONE, time: FRI_EVE, ls: { kl3_f: JSON.stringify({ open: false, hc: [], t: [], food: '', kind: 'מסעדה', city: 'ירושלים', sort: 'dist' }) } });
    const { page } = r;
    assert.equal(await page.locator('#sbody .shab').count(), 0, 'no candle-lighting banner after candle lighting');
    const nOpen = restaurants.filter(p => /[ys]/.test(st(p, FRI_EVE).s) && (p.c === 'ירושלים' || (cityLL(p.c) && LLof(p) && km(cityLL('ירושלים'), LLof(p)) <= 12))).length;
    assert.equal(await page.textContent('#cOpenT'), 'פתוח עכשיו' + (nOpen ? ' · ' + nOpen : ''));
    await page.click('#cWhen'); await page.waitForSelector('#dlg.on');
    assert.deepEqual(await page.$$eval('#dlg [data-at], #dlg [data-now]', x => x.map(b => b.textContent)), ['עכשיו'], 'no quick pick on Friday evening');
    await done(r);
    const r2 = await go('/', { viewport: PHONE, time: SAT_NIGHT });
    assert.equal(await r2.page.isVisible('#cFri'), false, '"פתוח בשישי" hidden on Saturday night');
    const all = restaurants.filter(p => /[ys]/.test(st(p, SAT_NIGHT).s)).length;
    assert.equal(await r2.page.textContent('#cOpenT'), 'פתוח עכשיו · ' + all);
    await done(r2);
  });
  test('privacy line, iPhone guide text, no "בקרוב" / "מנהג" / "בחצות" in the page', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE, ua: IPHONE_UA });
    const { page } = r; await halfSheet(page);
    assert.match(await page.textContent('.foot'), /פרטיות: המיקום שלך משמש רק במכשיר, לחישוב המרחק\. הוא לא נשלח ולא נשמר\. אריחי המפה של האזור שבמסך נטענים מ-OpenFreeMap, והנתונים מ-GitHub\. אין מעקב ואין פרסומות\./);
    await page.click('#inst'); await page.waitForSelector('#dlg.on');
    const g = await page.textContent('#dlg');
    for (const s of ['הוספה למסך הבית', 'לוחצים על כפתור השיתוף', 'אם הכפתור לא מופיע, לוחצים קודם על ⋯', 'בוחרים "הוספה למסך הבית"', 'לוחצים "הוספה"']) assert.ok(g.includes(s), 'guide: ' + s);
    const html = await page.content();
    assert.ok(!/בקרוב|מנהג|בחצות/.test(html));
    await done(r);
  });
});

// ================= S3-0: places with no published hours are never hidden or buried (owner request 26.11) =================
describe('S3-0 no-info places', () => {
  const exactP = p => !!(p.g && p.g.loc) && p.g.prec !== 'street' && !(p.g.q || []).includes('approx-loc');
  const NOINFO = 'אין מידע על שעות הפעילות';
  const sections = page => page.evaluate(() => { const out = []; let cur = null; for (const el of document.querySelectorAll('#sbody .sec-h, #sbody .item')) { if (el.classList.contains('sec-h')) { cur = { h: el.textContent, rows: [] }; out.push(cur); } else if (el.classList.contains('item') && cur) { const s = el.querySelector('.l3 [class^="st-"]'); cur.rows.push({ u: el.dataset.u, s: s ? s.className.slice(3) : '', t: s ? s.textContent : '' }); } } return out; });
  // a real Safed place with an exact point, open on Tuesday 12:30, loses its hours: the user stands next to it, so it is
  // closer than every open place; far open places ('רחוק יותר') must not come before it
  const live = () => { const places = structuredClone(DATA); const x = places.find(p => p.c === 'צפת' && p.k.startsWith('מסעדה') && exactP(p) && /[ys]/.test(st(p, TUE).s));
    delete x.g.periods; delete x.g.week; return { places, meta: { ...META, rev: META.rev + 1 }, x }; };

  test('near me + open now: a no-info place closer than the open ones is in "במרחק הליכה" right after the open ones', async () => {
    const { places, meta, x } = live();
    const geo = { latitude: x.g.loc.lat + 0.0003, longitude: x.g.loc.lng };
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE, geo, waitLive: true, liveData: { places, meta } });
    const { page } = r;
    await page.waitForFunction(() => document.getElementById('sTitle').textContent === 'קרוב אליך');
    await page.click('#cOpen');
    const R = places.filter(p => p.k.startsWith('מסעדה')), sts = R.map(p => L.statusAt(p, wall(TUE), false).s);
    const nO = sts.filter(s => /[ys]/.test(s)).length, nU = sts.filter(s => s === 'u').length;
    assert.equal(await sub(page), `${nO} פתוחים · ${nU} בלי מידע על שעות`, 'honest header');
    assert.equal(await page.textContent('#cOpenT'), 'פתוח עכשיו · ' + nO, 'chip counts open places only');
    const secs = await sections(page);
    const walk = secs.find(s => s.h === 'במרחק הליכה');
    assert.ok(walk, secs.map(s => s.h).join('|'));
    const row = walk.rows.find(q => q.u === x.u);
    assert.ok(row, 'the near no-info place is in the first page of the list, in the walking band');
    assert.equal(row.s, 'u'); assert.equal(row.t, NOINFO);
    // inside every band: open first, then no-info; never a closed place
    for (const s of secs) {
      const firstU = s.rows.findIndex(q => q.s === 'u');
      if (firstU >= 0) assert.ok(s.rows.slice(firstU).every(q => q.s === 'u'), 'open after no-info in ' + s.h);
      assert.ok(s.rows.every(q => /^[ysu]$/.test(q.s)), 'only open / no-info with the chip on: ' + s.h);
    }
    assert.equal(walk.rows.findIndex(q => q.s === 'u'), walk.rows.filter(q => q.s !== 'u').length, 'no-info right after the open ones');
    assert.ok((await page.$$eval('#sbody .note', a => a.map(n => n.textContent))).some(t => /אחרי הפתוחים בכל קבוצת מרחק/.test(t)), 'the open-now note says where the no-info places are');
    // map: the no-info place has its own muted marker (no open dot)
    if (vendorPresent() && await mapReady(page) === 'gl') {
      await page.waitForFunction(() => document.querySelector('#map .mk.nu'), null, { timeout: 8000 });
      const mk = await page.$$eval('#map .mk.nu', a => a.map(m => ({ c: m.className, t: m.title })));
      assert.ok(mk.length >= 1 && mk.every(m => !/\bop\b/.test(m.c)), JSON.stringify(mk));
      assert.ok(mk.some(m => m.t === 'אין מידע על שעות הפעילות'));
      // S3-2 (A11Y-06, A11Y-20): never faded; the status is a shape – no-info = a hollow ring, open = a filled dot
      const look = await page.$eval('#map .mk.nu', m => { const a = getComputedStyle(m, '::after'); return { op: getComputedStyle(m).opacity, dot: a.content, fill: a.backgroundColor, ring: a.borderTopColor }; });
      assert.notEqual(look.dot, 'none', 'no-info marker has a status mark'); assert.equal(look.op, '1');
      assert.notEqual(look.fill, look.ring, 'hollow ring, not a filled dot');
    }
    await done(r);
  });

  test('town + open now: the town\'s no-info places come before the open places around it', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE });
    await r.page.click('#ctaCity'); await r.page.selectOption('#cSel', 'בני ברק'); await r.page.click('#cOk');
    await r.page.click('#cOpen');
    // show more only until the first place around the town appears: by then every no-info place of the town is listed
    const around = 'בסביבה · המרחק ממרכז בני ברק';
    while (!(await sections(r.page)).some(s => s.h === around) && await r.page.$('#more')) await r.page.click('#more');
    const secs = await sections(r.page);
    assert.ok(secs.some(s => s.h === around), secs.map(s => s.h).join('|'));
    const inTown = secs.find(s => s.h === 'בבני ברק');
    const inTownU = restaurants.filter(p => p.c === 'בני ברק' && st(p, TUE).s === 'u').length;
    assert.ok(inTownU > 0);
    assert.equal(inTown.rows.filter(q => q.s === 'u').length, inTownU, 'all the town\'s no-info places are in the town section');
    assert.ok(secs.indexOf(inTown) === 0);
    await done(r);
  });

  test('Friday mode: places without Friday hours are shown after the Friday places, under their own heading', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: FRI });
    const { page } = r;
    await page.click('#cFri');
    while (await page.$('#more')) await page.click('#more');
    const secs = await sections(page);
    assert.deepEqual(secs.map(s => s.h), ['עם שעות בשישי', 'אין מידע על שעות בשישי']);
    const [a, b] = secs;
    assert.ok(a.rows.every(q => q.s === 'y' && /^בשישי /.test(q.t)), 'first section: Friday hours');
    const noH = restaurants.filter(p => st(p, FRI).s === 'u' && !L.friRanges(p).length);
    assert.equal(b.rows.length, noH.length);
    assert.ok(b.rows.every(q => q.s === 'u' && /אין מידע על שעות הפעילות|השעות לא ידועות/.test(q.t)), 'labelled, never as open');
    // a place whose published hours have no Friday opening is known closed on Friday: not listed
    const closedFri = restaurants.find(p => p.g && p.g.periods && p.g.periods.length && !L.friRanges(p).length && !p.g.closed && p.f !== 'אוכל לשבת');
    assert.ok(closedFri && !secs.some(s => s.rows.some(q => q.u === closedFri.u)));
    if (vendorPresent() && await mapReady(page) === 'gl') {
      await page.evaluate(() => { window.scrollTo(0, 0); });
      const u = b.rows.find(q => { const p = DATA.find(x => x.u === q.u); return p.g && p.g.loc; });
      if (u) { await page.click(`#sbody .item[data-u="${u.u}"]`); await page.waitForFunction(() => document.querySelector('#map .mk.sel'), null, { timeout: 8000 });
        assert.match(await page.$eval('#map .mk.sel', m => m.className), /\bnu\b/); }
    }
    await done(r);
  });
});

// ---------- stage 3 QA (docs/qa/stage3.md). todo = known bug, open with its owner; remove the todo when fixed ----------
describe('stage 3 QA', () => {
  const P360 = { width: 360, height: 640 }, Z200 = { width: 195, height: 422 };
  const BNEI_BRAK = { latitude: 32.0840, longitude: 34.8340 };
  // where keyboard focus is, and whether a person can see it (not entirely behind the sheet / top bar – WCAG 2.4.11)
  const seen = page => page.evaluate(() => {
    const e = document.activeElement, r = e.getBoundingClientRect();
    const pts = [[.5, .5], [.15, .5], [.85, .5], [.5, .15], [.5, .85]].map(([x, y]) => [r.left + r.width * x, r.top + r.height * y]).filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
    const visible = pts.some(([x, y]) => { const h = document.elementFromPoint(x, y); return h && (h === e || e.contains(h) || h.contains(e)); });
    return { id: e.id, cls: typeof e.className === 'string' ? e.className : String(e.tagName), txt: (e.textContent || '').trim().slice(0, 30), u: e.dataset ? e.dataset.u || '' : '', visible, inMap: !!e.closest('#map'), chip: !!e.closest('.chips'), sheet: (document.getElementById('sheet') || {}).style?.transform || '' };
  });

  // 390 here; 360x640 and a lower row: QA3-5 test
  for (const [label, o] of [['390 light', { viewport: PHONE, mobile: true }], ['390 dark', { viewport: PHONE, mobile: true, dark: true }]])
    // Tab all the way (search, chips, location button) without the skip link; with it: QA3-1 test
    test('keyboard only on a phone (' + label + '): Tab -> list row (sheet up) -> card -> Esc, focus always visible', async () => {
      const r = await go('/', { ...o, time: TUE }); const { page } = r;
      await page.keyboard.press('Tab'); assert.equal((await seen(page)).id, 'skip'); assert.ok((await seen(page)).visible, 'skip link visible');
      let row = null;
      for (let i = 0; i < 30 && !row; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(150); const s = await seen(page); if (!s.chip) assert.ok(s.visible, 'focus visible: ' + JSON.stringify(s)); if (/\bitem\b/.test(s.cls)) row = s; } // chips: QA3-4
      assert.ok(row, 'a place row is reached with Tab'); assert.equal(row.sheet, 'translateY(0px)', 'sheet pulled up');
      await page.keyboard.press('Enter'); await page.waitForSelector('.det'); await page.waitForTimeout(300);
      const c = await seen(page); assert.equal(c.id, 'detT'); assert.ok(c.visible);
      await page.keyboard.press('Escape'); await page.waitForTimeout(400);
      const b = await seen(page); assert.equal(b.u, row.u, 'back on the same row'); assert.ok(b.visible);
      await done(r);
    });

  test('statement: contact is only the footer e-mail, no phone number, date shown, legend wording matches the map legend', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE }); const { page } = r;
    const mail = (await page.getAttribute('#sbody .foot a[href^="mailto:"]', 'href')).slice(7);
    await page.evaluate(() => document.getElementById('a11yBtn').click()); await page.waitForSelector('#dlg.on'); await page.waitForTimeout(250);
    const t = await page.textContent('#dlg');
    assert.deepEqual([...new Set(t.match(/[\w.+-]+@[\w.-]+/g))], [mail]);
    assert.doesNotMatch(t, /\d{2,3}-?\d{7}|\+972|טלפון:|רכז/, 'no invented contact details');
    assert.match(t, /ההצהרה עודכנה ב־\d/);
    assert.match(t, /נקודה מלאה – פתוח, טבעת – אין מידע על שעות, סמן קטן בלי נקודה – סגור/);
    // the dialog scrolls to its last button at 200% on a phone (1.4.10)
    await page.setViewportSize(Z200); await page.waitForTimeout(200);
    await page.focus('#stOk'); const ok = await seen(page); assert.ok(ok.visible, 'close button reachable at 200%');
    assert.ok(await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
    await done(r);
  });

  test('map markers: the no-info mark is hollow (ring colour fill), unlike the filled open dot; closed has no mark', { skip: !vendorPresent() && 'needs the GL map' }, async t => {
    const r = await go('/', { viewport: DESK, time: TUE, geo: BNEI_BRAK }); const { page } = r;
    if (await mapReady(page) !== 'gl') { await r.ctx.close(); return t.skip('no GL'); }
    await page.evaluate(() => document.getElementById('meBtn').click());
    await page.waitForFunction(() => document.querySelector('#map .mk.op') && document.querySelector('#map .mk.nu'), null, { timeout: 8000 });
    const m = await page.evaluate(() => { const a = s => { const e = document.querySelector('#map ' + s); if (!e) return null; const c = getComputedStyle(e, '::after'); return { content: c.content, fill: c.backgroundColor, border: c.borderTopColor, ringOfMarker: getComputedStyle(e).borderTopColor }; };
      return { op: a('.mk.op:not(.sel)'), nu: a('.mk.nu:not(.sel)'), closed: a('.mk:not(.op):not(.nu):not(.sel):not(.tw)') }; });
    assert.notEqual(m.op.fill, m.nu.fill, 'open and no-info marks differ in fill, not only in colour of a filled dot');
    assert.equal(m.nu.fill, m.nu.ringOfMarker, 'no-info mark is filled with the marker ring colour (hollow look)');
    if (m.closed) assert.equal(m.closed.content, 'none', 'closed: no status mark');
    await done(r);
  });

  test('map legend does not cover the map attribution (phone 390 and 360)', { skip: !vendorPresent() && 'needs the GL map' }, async t => {
    for (const vp of [PHONE, P360]) {
      const r = await go('/', { viewport: vp, mobile: true, time: TUE, geo: BNEI_BRAK }); const { page } = r;
      if (await mapReady(page) !== 'gl') { await r.ctx.close(); return t.skip('no GL'); }
      await page.evaluate(() => document.getElementById('meBtn').click());
      await page.waitForFunction(() => !document.getElementById('mlegend').hidden, null, { timeout: 8000 }); await page.waitForTimeout(500);
      const hid = await page.evaluate(() => [...document.querySelectorAll('.attr a')].filter(a => { const r = a.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return h && h.closest('#mlegend'); }).map(a => a.textContent));
      assert.deepEqual(hid, [], vp.width + 'px');
      await done(r);
    }
  });

  // ---- fixed in S3-3 (were todo: QA3-1 … QA3-5) ----
  test('QA3-1 skip link: no "#sTitle" in the address, no extra history entry, an open card is not reopened by Back', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE }); const { page } = r;
    try {
      const len0 = await page.evaluate(() => history.length);
      await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => location.hash), '', 'address stays clean');
      assert.equal(await page.evaluate(() => history.length), len0, 'no history entry for the skip link');
      // with a card open, the skip link moves focus to the list; Back afterwards must not bring the card back
      await page.focus('#sbody .rows > li:nth-of-type(2) .item'); await page.keyboard.press('Enter'); await page.waitForSelector('.det'); await page.waitForTimeout(300);
      await page.focus('#skip'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
      const cardAfterSkip = await page.evaluate(() => !!document.querySelector('.det'));
      await page.goBack({ waitUntil: 'commit' }); await page.waitForTimeout(500);
      if (!cardAfterSkip) assert.equal(await page.evaluate(() => !!document.querySelector('.det')), false, 'Back reopened the card the skip link closed');
      // after the skip link, closing a card with Esc gives focus back to its row (QA2-2), not the list heading
      const r3 = await go('/', { viewport: PHONE, mobile: true, time: TUE }); const p3 = r3.page;
      await p3.keyboard.press('Tab'); await p3.keyboard.press('Enter'); await p3.waitForTimeout(200);
      let u = '';
      for (let i = 0; i < 12 && !u; i++) { await p3.keyboard.press('Tab'); await p3.waitForTimeout(150); u = (await seen(p3)).u; }
      await p3.keyboard.press('Enter'); await p3.waitForSelector('.det'); await p3.waitForTimeout(300);
      await p3.keyboard.press('Escape'); await p3.waitForTimeout(400);
      assert.equal((await seen(p3)).u, u, 'Esc after the skip link: focus on the row');
      await done(r3);
      // first dialog after the skip link: focus returns to its opener
      const r2 = await go('/', { viewport: DESK, time: TUE }); const p2 = r2.page;
      await p2.keyboard.press('Tab'); await p2.keyboard.press('Enter'); await p2.waitForTimeout(300);
      await p2.focus('#fBtn'); await p2.keyboard.press('Enter'); await p2.waitForSelector('#dlg.on'); await p2.waitForTimeout(300);
      await p2.keyboard.press('Escape'); await p2.waitForTimeout(500);
      assert.equal(await p2.evaluate(() => document.activeElement.id), 'fBtn', 'focus back on the filter button');
      await done(r2);
    } finally { await r.ctx.close().catch(() => {}); }
  });

  test('QA3-2 phone, sheet at full height: Tab and Shift+Tab never put focus on a control hidden behind the sheet or the top bar (2.4.11)', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE }); const { page } = r;
    try {
      // Tab past the end of a card: the next stops are the map attribution and canvas under the full sheet
      await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
      for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(80); if (/\bitem\b/.test((await seen(page)).cls)) break; }
      await page.keyboard.press('Enter'); await page.waitForSelector('.det'); await page.waitForTimeout(300);
      const bad = [];
      for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(100); const s = await seen(page); if (!s.visible) bad.push(s.txt || s.cls); }
      // Shift+Tab from the list (sheet full) to the location button
      await page.keyboard.press('Escape'); await page.waitForTimeout(400);
      for (let i = 0; i < 30; i++) { await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(60); const s = await seen(page); if (s.id === 'meBtn') { if (!s.visible) bad.push('meBtn'); break; } }
      assert.deepEqual(bad, []);
    } finally { await r.ctx.close(); }
  });

  test('QA3-4 chip row: a chip reached with Tab is scrolled into view (not cut or off screen) – phone 390/360 and desktop (2.4.11, 2.4.7)', async () => {
    const bad = [];
    for (const vp of [PHONE, P360, DESK]) {
      const r = await go('/', { viewport: vp, mobile: vp !== DESK, time: TUE }); const { page } = r;
      for (let i = 0; i < 16; i++) {
        await page.keyboard.press('Tab'); await page.waitForTimeout(400);
        const c = await page.evaluate(() => { const e = document.activeElement, box = e.closest('.chips'); if (!box) return null; const r = e.getBoundingClientRect(), b = box.getBoundingClientRect(); return r.left < Math.max(0, b.left) - 1 || r.right > Math.min(innerWidth, b.right) + 1 ? e.textContent.trim() + ' ' + Math.round(r.left) + '..' + Math.round(r.right) : null; });
        if (c) bad.push(vp.width + ': ' + c);
      }
      await r.ctx.close();
    }
    assert.deepEqual(bad, []);
  });

  test('QA3-5 phone: after Esc closes a card, the row that gets focus back is on screen (360x640, and a lower row at 390) (2.4.11)', async () => {
    const bad = [];
    for (const [vp, nth] of [[P360, 1], [PHONE, 4]]) {
      const r = await go('/', { viewport: vp, mobile: true, time: TUE }); const { page } = r;
      let k = 0;
      for (let i = 0; i < 40 && k < nth; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(120); if (/\bitem\b/.test((await seen(page)).cls)) k++; }
      const u = (await seen(page)).u;
      await page.keyboard.press('Enter'); await page.waitForSelector('.det'); await page.waitForTimeout(300);
      await page.keyboard.press('Escape'); await page.waitForTimeout(600);
      const s = await seen(page); if (s.u !== u || !s.visible) bad.push(vp.width + 'px row ' + nth + ': ' + JSON.stringify(s));
      await r.ctx.close();
    }
    assert.deepEqual(bad, []);
  });

  // todo since S4-3 (data rev 5): 3 places in Bnei Brak now have no exact location, so the town badge label
// "3 מקומות בבני ברק" (.mkw.tw .mkl) is drawn over the "OpenMapTiles" attribution link at 200%. App bug, not data:
// REQUESTS.md (map-ux/design-system). Remove the todo when fixed.
  test('QA3-3 200% on a phone (195x422): the map legend does not cover the map attribution', { skip: !vendorPresent() && 'needs the GL map' }, async t => {
    const r = await go('/', { viewport: Z200, mobile: true, time: TUE, geo: BNEI_BRAK }); const { page } = r;
    try {
      if (await mapReady(page) !== 'gl') return t.skip('no GL');
      await page.evaluate(() => document.getElementById('meBtn').click());
      await page.waitForFunction(() => !document.getElementById('mlegend').hidden, null, { timeout: 8000 }); await page.waitForTimeout(500);
      const hid = await page.evaluate(() => [...document.querySelectorAll('.attr a')].filter(a => { const r = a.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(h === a || a.contains(h)); }).map(a => a.textContent));
      assert.deepEqual(hid, []);
    } finally { await r.ctx.close(); }
  });
});

// S4-1: "פתוח בשישי" is not offered from candle lighting on Friday until Motzei Shabbat (the app is not used on Shabbat).
// Friday 4.12.2026: candle lighting in Safed 16:01 (30 min, chabad.org), the earliest town is Jerusalem 15:54 (40 min).
describe('S4-1 Shabbat: no "פתוח בשישי" after candle lighting', () => {
  const at = (h, m, d = 4) => il(2026, 12, d, h, m);
  const SAFED = { kl3_f: JSON.stringify({ open: false, hc: [], t: [], food: '', kind: 'מסעדה', city: 'צפת', sort: 'dist' }) };
  const safedCandles = L.candles('צפת', cityLL('צפת'), new Date(2026, 11, 4));
  test('the frozen dates are what the tests assume', () => {
    assert.equal(safedCandles, '16:01');
    assert.equal(L.candles('ירושלים', cityLL('ירושלים'), new Date(2026, 11, 4)), '15:54');
    const earliest = Object.keys(CITIES).map(c => L.candles(c, cityLL(c), new Date(2026, 11, 4))).sort()[0];
    assert.equal(earliest, '15:54');
  });
  test('Friday 15:50 in Safed (before candle lighting): chip and candle line offered', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: at(15, 50), ls: SAFED });
    const { page } = r;
    assert.ok(await page.isVisible('#cFri'));
    assert.match(await page.textContent('#sbody .shab'), /הדלקת נרות בצפת היום: 16:01/);
    await page.click('#cFri'); await page.waitForFunction(() => document.getElementById('sTitle').textContent === 'פתוח בשישי');
    await done(r);
  });
  test('Friday 16:15 in Safed (after candle lighting): no chip, no banner, no candle line in a Safed card', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: at(16, 15), ls: SAFED });
    const { page } = r;
    assert.equal(await page.isVisible('#cFri'), false);
    assert.equal(await page.locator('#sbody .shab').count(), 0);
    await done(r);
    const p = DATA.find(x => x.c === 'צפת' && x.g && x.g.loc);
    const r2 = await go('/?p=' + p.u, { viewport: PHONE, mobile: true, time: at(16, 15), ls: SAFED });
    await r2.page.waitForSelector('.det');
    assert.doesNotMatch(await r2.page.textContent('.det'), /הדלקת נרות/);
    await done(r2);
    const r3 = await go('/?p=' + p.u, { viewport: PHONE, mobile: true, time: at(15, 50), ls: SAFED });
    await r3.page.waitForSelector('.det');
    assert.match(await r3.page.textContent('.det'), /הדלקת נרות בצפת ביום שישי: 16:01/);
    await done(r3);
  });
  test('no location: the earliest candle lighting of any town (Jerusalem 15:54) decides', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: at(15, 50) });
    assert.ok(await r.page.isVisible('#cFri'), '15:50: still offered');
    await done(r);
    const r2 = await go('/', { viewport: PHONE, mobile: true, time: at(15, 56) });
    assert.equal(await r2.page.isVisible('#cFri'), false, '15:56: Jerusalem is in Shabbat');
    await done(r2);
  });
  test('"פתוח בשישי" on when candle lighting arrives: turned off gracefully (all places, message, focus on the chip row)', async () => {
    const r = await go('/', { viewport: DESK, time: at(15, 59), clockInstall: true, ls: SAFED });
    const { page } = r;
    await page.focus('#cFri'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('sTitle').textContent === 'פתוח בשישי');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'cFri');
    await page.clock.runFor(61000); // 16:00, still Friday
    assert.equal(await title(page), 'פתוח בשישי');
    await page.clock.runFor(61000); // 16:01, candle lighting in Safed
    await page.waitForFunction(() => document.getElementById('cFri').hidden);
    assert.equal(await title(page), 'צפת והסביבה');
    assert.equal(await page.getAttribute('#cFri', 'aria-pressed'), 'false');
    assert.match(await page.textContent('#toast'), /הגיע זמן הדלקת נרות\. הסינון "פתוח בשישי" הוסר/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'cOpen', 'focus moved to the next chip, not lost to body');
    assert.equal(await page.locator('#sbody .shab').count(), 0);
    await page.clock.runFor(61000);
    assert.equal(await page.isVisible('#cFri'), false, 'stays hidden on the next refresh');
    await done(r);
  });
  test('Shabbat noon and Motzei Shabbat 19:00: no chip; the rest works', async () => {
    for (const t of [at(12, 0, 5), at(19, 0, 5)]) {
      const r = await go('/', { viewport: PHONE, mobile: true, time: t, ls: SAFED });
      const { page } = r;
      assert.equal(await page.isVisible('#cFri'), false);
      assert.equal(await page.locator('#sbody .shab').count(), 0);
      await page.click('#cOpen'); await page.waitForFunction(() => document.getElementById('cOpen').getAttribute('aria-pressed') === 'true');
      await done(r);
    }
  });
  test('Thursday evening: still offered (planning for Friday)', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: at(20, 0, 3), ls: SAFED });
    assert.ok(await r.page.isVisible('#cFri'));
    await done(r);
  });
});

describe('S4-1 iPhone guide styles in CSS', () => {
  test('iPhone guide icons: class, no inline style', async () => {
    const r = await go('/', { viewport: PHONE, mobile: true, time: TUE, ua: IPHONE_UA });
    const { page } = r; await halfSheet(page);
    await page.click('#inst'); await page.waitForSelector('#dlg.on');
    const ic = await page.$$eval('#dlg svg.ig', a => a.map(s => [s.getAttribute('style'), getComputedStyle(s).verticalAlign, getComputedStyle(s).marginInlineEnd]));
    assert.equal(ic.length, 2);
    for (const [style, va, me] of ic) { assert.equal(style, null); assert.equal(va, 'middle'); assert.equal(me, '8px'); }
    await done(r);
  });
});

// S4-5: places from a source other than the Anash booklet (p.src, data/places.json since S4-7), the filter
// 'רק רשימת אנ״ש', and g without loc in the live-data gate (data can remove only a wrong location).
describe('S4-5 not from the Anash list (p.src) and g without loc', () => {
  // פיצה פלייס moved from data/pending-places.json into the live data in S4-7
  const SRC = DATA.filter(p => p.src);
  const P = DATA.find(p => p.u === '4c8a7c6');
  const live = () => ({ places: structuredClone(DATA), meta: { ...META, rev: META.rev + 1 } });
  const LABEL = 'לא מהרשימה של אנ״ש';
  const rowOf = page => page.locator(`#sbody .item[data-u="${P.u}"]`);
  test('the live data: one place with src (פיצה פלייס), a restaurant', () => {
    assert.equal(SRC.length, 1); assert.ok(P && P.n === 'פיצה פלייס' && P.src && P.src.url && P.src.chk);
    assert.ok(P.k.startsWith('מסעדה'));
  });
  test('the live data (incl. the src place) passes the gate; g without loc passes, a bad loc or src does not', () => {
    // the gate exactly as built into dist/index.html (the app script is not global), run in node
    const html = readFileSync(new URL('../../dist/index.html', import.meta.url), 'utf8');
    const code = /const K_OK = [^\n]*;/.exec(html)[0] + '\n' + html.slice(html.indexOf('const isStr = '), html.indexOf('const okCities = '))
      + '\nglobalThis.G = { okSet, okPlace };';
    const ctx = { HC: { chabad: 1, eda: 1, landa: 1, products: 1 } }; vm.runInNewContext(code, ctx);
    const { okSet, okPlace } = ctx.G;
    const res = ((data) => {
      const g0 = data.find(p => p.g && p.g.loc && p.g.phone && p.g.periods);
      const noLoc = structuredClone(g0); delete noLoc.g.loc; delete noLoc.g.prec;
      const noLocPrec = structuredClone(g0); delete noLocPrec.g.loc;
      const mk = f => { const p = structuredClone(g0); f(p); return okPlace(p); };
      return {
        live: okSet(data), srcPlace: okPlace(data.find(p => p.u === '4c8a7c6')), noLoc: okPlace(noLoc), noLocPrec: okPlace(noLocPrec),
        noLocOsm: mk(p => { delete p.g.loc; p.g.src = 'osm'; }), noLocBadPrec: mk(p => { delete p.g.loc; p.g.prec = 'x'; }),
        locNull: mk(p => { p.g.loc = null; }), locOut: mk(p => { p.g.loc = { lat: 40, lng: 35 }; }), locNoPrec: mk(p => { delete p.g.prec; }),
        noChk: mk(p => { delete p.g.loc; delete p.g.chk; }), badPhone: mk(p => { delete p.g.loc; p.g.phone = 'x'; }),
        srcJs: mk(p => { p.src = { list: 'jdn', url: 'javascript:alert(1)' }; }), srcQuote: mk(p => { p.src = { list: 'jdn', url: 'https://a.b/"x' }; }),
        srcChk: mk(p => { p.src = { list: 'jdn', chk: '5.12.2026' }; }), srcHours: mk(p => { p.src = { list: 'jdn', hours: 5 }; }),
        srcArr: mk(p => { p.src = ['jdn']; }), srcNewField: mk(p => { p.src = { list: 'other', note: 'x', url: 'https://a.b/', chk: '2026-12-05', extra: 1 }; }),
        // S4-6 src.periods: periods like g.periods and a Motzei Shabbat opening {after, plus, close}
        srcPeriods: mk(p => { p.src = { list: 'jdn', periods: [[0, 10, 0, 0, 23, 30], { after: 'shabbat-end', plus: 30, close: '24:00' }] }; }),
        srcPerBad: mk(p => { p.src = { list: 'jdn', periods: [[0, 10, 0, 0, 25, 0]] }; }),
        srcPerNotArr: mk(p => { p.src = { list: 'jdn', periods: { after: 'shabbat-end', plus: 30, close: '24:00' } }; }),
        srcMotzeiAfter: mk(p => { p.src = { list: 'jdn', periods: [{ after: 'sunset', plus: 30, close: '24:00' }] }; }),
        srcMotzeiClose: mk(p => { p.src = { list: 'jdn', periods: [{ after: 'shabbat-end', plus: 30, close: '24:30' }] }; }),
        srcMotzeiPlus: mk(p => { p.src = { list: 'jdn', periods: [{ after: 'shabbat-end', plus: -5, close: '23:00' }] }; }),
      };
    })(DATA);
    assert.deepEqual(res, { live: true, srcPlace: true, noLoc: true, noLocPrec: true, noLocOsm: false, noLocBadPrec: false,
      locNull: false, locOut: false, locNoPrec: false, noChk: false, badPhone: false,
      srcJs: false, srcQuote: false, srcChk: false, srcHours: false, srcArr: false, srcNewField: true,
      srcPeriods: true, srcPerBad: false, srcPerNotArr: false, srcMotzeiAfter: false, srcMotzeiClose: false, srcMotzeiPlus: false });
  });
  test('a live place whose g has no loc: shown at the town centre (approximate), Google phone and hours kept', async () => {
    const places = structuredClone(DATA), p = places.find(x => x.g && x.g.loc && x.g.phone && x.g.week && x.k.startsWith('מסעדה'));
    delete p.g.loc; delete p.g.prec; p.n = 'מקום בלי מיקום בדיקה';
    const r = await go('/?p=' + p.u, { viewport: PHONE, time: TUE, waitLive: true, liveData: { places, meta: { ...META, rev: META.rev + 1 } } });
    const { page } = r;
    await page.waitForFunction(n => document.getElementById('detT') && document.getElementById('detT').textContent === n, p.n);
    const det = await page.textContent('.det');
    assert.match(det, /המיקום במפה משוער \(לפי מרכז הישוב\)/);
    assert.match(det, /לפי Google Maps, נבדק ב/);
    assert.ok(det.includes(p.g.phone), 'Google phone');
    assert.equal(await page.locator('.det .hrs').count(), 1, 'Google hours table');
    assert.match(await page.getAttribute('.acts a.pri', 'href'), /waze\.com\/ul\?q=/, 'navigation by address, not by a point');
    await done(r);
  });
  test('row: subtle label in the secondary line, read with the row; card: source and check date; filter on/off with honest counts', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE, waitLive: true, liveData: live() });
    const { page } = r;
    await typeQ(page, P.n);
    const row = rowOf(page);
    assert.equal(await row.count(), 1);
    const l2 = await row.locator('.l2').textContent();
    assert.ok(l2.includes(LABEL), l2);
    assert.equal(await row.locator('.nm').textContent(), P.n);
    // never more prominent than the name: smaller, not bolder, muted
    const sty = await row.evaluate(b => { const g = e => getComputedStyle(b.querySelector(e)); return { nmFs: parseFloat(g('.nm').fontSize), l2Fs: parseFloat(g('.l2').fontSize), nmW: +g('.nm').fontWeight, l2W: +g('.l2').fontWeight, l2C: g('.l2').color, sub: getComputedStyle(document.documentElement).getPropertyValue('--sub').trim() }; });
    assert.ok(sty.l2Fs < sty.nmFs && sty.l2W <= sty.nmW, JSON.stringify(sty));
    // accessible name of the row button includes the label (text, not only an icon or colour)
    const an = await page.evaluate(u => { const b = document.querySelector(`#sbody .item[data-u="${u}"]`); return b.getAttribute('aria-label') || b.textContent.replace(/\s+/g, ' '); }, P.u);
    assert.ok(an.includes(P.n) && an.includes(LABEL), an);
    assert.ok((await row.ariaSnapshot()).includes(LABEL), "a11y tree: the row button's name has the label");
    // a regular place has no label
    await typeQ(page, '');
    assert.equal(await page.locator(`#sbody .item:not([data-u="${P.u}"]) .l2`).evaluateAll((a, l) => a.filter(x => x.textContent.includes(l)).length, LABEL), 0);
    // card
    await typeQ(page, P.n); await rowOf(page).click(); await page.waitForSelector('.det');
    const ks = await page.textContent('.det .ksrc');
    assert.match(ks, /לא מהרשימה של אנ״ש\. הפרטים לפי אתר העסק, נבדק ב־5 בדצמבר 2026\./);
    assert.ok(!ks.includes('לפי מאגר מסעדות'), 'not credited to the booklet');
    const a = page.locator('.det .ksrc a');
    assert.equal(await a.getAttribute('href'), P.src.url); assert.equal(await a.getAttribute('target'), '_blank');
    assert.match(await a.getAttribute('aria-label'), /נפתח בחלון חדש/);
    const dl = await page.textContent('.det .dl');
    assert.ok(dl.includes(P.src.hours), 'site hours as text');
    // S4-6: the site's hours are also in src.periods, so they count in 'open now' (no 'לא נכללות' line)
    assert.match(dl, /שעות לפי אתר העסק, נבדק ב־5 בדצמבר 2026\. כדאי לוודא לפני שיוצאים\./);
    assert.ok(!dl.includes('לא נכללות'), dl);
    assert.equal(await page.textContent('.det .row [class^="st-"]'), 'פתוח עד 23:30', 'Tuesday 12:30: status from src.periods');
    assert.ok(!dl.includes('לפי Google Maps'));
    assert.ok(!(await page.textContent('.det .row')).includes('אין מידע על שעות'), 'no "no info" beside the site hours');
    assert.equal(await page.textContent('#detT'), P.n);
    await page.click('#back'); await page.waitForSelector('#sbody .item');
    // filter: off by default, counted on the button, hides the place; the dialog's total follows
    await typeQ(page, '');
    const total = DATA.filter(p => p.k.startsWith('מסעדה')).length;
    assert.equal(await sub(page), nPl(total));
    await page.click('#fBtn'); await page.waitForSelector('#dlg.on');
    const opt = page.locator('#dlg .opt[data-anash]');
    assert.equal(await opt.textContent(), 'רק רשימת אנ״ש'); assert.equal(await opt.getAttribute('aria-pressed'), 'false');
    assert.match(await page.textContent('#dlg'), /מקום אחד אינו מהרשימה של אנ״ש ומסומן כך\./);
    assert.match(await page.textContent('#fOk'), new RegExp(`הצגת ${total} מקומות`));
    await opt.click();
    await page.waitForFunction(() => document.querySelector('#dlg .opt[data-anash]').getAttribute('aria-pressed') === 'true');
    assert.match(await page.textContent('#fOk'), new RegExp(`הצגת ${total - 1} מקומות`));
    await page.click('#fOk');
    assert.equal(await sub(page), nPl(total - 1));
    assert.equal(await page.getAttribute('#fBtn', 'aria-label'), 'סינון, מסנן אחד פעיל');
    assert.equal(await page.textContent('#fN'), '1');
    await typeQ(page, P.n);
    assert.equal(await rowOf(page).count(), 0);
    // empty result offers to widen with an honest count
    const w = page.locator('#sbody [data-widen]', { hasText: 'גם מקומות שלא מהרשימה של אנ״ש' });
    assert.equal(await w.count(), 1); assert.match(await w.textContent(), /· 1$/);
    await w.click(); await page.waitForFunction(u => !!document.querySelector(`#sbody .item[data-u="${u}"]`), P.u);
    assert.equal(await page.getAttribute('#fBtn', 'aria-label'), 'סינון');
    await done(r);
  });
  test('the filter option is not offered when the data has no such place (no dead option)', async () => {
    const r = await go('/', { viewport: PHONE, time: TUE });
    await r.page.click('#fBtn'); await r.page.waitForSelector('#dlg.on');
    assert.equal(await r.page.locator('#dlg .opt[data-anash]').count(), DATA.some(p => p.src) ? 1 : 0);
    await done(r);
  });
});

// S4-6 (owner decision 5.12): from candle lighting on Friday until Shabbat end (the place's town) no place shows an open or
// closed status – only the hours published for that day, with 'נראה שהמידע אינו מדוייק' when they fall inside Shabbat; not
// counted as open; neutral map marker. After Shabbat end everything is normal (Motzei Shabbat openings, src.periods).
// Jerusalem: candle lighting Friday 4.12.2026 15:54, Shabbat end Saturday 5.12 17:15 (chabad.org 17:14).
describe('S4-6 Shabbat window: published hours only, no open/closed status', () => {
  const PP = DATA.find(p => p.u === '4c8a7c6'); // פיצה פלייס, in the live data since S4-7
  const JLM = { kl3_f: JSON.stringify({ open: false, hc: [], t: [], food: '', kind: 'מסעדה', city: 'ירושלים', sort: 'dist' }) };
  const JLM_OPEN = { kl3_f: JSON.stringify({ open: true, hc: [], t: [], food: '', kind: 'מסעדה', city: 'ירושלים', sort: 'dist' }) };
  const DOUBT = 'נראה שהמידע אינו מדוייק';
  // a Jerusalem place with Helman-like hours: Sunday–Thursday 08:00–22:00, Friday 08:00–17:30, Saturday closed
  const places = structuredClone(DATA);
  const H = places.find(p => p.c === 'ירושלים' && p.k.startsWith('מסעדה') && p.g && p.g.loc && p.g.week && !p.g.closed && !p.g.q && !p.src);
  H.n = 'מקום בדיקה שבת'; H.g.periods = [0, 1, 2, 3, 4].map(d => [d, 8, 0, d, 22, 0]).concat([[5, 8, 0, 5, 17, 30]]);
  H.g.week = ['יום שני: 8:00–22:00', 'יום שלישי: 8:00–22:00', 'יום רביעי: 8:00–22:00', 'יום חמישי: 8:00–22:00', 'יום שישי: 8:00–17:30', 'יום שבת: סגור', 'יום ראשון: 8:00–22:00'];
  const all = places;
  const live = { places: all, meta: { ...META, rev: META.rev + 1 } };
  const inJlm = p => p.k.startsWith('מסעדה') && (p.c === 'ירושלים' || (cityLL(p.c) && LLof(p) && km(cityLL('ירושלים'), LLof(p)) <= 12));
  const FRI1610 = il(2026, 12, 4, 16, 10), SAT_NOON = il(2026, 12, 5, 12, 0), SAT1720 = il(2026, 12, 5, 17, 20), SAT1750 = il(2026, 12, 5, 17, 50);
  const rowOf = (page, u) => page.locator(`#sbody .item[data-u="${u}"]`);

  test('the frozen times are what the tests assume (Jerusalem 15:54 / 17:15)', () => {
    const c = L.shabbatCtx('ירושלים', cityLL('ירושלים'), wall(FRI1610));
    assert.equal(c.cs - 5 * 1440, 15 * 60 + 54); assert.equal(c.ce - 6 * 1440, 17 * 60 + 15);
    assert.equal(st(H, FRI1610).s, 'h'); assert.equal(st(H, SAT1720).s, 'n');
  });

  test('Friday 16:10 in Jerusalem: published Friday hours + doubt note, no open/closed anywhere, nothing counted as open', async () => {
    const r = await go('/', { viewport: PHONE, time: FRI1610, waitLive: true, liveData: live, ls: JLM });
    const { page } = r;
    const view = all.filter(inJlm), nOpen = view.filter(p => /[ys]/.test(st(p, FRI1610).s)).length;
    assert.equal(nOpen, 0, 'every place around Jerusalem is in its Shabbat window at 16:10');
    assert.equal(await page.textContent('#cOpenT'), 'פתוח עכשיו', 'no open count on the chip');
    const cls = await page.$$eval('#sbody .item .l3 [class^="st-"]', a => a.map(x => x.className));
    assert.ok(cls.length > 0 && cls.every(c => c === 'st-h' || c === 'st-u' || c === 'st-x'), [...new Set(cls)].join());
    assert.ok(cls.includes('st-h'));
    const texts = await page.$$eval('#sbody .item .l3 .st-h', a => a.map(x => x.textContent));
    assert.ok(texts.every(t => /^שעות שפורסמו לשישי: /.test(t)), texts.find(t => !/^שעות שפורסמו לשישי: /.test(t)));
    const rowsTxt = (await page.$$eval('#sbody .item .l3', a => a.map(x => x.textContent))).join(' | ');
    assert.ok(!/פתוח עד|נסגר בעוד|סגור עכשיו|נפתח /.test(rowsTxt), 'no open/closed wording: ' + rowsTxt.slice(0, 300));
    await typeQ(page, H.n);
    const row = rowOf(page, H.u);
    assert.equal(await row.locator('.l3 .st-h').textContent(), 'שעות שפורסמו לשישי: 08:00–17:30');
    assert.equal(await row.locator('.src').textContent(), DOUBT);
    // the card: the same line, the doubt note under the hours table, no candle-lighting line (passed)
    await row.click(); await page.waitForSelector('.det');
    assert.equal(await page.textContent('.det .row [class^="st-"]'), 'שעות שפורסמו לשישי: 08:00–17:30');
    assert.equal(await page.locator('.det .row .st-y, .det .row .st-n, .det .row .st-s').count(), 0);
    const dl = await page.textContent('.det .dl');
    assert.ok(dl.includes(DOUBT), dl); assert.ok(dl.includes('8:00–17:30') || dl.includes('08:00–17:30'), 'the hours table stays');
    assert.ok(!dl.includes('הדלקת נרות'));
    await done(r);
  });

  test('Friday 16:10 with "פתוח עכשיו": not counted as open, listed (never hidden), honest header', async () => {
    const r = await go('/', { viewport: PHONE, time: FRI1610, waitLive: true, liveData: live, ls: JLM_OPEN });
    const { page } = r;
    const view = all.filter(inJlm).filter(p => !/[nx]/.test(st(p, FRI1610).s));
    const nH = view.filter(p => st(p, FRI1610).s === 'h').length, nU = view.filter(p => st(p, FRI1610).s === 'u').length;
    assert.ok(nH > 0 && nU > 0);
    await page.waitForFunction(t => document.getElementById('sSub').textContent === t, `בשבת לא מוצג ״פתוח עכשיו״ · ${nH} עם שעות שפורסמו · ${nU} בלי מידע על שעות`, { timeout: 5000 })
      .catch(async () => assert.fail('header: ' + await sub(page)));
    assert.equal(await page.textContent('#cOpenT'), 'פתוח עכשיו');
    const mode = await mapReady(page);
    if (mode === 'gl') {
      await page.waitForTimeout(300);
      assert.equal(await page.locator('#map .mk.op').count(), 0, 'no open dot');
      const sh = await page.$$eval('#map .mk.sh', a => a.map(m => getComputedStyle(m).width));
      const nu = await page.$$eval('#map .mk.nu', a => a.map(m => getComputedStyle(m).width));
      if (sh.length && nu.length) assert.equal(sh[0], nu[0], 'neutral marker: full size, not the small closed one');
    }
    await done(r);
  });

  test('Saturday noon: Saturday\'s published hours (also a Motzei Shabbat opening from src.periods), no doubt note', async () => {
    const r = await go('/', { viewport: PHONE, time: SAT_NOON, waitLive: true, liveData: live, ls: JLM });
    const { page } = r;
    await typeQ(page, H.n);
    assert.equal(await rowOf(page, H.u).locator('.l3 .st-h').textContent(), 'שעות שפורסמו לשבת: סגור');
    assert.equal(await rowOf(page, H.u).locator('.src').count(), 0);
    await typeQ(page, PP.n);
    assert.equal(await rowOf(page, PP.u).locator('.l3 .st-h').textContent(), 'שעות שפורסמו לשבת: 17:45–00:00');
    await done(r);
  });

  test('Saturday after Shabbat end: normal statuses; Motzei Shabbat opening 30 min after the end counts in "פתוח עכשיו"', async () => {
    const r = await go('/', { viewport: PHONE, time: SAT1720, waitLive: true, liveData: live, ls: JLM });
    const { page } = r;
    await typeQ(page, PP.n);
    assert.equal(await rowOf(page, PP.u).locator('.l3 [class^="st-"]').textContent(), 'נפתח היום ב־17:45');
    await typeQ(page, H.n);
    assert.equal(await rowOf(page, H.u).locator('.l3 [class^="st-"]').textContent(), 'נפתח מחר ב־08:00');
    await typeQ(page, '');
    assert.equal(await page.locator('#sbody .st-h').count(), 0, 'no Shabbat line after the end');
    await done(r);
    const r2 = await go('/', { viewport: PHONE, time: SAT1750, waitLive: true, liveData: live, ls: JLM });
    const p2 = r2.page;
    await typeQ(p2, PP.n);
    assert.equal(await rowOf(p2, PP.u).locator('.l3 .st-y').textContent(), 'פתוח עד 00:00');
    await typeQ(p2, '');
    const nOpen = all.filter(inJlm).filter(p => /[ys]/.test(st(p, SAT1750).s)).length;
    assert.ok(all.filter(inJlm).some(p => p.u === PP.u && st(p, SAT1750).s === 'y'));
    assert.equal(await p2.textContent('#cOpenT'), 'פתוח עכשיו · ' + nOpen);
    await done(r2);
  });

  test('gate: a released S4-5 app (src check reads only url/chk/hours) accepts src.periods, so old installs keep updating', () => {
    // okSrc exactly as released in S4-5 (before this change); versions before S4-5 do not check src at all
    const oldOkSrc = new Function('isObj', 'isStr', `return s => isObj(s)
      && (s.url === undefined || (isStr(s.url) && /^https:\\/\\/[^\\s<>"'\`]+$/.test(s.url)))
      && (s.chk === undefined || (isStr(s.chk) && /^20\\d\\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$/.test(s.chk)))
      && (s.hours === undefined || isStr(s.hours));`)(v => !!v && typeof v === 'object' && !Array.isArray(v), v => typeof v === 'string');
    assert.ok(PP.src.periods && PP.src.periods.length === 6);
    assert.equal(oldOkSrc(PP.src), true);
  });
  test('owner test mode: ?t= simulates a time (Friday after candles, Shabbat noon, Motzei Shabbat), with a visible bar; no bar without it', async () => {
    const r0 = await go('/', { viewport: PHONE, time: TUE, waitLive: true, liveData: live, ls: JLM });
    assert.equal(await r0.page.locator('#testBar').count(), 0, 'regular users see no test bar');
    await done(r0);
    for (const [q, re] of [['fri', /^מצב בדיקה – זמן מדומה: שישי 4\.12 /], ['sat', /^מצב בדיקה – זמן מדומה: יום שבת 5\.12 12:30$/]]) {
      const r = await go('/?t=' + q, { viewport: PHONE, time: TUE, waitLive: true, liveData: live, ls: JLM_OPEN });
      const bar = await r.page.textContent('#testBar'); assert.match(bar, re);
      await r.page.waitForFunction(() => document.getElementById('sSub').textContent.startsWith('בשבת לא מוצג'), null, { timeout: 5000 })
        .catch(async () => assert.fail(q + ' header: ' + await sub(r.page)));
      await done(r);
    }
    const r2 = await go('/?t=motzash', { viewport: PHONE, time: TUE, waitLive: true, liveData: live, ls: JLM_OPEN });
    assert.match(await r2.page.textContent('#testBar'), /יום שבת 5\.12 1[78]:\d\d$/);
    assert.ok(!(await sub(r2.page)).startsWith('בשבת לא מוצג'), 'after Shabbat: regular open/closed again');
    await done(r2);
    const r3 = await go('/?t=2026-12-12T12:30', { viewport: PHONE, time: TUE, waitLive: true, liveData: live, ls: JLM });
    assert.match(await r3.page.textContent('#testBar'), /12\.12 12:30$/);
    await done(r3);
  });
  test('owner test mode 2: frinoon = Friday 12:00 with the Friday chip; Friday 16:05 = Shabbat in Jerusalem, not yet in Tel Aviv; share links never carry t', async () => {
    const r = await go('/?t=frinoon', { viewport: PHONE, time: TUE, waitLive: true, liveData: live, ls: JLM_OPEN });
    assert.match(await r.page.textContent('#testBar'), /שישי 4\.12 12:00$/);
    assert.ok(!(await sub(r.page)).startsWith('בשבת לא מוצג'));
    assert.equal(await r.page.locator('#cFri').isVisible(), true, 'פתוח בשישי is offered before Shabbat');
    await done(r);
    const TA = { kl3_f: JSON.stringify({ open: false, hc: [], t: [], food: '', kind: 'מסעדה', city: 'תל אביב', sort: 'dist' }) };
    const j = await go('/?t=2026-12-04T16:05', { viewport: PHONE, time: TUE, waitLive: true, liveData: live, ls: JLM_OPEN });
    await j.page.waitForFunction(() => document.getElementById('sSub').textContent.startsWith('בשבת לא מוצג'), null, { timeout: 5000 })
      .catch(async () => assert.fail('Jerusalem 16:05: ' + await sub(j.page)));
    assert.equal(await j.page.locator('#cFri').isVisible(), false, 'no Friday chip once Shabbat began in Jerusalem');
    await done(j);
    const t = await go('/?t=2026-12-04T16:05', { viewport: PHONE, time: TUE, waitLive: true, liveData: live, ls: TA });
    assert.equal(await t.page.locator('#cFri').isVisible(), true, 'Tel Aviv: still Friday, candles at 16:15');
    assert.match(await t.page.textContent('body'), /הדלקת נרות בתל אביב היום: 16:1\d/);
    // share from a card: the link is origin + ?p=<id>, never the test time
    await t.page.evaluate(() => { window.__shared = null; navigator.share = d => { window.__shared = d; return Promise.resolve(); }; });
    await t.page.locator('#sbody .item').first().click(); await t.page.waitForSelector('.det #share');
    await t.page.click('.det #share'); await t.page.waitForFunction(() => window.__shared);
    const url = await t.page.evaluate(() => window.__shared.url);
    assert.match(url, /\/\?p=[^&]+$/); assert.ok(!/[?&]t=/.test(url), url);
    await done(t);
  });
});
