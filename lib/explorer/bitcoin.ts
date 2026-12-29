import type { Transfer } from './shared.ts';
import { read, iso, transfer, currentCursor, writeCursor } from './shared.ts';
type Chain = { name: string; symbol: string; apis: { url: string; name: string }[]; times: string };
/** Bitcoin-like chains served by Esplora-compatible APIs. */
const chains = {
  bitcoin: {
    name: 'Bitcoin',
    symbol: 'BTC',
    apis: [
      { url: 'https://blockstream.info/api', name: 'Blockstream Esplora' },
      { url: 'https://mempool.space/api', name: 'mempool.space' },
    ],
    times: 'https://mempool.space/api/v1/transaction-times',
  },
  litecoin: {
    name: 'Litecoin',
    symbol: 'LTC',
    apis: [{ url: 'https://litecoinspace.org/api', name: 'litecoinspace.org' }],
    times: 'https://litecoinspace.org/api/v1/transaction-times',
  },
} satisfies Record<string, Chain>;
export type UtxoNetwork = keyof typeof chains;
export const isUtxo = (network: string): network is UtxoNetwork => Object.hasOwn(chains, network);

/**
 * Litecoin's private pool (MWEB). The last transaction of a block carries the whole pool balance
 * forward in one output; that balance is not a payment, so it is left out of outputs and sums.
 */
const isPool = (output: any) => /^5820[0-9a-f]{64}$/.test(output?.scriptpubkey || '');
const outputs = (t: any): any[] => (t.vout || []).filter((v: any) => !isPool(v));
/** Input addresses. Withdrawals from the pool come from the pool itself, not from others' deposits beside it. */
function inputs(t: any): string[] {
  const prevouts = (t.vin || []).map((v: any) => v.prevout).filter((v: any) => v?.scriptpubkey_address),
    pool = prevouts.find(isPool);
  return pool ? [pool.scriptpubkey_address] : [...new Set<string>(prevouts.map((v: any) => v.scriptpubkey_address))];
}
const row = (t: any) => ({
  hash: t.txid,
  from: { hash: inputs(t)[0] },
  to: { hash: outputs(t).find((v) => v.scriptpubkey_address)?.scriptpubkey_address },
  value: outputs(t).reduce((sum, v) => sum + v.value, 0),
  method: (t.vin || []).some((v: any) => isPool(v.prevout)) ? 'MWEB' : 'UTXO',
});

