// S3-1 (a11y-i18n): WCAG 2.2 AA / IS 5568 checks of the built app (dist/) in local Chrome, fully offline (tests/e2e/harness.mjs).
// No axe-core here (not installable offline); these are targeted checks. Findings: docs/a11y/stage3.md (A11Y-nn).
// Run: python3 scripts/build.py --dev && node --test --test-concurrency=1 tests/a11y/a11y.test.mjs
// Known failures are `todo` with their finding id: they run and report, but do not fail CI. Fixed -> remove the `todo`.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, open, vendorPresent, mapReady, DIST, ROOT } from '../e2e/harness.mjs';

const PHONE = { width: 390, height: 844 }, DESK = { width: 1280, height: 800 };
let B;
before(async () => { B = await launch(); });
after(async () => { await B?.close(); });
const T = id => ({ todo: id + ' (docs/a11y/stage3.md)' });

// ---------- in-page helpers ----------
// accessibility tree of the page through CDP: [{role, name, ignored}]
async function axNodes(page) {
  const s = await page.context().newCDPSession(page);
  const { nodes } = await s.send('Accessibility.getFullAXTree');
  await s.detach();
  return nodes.filter(n => !n.ignored).map(n => ({ role: n.role?.value, name: (n.name?.value || '').trim() }));
}
const INTERACTIVE = ['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'slider', 'tab', 'menuitem', 'listbox'];
const unnamed = nodes => nodes.filter(n => INTERACTIVE.includes(n.role) && !n.name).map(n => n.role);
async function openFilter(page) { await page.click('#fBtn'); await page.waitForSelector('#dlg.on'); await page.waitForTimeout(300); }
async function closeDlg(page) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
async function openCard(page) { await page.focus('#sbody .item'); await page.keyboard.press('Enter'); await page.waitForSelector('#detT'); await page.waitForTimeout(300); }

// WCAG relative luminance contrast of an element's text over its composited background (ancestors' backgrounds blended,
// whatever is left transparent is the map background, as for the glass bars over the map)
const contrastProbe = () => {
  const P = s => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; };
  const L = ([r, g, b]) => { const f = c => (c /= 255) <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const cr = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const over = (top, bot) => [0, 1, 2].map(i => top[i] * top[3] + bot[i] * (1 - top[3])).concat(1);
  const mapBg = P(getComputedStyle(document.getElementById('map')).backgroundColor);
  const bgOf = el => { const stack = []; for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const c = P(getComputedStyle(e).backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 1) break; } } let b = mapBg; for (let i = stack.length - 1; i >= 0; i--) b = over(stack[i], b); return b; };
  const out = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const done = new Set();
  for (let n; (n = tw.nextNode());) {
    const el = n.parentElement; if (!n.textContent.trim() || done.has(el)) continue; done.add(el);
    if (el.closest('[inert],[hidden],.maplibregl-marker,#svgmap,.acts .off,.toast:not(.on),.scrim')) continue; // markers: own test; '.off' is inactive
    const r = el.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity;
    const bg = bgOf(el), fg = P(cs.color); fg[3] *= op;
    const ratio = cr(over(fg, bg), bg), size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 600;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    if (ratio < need) out.push(`${el.tagName.toLowerCase()}.${el.className} «${n.textContent.trim().slice(0, 25)}» ${ratio.toFixed(2)} < ${need}`);
  }
  return out;
};

