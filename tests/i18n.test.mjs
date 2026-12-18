import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dictionary, setLanguage, t, tf } from '../lib/i18n.ts';

test('every dictionary key has ru, en and zh text', () => {
  const entries = Object.entries(dictionary());
  assert.ok(entries.length > 500);
  for (const [ru, value] of entries) {
    assert.ok(ru.trim(), 'empty Russian key');
    assert.ok(value.en?.trim(), 'missing en for ' + ru);
    assert.ok(value.zh?.trim(), 'missing zh for ' + ru);
  }
});

test('placeholders match across languages', () => {
  const names = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const [ru, value] of Object.entries(dictionary())) {
    assert.deepEqual(names(value.en), names(ru), 'en placeholders for ' + ru);
    assert.deepEqual(names(value.zh), names(ru), 'zh placeholders for ' + ru);
  }
});

test('tf fills placeholders after translating', () => {
  setLanguage('en');
  assert.equal(tf('{name}, основная сеть', { name: 'Base' }), 'Base mainnet');
  assert.equal(t('Сбросить фильтры'), 'Clear filters');
  setLanguage('ru');
  assert.equal(tf('{name}, основная сеть', { name: 'Base' }), 'Base, основная сеть');
});

test('components use the dictionary instead of inline en/ru/zh helpers', async () => {
  const dirs = ['app', 'components/explorer'];
  for (const dir of dirs)
    for (const file of await readdir(dir)) {
      if (!file.endsWith('.tsx')) continue;
      const source = await readFile(dir + '/' + file, 'utf8');
      assert.doesNotMatch(source, /\(en: string, ru: string, zh: string\)/, file);
      assert.doesNotMatch(source, /language === 'ru'\s*\?\s*['"`][^'"`]*[а-яё]/i, file);
    }
});
test('table footer and history network filter are translated', () => {
  setLanguage('en');
  assert.equal(tf('Показано {shown} из {total} операций', { shown: 10, total: 42 }), 'Showing 10 of 42 operations');
  assert.equal(t('Все сети'), 'All networks');
  setLanguage('zh');
  assert.equal(t('Все сети'), '所有网络');
  setLanguage('ru');
  assert.equal(tf('Показано {shown} из {total} операций', { shown: 1, total: 1 }), 'Показано 1 из 1 операций');
});