export async function bitcoinDateHistory(
  start: number,
  end: number,
  address: string,
  readJSON: (url: string) => Promise<any>,
  network: UtxoNetwork = 'bitcoin',
) {
  const { apis, name }: Chain = chains[network];
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end < start ||
    end > Date.now() + 86400000
  )
    throw Error('Invalid history date range');
  let api = apis[0];
  const get = async (path: string) => {
    try {
      return await readJSON(api.url + path);
    } catch {
      api = apis.find((other) => other !== api) || api;
      return readJSON(api.url + path);
    }
  };
  const begin = Math.floor(start / 1000),
    until = Math.floor(end / 1000),
    found = new Map<string, any>();
  let partial = false;
  if (address) {
    let cursor = '';
    for (let page = 0; page < 80; page++) {
      const rows = await get('/address/' + encodeURIComponent(address) + '/txs/chain' + (cursor ? '/' + cursor : ''));
      if (!Array.isArray(rows)) throw Error(`Invalid ${name} history response`);
      if (!rows.length) break;
      for (const tx of rows)
        if (tx.status?.confirmed && tx.status.block_time >= begin && tx.status.block_time <= until)
          found.set(tx.txid, tx);
      if (found.size >= 100 || rows.some((tx: any) => tx.status?.block_time < begin)) break;
      const last = rows.at(-1)?.txid;
      if (!last || last === cursor) break;
      cursor = last;
      if (page === 79) partial = true;
    }
  } else {
    const tip = Number(await get('/blocks/tip/height'));
    if (!Number.isSafeInteger(tip) || tip < 0) throw Error(`Invalid ${name} tip`);
    let lo = 0,
      hi = tip,
      nearest = 0;
    // Bitcoin header times may be up to two hours ahead. Search above the
    // selected boundary, then inspect actual block timestamps walking backwards.
    const target = until + 7200;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2),
        blocks = await get('/blocks/' + mid),
        block = blocks[0];
      if (!block || !Number.isFinite(block.timestamp)) throw Error(`Invalid ${name} block time`);
      if (block.timestamp <= target) {
        nearest = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    let height = Math.min(tip, nearest + 24);
    for (let page = 0; page < 80 && height >= 0 && found.size < 100; page++) {
      const blocks = await get('/blocks/' + height);
      if (!Array.isArray(blocks) || !blocks.length) break;
      let stop = false;
      for (const block of blocks) {
        if (block.timestamp < begin - 7200) {
          stop = true;
          break;
        }
        if (block.timestamp < begin || block.timestamp > until) continue;
        for (let offset = 0; offset < block.tx_count && found.size < 100; offset += 25) {
          const rows = await get('/block/' + block.id + '/txs' + (offset ? '/' + offset : ''));
          if (!Array.isArray(rows)) throw Error(`Invalid ${name} transactions`);
          for (const tx of rows)
            if (tx.status?.confirmed && tx.status.block_time >= begin && tx.status.block_time <= until)
              found.set(tx.txid, tx);
        }
        if (found.size >= 100) break;
      }
      if (stop) break;
      const next = blocks.at(-1).height - 1;
      if (next >= height) break;
      height = next;
      if (page === 79) partial = true;
    }
  }
  const transactions = [...found.values()]
    .sort((a, b) => b.status.block_time - a.status.block_time || b.status.block_height - a.status.block_height)
    .slice(0, 100)
    .map((t) => ({
      ...row(t),
      timestamp: new Date(t.status.block_time * 1000).toISOString(),
      block_number: t.status.block_height,
      status: 'ok',
    }));
  return {
    transactions,
    source: api.url,
    source_name: api.name,
    partial_history: partial,
    range: { start, end },
    fetched_at: new Date().toISOString(),
  };
}
export async function bitcoin(action: string, q: string, network: UtxoNetwork = 'bitcoin') {
  const { apis, name, symbol, times: timesURL }: Chain = chains[network];
  let api = apis[0];
  if (/^(bc1|ltc1)/i.test(q)) q = q.toLowerCase();
  const get = async (path: string) => {
    try {
      return await read(api.url + path, undefined, { timeoutMs: 4000, retries: 0 });
    } catch {
      api = apis.find((other) => other !== api) || api;
      return read(api.url + path, undefined, { timeoutMs: 4000, retries: 0 });
    }
  };
  const pack = (list: any[], focus = '') => {
    const transactions = list.map((t) => ({
      ...row(t),
      timestamp: t.status.block_time ? iso(t.status.block_time * 1000) : undefined,
      block_number: t.status.block_height,
      status: t.status.confirmed ? 'ok' : 'pending',
    }));
    const transfers: Transfer[] = [];
    for (const t of list) {
      const senders = inputs(t);
      if (!senders.length) continue;
      const time = t.status.block_time ? iso(t.status.block_time * 1000) : undefined;
      if (senders.length === 1) {
        t.vout.forEach((v: any, i: number) => {
          if (isPool(v)) return;
          const x = transfer(
            t.txid + ':' + i,
            t.txid,
            senders[0],
            v.scriptpubkey_address,
            v.value,
            8,
            symbol,
            'native',
            time,
          );
          if (x) transfers.push(x);
        });
        continue;
      }
      // Multi-input transactions (CoinJoin, consolidation): an input cannot be tied to an output, so only flows of the focus address are emitted, with every input listed for AML review.
      if (!focus) continue;
      const spends = senders.includes(focus);
      t.vout.forEach((v: any, i: number) => {
        if (isPool(v)) return;
        if (!spends && v.scriptpubkey_address !== focus) return;
        const x = transfer(
          t.txid + ':' + i,
          t.txid,
          spends ? focus : senders[0],
          v.scriptpubkey_address,
          v.value,
          8,
          symbol,
          'native',
          time,
        );
        if (x) transfers.push({ ...x, co_inputs: senders });
      });
    }
    return { transactions, transfers };
  };
  const stamp = async (rows: any[]) => {
    const pending = rows.filter((t) => t.status === 'pending');
    if (!pending.length) return rows;
    const times = await read(
      timesURL + '?' + pending.map((t) => 'txId[]=' + encodeURIComponent(t.hash)).join('&'),
      undefined,
      { timeoutMs: 2500, retries: 0 },
    ).catch(() => []);
    pending.forEach((t, i) => {
      if (Number.isFinite(times[i]) && times[i] > 0) t.timestamp = iso(times[i] * 1000);
    });
    return rows;
  };
  const source = () => ({ source: api.url, source_name: api.name });
  if (action === 'overview') {
    const [blocks, recent] = await Promise.all([get('/blocks'), get('/mempool/recent').catch(() => null)]);
    let feedUnavailable = false;
    const pages: string[] = [];
    for (const block of blocks) {
      for (let offset = 0; offset < (block.tx_count ?? 100) && pages.length < 4; offset += 25)
        pages.push('/block/' + block.id + '/txs' + (offset ? '/' + offset : ''));
      if (pages.length === 4) break;
    }
    const loaded = await Promise.allSettled(pages.map((path) => get(path)));
    feedUnavailable = loaded.some((p) => p.status === 'rejected');
    const bundle = pack(loaded.flatMap((p) => (p.status === 'fulfilled' ? p.value : [])));
    const details = await Promise.allSettled((recent || []).map((t: any) => get('/tx/' + encodeURIComponent(t.txid))));
    const pending = await stamp(
      details.flatMap((entry: any) => (entry.status === 'fulfilled' ? pack([entry.value]).transactions : [])),
    );
    return {
      ...source(),
      ...bundle,
      transactions: [...new Map([...pending, ...bundle.transactions].map((t) => [t.hash, t])).values()].slice(0, 100),
      warnings: [
        ...(feedUnavailable
          ? [`${name} transaction feed is temporarily unavailable. Block statistics are available.`]
          : []),
        ...(recent === null ? [`${name} mempool feed is temporarily unavailable.`] : []),
        ...(details.some((entry) => entry.status === 'rejected')
          ? [`Some pending ${name} transactions could not be loaded.`]
          : []),
      ],
      stats: { total_blocks: blocks[0].height },
      chart: blocks.map((b: any) => ({ date: iso(b.timestamp * 1000), transactions_count: b.tx_count })),
      activity_label: `Transactions in recent ${name} blocks`,
    };
  }
  if (action === 'transaction') {
    const raw = await get('/tx/' + encodeURIComponent(q)),
      bundle = pack([raw]),
      head = raw.status?.confirmed ? await get('/blocks/tip/height').catch(() => null) : null;
    return {
      ...source(),
      ...bundle,
      data: {
        ...bundle.transactions[0],
        ...(Number.isSafeInteger(raw.fee) ? { fee: { value: raw.fee } } : {}),
        ...(Number.isSafeInteger(head) && raw.status?.block_height != null
          ? { confirmations: Math.max(0, head - raw.status.block_height + 1) }
          : {}),
      },
    };
  }
  const a = await get('/address/' + encodeURIComponent(q));
  const data = {
    hash: q,
    coin_balance:
      a.chain_stats.funded_txo_sum -
      a.chain_stats.spent_txo_sum +
      a.mempool_stats.funded_txo_sum -
      a.mempool_stats.spent_txo_sum,
    is_contract: false,
  };
  if (action === 'balance') return { ...source(), data, canonical_address: q };
  const afterValue = currentCursor()?.after,
    after = typeof afterValue === 'string' && /^[0-9a-f]{64}$/.test(afterValue) ? afterValue : '';
  let history = await get('/address/' + encodeURIComponent(q) + (after ? '/txs/chain/' + after : '/txs')),
    incomplete = false,
    exhausted = after ? history.length < 25 : false;
  for (let page = 0; page < 3 && history.length < 100 && !exhausted; page++) {
    const last = history.filter((t: any) => t.status.confirmed).at(-1);
    if (!last) break;
    try {
      const older = await get('/address/' + encodeURIComponent(q) + '/txs/chain/' + encodeURIComponent(last.txid));
      if (older.length < 25) exhausted = true;
      if (!older.length) break;
      const merged = [...new Map([...history, ...older].map((t: any) => [t.txid, t])).values()];
      if (merged.length === history.length) break;
      history = merged;
    } catch {
      incomplete = true;
      break;
    }
  }
  const page = history.slice(0, 100),
    bundle = pack(page, q);
  await stamp(bundle.transactions);
  const lastConfirmed = page.filter((t: any) => t.status.confirmed).at(-1);
  return {
    ...source(),
    data,
    canonical_address: q,
    ...bundle,
    next_cursor:
      !exhausted && !incomplete && lastConfirmed && page.length >= 25
        ? writeCursor({ after: lastConfirmed.txid })
        : null,
    warnings: incomplete ? [`Some ${name} history pages could not be loaded.`] : [],
    coverage:
      'Up to 100 recent confirmed and pending transactions. Graph shows outputs of single-input-address transactions; multi-party UTXO transactions are omitted to avoid inferred attribution.',
  };
}
