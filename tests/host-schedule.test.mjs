import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hostHeaders,
  hostInterval,
  hostSchedule,
  MAX_QUEUE_WAIT_MS,
  reserveHost,
  suspendHost,
  suspensionMs,
} from '../lib/host-schedule.ts';

test('requests to one host are spaced and a full queue is refused', () => {
  hostSchedule.clear();
  const step = hostInterval('toncenter.com');
  assert.equal(reserveHost('toncenter.com', 1000), 0);
  assert.equal(reserveHost('toncenter.com', 1000), step);
  assert.equal(reserveHost('api.kraken.com', 1000), 0, 'hosts do not block each other');
  assert.throws(() => {
    for (let i = 0; i < 100; i++) reserveHost('toncenter.com', 1000);
  }, /очередь/);
  assert(hostSchedule.get('toncenter.com') - 1000 <= MAX_QUEUE_WAIT_MS + step);
  hostSchedule.clear();
});

test('a TronGrid suspension holds back the next request for the announced time', () => {
  hostSchedule.clear();
  const body =
    '{"Error":"request credit rate exceeded the allowed_credit(300 credits/s), and the query server is suspended for 5 s."}';
  assert.equal(suspensionMs(body), 5700);
  assert.equal(suspensionMs('{"Error":"other"}'), 0);
  suspendHost('api.trongrid.io', suspensionMs(body), 1000);
  assert.equal(reserveHost('api.trongrid.io', 1000), 5700);
  hostSchedule.clear();
});

test('the TronGrid key speeds up its host and is sent nowhere else', () => {
  const old = process.env.TRONGRID_API_KEY;
  delete process.env.TRONGRID_API_KEY;
  assert.deepEqual(hostHeaders('api.trongrid.io'), {});
  const slow = hostInterval('api.trongrid.io');
  process.env.TRONGRID_API_KEY = 'fixture-key';
  try {
    assert.deepEqual(hostHeaders('api.trongrid.io'), { 'TRON-PRO-API-KEY': 'fixture-key' });
    assert.deepEqual(hostHeaders('tron-rpc.publicnode.com'), {});
    assert(hostInterval('api.trongrid.io') < slow);
  } finally {
    if (old === undefined) delete process.env.TRONGRID_API_KEY;
    else process.env.TRONGRID_API_KEY = old;
  }
});