// ---------- guards: pass today and must stay so ----------
describe('a11y guards (S3-1)', () => {
  test('lang/dir, zoom not blocked, no orientation lock (1.3.4, 1.4.4, 3.1.1)', () => {
    const html = readFileSync(join(DIST, 'index.html'), 'utf8');
    assert.match(html, /<html lang="he" dir="rtl">/);
    const vp = /<meta name="viewport" content="([^"]+)"/.exec(html)[1];
    assert.doesNotMatch(vp, /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?(,|$)/, vp);
    const mf = JSON.parse(readFileSync(join(ROOT, 'public/manifest.webmanifest'), 'utf8'));
    assert.ok(!mf.orientation || mf.orientation === 'any', 'manifest locks orientation: ' + mf.orientation);
    assert.equal(mf.lang, 'he'); assert.equal(mf.dir, 'rtl');
  });

  test('desktop: landmarks, h1, names of controls in list, filter, "when?" and card (1.3.1, 4.1.2)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    const nodes = await axNodes(page);
    assert.equal(nodes.filter(n => n.role === 'search').length, 1, 'one search landmark');
    assert.deepEqual(nodes.filter(n => n.role === 'main').map(n => n.name), ['תוצאות']);
    assert.equal(nodes.filter(n => n.role === 'heading' && n.name === 'כשר לאנ״ש').length, 1, 'h1');
    const bad = [...unnamed(nodes)];
    await openFilter(page); bad.push(...unnamed(await axNodes(page))); await closeDlg(page);
    await page.click('#cWhen'); await page.waitForSelector('#dlg.on'); bad.push(...unnamed(await axNodes(page))); await closeDlg(page);
    await openCard(page); bad.push(...unnamed(await axNodes(page)));
    assert.deepEqual(bad, []);
    await r.ctx.close();
  });

  test('chips expose their state with aria-pressed (4.1.2)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    for (const sel of ['#cOpen', '.chip[data-t="חלבי"]', '.chip[data-f="פיצה"]']) {
      await page.click(sel); await page.waitForTimeout(200);
      assert.equal(await page.getAttribute(sel, 'aria-pressed'), 'true', sel);
      await page.click(sel); await page.waitForTimeout(200);
      assert.equal(await page.getAttribute(sel, 'aria-pressed'), 'false', sel);
    }
    await r.ctx.close();
  });

  test('dialogs: modal, named by their own title, inert when closed, Tab stays inside (2.1.2, 2.4.3, 4.1.2)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    assert.equal(await page.evaluate(() => document.getElementById('dlg').inert), true, 'closed dialog is inert');
    for (const [btn, name] of [['#fBtn', 'סינון'], ['#cWhen', 'מתי רוצים להגיע?'], ['#ctaCity', 'באיזה ישוב?']]) {
      await page.click(btn); await page.waitForSelector('#dlg.on'); await page.waitForTimeout(250);
      const n = await axNodes(page);
      assert.ok(n.some(x => x.role === 'dialog' && x.name === name), 'dialog named ' + name);
      for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => document.getElementById('dlg').contains(document.activeElement)), 'focus left the dialog after 40 Tabs');
      await closeDlg(page);
      assert.equal(await page.evaluate(b => document.activeElement === document.querySelector(b) || document.activeElement.id === 'sTitle', btn), true, 'focus back to the opener');
    }
    await r.ctx.close();
  });

  test('status messages: result count polite live region, toast and offline bar are role=status (4.1.3)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    assert.equal(await page.getAttribute('#sSub', 'aria-live'), 'polite');
    assert.equal(await page.getAttribute('#toast', 'role'), 'status');
    assert.equal(await page.getAttribute('#offl', 'role'), 'status');
    await page.fill('#q', 'פיצה'); await page.waitForTimeout(400);
    assert.match(await page.textContent('#sSub'), /\d+ מקומות/);
    await r.ctx.close();
  });

  test('target size 2.5.8: every control >= 24x24, or a 24px circle around it touches no other target (phone)', async () => {
    const r = await open(B, '/', { viewport: PHONE, mobile: true }); const page = r.page;
    const probe = () => {
      const els = [...document.querySelectorAll('button, a[href], input, select, [role=button]')].filter(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); if (!r.width || !r.height || cs.visibility === 'hidden' || e.closest('[inert],[hidden]') || r.bottom <= 0 || r.top >= innerHeight) return false;
        const h = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 1)); return !!h && (h === e || e.contains(h)); }); // a finger can reach it (not under the sheet or the dialog)
      const R = els.map(e => e.getBoundingClientRect());
      const hitsCircle = (c, rr) => { const x = Math.max(rr.left, Math.min(c.x, rr.right)), y = Math.max(rr.top, Math.min(c.y, rr.bottom)); return Math.hypot(c.x - x, c.y - y) < 12; };
      return els.flatMap((e, i) => { const r = R[i]; if (r.width >= 24 && r.height >= 24) return [];
        const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        return R.some((o, j) => j !== i && hitsCircle(c, o)) ? [`${e.tagName}.${e.className} «${(e.textContent || '').trim().slice(0, 20)}» ${Math.round(r.width)}x${Math.round(r.height)}`] : []; });
    };
    const bad = await page.evaluate(probe);
    await openFilter(page); bad.push(...await page.evaluate(probe)); await closeDlg(page);
    await page.evaluate(() => document.querySelector('#sbody .item').click()); await page.waitForTimeout(400); bad.push(...await page.evaluate(probe));
    assert.deepEqual(bad, []);
    await r.ctx.close();
  });

  test('reflow 1.4.10: 320x256 (400% of 1280x1024) – no sideways scroll, filter dialog usable to its last button', async () => {
    const r = await open(B, '/', { viewport: { width: 320, height: 256 } }); const page = r.page;
    const sw = () => page.evaluate(() => [document.scrollingElement.scrollWidth, document.getElementById('sbody').scrollWidth - document.getElementById('sbody').clientWidth]);
    assert.deepEqual(await sw(), [320, 0]);
    await openFilter(page);
    await page.evaluate(() => document.getElementById('fOk').scrollIntoView({ block: 'nearest' }));
    const ok = await page.evaluate(() => { const r = document.getElementById('fOk').getBoundingClientRect(), d = document.getElementById('dlg'); return r.top >= 0 && r.bottom <= innerHeight && d.scrollWidth <= d.clientWidth; });
    assert.ok(ok, 'last dialog button reachable without sideways scroll');
    await closeDlg(page);
    await page.evaluate(() => document.querySelector('#sbody .item').click()); await page.waitForTimeout(400);
    assert.deepEqual(await sw(), [320, 0], 'card');
    await r.ctx.close();
  });

  test('text spacing 1.4.12: with the WCAG spacing override nothing is clipped or pushed off screen (390 and 320)', async () => {
    for (const vp of [PHONE, { width: 320, height: 568 }]) {
      const r = await open(B, '/', { viewport: vp, mobile: true }); const page = r.page;
      await page.addStyleTag({ content: '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}' });
      const probe = () => [...document.querySelectorAll('.chip, #sbody .btn, #sbody .more, #sbody .acts a, #sbody .acts button, #dlg .btn, #dlg .opt, #sbody .back')]
        .filter(e => !e.closest('[inert]') && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1) && !e.closest('.chips'))
        .map(e => e.className + ' «' + e.textContent.trim().slice(0, 20) + '»');
      const bad = await page.evaluate(probe);
      await openFilter(page); bad.push(...await page.evaluate(probe)); await closeDlg(page);
      await page.evaluate(() => document.querySelector('#sbody .item').click()); await page.waitForTimeout(400); bad.push(...await page.evaluate(probe));
      assert.deepEqual(bad, [], vp.width + 'px');
      await r.ctx.close();
    }
  });

  test('reduced motion 2.3.3: sheet, dialog and toast do not animate', async () => {
    const r = await open(B, '/', { viewport: PHONE, mobile: true, reduced: true }); const page = r.page;
    const d = await page.evaluate(() => ['#sheet', '#dlg', '#toast', '.scrim'].map(s => getComputedStyle(document.querySelector(s)).transitionDuration));
    assert.ok(d.every(x => x.split(',').every(v => parseFloat(v) === 0)), d.join(' | '));
    await r.ctx.close();
  });

  test('text contrast 1.4.3 in list, card, filter dialog – light and dark (rendered, incl. glass over the map)', async () => {
    for (const dark of [false, true]) {
      const r = await open(B, '/', { viewport: DESK, dark }); const page = r.page;
      const bad = await page.evaluate(contrastProbe);
      await openFilter(page); bad.push(...await page.evaluate(contrastProbe)); await closeDlg(page);
      await openCard(page); bad.push(...await page.evaluate(contrastProbe));
      assert.deepEqual(bad, [], dark ? 'dark' : 'light');
      await r.ctx.close();
    }
  });

  test('keyboard: a row opens with Enter, the card takes focus, Escape returns to the row (2.1.1, 2.4.3)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    const u = await page.getAttribute('#sbody .item', 'data-u');
    await openCard(page);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'detT');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.u), u);
    await r.ctx.close();
  });
});

