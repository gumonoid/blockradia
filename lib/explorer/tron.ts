import type { Transfer } from './shared.ts';
import {
  context,
  pause,
  read,
  iso,
  units,
  transfer,
  activity,
  currentCursor,
  writeCursor,
  withParams,
} from './shared.ts';
export async function tronAddress(v?: string): Promise<string> {
  if (!v) return '';
  if (v.startsWith('T')) return v;
  const bytes = Uint8Array.from(v.match(/.{2}/g)!.map((x) => parseInt(x, 16))),
    a = await crypto.subtle.digest('SHA-256', bytes),
    b = new Uint8Array(await crypto.subtle.digest('SHA-256', a)),
    all = new Uint8Array([...bytes, ...b.slice(0, 4)]);
  let n = BigInt(
      '0x' +
        Array.from(all)
          .map((x) => x.toString(16).padStart(2, '0'))
          .join(''),
    ),
    result = '';
  while (n) {
    result = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Number(n % BigInt(58))] + result;
    n /= BigInt(58);
  }
  return result;
}
export async function tronTx(t: any, block?: any) {
  const c = t.raw_data?.contract?.[0],
    v = c?.parameter?.value || {};
  return {
    hash: t.txID,
    block_number: t.blockNumber || block?.block_header.raw_data.number,
    status: t.ret?.[0]?.contractRet === 'SUCCESS' ? 'ok' : 'error',
    timestamp: iso(t.block_timestamp || t.raw_data?.timestamp || block?.block_header.raw_data.timestamp),
    method: c?.type,
    value: c?.type === 'TransferContract' ? v.amount : undefined,
    from: { hash: await tronAddress(v.owner_address) },
    to: { hash: await tronAddress(v.to_address || v.contract_address) },
  };
}
export async function tronNode(path: string, body: unknown) {
  let last: unknown;
  for (const base of [
    'https://api.trongrid.io',
    'https://tron-rpc.publicnode.com',
    ...(['/wallet/getnowblock', '/wallet/getblockbynum'].includes(path) ? ['https://api.tronstack.io'] : []),
  ]) {
    try {
      let d = await read(base + path, body, { timeoutMs: 3500, retries: 0 });
      if (['/wallet/getnowblock', '/wallet/getblockbynum'].includes(path) && !d.block_header?.raw_data)
        d = await read(
          base +
            path +
            '?' +
            new URLSearchParams(Object.entries(body as Record<string, unknown>).map(([k, v]) => [k, String(v)])),
          undefined,
          { timeoutMs: 3500, retries: 0 },
        );
      if (['/wallet/getnowblock', '/wallet/getblockbynum'].includes(path) && !d.block_header?.raw_data)
        throw Error('TRON provider returned no block header');
      if (path === '/wallet/getaccount' && !d.address) throw Error('Адрес TRON не активирован или не найден');
      return { ...d, _source: base };
    } catch (e) {
      last = e;
      if (context.getStore()?.signal.aborted) throw e;
    }
  }
  throw last;
}
export async function tronHistory(url: string) {
  // TronGrid's free tier answers 429 to bursts; read() waits and retries those once.
  const fetchPage = async (target: string) => {
    const d = await read(target, undefined, { timeoutMs: 5500, retries: 1 });
    if (!Array.isArray(d.data)) throw Error('TronGrid не вернул список транзакций');
    return d;
  };
  try {
    return await fetchPage(url);
  } catch (e) {
    const signal = context.getStore()?.signal;
    if (signal?.aborted) throw e;
    if (signal) await pause(700, signal);
    const retryUrl = new URL(url);
    retryUrl.searchParams.set('limit', '20');
    return { ...(await fetchPage(retryUrl.toString())), _reduced: true };
  }
}
export async function tron(action: string, q: string) {
  const base = 'https://api.trongrid.io';
  if (action === 'overview') {
    const b = await tronNode('/wallet/getnowblock', {});
    const older =
      (b.transactions || []).length < 100
        ? await Promise.allSettled(
            [1, 2, 3]
              .filter((offset) => b.block_header.raw_data.number >= offset)
              .map((offset) => tronNode('/wallet/getblockbynum', { num: b.block_header.raw_data.number - offset })),
          )
        : [];
    const blocks = [b, ...older.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))];
    const raw = [
      ...new Map(
        blocks
          .flatMap((block) => (block.transactions || []).map((tx: any) => ({ tx, block })))
          .map((row) => [row.tx.txID, row]),
      ).values(),
    ].slice(0, 100);
    const transactions = await Promise.all(raw.map((row) => tronTx(row.tx, row.block)));
    return {
      stats: { total_blocks: b.block_header.raw_data.number },
      transactions,
      chart: activity(transactions),
      activity_label: 'Операции в последнем блоке',
      source: base,
      source_name: 'TronGrid',
    };
  }
  if (action === 'transaction') {
    const t = await tronNode('/wallet/gettransactionbyid', { value: q });
    if (!t.txID) throw Error('Транзакция не найдена');
    return { data: await tronTx(t), source: base, source_name: 'TronGrid' };
  }
  const [d, h, tokens] = await Promise.allSettled([
    tronNode('/wallet/getaccount', { address: q, visible: true }),
    ...[
      ['native', '/transactions'],
      ['token', '/transactions/trc20'],
    ].map(([kind, path]) => {
      const older = currentCursor();
      if (older && typeof older[kind] !== 'string') return Promise.resolve({ data: [], meta: {} } as any);
      return tronHistory(
        withParams(
          base + `/v1/accounts/${q}${path}?limit=100&only_confirmed=true`,
          older ? { fingerprint: older[kind] } : null,
        ),
      );
    }),
  ]);
  const tronNext = {
    native: h.status === 'fulfilled' && !h.value._reduced ? h.value.meta?.fingerprint : undefined,
    token: tokens.status === 'fulfilled' && !tokens.value._reduced ? tokens.value.meta?.fingerprint : undefined,
  };
  if (d.status === 'rejected' && h.status === 'rejected' && tokens.status === 'rejected')
    throw Error('Источники TRON временно недоступны. Повторите загрузку.');
  const transactions = h.status === 'fulfilled' ? await Promise.all(h.value.data.map((t: any) => tronTx(t))) : [];
  let unknownTokens = 0;
  const transfers: Transfer[] = [];
  transactions
    .filter((t: any) => t.status === 'ok')
    .forEach((t: any) => {
      const x = transfer(t.hash + ':native', t.hash, t.from.hash, t.to.hash, t.value, 6, 'TRX', 'native', t.timestamp);
      if (x) transfers.push(x);
    });
  if (tokens.status === 'fulfilled')
    tokens.value.data
      .filter((t: any) => t.type === 'Transfer')
      .forEach((t: any, i: number) => {
        if (
          t.token_info?.decimals == null ||
          !Number.isInteger(Number(t.token_info.decimals)) ||
          Number(t.token_info.decimals) < 0 ||
          Number(t.token_info.decimals) > 36
        ) {
          unknownTokens++;
          return;
        }
        const x = transfer(
          t.transaction_id + ':token:' + i,
          t.transaction_id,
          t.from,
          t.to,
          t.value,
          Number(t.token_info.decimals),
          t.token_info.symbol || t.token_info.address?.slice(0, 8) || 'TRC20',
          t.token_info.address,
          iso(t.block_timestamp),
          'token',
        );
        if (x) transfers.push(x);
        transactions.push({
          hash: t.transaction_id,
          from: { hash: t.from },
          to: { hash: t.to },
          method: 'TRC20 Transfer',
          timestamp: iso(t.block_timestamp),
          status: 'ok',
          token_amount: units(t.value, Number(t.token_info.decimals)),
          token_symbol: t.token_info.symbol,
        });
      });
  return {
    data: { hash: q, coin_balance: d.status === 'fulfilled' ? (d.value.balance ?? 0) : null },
    transactions,
    transfers,
    canonical_address: q,
    source: base,
    source_name: 'TronGrid',
    next_cursor: tronNext.native || tronNext.token ? writeCursor(tronNext) : null,
    coverage: 'До 100 последних TRX операций и 100 TRC-20 переводов. Не полная история.',
    partial_history: h.status === 'rejected' || tokens.status === 'rejected',
    history_error:
      h.status === 'rejected' && tokens.status === 'rejected'
        ? 'История TRON временно недоступна. Баланс сохранён; повторите загрузку истории.'
        : undefined,
    warnings: [
      ...(d.status === 'rejected'
        ? ['Баланс TRON временно недоступен; показана доступная история.']
        : d.value._source !== base
          ? ['Баланс TRON получен из резервного RPC.']
          : []),
      ...(h.status === 'rejected' ? ['TRX история недоступна'] : []),
      ...(tokens.status === 'rejected'
        ? ['TRC-20 история недоступна. Повторите загрузку истории.']
        : tokens.value._reduced
          ? ['TRC-20: после сбоя загружена сокращённая страница (до 20 переводов).']
          : []),
      ...(h.status === 'fulfilled' && h.value._reduced
        ? ['TRX: после сбоя загружена сокращённая страница (до 20 операций).']
        : []),
      ...(unknownTokens ? [`${unknownTokens} токен-операций пропущено: источник не сообщил точность токена.`] : []),
    ],
  };
}
