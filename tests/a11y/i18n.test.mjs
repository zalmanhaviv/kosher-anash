// S3-1 (a11y-i18n): src/i18n/he.json must stay in step with the app's real wording, and en.json must have the same keys.
// No browser, no network. Run: node --test tests/a11y/i18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = f => readFileSync(join(ROOT, f), 'utf8');
const he = JSON.parse(read('src/i18n/he.json')), en = JSON.parse(read('src/i18n/en.json'));
const SRC = read('src/template.html') + '\n' + read('src/logic.js');

// leaves as [path, value]; keys starting with '_' are notes, 'a11y' holds proposed strings not yet in the app
function leaves(o, p = '') {
  if (Array.isArray(o)) return o.flatMap((v, i) => leaves(v, `${p}[${i}]`));
  if (o && typeof o === 'object') return Object.entries(o).filter(([k]) => !k.startsWith('_')).flatMap(([k, v]) => leaves(v, p ? `${p}.${k}` : k));
  return [[p, o]];
}
// strings the app builds from smaller pieces, so the whole sentence is not one literal in the source
const COMPOSED = {
  'distance.km_from_center': "' ק״מ' + (short ? '' : ' ממרכז ' + S.city)",
};

test('he.json and en.json have exactly the same keys', () => {
  const k = o => leaves(o).map(([p]) => p).sort();
  assert.deepEqual(k(en), k(he));
});

test('every he.json string (outside a11y.*) is the wording the app really shows', () => {
  const missing = [];
  for (const [path, v] of leaves(he)) {
    if (path.startsWith('a11y.') || COMPOSED[path]) continue;
    assert.equal(typeof v, 'string', path);
    // placeholders split the text; every literal piece of 2+ characters must be in the source as written
    for (const part of v.split(/\{[a-z]+\}/).map(s => s.trim()).filter(s => s.length >= 2))
      if (!SRC.includes(part)) missing.push(`${path}: «${part}»`);
  }
  assert.deepEqual(missing, [], 'wording changed in the app: update src/i18n/he.json (and en.json keys) in the same change');
});

test('en.json is a skeleton: no Hebrew in it', () => {
  const heb = leaves(en).filter(([p, v]) => !p.startsWith('_') && /[א-ת]/.test(v));
  assert.deepEqual(heb, []);
});