// ---------- known failures (A11Y-nn in docs/a11y/stage3.md) ----------
describe('a11y findings fixed in S3-2 (were todo in S3-1)', () => {
  test('A11Y-01 phone: a list row reached with Tab is on screen, not under the peek sheet (2.4.11, 2.4.7)', async () => {
    const r = await open(B, '/', { viewport: PHONE, mobile: true }); const page = r.page;
    try {
      await page.focus('#ctaCity'); await page.keyboard.press('Tab'); await page.waitForTimeout(400);
      const f = await page.evaluate(() => { const a = document.activeElement, rr = a.getBoundingClientRect(); return { cls: a.className, top: rr.top, bottom: rr.bottom, vh: innerHeight }; });
      assert.equal(f.cls, 'item');
      assert.ok(f.top >= 0 && f.bottom <= f.vh, `focused row at ${Math.round(f.top)}–${Math.round(f.bottom)}, screen ${f.vh}`);
    } finally { await r.ctx.close(); }
  });

  test('A11Y-02 filter options tell their selected state (aria-pressed or radio checked) (4.1.2, 1.3.1)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      await openFilter(page);
      const s = await page.evaluate(() => [...document.querySelectorAll('#dlg .opt')].filter(b => !b.hasAttribute('aria-pressed') && !['radio', 'checkbox'].includes(b.getAttribute('role'))).map(b => b.textContent.trim()));
      assert.deepEqual(s, []);
    } finally { await r.ctx.close(); }
  });

  test('A11Y-03 every select has an accessible name (filter "ישוב", "when?" hour, town dialog) (4.1.2, 3.3.2)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      const bad = [];
      await openFilter(page); bad.push(...unnamed(await axNodes(page)).filter(x => x === 'combobox').map(() => 'filter')); await closeDlg(page);
      await page.click('#cWhen'); await page.waitForSelector('#dlg.on'); bad.push(...unnamed(await axNodes(page)).filter(x => x === 'combobox').map(() => 'when')); await closeDlg(page);
      await page.click('#ctaCity'); await page.waitForSelector('#dlg.on'); bad.push(...unnamed(await axNodes(page)).filter(x => x === 'combobox').map(() => 'town'));
      assert.deepEqual(bad, []);
    } finally { await r.ctx.close(); }
  });

  test('A11Y-04 a search with no results is announced (the live result count is not emptied) (4.1.3)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      await page.fill('#q', 'קקקקזזזזז'); await page.waitForTimeout(400);
      assert.ok(await page.$('#sbody .empty'));
      assert.notEqual((await page.textContent('#sSub')).trim(), '', 'nothing in the live region');
    } finally { await r.ctx.close(); }
  });

  test('A11Y-05 Tab starts at a skip link or the search, not the map attribution / canvas; no English-only label (2.4.3, 2.4.1, 3.1.2)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      if (vendorPresent()) await mapReady(page).catch(() => {});
      await page.keyboard.press('Tab');
      const first = await page.evaluate(() => { const a = document.activeElement; return a.id || a.className || a.tagName; });
      assert.ok(first === 'q' || /skip/.test(first), 'first Tab stop: ' + first);
      const en = await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).filter(l => /^[\x20-\x7e]+$/.test(l)));
      assert.deepEqual(en, []);
    } finally { await r.ctx.close(); }
  });

  test('A11Y-06 map markers: closed / no-info letter >= 4.5:1 and shape >= 3:1 against the map (light and dark) (1.4.3, 1.4.11)', async () => {
    const bad = [];
    for (const dark of [false, true]) {
      const r = await open(B, '/', { viewport: DESK, dark }); const page = r.page;
      try {
        bad.push(...await page.evaluate(dark => {
          const P = s => { const v = /rgba?\(([^)]+)\)/.exec(s)[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; };
          const L = ([r, g, b]) => { const f = c => (c /= 255) <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
          const cr = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
          const mix = (a, b, t) => [0, 1, 2].map(i => a[i] * t + b[i] * (1 - t));
          const map = P(getComputedStyle(document.getElementById('map')).backgroundColor), out = [];
          const host = document.createElement('div'); host.style.cssText = 'position:fixed;top:0;left:0'; document.body.appendChild(host);
          for (const hc of ['chabad', 'eda', 'landa', 'products']) for (const st of ['', 'nu']) {
            host.innerHTML = `<div class="mkw"><div class="mk ${st}" style="background:var(--${hc})">x</div></div>`;
            const mk = host.querySelector('.mk'), cs = getComputedStyle(mk), op = +cs.opacity;
            const bg = mix(P(cs.backgroundColor), map, op), fg = mix(P(cs.color), map, op);
            const shape = hc === 'products' ? cr(mix(P(cs.color), map, op), map) : cr(bg, map); // products: the ring is the shape
            const t = cr(fg, bg);
            if (t < 4.5 || shape < 3) out.push(`${dark ? 'dark' : 'light'} ${hc} ${st || 'closed'}: letter ${t.toFixed(2)}, shape ${shape.toFixed(2)}`);
          }
          host.remove(); return out;
        }, dark));
      } finally { await r.ctx.close(); }
    }
    assert.deepEqual(bad, []);
  });

  test('A11Y-07 no empty heading while a place card is open (1.3.1, 2.4.6)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      await openCard(page);
      const empty = await page.evaluate(() => [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h => !h.closest('[inert],[hidden]') && getComputedStyle(h).display !== 'none' && !h.textContent.trim()).map(h => h.tagName + '#' + h.id));
      assert.deepEqual(empty, []);
    } finally { await r.ctx.close(); }
  });

  test('A11Y-08 list sections are headings and place rows are list items (1.3.1)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      await page.click('#ctaCity'); await page.waitForSelector('#dlg.on'); await page.selectOption('#cSel', 'צפת'); await page.click('#cOk');
      await page.waitForSelector('#sbody .sec-h', { timeout: 5000 });
      const s = await page.evaluate(() => ({ secNotHeading: [...document.querySelectorAll('#sbody .sec-h')].filter(e => !/^H[2-6]$/.test(e.tagName) && e.getAttribute('role') !== 'heading').length, rowsOutsideList: [...document.querySelectorAll('#sbody .item')].filter(e => !e.closest('li,[role=listitem]')).length }));
      assert.deepEqual(s, { secNotHeading: 0, rowsOutsideList: 0 });
    } finally { await r.ctx.close(); }
  });

  test('A11Y-09 no block elements (div) inside buttons – valid HTML for assistive tech (4.1.1 / 1.3.1)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try { assert.equal(await page.evaluate(() => document.querySelectorAll('button div, button p, button h1, button h2, button h3').length), 0); }
    finally { await r.ctx.close(); }
  });

  test('A11Y-10 phone: pinch zoom is not blocked over the list sheet (touch-action allows pinch-zoom) (1.4.4)', async () => {
    const r = await open(B, '/', { viewport: PHONE, mobile: true }); const page = r.page;
    try {
      const ta = await page.evaluate(() => ['.sheet', '.sbody', '.shead'].map(s => s + ':' + getComputedStyle(document.querySelector(s)).touchAction));
      assert.deepEqual(ta.filter(x => !/auto|pinch-zoom|manipulation/.test(x)), []);
    } finally { await r.ctx.close(); }
  });

  test('A11Y-11 forced colours (Windows contrast themes): a pressed chip looks different from an unpressed one (1.4.1, 1.4.11)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      await page.emulateMedia({ forcedColors: 'active' });
      await page.click('#cOpen'); await page.waitForTimeout(200);
      const s = await page.evaluate(() => { const rgb = v => (/rgba?\(([^)]+)\)/.exec(v) || [, v])[1].split(/[\s,/]+/).slice(0, 3).join(','); // forced colours keep the alpha, which does not show
        const k = e => { const c = getComputedStyle(e); return [rgb(c.backgroundColor), rgb(c.color), c.borderTopStyle, c.borderTopWidth, c.outlineStyle, c.textDecorationLine].join(' '); }; return [k(document.getElementById('cOpen')), k(document.querySelector('.chip[data-t]'))]; });
      assert.notEqual(s[0], s[1]);
    } finally { await r.ctx.close(); }
  });

  test('A11Y-12 a toast is still on screen after 3.5 s (2.2.1; proposed minimum 5 s)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      await openCard(page); await page.click('#fav'); await page.waitForTimeout(3500);
      assert.ok(await page.evaluate(() => document.getElementById('toast').classList.contains('on')), 'toast gone before 3.5 s');
    } finally { await r.ctx.close(); }
  });

  test('A11Y-13 the app links to an accessibility statement (IS 5568 / תקנה 35)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try { assert.ok(await page.evaluate(() => [...document.querySelectorAll('#sbody a, #sbody button')].some(e => /הצהרת נגישות/.test(e.textContent)))); }
    finally { await r.ctx.close(); }
  });

  test('A11Y-14 200% on a phone (195x422): dialog buttons fit the screen (1.4.4, 1.4.10)', async () => {
    const r = await open(B, '/', { viewport: { width: 195, height: 422 }, mobile: true }); const page = r.page;
    try {
      await openFilter(page);
      const out = await page.evaluate(() => [...document.querySelectorAll('#dlg .btn')].filter(b => { const r = b.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || b.scrollWidth > b.clientWidth + 1; }).map(b => b.textContent.trim()));
      assert.deepEqual(out, []);
    } finally { await r.ctx.close(); }
  });

  test('A11Y-15 card: the kashrut letter badge is hidden from screen readers like in the list (1.3.1)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try { await openCard(page); assert.equal(await page.getAttribute('#sbody .kbox .ks', 'aria-hidden'), 'true'); }
    finally { await r.ctx.close(); }
  });

  test('A11Y-16 English map attribution is marked lang="en" (3.1.2)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try { assert.equal(await page.evaluate(() => document.querySelector('.attr').closest('[lang]').getAttribute('lang')), 'en'); }
    finally { await r.ctx.close(); }
  });

  test('A11Y-17 the filter button name tells how many filters are on (4.1.2, 1.3.1)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      await openFilter(page); await page.click('#dlg [data-hc="chabad"]'); await page.waitForTimeout(200); await closeDlg(page);
      const n = await axNodes(page);
      assert.ok(n.some(x => x.role === 'button' && /סינון/.test(x.name) && /(1|אחד)/.test(x.name)), 'filter button: ' + n.filter(x => /סינון/.test(x.name)).map(x => x.name).join(','));
    } finally { await r.ctx.close(); }
  });

  test('A11Y-18 while a dialog is open the page behind it is inert (not only aria-modal) (1.3.2, 2.4.3)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      await openFilter(page);
      assert.deepEqual(await page.evaluate(() => ['.topbar', '#sheet', '#meBtn', '#map'].filter(s => !document.querySelector(s).closest('[inert],[aria-hidden=true]'))), []);
    } finally { await r.ctx.close(); }
  });

  test('A11Y-19 icons inside named controls are hidden (no bare "img" in the card) (1.1.1)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      await openCard(page);
      const n = await page.evaluate(() => [...document.querySelectorAll('button svg, a svg')].filter(s => !s.closest('[aria-hidden=true]') && s.getAttribute('aria-hidden') !== 'true').length);
      assert.equal(n, 0);
    } finally { await r.ctx.close(); }
  });
});

