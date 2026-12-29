import test from 'node:test';
import assert from 'node:assert/strict';
import { exchangeAddresses, getExchangeLabel } from '../lib/exchanges.ts';
test('exchange attribution is exact and network-scoped', () => {
  const q = '0x28c6c06298d514db089934071355e5743bf21d60';
  assert.equal(getExchangeLabel('ethereum', q.toUpperCase()).name, 'Binance');
  assert.equal(getExchangeLabel('base', q), undefined);
  assert.equal(getExchangeLabel('ethereum', q + '0'), undefined);
  assert.equal(getExchangeLabel('ethereum', '0x' + '1'.repeat(40)), undefined);
});
test('Solana public labels are case-sensitive', () => {
  const q = '38xCLm9kSExfGU1GdyVuX4vop7SZns9kU2mQyTmmMdUP';
  assert.equal(getExchangeLabel('solana', q).name, 'Binance');
  assert.equal(getExchangeLabel('solana', q.toLowerCase()), undefined);
});
test('all exchange labels have source provenance and locally bundled logo images', () => {
  const seen = new Set();
  for (const row of exchangeAddresses) {
    const key = row.network + ':' + row.address;
    assert(!seen.has(key));
    seen.add(key);
    const label = getExchangeLabel(row.network, row.address);
    assert(label.logo.startsWith('data:image/'));
    assert(label.source.startsWith('https://'));
    assert.match(label.checkedAt, /^\d{4}-\d{2}-\d{2}$/);
    assert(label.logoSource.startsWith('https://'));
  }
  assert(new Set(exchangeAddresses.map((r) => r.exchange)).size >= 80);
  assert(exchangeAddresses.length >= 3000);
});

test('user-reported TRON address is attributed to MEXC, not Bybit', () => {
  assert.equal(getExchangeLabel('tron', 'TEPSrSYPDSQ7yXpMFPq91Fb1QEWpMkRGfn').name, 'MEXC');
});

test('exchange labels cover all supported networks without guessing unknown addresses', () => {
  assert.deepEqual([...new Set(exchangeAddresses.map((r) => r.network))].sort(), [
    'arbitrum',
    'base',
    'bnb',
    'ethereum',
    'litecoin',
    'optimism',
    'polygon',
    'solana',
    'ton',
    'tron',
  ]);
  assert.equal(getExchangeLabel('ton', '0:' + '0'.repeat(64)), undefined);
});
test('TON friendly addresses resolve to the same exchange as canonical raw form', () => {
  const row = exchangeAddresses.find((r) => r.network === 'ton' && r.address.startsWith('0:'));
  const b = Buffer.concat([Buffer.from([17, 0]), Buffer.from(row.address.slice(2), 'hex'), Buffer.alloc(2)]);
  let crc = 0;
  for (const n of b.subarray(0, 34)) {
    crc ^= n << 8;
    for (let i = 0; i < 8; i++) crc = crc & 32768 ? (crc << 1) ^ 0x1021 : crc << 1;
    crc &= 65535;
  }
  b.writeUInt16BE(crc, 34);
  assert.equal(getExchangeLabel('ton', b.toString('base64url')).name, getExchangeLabel('ton', row.address).name);
  b[35] ^= 1;
  assert.equal(getExchangeLabel('ton', b.toString('base64url')), undefined);
});
