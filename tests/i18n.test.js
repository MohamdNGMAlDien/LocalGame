import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, setLang, t, dirOf, DEFAULT_LANG } from '../src/i18n/index.js';

test('every language has exactly the same keys as the default one', () => {
  const base = Object.keys(LANGS[DEFAULT_LANG].text).sort();
  for (const [code, lang] of Object.entries(LANGS)) {
    assert.deepEqual(Object.keys(lang.text).sort(), base, `${code} keys`);
    for (const [k, v] of Object.entries(lang.text)) assert.ok(v.trim().length > 0, `${code}.${k} is empty`);
  }
});

test('placeholders match between languages', () => {
  const marks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const key of Object.keys(LANGS.ar.text)) assert.equal(marks(LANGS.en.text[key]), marks(LANGS.ar.text[key]), key);
});

test('t() inserts values, switches language and never crashes on a missing key', () => {
  setLang('en');
  assert.equal(t('turnOf', { name: 'Sara' }), "Sara's turn");
  assert.equal(dirOf(), 'ltr');
  assert.equal(t('nope'), 'nope');
  setLang('ar');
  assert.equal(dirOf(), 'rtl');
  assert.ok(t('turnOf', { name: 'س' }).includes('س'));
  assert.equal(setLang('xx'), 'ar', 'unknown language is ignored');
});