// ---------- S3-2 (map-ux): guards for what the fixes added ----------
describe('a11y S3-2 guards', () => {
  test('skip link: first Tab stop, Enter moves focus to the list heading (2.4.1)', async () => {
    const r = await open(B, '/', { viewport: PHONE, mobile: true }); const page = r.page;
    try {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'דילוג לרשימת המקומות');
      const vis = await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
      assert.ok(vis, 'skip link visible when focused');
      await page.keyboard.press('Enter'); await page.waitForTimeout(200);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'sTitle');
      assert.equal(await page.evaluate(() => { const r = document.getElementById('skip').getBoundingClientRect(); return r.bottom <= 0; }), true, 'hidden again without focus');
    } finally { await r.ctx.close(); }
  });

  test('phone: a tap (pointer focus) on a row does not pull the peek sheet up; only keyboard focus does (A11Y-01)', async () => {
    const r = await open(B, '/', { viewport: PHONE, mobile: true }); const page = r.page;
    try {
      const tf = () => page.evaluate(() => document.getElementById('sheet').style.transform);
      const before = await tf();
      const box = await page.evaluate(() => { const r = document.getElementById('ctaGps').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await page.mouse.move(box.x, box.y); await page.mouse.down(); await page.waitForTimeout(300);
      await page.mouse.move(5, 5); await page.mouse.up(); // released elsewhere: no click
      assert.equal(await tf(), before);
    } finally { await r.ctx.close(); }
  });

  test('accessibility statement: opens from the list footer, contact is the footer e-mail, no placeholders, focus returns (A11Y-13)', async () => {
    const r = await open(B, '/', { viewport: DESK }); const page = r.page;
    try {
      const mail = await page.getAttribute('#sbody .foot a[href^="mailto:"]', 'href');
      await page.focus('#a11yBtn'); await page.keyboard.press('Enter'); await page.waitForSelector('#dlg.on'); await page.waitForTimeout(250);
      assert.ok((await axNodes(page)).some(x => x.role === 'dialog' && x.name === 'הצהרת נגישות'));
      const t = await page.textContent('#dlg');
      assert.match(t, /מגבלות ידועות/); assert.match(t, /5568/);
      assert.doesNotMatch(t, /\[|ימולא|רכז הנגישות|טלפון:/, 'no placeholder or invented contact');
      assert.deepEqual(await page.$$eval('#dlg a[href^="mailto:"]', a => a.map(x => x.getAttribute('href'))), [mail]);
      await page.keyboard.press('Escape'); await page.waitForTimeout(250);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'a11yBtn');
    } finally { await r.ctx.close(); }
  });

  test('map: Hebrew label, markers hidden from screen readers, legend of the marker shapes, closed marker smaller (A11Y-05, -20, -21)', async t => {
    if (!vendorPresent()) return t.skip('no MapLibre in vendor/');
    const r = await open(B, '/', { viewport: DESK, geo: { latitude: 32.9646, longitude: 35.4960 } }); const page = r.page;
    try {
      if (await mapReady(page) !== 'gl') return t.skip('GL map not available');
      await page.evaluate(() => document.getElementById('meBtn').click());
      await page.waitForFunction(() => document.querySelectorAll('#map .mk').length > 5 && !document.getElementById('mlegend').hidden, null, { timeout: 8000 });
      const s = await page.evaluate(() => ({
        label: document.querySelector('#map [aria-label]')?.getAttribute('aria-label'),
        exposed: [...document.querySelectorAll('#map .mkw')].filter(m => !m.closest('[aria-hidden=true]')).length,
        legend: document.getElementById('mlegend').textContent, legendHidden: document.getElementById('mlegend').getAttribute('aria-hidden'),
        sizes: ['op', 'nu', 'closed'].map(k => { const m = [...document.querySelectorAll('#map .mk:not(.sel):not(.tw)')].find(e => k === 'closed' ? !e.matches('.op,.nu') : e.classList.contains(k)); return m ? m.getBoundingClientRect().width : null; }),
      }));
      assert.equal(s.label, 'מפה. כל המקומות שבמפה מופיעים גם ברשימה.');
      assert.equal(s.exposed, 0);
      assert.equal(s.legend, 'פתוחאין מידע על שעותסגור'); assert.equal(s.legendHidden, 'true');
      if (s.sizes[2] != null) assert.ok(s.sizes[2] < (s.sizes[0] ?? s.sizes[1]), 'closed marker is smaller: ' + s.sizes);
    } finally { await r.ctx.close(); }
  });
});

