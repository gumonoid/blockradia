import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, routeSearch } from '../lib/app-route.ts';

const networks = ['bitcoin', 'ethereum', 'tron'];

test('a wallet route survives a round trip through the URL', () => {
  const route = { network: 'ethereum', q: '0x' + 'a'.repeat(40), kind: 'address' };
  assert.deepEqual(parseRoute(routeSearch(route), networks, 'bitcoin'), route);
  const tx = { network: 'tron', q: 'f'.repeat(64), kind: 'transaction' };
  assert.deepEqual(parseRoute(routeSearch(tx), networks, 'bitcoin'), tx);
});

test('views use readable slugs and the overview has none', () => {
  assert.equal(routeSearch({ network: 'bitcoin', view: 'История' }), '?network=bitcoin&view=history');
  assert.deepEqual(parseRoute('?network=bitcoin&view=history', networks, 'bitcoin'), {
    network: 'bitcoin',
    view: 'История',
  });
  assert.equal(routeSearch({ network: 'bitcoin', view: 'Обзор' }), '?network=bitcoin');
});

test('unknown networks, kinds and views fall back instead of being trusted', () => {
  assert.deepEqual(parseRoute('?network=evil&view=admin', networks, 'bitcoin'), { network: 'bitcoin' });
  assert.deepEqual(parseRoute('?network=tron&q=abc&kind=script', networks, 'bitcoin'), {
    network: 'tron',
    q: 'abc',
    kind: 'address',
  });
  assert.deepEqual(parseRoute('', networks, 'bitcoin'), { network: 'bitcoin' });
  assert.equal(parseRoute('?q=' + 'x'.repeat(500), networks, 'bitcoin').q.length, 200);
});
