import type { Transfer } from './shared.ts';
import { read, iso, transfer, currentCursor, writeCursor } from './shared.ts';
export async function bitcoinDateHistory(
  start: number,
  end: number,
  address: string,
  readJSON: (url: string) => Promise<any>,
) {
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end < start ||
    end > Date.now() + 86400000
  )
    throw Error('Invalid history date range');
  let origin = 'https://blockstream.info/api';
  const get = async (path: string) => {
    try {
      return await readJSON(origin + path);
    } catch {
      origin = origin.includes('blockstream') ? 'https://mempool.space/api' : 'https://blockstream.info/api';
      return readJSON(origin + path);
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
      if (!Array.isArray(rows)) throw Error('Invalid Bitcoin history response');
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
    if (!Number.isSafeInteger(tip) || tip < 0) throw Error('Invalid Bitcoin tip');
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
      if (!block || !Number.isFinite(block.timestamp)) throw Error('Invalid Bitcoin block time');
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
          if (!Array.isArray(rows)) throw Error('Invalid Bitcoin transactions');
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
      hash: t.txid,
      from: { hash: t.vin?.find((v: any) => v.prevout?.scriptpubkey_address)?.prevout.scriptpubkey_address },
      to: { hash: t.vout?.find((v: any) => v.scriptpubkey_address)?.scriptpubkey_address },
      value: (t.vout || []).reduce((sum: number, v: any) => sum + v.value, 0),
      timestamp: new Date(t.status.block_time * 1000).toISOString(),
      block_number: t.status.block_height,
      status: 'ok',
      method: 'UTXO',
    }));
  return {
    transactions,
    source: origin,
    source_name: origin.includes('blockstream') ? 'Blockstream Esplora' : 'mempool.space',
    partial_history: partial,
    range: { start, end },
    fetched_at: new Date().toISOString(),
  };
}
export async function bitcoin(action: string, q: string) {
  const base = 'https://blockstream.info/api';
  let provider = base;
  const get = async (path: string) => {
    try {
      return await read(provider + path, undefined, { timeoutMs: 4000, retries: 0 });
    } catch {
      provider = provider === base ? 'https://mempool.space/api' : base;
      return read(provider + path, undefined, { timeoutMs: 4000, retries: 0 });
    }
  };
  const pack = (list: any[], focus = '') => {
    const transactions = list.map((t) => ({
      hash: t.txid,
      from: { hash: t.vin.find((v: any) => v.prevout?.scriptpubkey_address)?.prevout.scriptpubkey_address },
      to: { hash: t.vout.find((v: any) => v.scriptpubkey_address)?.scriptpubkey_address },
      value: t.vout.reduce((s: number, v: any) => s + v.value, 0),
      timestamp: t.status.block_time ? iso(t.status.block_time * 1000) : undefined,
      block_number: t.status.block_height,
      status: t.status.confirmed ? 'ok' : 'pending',
      method: 'UTXO',
    }));
    const transfers: Transfer[] = [];
    for (const t of list) {
      const senders = [...new Set<string>(t.vin.map((v: any) => v.prevout?.scriptpubkey_address).filter(Boolean))];
      if (!senders.length) continue;
      const time = t.status.block_time ? iso(t.status.block_time * 1000) : undefined;
      if (senders.length === 1) {
        t.vout.forEach((v: any, i: number) => {
          const x = transfer(
            t.txid + ':' + i,
            t.txid,
            senders[0],
            v.scriptpubkey_address,
            v.value,
            8,
            'BTC',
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
        if (!spends && v.scriptpubkey_address !== focus) return;
        const x = transfer(
          t.txid + ':' + i,
          t.txid,
          spends ? focus : senders[0],
          v.scriptpubkey_address,
          v.value,
          8,
          'BTC',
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
      'https://mempool.space/api/v1/transaction-times?' +
        pending.map((t) => 'txId[]=' + encodeURIComponent(t.hash)).join('&'),
      undefined,
      { timeoutMs: 2500, retries: 0 },
    ).catch(() => []);
    pending.forEach((t, i) => {
      if (Number.isFinite(times[i]) && times[i] > 0) t.timestamp = iso(times[i] * 1000);
    });
    return rows;
  };
  const source = { source: provider, source_name: provider === base ? 'Blockstream Esplora' : 'mempool.space' };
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
      ...source,
      ...bundle,
      transactions: [...new Map([...pending, ...bundle.transactions].map((t) => [t.hash, t])).values()].slice(0, 100),
      warnings: [
        ...(feedUnavailable
          ? ['Bitcoin transaction feed is temporarily unavailable. Block statistics are available.']
          : []),
        ...(recent === null ? ['Bitcoin mempool feed is temporarily unavailable.'] : []),
        ...(details.some((entry) => entry.status === 'rejected')
          ? ['Some pending Bitcoin transactions could not be loaded.']
          : []),
      ],
      stats: { total_blocks: blocks[0].height },
      chart: blocks.map((b: any) => ({ date: iso(b.timestamp * 1000), transactions_count: b.tx_count })),
      activity_label: 'Transactions in recent Bitcoin blocks',
    };
  }
  if (action === 'transaction') {
    const raw = await get('/tx/' + encodeURIComponent(q)),
      bundle = pack([raw]),
      head = raw.status?.confirmed ? await get('/blocks/tip/height').catch(() => null) : null;
    return {
      ...source,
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
  if (action === 'balance') return { ...source, data, canonical_address: q };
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
    ...source,
    data,
    canonical_address: q,
    ...bundle,
    next_cursor:
      !exhausted && !incomplete && lastConfirmed && page.length >= 25
        ? writeCursor({ after: lastConfirmed.txid })
        : null,
    warnings: incomplete ? ['Some Bitcoin history pages could not be loaded.'] : [],
    coverage:
      'Up to 100 recent confirmed and pending transactions. Graph shows outputs of single-input-address transactions; multi-party UTXO transactions are omitted to avoid inferred attribution.',
  };
}