// ---------- S3-3 (map-ux): the last stage-3 findings, fixed (docs/a11y/stage3.md A11Y-22, -23, -26) ----------
describe('a11y S3-3', () => {
  const fs = (page, sel) => page.evaluate(s => parseFloat(getComputedStyle(document.querySelector(s)).fontSize), sel);

  test('A11Y-22 text sizes are rem: the browser font-size setting (not zoom) scales the text; 16px default looks as before (1.4.4)', async () => {
    const r = await open(B, '/', { viewport: PHONE, mobile: true }); const page = r.page;
    try {
      const toks = await page.evaluate(() => { const cs = getComputedStyle(document.documentElement); return [...document.styleSheets].flatMap(s => [...s.cssRules]).filter(x => x.selectorText === ':root').flatMap(x => [...x.style]).filter(n => n.startsWith('--fs-')).map(n => [n, cs.getPropertyValue(n).trim()]); });
      const px = toks.filter(([n, v]) => !/^--fs-mk/.test(n) && !/rem$/.test(v));
      assert.ok(toks.length >= 9, 'tokens found'); assert.deepEqual(px, [], 'text tokens in rem (marker letters stay px)');
      // default 16px: the same pixel sizes as the px tokens had
      assert.deepEqual([await fs(page, '#sbody .item .nm'), await fs(page, '#sTitle'), await fs(page, '.chip'), await fs(page, '#sbody .foot')], [16, 24, 14.5, 12]);
      // the browser's own font-size setting (Chrome: Settings > Appearance > Font size), as a user with 20px would have it
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.enable'); await cdp.send('Page.setFontSizes', { fontSizes: { standard: 20, fixed: 16 } });
      await page.reload(); await page.waitForSelector('#sbody .item'); await page.waitForTimeout(300);
      assert.deepEqual([await fs(page, '#sbody .item .nm'), await fs(page, '#sTitle'), await fs(page, '.chip')], [20, 30, 18.125]);
      assert.ok(await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 1), 'no sideways scroll with larger text');
    } finally { await r.ctx.close(); }
  });

  test('A11Y-23 400% (320x256): the chip row scrolls with the list, the top bar is only the search, chips still work by keyboard (1.4.10)', async () => {
    const r = await open(B, '/', { viewport: { width: 320, height: 256 } }); const page = r.page;
    try {
      const st = () => page.evaluate(() => ({ inList: !!document.querySelector('#sbody > .chips'), bar: Math.round(document.querySelector('.topbar').getBoundingClientRect().bottom), sw: document.scrollingElement.scrollWidth }));
      const s = await st();
      assert.equal(s.inList, true, 'chips at the top of the list'); assert.ok(s.bar <= 70, 'top bar is the search bar only: ' + s.bar); assert.equal(s.sw, 320);
      // keyboard: Tab reaches a chip in the list, it is on screen, Enter keeps focus on it and toggles it
      let chip = null;
      for (let i = 0; i < 12 && !chip; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(200); chip = await page.evaluate(() => { const e = document.activeElement; return e.closest('#sbody > .chips') && e.dataset.t ? e.dataset.t : null; }); }
      assert.ok(chip, 'a type chip reached with Tab');
      const vis = () => page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (h === e || e.contains(h)); });
      await page.waitForTimeout(400); assert.ok(await vis(), 'focused chip visible');
      await page.keyboard.press('Enter'); await page.waitForTimeout(300);
      assert.deepEqual(await page.evaluate(() => [document.activeElement.dataset.t, document.activeElement.getAttribute('aria-pressed'), !!document.querySelector('#sbody > .chips')]), [chip, 'true', true]);
      assert.match(await page.textContent('#sSub'), /\d/);
      // a card and back keeps the row in the list; a normal height puts it back in the top bar
      await page.evaluate(() => document.querySelector('#sbody .item').click()); await page.waitForSelector('.det');
      assert.ok(await page.evaluate(() => !!document.querySelector('#sbody > .chips')), 'chips stay with a card open');
      await page.setViewportSize({ width: 1280, height: 1024 }); await page.waitForTimeout(300);
      assert.deepEqual(await page.evaluate(() => [!!document.querySelector('.topbar > .chips'), !document.querySelector('#sbody .chips')]), [true, true]);
    } finally { await r.ctx.close(); }
  });

  test('A11Y-23 / QA3-3 400%: the map legend is never left under the top bar', async t => {
    if (!vendorPresent()) return t.skip('no MapLibre in vendor/');
    const r = await open(B, '/', { viewport: { width: 320, height: 256 }, geo: { latitude: 32.0840, longitude: 34.8340 } }); const page = r.page;
    try {
      if (await mapReady(page) !== 'gl') return t.skip('GL map not available');
      await page.evaluate(() => document.getElementById('meBtn').click()); await page.waitForTimeout(2500);
      const s = await page.evaluate(() => { const l = document.getElementById('mlegend'), t = document.querySelector('.topbar').getBoundingClientRect(); return { hidden: l.hidden, top: l.getBoundingClientRect().top, bar: t.bottom }; });
      assert.ok(s.hidden || s.top >= s.bar, JSON.stringify(s));
    } finally { await r.ctx.close(); }
  });

  test('A11Y-26 a place with no phone: no dead "אין טלפון" tile among the actions; the card says it in plain text', async () => {
    const r = await open(B, '/?p=c8535fa', { viewport: PHONE, mobile: true }); const page = r.page;
    try {
      await page.waitForSelector('.det');
      const s = await page.evaluate(() => ({
        dead: [...document.querySelectorAll('.det .acts > *')].filter(e => !(e.matches('a[href]') || e.matches('button'))).map(e => e.outerHTML.slice(0, 60)),
        acts: [...document.querySelectorAll('.det .acts > *')].map(e => e.textContent.trim()),
        cols: getComputedStyle(document.querySelector('.det .acts')).gridTemplateColumns.split(' ').length,
        text: [...document.querySelectorAll('.det .row span')].map(e => e.textContent).includes('אין טלפון'),
        inControl: [...document.querySelectorAll('.det a, .det button')].some(e => /אין טלפון/.test(e.textContent)),
      }));
      assert.deepEqual(s.dead, []); assert.equal(s.acts.some(x => /טלפון|חיוג/.test(x)), false);
      assert.equal(s.cols, 2, 'two actions share the row'); assert.equal(s.text, true); assert.equal(s.inControl, false);
      // a place with a phone keeps the call button and has no such text
      await page.goto(new URL('/?p=565847f', page.url()).href); await page.waitForSelector('.det');
      assert.deepEqual(await page.evaluate(() => [!!document.querySelector('.det .acts a[href^="tel:"]'), /אין טלפון/.test(document.querySelector('.det').textContent)]), [true, false]);
    } finally { await r.ctx.close(); }
  });
});
