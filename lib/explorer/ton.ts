import type { Transfer } from './shared.ts';
import { context, read, iso, transfer, activity, currentCursor, writeCursor } from './shared.ts';
export function tonRaw(q: string) {
  if (/^-?\d:[0-9a-fA-F]{64}$/.test(q)) return q.toLowerCase();
  if (!/^[A-Za-z0-9_-]{48}$/.test(q)) throw Error('Неверный адрес TON');
  const bytes = Uint8Array.from(atob(q.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  if (bytes.length !== 36 || ![0x11, 0x51].includes(bytes[0] & 0x7f)) throw Error('Неверный адрес TON');
  if (bytes[0] & 0x80) throw Error('Адрес testnet не подходит для Mainnet');
  let crc = 0;
  for (const b of bytes.slice(0, 34)) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  if (bytes[34] !== crc >> 8 || bytes[35] !== crc % 256) throw Error('Неверная контрольная сумма TON');
  return (
    (bytes[1] === 255 ? -1 : bytes[1]) +
    ':' +
    Array.from(bytes.slice(2, 34))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  );
}
export function tonBundle(d: any) {
  const transfers: Transfer[] = [],
    transactions: any[] = [];
  for (const t of d.transactions || []) {
    const messages = [t.in_msg, ...(t.out_msgs || [])].filter(Boolean);
    for (const m of messages) {
      const x = transfer(
        m.hash,
        t.hash,
        m.source?.toLowerCase(),
        m.destination?.toLowerCase(),
        m.value,
        9,
        'TON',
        'native',
        iso(t.now * 1000),
        'message',
      );
      if (x && !m.bounced) transfers.push(x);
    }
    const m =
      messages
        .filter((m: any) => m.source && m.destination && !m.bounced)
        .reduce((best: any, m: any) => {
          try {
            return BigInt(m.value || 0) > BigInt(best?.value || 0) ? m : best;
          } catch {
            return best;
          }
        }, null) || t.in_msg;
    transactions.push({
      hash: t.hash,
      from: { hash: m?.source?.toLowerCase() || t.account?.toLowerCase() },
      to: { hash: m?.destination?.toLowerCase() || t.account?.toLowerCase() },
      value: m?.value,
      timestamp: iso(t.now * 1000),
      block_number: t.mc_block_seqno,
      ...(t.total_fees != null ? { fee: { value: t.total_fees } } : {}),
      status: t.description?.aborted ? 'error' : 'ok',
      method: t.description?.type || 'TON message',
    });
  }
  return { transactions, transfers: [...new Map(transfers.map((t) => [t.id, t])).values()] };
}
export function mergeTonJettons(bundle: ReturnType<typeof tonBundle>, jettons: any, raw: string) {
  const warnings: string[] = [];
  const seen = new Set<string>();
  const metadata = new Map(
    Object.entries(jettons?.metadata || {}).map(([key, value]) => [key.toLowerCase(), value as any]),
  );
  const rows = Array.isArray(jettons?.jetton_transfers) ? jettons.jetton_transfers : [];
  let missingMetadata = false;
  if (!Array.isArray(jettons?.jetton_transfers))
    warnings.push('Jetton history unavailable. Native transfers are shown.');
  for (const row of rows) {
    const hash = row.transaction_hash;
    if (row.transaction_aborted !== false || typeof hash !== 'string' || seen.has(hash)) continue;
    let from: string, to: string, asset: string;
    try {
      from = tonRaw(row.source);
      to = tonRaw(row.destination);
      asset = tonRaw(row.jetton_master);
    } catch {
      continue;
    }
    if (from !== raw && to !== raw) continue;
    const info = metadata
      .get(asset)
      ?.token_info?.find((entry: any) => entry.type === 'jetton_masters' || entry.type === 'jetton');
    const precision = info?.extra?.decimals;
    if (!/^\d{1,2}$/.test(String(precision)) || Number(precision) > 36) {
      missingMetadata = true;
      continue;
    }
    const symbol = typeof info.symbol === 'string' && info.symbol.trim() ? info.symbol.slice(0, 32) : 'Jetton';
    const timestamp = iso(row.transaction_now * 1000);
    const item = transfer(
      'jetton:' + hash,
      hash,
      from,
      to,
      row.amount,
      Number(precision),
      symbol,
      asset,
      timestamp,
      'token',
    );
    if (!item) continue;
    seen.add(hash);
    bundle.transfers.push(item);
    if (!bundle.transactions.some((tx) => tx.hash === hash))
      bundle.transactions.push({
        hash,
        from: { hash: from },
        to: { hash: to },
        token_amount: item.amount,
        token_symbol: symbol,
        timestamp,
        status: 'ok',
        method: 'Jetton',
      });
  }
  if (missingMetadata) warnings.push('Some Jetton transfers are missing token precision and could not be displayed.');
  return warnings;
}
export async function tonJettons(raw: string, range?: { from: number; to: number }, offset = 0) {
  const query = new URLSearchParams({
    owner_address: raw,
    limit: '100',
    sort: 'desc',
    ...(offset ? { offset: String(offset) } : {}),
    ...(range ? { start_utime: String(range.from), end_utime: String(range.to) } : {}),
  });
  return read('https://toncenter.com/api/v3/jetton/transfers?' + query, undefined, {
    timeoutMs: 6500,
    retries: 0,
  }).catch(() => null);
}
export async function ton(action: string, q: string) {
  const base = 'https://toncenter.com/api/v3';
  if (action === 'overview') {
    const [d, b] = await Promise.all([
      read(base + '/transactions?workchain=0&limit=100&sort=desc'),
      read(base + '/masterchainInfo'),
    ]);
    const bundle = tonBundle(d);
    return {
      ...bundle,
      stats: { total_blocks: b.last?.seqno },
      chart: activity(bundle.transactions),
      activity_label: 'Операции TON в загруженной выборке',
      source: base,
      source_name: 'TON Center',
    };
  }
  if (action === 'transaction') {
    const d = await read(base + '/transactions?hash=' + encodeURIComponent(q));
    const bundle = tonBundle(d);
    if (!bundle.transactions.length) throw Error('Транзакция TON не найдена');
    return { data: bundle.transactions[0], ...bundle, source: base, source_name: 'TON Center' };
  }
  const raw = tonRaw(q),
    offset = Math.min(5000, Math.max(0, Math.floor(Number(currentCursor()?.offset) || 0)));
  const [a, d, jettons] = await Promise.all([
    tonBalance(raw),
    read(
      base +
        '/transactions?account=' +
        encodeURIComponent(raw) +
        '&limit=100&sort=desc' +
        (offset ? '&offset=' + offset : ''),
    ),
    tonJettons(raw, undefined, offset),
  ]);
  const account = a.data;
  const bundle = tonBundle(d);
  const warnings = mergeTonJettons(bundle, jettons, raw);
  return {
    data: { ...account, ...(account.status ? { is_contract: account.status === 'active' } : {}) },
    ...bundle,
    canonical_address: raw,
    source: base,
    source_name: 'TON Center',
    next_cursor:
      offset + 100 <= 5000 && ((d.transactions?.length || 0) >= 100 || (jettons?.jetton_transfers?.length || 0) >= 100)
        ? writeCursor({ offset: offset + 100 })
        : null,
    warnings,
    partial_history: warnings.length > 0,
    coverage: 'Up to 100 recent native transactions and 100 recent Jetton transfers from TON Center.',
  };
}
export async function tonBalance(q: string) {
  const raw = tonRaw(q),
    address = encodeURIComponent(raw),
    options = { timeoutMs: 3000, retries: 0 };
  try {
    const data = await read('https://toncenter.com/api/v3/accountStates?address=' + address, undefined, options);
    const account = data.accounts?.[0];
    if (account && /^\d+$/.test(String(account.balance)))
      return {
        data: { hash: raw, coin_balance: account.balance, status: account.status },
        canonical_address: raw,
        source_name: 'TON Center',
      };
  } catch (error) {
    if (context.getStore()?.signal.aborted) throw error;
  }
  const data = await read('https://toncenter.com/api/v2/getAddressBalance?address=' + address, undefined, options);
  if (data.ok !== true || typeof data.result !== 'string' || !/^\d+$/.test(data.result))
    throw Error('Баланс TON временно недоступен');
  return { data: { hash: raw, coin_balance: data.result }, canonical_address: raw, source_name: 'TON Center RPC' };
}
