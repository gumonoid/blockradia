import { readBoundedJSON, rpcResponseLimit } from '../../../lib/bounded-json.ts';
import { collectScannerEvidence } from '../../../lib/aml-scanners.ts';
import { archiveHistory } from '../../../lib/archive-history.ts';
import { createSolanaThrottle } from '../../../lib/solana-throttle.ts';
import { remoteExplorer } from '../../../lib/remote-explorer.ts';
import { alchemyAddress, alchemyNetworks } from '../../../lib/alchemy.ts';
import { networkStatistics } from '../../../lib/network-statistics.ts';
import { networkFees } from '../../../lib/network-fees.ts';
import { MARKET_PERIODS } from '../../../lib/market-data.ts';
import { exchangeMarket } from '../../../lib/exchange-candles.ts';
export async function GET(request: Request) {
  const url = new URL(request.url),
    action = url.searchParams.get('action');
  const directArchive = action === 'history' && ['solana', 'tron'].includes(url.searchParams.get('network') || '');
  if (!process.env.BLOCKRADIA_API_URL || directArchive) return localExplorer(request);
  const response = await remoteExplorer(request, process.env.BLOCKRADIA_API_URL);
  // Older shared servers may not yet expose this new action. Public adapters also work locally.
  if (action === 'aml-address' && [400, 404].includes(response.status)) return localExplorer(request);
  return response;
}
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
import { AsyncLocalStorage } from 'node:async_hooks';
// Internet-only adapters. No synthetic market, balance, or activity data.
const EVM: Record<string, { api: string; rpc: string; symbol: string }> = {
  ethereum: { api: 'https://eth.blockscout.com', rpc: 'https://ethereum-rpc.publicnode.com', symbol: 'ETH' },
  base: { api: 'https://base.blockscout.com', rpc: 'https://mainnet.base.org', symbol: 'ETH' },
  arbitrum: { api: 'https://arbitrum.blockscout.com', rpc: 'https://arb1.arbitrum.io/rpc', symbol: 'ETH' },
  polygon: { api: 'https://polygon.blockscout.com', rpc: 'https://polygon-bor-rpc.publicnode.com', symbol: 'POL' },
  optimism: { api: 'https://optimism.blockscout.com', rpc: 'https://mainnet.optimism.io', symbol: 'ETH' },
};
const COINS: Record<string, string> = {
  bitcoin: 'bitcoin',
  ethereum: 'ethereum',
  base: 'ethereum',
  arbitrum: 'ethereum',
  optimism: 'ethereum',
  polygon: 'polygon-ecosystem-token',
  tron: 'tron',
  solana: 'solana',
  ton: 'the-open-network',
};
type Transfer = {
  id: string;
  hash: string;
  from: string;
  to: string;
  amount: string;
  symbol: string;
  asset: string;
  timestamp?: string;
  kind: string;
  co_inputs?: string[];
};
// Each operation has a shared deadline covering the queue, all retries and the response body.
const context = new AsyncLocalStorage<{ signal: AbortSignal }>();
const cache = new Map<string, { expires: number; value: any }>();
type InFlightOperation = { controller: AbortController; promise: Promise<any>; waiters: number };
const inFlight = new Map<string, InFlightOperation>();
function aborted(signal: AbortSignal) {
  return signal.reason instanceof Error ? signal.reason : new Error('Запрос отменён');
}
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(aborted(signal));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      cleanup();
      reject(aborted(signal));
    };
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error) => {
        cleanup();
        reject(error);
      },
    );
  });
}
function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(aborted(signal));
      return;
    }
    const cleanup = () => signal.removeEventListener('abort', onAbort),
      onAbort = () => {
        clearTimeout(timer);
        cleanup();
        reject(aborted(signal));
      },
      timer = setTimeout(() => {
        cleanup();
        resolve();
      }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
async function bounded<T>(ms: number, controller: AbortController, fn: () => Promise<T>) {
  const timer = setTimeout(() => controller.abort(new Error('Источник не ответил вовремя. Повторите загрузку.')), ms);
  try {
    return await context.run({ signal: controller.signal }, () =>
      abortable(Promise.resolve().then(fn), controller.signal),
    );
  } finally {
    clearTimeout(timer);
  }
}
async function cached(
  key: string,
  ttl: number,
  budget: number,
  fn: () => Promise<any>,
  fresh = false,
  signal = context.getStore()?.signal,
) {
  if (signal?.aborted) throw aborted(signal);
  const old = cache.get(key);
  if (old && old.expires > Date.now() && !fresh) return old.value;
  let entry = inFlight.get(key);
  if (!entry) {
    const controller = new AbortController();
    const operation: InFlightOperation = {
      controller,
      waiters: 0,
      promise: bounded(budget, controller, fn)
        .then((data) => {
          if (!data.history_error && !data.partial_history) cache.set(key, { expires: Date.now() + ttl, value: data });
          if (cache.size > 250) cache.delete(cache.keys().next().value!);
          return data;
        })
        .finally(() => {
          if (inFlight.get(key) === operation) inFlight.delete(key);
        }),
    };
    inFlight.set(key, operation);
    entry = operation;
  }
  entry.waiters++;
  try {
    return await (signal ? abortable(entry.promise, signal) : entry.promise);
  } finally {
    entry.waiters--;
    if (!entry.waiters && inFlight.get(key) === entry) {
      inFlight.delete(key);
      entry.controller.abort();
    }
  }
}
const solanaThrottle = createSolanaThrottle();
const solanaTransactionCache = new Map<string, any>();
const hostSchedule = new Map<string, number>();
const blockscoutChains: Record<string, string> = {
  'eth.blockscout.com': '1',
  'base.blockscout.com': '8453',
  'arbitrum.blockscout.com': '42161',
  'polygon.blockscout.com': '137',
  'optimism.blockscout.com': '10',
};
function indexerURL(url: string) {
  const target = new URL(url),
    key = process.env.BLOCKSCOUT_API_KEY?.trim(),
    chain = blockscoutChains[target.hostname];
  if (key && chain) {
    target.hostname = 'api.blockscout.com';
    target.pathname = '/' + chain + target.pathname;
    target.searchParams.set('apikey', key);
  }
  return target.toString();
}
function publicError(error: unknown) {
  let message = error instanceof Error ? error.message : 'Источник недоступен';
  for (const secret of [process.env.BLOCKSCOUT_API_KEY?.trim(), process.env.ALCHEMY_API_KEY]) {
    if (!secret) continue;
    for (const value of new Set([
      secret,
      encodeURIComponent(secret),
      new URLSearchParams({ key: secret }).toString().slice(4),
    ]))
      message = message.replaceAll(value, '[redacted]');
  }
  return message;
}
async function read(
  url: string,
  body?: unknown,
  options: { timeoutMs?: number; retries?: number; publicIndexer?: boolean } = {},
) {
  url = options.publicIndexer ? url : indexerURL(url);
  const target = new URL(url),
    host = target.hostname,
    operation = context.getStore()?.signal || new AbortController().signal;
  const interval =
    host === 'api.kraken.com'
      ? 250
      : host === 'toncenter.com'
        ? 1150
        : host === 'api.trongrid.io'
          ? 350
          : host === 'api.mainnet-beta.solana.com'
            ? 250
            : host === 'coins.llama.fi'
              ? 100
              : 40;
  const authenticated = target.searchParams.has('apikey') || host.endsWith('.g.alchemy.com');
  for (let attempt = 0; attempt <= (options.retries ?? 1); attempt++) {
    if (operation.aborted) throw aborted(operation);
    const now = Date.now(),
      when = Math.max(now, hostSchedule.get(host) || 0);
    if (when - now > 3500) throw Error(host + ': очередь запросов занята. Повторите позже.');
    hostSchedule.set(host, when + interval);
    if (when > now) await pause(when - now, operation);
    const controller = new AbortController(),
      onAbort = () => controller.abort(aborted(operation)),
      timer = setTimeout(
        () => controller.abort(new Error(host + ': превышено время ответа')),
        options.timeoutMs ?? 6000,
      );
    operation.addEventListener('abort', onAbort, { once: true });
    if (operation.aborted) onAbort();
    try {
      return await abortable(
        (async () => {
          let response: Response;
          try {
            response = await fetch(url, {
              signal: controller.signal,
              redirect: authenticated ? 'error' : 'follow',
              headers: { accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
              ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
            });
          } catch {
            throw Error(host + ': источник недоступен');
          }
          if (!response.ok) {
            const retryAfter = response.headers.get('retry-after');
            const retryAfterMs = retryAfter
              ? Number.isFinite(Number(retryAfter))
                ? Number(retryAfter) * 1000
                : Math.max(0, Date.parse(retryAfter) - Date.now())
              : 0;
            throw Object.assign(new Error(`${host}: HTTP ${response.status}`), {
              status: response.status,
              retryAfterMs,
              retryable: response.status === 429 || response.status >= 500,
            });
          }
          let data: any;
          try {
            data = await readBoundedJSON(response, rpcResponseLimit);
          } catch {
            throw Error(host + ': некорректный ответ источника');
          }
          if (
            (Array.isArray(data?.error) ? data.error.length > 0 : !!data?.error) ||
            data?.Error ||
            data?.success === false
          ) {
            // Provider diagnostics can echo credentials or arbitrary response content.
            const message = String(data.error?.message || data.Error || '');
            const status =
              Number(data.error?.code) === 429 || /too many requests|rate limit/i.test(message) ? 429 : undefined;
            const firstBlock = message.match(/first available block:\s*(\d{1,16})\b/i)?.[1];
            const earliest = message.match(/earliest(?: available)?(?: block)?(?: is)?[^\d]{0,12}(\d{1,16})\b/i)?.[1];
            const detail =
              status === 429
                ? 'HTTP 429'
                : firstBlock
                  ? 'first available block: ' + firstBlock
                  : earliest
                    ? 'earliest available block: ' + earliest
                    : 'ошибка источника';
            throw Object.assign(new Error(host + ': ' + detail), {
              status,
              retryable: status === 429 || /limit|too many|rate/i.test(message),
            });
          }
          return data;
        })(),
        controller.signal,
      );
    } catch (e) {
      if (operation.aborted) throw aborted(operation);
      if (!(e as any)?.retryable || attempt === (options.retries ?? 1)) throw e;
    } finally {
      clearTimeout(timer);
      operation.removeEventListener('abort', onAbort);
    }
    await pause(500 * (attempt + 1), operation);
  }
  throw Error(host + ': превышен лимит запросов');
}
const optionalRead = (url: string) => read(url, undefined, { timeoutMs: 3500, retries: 0 });
async function indexerTransactions(url: string, readPage = optionalRead) {
  let page = await readPage(url);
  const items = [...(page.items || [])];
  let partial = false;
  const seen = new Set<string>();
  for (let i = 0; i < 3 && items.length < 100 && page.next_page_params; i++) {
    const next = new URL(url);
    for (const [key, value] of Object.entries(page.next_page_params))
      if (value != null) next.searchParams.set(key, String(value));
    if (seen.has(next.href)) break;
    seen.add(next.href);
    try {
      page = await readPage(next.href);
      if (!page.items?.length) break;
      items.push(...page.items);
    } catch {
      partial = true;
      break;
    }
  }
  return { ...page, items: items.slice(0, 100), partial };
}
const iso = (value: any): string | undefined => {
  if (value == null || value === '') return undefined;
  const date = new Date(typeof value === 'string' && !/^[-+]?\d+(\.\d+)?$/.test(value) ? value : Number(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
};
const units = (v: any, dec = 18) => {
  try {
    const b = BigInt(v || 0),
      neg = b < BigInt(0),
      s = (neg ? -b : b).toString().padStart(dec + 1, '0');
    return (neg ? '-' : '') + (dec ? s.slice(0, -dec) + '.' + s.slice(-dec) : s);
  } catch {
    return '0';
  }
};
function transfer(
  id: string,
  hash: string,
  from: string,
  to: string,
  v: any,
  dec: number,
  symbol: string,
  asset: string,
  timestamp?: string,
  kind = 'native',
): Transfer | null {
  if (!from || !to || !v || !/^\d+$/.test(String(v)) || BigInt(v) <= BigInt(0)) return null;
  return { id, hash, from, to, amount: units(v, dec), symbol, asset, timestamp, kind };
}
function validAddress(n: string, q: string) {
  if (n === 'bitcoin') return /^(?:[13][1-9A-HJ-NP-Za-km-z]{25,34}|bc1[a-zA-Z0-9]{11,87})$/.test(q);
  if (EVM[n]) return /^0x[a-fA-F0-9]{40}$/.test(q);
  if (n === 'tron') return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(q);
  if (n === 'solana') return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q);
  try {
    tonRaw(q);
    return true;
  } catch {
    return false;
  }
}
export async function localExplorer(request: Request) {
  const u = new URL(request.url),
    n = u.searchParams.get('network') || 'ethereum',
    action = u.searchParams.get('action') || 'overview',
    period = u.searchParams.get('period') || '30Д',
    q = (u.searchParams.get('q') || '').trim(),
    extended = n === 'solana' && u.searchParams.get('mode') === 'extended',
    before = u.searchParams.get('before') || '',
    retry = (u.searchParams.get('retry') || '').split(',').filter(Boolean);
  if (action === 'aml-address') {
    if (!Object.hasOwn(COINS, n) || !validAddress(n, q))
      return Response.json({ error: 'Invalid network address' }, { status: 400 });
    return Response.json(await collectScannerEvidence(n, q), { headers: { 'Cache-Control': 'no-store' } });
  }
  if (action === 'history') {
    if (!Object.hasOwn(COINS, n)) return Response.json({ error: 'Unknown network' }, { status: 400 });
    if (q && !validAddress(n, q)) return Response.json({ error: 'Invalid network address' }, { status: 400 });
    const start = Number(u.searchParams.get('start')),
      end = Number(u.searchParams.get('end'));
    if (
      !u.searchParams.has('start') ||
      !u.searchParams.has('end') ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end < start ||
      end > Date.now() + 86400000
    )
      return Response.json({ error: 'Invalid history date range' }, { status: 400 });
    try {
      const data = await cached(
        'dates:' + n + ':' + q + ':' + start + ':' + end,
        30000,
        65000,
        () =>
          n === 'bitcoin'
            ? bitcoinDateHistory(start, end, q, (url) => read(url, undefined, { timeoutMs: 5000, retries: 0 }))
            : archiveHistory(n, start, end, q, {
                read,
                evm: EVM,
                alchemy: (network, address, from, to) =>
                  alchemyAddress(network, address, process.env.ALCHEMY_API_KEY || '', read, { from, to }),
                tronNode,
                tronTx,
                tonRaw,
                tonBundle,
                tonJettons,
                mergeTonJettons,
              }),
        u.searchParams.get('refresh') === '1',
        request.signal,
      );
      return Response.json(data);
    } catch (e) {
      return Response.json({ error: publicError(e) }, { status: 502 });
    }
  }
  if (
    retry.length &&
    (n !== 'solana' ||
      action !== 'address' ||
      retry.length > 15 ||
      retry.some((hash) => !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(hash)))
  )
    return Response.json({ error: 'Неверный список транзакций для повтора' }, { status: 400 });
  if (!Object.hasOwn(COINS, n)) return Response.json({ error: 'Неизвестная сеть' }, { status: 400 });
  if (!['overview', 'market', 'balance', 'address', 'transaction', 'fees'].includes(action))
    return Response.json({ error: 'Неизвестный запрос' }, { status: 400 });
  if (['address', 'balance'].includes(action) && !validAddress(n, q))
    return Response.json({ error: 'Проверьте формат адреса выбранной сети' }, { status: 400 });
  if (action === 'transaction' && !/^[a-zA-Z0-9_+/=\-]{40,132}$/.test(q))
    return Response.json({ error: 'Проверьте хеш транзакции' }, { status: 400 });
  if (action === 'market' && !Object.hasOwn(MARKET_PERIODS, period))
    return Response.json({ error: 'Неверный период графика' }, { status: 400 });
  const key = JSON.stringify(
    action === 'market'
      ? [COINS[n], action, period]
      : [
          n,
          action,
          ...(['address', 'balance', 'transaction'].includes(action) ? [q] : []),
          ...(n === 'solana' && action === 'address' ? [extended, retry.length ? '' : before, retry] : []),
        ],
  );
  try {
    const d = await cached(
      key,
      action === 'market' ? 60000 : ['overview', 'fees'].includes(action) ? 20000 : 30000,
      action === 'fees'
        ? 12000
        : action === 'balance'
          ? 8500
          : action === 'address'
            ? extended
              ? 65000
              : n === 'solana'
                ? 35000
                : 22000
            : n === 'solana' && action === 'transaction'
              ? 35000
              : 14000,
      () =>
        action === 'fees'
          ? networkFees(n, read)
          : n === 'bitcoin' && action !== 'market'
            ? bitcoin(action, q)
            : action === 'balance'
              ? balanceOnly(n, q)
              : action === 'market'
                ? market(n, period)
                : EVM[n]
                  ? evm(n, action, q)
                  : n === 'tron'
                    ? tron(action, q)
                    : n === 'ton'
                      ? ton(action, q)
                      : solana(action, q, extended, before, retry),
      u.searchParams.get('refresh') === '1' && action !== 'market',
      request.signal,
    );
    return Response.json({ ...d, fetched_at: new Date().toISOString() });
  } catch (e) {
    return Response.json({ error: publicError(e), network: n }, { status: 502 });
  }
}
async function market(n: string, period = '30Д') {
  const range = MARKET_PERIODS[period];
  let exchangeUnavailable = false;
  if (MARKET_PERIODS[period]) {
    try {
      return await exchangeMarket(n, period, read);
    } catch {
      exchangeUnavailable = true;
    }
  }
  const marketRead = (url: string) =>
    read(url, undefined, exchangeUnavailable ? { timeoutMs: 3500, retries: 0 } : undefined);
  const id = 'coingecko:' + COINS[n];
  const now = Math.floor(Date.now() / 1000);
  const [p, c] = await Promise.allSettled([
    marketRead('https://coins.llama.fi/prices/current/' + id),
    marketRead(
      `https://coins.llama.fi/chart/${id}?start=${now - range.seconds}&span=${Math.floor(range.seconds / range.stepSeconds) + 1}&period=${range.step}`,
    ),
  ]);
  const price = p.status === 'fulfilled' ? p.value.coins?.[id] : null;
  const chart = c.status === 'fulfilled' ? c.value.coins?.[id]?.prices || [] : [];
  if (!price && !chart.length) throw Error('Источник рыночных цен недоступен. Повторите запрос.');
  return {
    source_name: 'DefiLlama',
    candle_kind: 'sampled',
    period,
    candle_interval_ms: range.candleMs,
    price: price?.price ?? chart.at(-1)?.price,
    updated_at: iso((price?.timestamp || chart.at(-1)?.timestamp) * 1000),
    chart: chart.flatMap((x: any) => {
      const date = iso(Number(x.timestamp) * 1000);
      return date && Number.isFinite(Number(x.price)) ? [{ date, value: x.price }] : [];
    }),
    source: 'DefiLlama Coins',
    source_url: 'https://coins.llama.fi',
    warning: exchangeUnavailable
      ? ['1Ч', '4Ч'].includes(period)
        ? 'Биржевые свечи временно недоступны. Показана линия.'
        : 'Биржевая история временно недоступна. Показаны котировки резервного источника.'
      : p.status === 'rejected'
        ? 'Текущая цена недоступна; показана последняя точка исторического ряда.'
        : undefined,
  };
}
function activity(transactions: any[]) {
  const dates = transactions
    .filter((t) => t.timestamp)
    .map((t) => new Date(t.timestamp).getTime())
    .filter(Number.isFinite);
  if (!dates.length) return [];
  const min = Math.min(...dates),
    max = Math.max(...dates);
  const step = Math.max(60000, Math.ceil((max - min + 1) / 12 / 60000) * 60000);
  const counts = new Map<number, number>();
  dates.forEach((t) => {
    const key = Math.floor(t / step) * step;
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  const begin = Math.floor(min / step) * step,
    end = Math.floor(max / step) * step;
  const rows = [];
  for (let t = begin; t <= end && rows.length < 30; t += step)
    rows.push({ date: iso(t), transactions_count: counts.get(t) || 0 });
  return rows.filter((row) => row.date);
}
const compact = (tx: any) => ({
  hash: tx.hash,
  from: tx.from,
  to: tx.to,
  value: tx.value,
  status: tx.status,
  block_number: tx.block_number,
  timestamp: tx.timestamp,
  method: tx.method,
});
const evmSnapshots = new Map<string, { stats?: any; statsAt?: number; chart?: any; chartAt?: number }>();
async function evm(n: string, action: string, q: string) {
  const c = EVM[n],
    base = c.api + '/api/v2';
  if (alchemyNetworks[n] && process.env.ALCHEMY_API_KEY) {
    if (action === 'address') return alchemyAddress(n, q, process.env.ALCHEMY_API_KEY, read);
    if (action === 'transaction') return evmRPC(n, action, q);
    if (action === 'overview') {
      const [sample, network] = await Promise.allSettled([
        evmRPC(n, action, q),
        networkStatistics(n, (url) =>
          cached('network-series:' + url, 3600000, 7500, () => read(url, undefined, { timeoutMs: 6500, retries: 0 })),
        ),
      ]);
      const data = sample.status === 'fulfilled' ? sample.value : { stats: {}, transactions: [], chart: [] };
      if (network.status === 'rejected')
        return { ...data, warnings: ['Сетевая статистика временно недоступна. Показана выборка RPC.'] };
      const stats = network.value;
      return {
        ...data,
        ...stats,
        stats: { ...data.stats, ...stats.stats },
        chart: stats.chart || data.chart,
        activity_label: stats.chart
          ? stats.statistics_source + ' · ' + 'Транзакции сети по дням'
          : 'Операции в загруженной выборке',
        source: stats.statistics_url,
        source_name: stats.statistics_source + ' / RPC',
        warnings: [
          ...stats.warnings,
          ...(sample.status === 'rejected' ? ['Лента последних блоков временно недоступна.'] : []),
        ],
      };
    }
  }
  if (action === 'overview') {
    const [stats, tx, chart] = await Promise.allSettled([
      read(base + '/stats', undefined, { timeoutMs: 6500, retries: 0 }),
      indexerTransactions(base + '/transactions'),
      read(base + '/stats/charts/transactions', undefined, { timeoutMs: 6500, retries: 0 }),
    ]);
    const now = Date.now(),
      previous = evmSnapshots.get(n) || {},
      snapshot = { ...previous };
    if (stats.status === 'fulfilled') {
      snapshot.stats = stats.value;
      snapshot.statsAt = now;
    }
    if (chart.status === 'fulfilled') {
      snapshot.chart = chart.value.chart_data;
      snapshot.chartAt = now;
    }
    evmSnapshots.set(n, snapshot);
    const networkStats = snapshot.statsAt && now - snapshot.statsAt < 300000 ? snapshot.stats : null;
    const networkChart = snapshot.chartAt && now - snapshot.chartAt < 300000 ? snapshot.chart : null;
    const fallback = tx.status === 'rejected' ? await evmRPC(n, action, q).catch(() => null) : null;
    const transactions =
      fallback?.transactions || (tx.status === 'fulfilled' ? (tx.value.items || []).map(compact) : []);
    const restricted = [stats, tx, chart].some(
      (r) => r.status === 'rejected' && [401, 402, 403].includes(r.reason?.status),
    );
    const restrictedMessage =
      process.env.BLOCKSCOUT_API_KEY &&
      [stats, tx, chart].some((r) => r.status === 'rejected' && r.reason?.status === 402)
        ? 'Ключ Blockscout подключён. Для этой сети требуется тариф Builder, Business или Pro.'
        : 'Индексатор ограничил API-доступ. Для полной статистики нужен ключ Blockscout с доступом к этой сети.';
    return {
      stats: { ...(networkStats || {}), ...(fallback?.stats || {}) },
      transactions,
      chart: networkChart || activity(transactions),
      sample_blocks: fallback?.sample_blocks,
      stats_fetched_at: networkStats ? new Date(snapshot.statsAt!).toISOString() : undefined,
      stats_stale: !!networkStats && stats.status === 'rejected',
      activity_label: networkChart ? 'Транзакции сети по дням' : 'Операции в загруженной выборке',
      source: fallback ? c.api + ' · ' + c.rpc : c.api,
      source_name: fallback ? 'Blockscout / Public RPC' : 'Blockscout',
      warnings: [
        ...(restricted ? [restrictedMessage] : []),
        ...(tx.status === 'rejected'
          ? [
              fallback
                ? 'Показана выборка последних блоков из RPC.'
                : 'Лента транзакций временно недоступна. Другие доступные данные сохранены.',
            ]
          : []),
        ...(!networkStats && !restricted
          ? ['Общая статистика источника временно недоступна.']
          : networkStats && stats.status === 'rejected'
            ? ['Показана последняя успешная статистика сети (не старше 5 минут).']
            : []),
        ...(!networkChart
          ? ['График построен по загруженной выборке, а не по всей сети.']
          : chart.status === 'rejected'
            ? ['Показан последний успешный график сети (не старше 5 минут).']
            : []),
      ],
    };
  }

  const addressRead = async (url: string) => {
    try {
      return await optionalRead(url);
    } catch (error) {
      if (
        !process.env.BLOCKSCOUT_API_KEY ||
        !['ethereum', 'optimism'].includes(n) ||
        ![401, 402, 403, 429].includes((error as any)?.status)
      )
        throw error;
      return read(url, undefined, { timeoutMs: 3500, retries: 0, publicIndexer: true });
    }
  };
  const alternateHistory = async () => {
    const key = process.env.ALCHEMY_API_KEY?.trim();
    if (!key || !['ethereum', 'arbitrum'].includes(n) || context.getStore()?.signal.aborted) return null;
    const data = await alchemyAddress(n, q, key, (url, body) => read(url, body, { timeoutMs: 4500, retries: 0 })).catch(
      () => null,
    );
    if (!data || data.history_error || !data.transactions.length) return null;
    return data;
  };
  try {
    const endpoint = base + (action === 'address' ? '/addresses/' : '/transactions/') + q;
    const d = await (action === 'address' ? addressRead(endpoint) : read(endpoint));
    if (action === 'transaction') return { data: d, source: c.api, source_name: 'Blockscout' };
    const results = await Promise.allSettled([
      indexerTransactions(base + '/addresses/' + q + '/transactions', addressRead),
      indexerTransactions(base + '/addresses/' + q + '/token-transfers?type=ERC-20', addressRead),
      indexerTransactions(base + '/addresses/' + q + '/internal-transactions', addressRead),
    ]);
    const transactions = results[0].status === 'fulfilled' ? results[0].value.items.map(compact) : [];
    const incompleteIndexer = results.some((r) => r.status === 'rejected' || r.value.partial);
    if ((n === 'ethereum' && incompleteIndexer) || (!transactions.length && results[0].status === 'rejected')) {
      const alternate = await alternateHistory();
      // Keep the indexed rows if the fallback also has gaps.
      if (alternate && (n !== 'ethereum' || !alternate.partial_history)) {
        return {
          ...alternate,
          data: { ...d, ...alternate.data, coin_balance: alternate.data.coin_balance ?? d.coin_balance },
        };
      }
    }
    let unknownTokens = 0;
    const transfers: Transfer[] = [];
    transactions
      .filter((t: any) => t.status === 'ok')
      .forEach((t: any) => {
        const x = transfer(
          t.hash + ':native',
          t.hash,
          t.from?.hash,
          t.to?.hash,
          t.value,
          18,
          c.symbol,
          'native',
          t.timestamp,
        );
        if (x) transfers.push(x);
      });
    if (results[1].status === 'fulfilled')
      results[1].value.items.forEach((t: any, i: number) => {
        const decimals = t.token?.decimals;
        if (
          decimals == null ||
          decimals === '' ||
          !Number.isInteger(Number(decimals)) ||
          Number(decimals) < 0 ||
          Number(decimals) > 36
        ) {
          unknownTokens++;
          return;
        }
        const x = transfer(
          t.transaction_hash + ':token:' + (t.log_index ?? i),
          t.transaction_hash,
          t.from?.hash,
          t.to?.hash,
          t.total?.value,
          Number(t.token?.decimals ?? 18),
          t.token?.symbol || 'ERC20',
          t.token?.address_hash || 'token',
          t.timestamp,
          'token',
        );
        if (x) transfers.push(x);
      });
    if (results[2].status === 'fulfilled')
      results[2].value.items
        .filter((t: any) => t.success === true)
        .forEach((t: any, i: number) => {
          const x = transfer(
            t.transaction_hash + ':internal:' + (t.index ?? i),
            t.transaction_hash,
            t.from?.hash,
            t.to?.hash,
            t.value,
            18,
            c.symbol,
            'native',
            t.timestamp,
            'internal',
          );
          if (x) transfers.push(x);
        });
    return {
      data: d,
      transactions,
      transfers,
      canonical_address: d.hash || q,
      source: c.api,
      source_name: 'Blockscout',
      coverage:
        'Последние страницы API: до 100 транзакций, ERC-20 переводов и внутренних операций. Это не полная история.',
      partial_history: unknownTokens > 0 || results.some((r) => r.status === 'rejected' || r.value.partial),
      warnings: [
        ...results.flatMap((r, i) => {
          const label = ['История транзакций', 'ERC-20 переводы', 'Внутренние операции'][i];
          return r.status === 'rejected'
            ? [label + ': источник недоступен.']
            : r.value.partial
              ? [label + ': часть страниц недоступна.']
              : [];
        }),
        ...(unknownTokens ? ['ERC-20: переводы с неизвестной точностью токена пропущены.'] : []),
      ],
    };
  } catch (e) {
    if (context.getStore()?.signal.aborted) throw e;
    if (action === 'address') {
      const alternate = await alternateHistory();
      if (alternate) return alternate;
    }
    return evmRPC(n, action, q);
  }
}
async function evmRPC(n: string, action: string, q: string) {
  const c = EVM[n];
  const rpc = (method: string, params: unknown[] = []) =>
    read(
      c.rpc,
      { jsonrpc: '2.0', id: 1, method, params },
      { timeoutMs: method === 'eth_call' ? 2000 : method === 'eth_getLogs' ? 3500 : 5000, retries: 0 },
    ).then((d) => d.result);
  const tx = (t: any, stamp?: string) => ({
    hash: t.hash,
    from: { hash: t.from },
    to: { hash: t.to },
    value: BigInt(t.value || '0x0').toString(),
    block_number: t.blockNumber ? parseInt(t.blockNumber, 16) : null,
    timestamp: stamp,
    method: t.input === '0x' ? 'Transfer' : 'Contract call',
    status: 'confirmed',
  });
  if (action === 'overview') {
    const block = (height: string) =>
      read(
        c.rpc,
        { jsonrpc: '2.0', id: 1, method: 'eth_getBlockByNumber', params: [height, true] },
        { timeoutMs: 3000, retries: 0 },
      ).then((d) => {
        if (!d.result || !Array.isArray(d.result.transactions)) throw Error('RPC не вернул блок');
        return d.result;
      });
    const latest = await block('latest'),
      height = parseInt(latest.number, 16),
      older = await Promise.allSettled(
        [1, 2, 3].filter((offset) => height >= offset).map((offset) => block('0x' + (height - offset).toString(16))),
      );
    const blocks = [latest, ...older.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))];
    const count = blocks.reduce((sum, b) => sum + b.transactions.length, 0);
    if (count < 100) {
      const extra = Math.min(44, Math.max(0, Math.ceil(110 / Math.max(1, count / blocks.length)) - blocks.length));
      const more = await Promise.allSettled(
        Array.from({ length: extra }, (_, i) => i + 4)
          .filter((offset) => height >= offset)
          .map((offset) => block('0x' + (height - offset).toString(16))),
      );
      blocks.push(...more.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])));
    }
    const transactions = [
      ...new Map(
        blocks
          .flatMap((b) =>
            b.transactions
              .filter((t: any) => t && typeof t === 'object' && t.hash)
              .map((t: any) => tx(t, iso(parseInt(b.timestamp, 16) * 1000))),
          )
          .map((t) => [t.hash, t]),
      ).values(),
    ].slice(0, 100);
    return {
      stats: { total_blocks: height },
      transactions,
      chart: activity(transactions),
      sample_blocks: blocks.length,
      activity_label: 'Операции в загруженной выборке',
      source: c.rpc,
      source_name: 'Public RPC',
    };
  }
  if (action === 'transaction') {
    const [t, r] = await Promise.all([rpc('eth_getTransactionByHash', [q]), rpc('eth_getTransactionReceipt', [q])]);
    if (!t) throw Error('Транзакция не найдена');
    const [head, block] =
      r && t.blockNumber
        ? await Promise.all([
            rpc('eth_blockNumber').catch(() => null),
            rpc('eth_getBlockByNumber', [t.blockNumber, false]).catch(() => null),
          ])
        : [null, null];
    return {
      data: {
        ...tx(t, block?.timestamp ? iso(parseInt(block.timestamp, 16) * 1000) : undefined),
        status: r ? (r.status === '0x1' ? 'ok' : 'error') : 'pending',
        ...(r?.gasUsed && (r.effectiveGasPrice || t.gasPrice)
          ? {
              fee: {
                kind: 'execution',
                value: (BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice || t.gasPrice)).toString(),
              },
            }
          : {}),
        ...(head && t.blockNumber
          ? { confirmations: Math.max(0, parseInt(head, 16) - parseInt(t.blockNumber, 16) + 1) }
          : {}),
      },
      source: c.rpc,
      source_name: 'Public RPC',
    };
  }
  const [balance, code, head] = await Promise.all([
    rpc('eth_getBalance', [q, 'latest']),
    rpc('eth_getCode', [q, 'latest']),
    rpc('eth_blockNumber'),
  ]);
  const latest = parseInt(head, 16),
    start = '0x' + Math.max(0, latest - 1999).toString(16),
    topic = '0x' + q.slice(2).padStart(64, '0').toLowerCase(),
    signature = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
  const logs = await Promise.allSettled([
    rpc('eth_getLogs', [{ fromBlock: start, toBlock: head, topics: [signature, topic] }]),
    rpc('eth_getLogs', [{ fromBlock: start, toBlock: head, topics: [signature, null, topic] }]),
  ]);
  const all = logs
    .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    .filter((l: any) => l.topics.length === 3 && l.data !== '0x');
  const unique = [...new Map(all.map((l: any) => [l.transactionHash + ':' + l.logIndex, l])).values()] as any[];
  const contracts = [...new Set(unique.map((l) => l.address))].slice(0, 6);
  const tokens = new Map<string, any>();
  await Promise.all(
    contracts.map(async (address) => {
      try {
        const [dec, sym] = await Promise.all([
          rpc('eth_call', [{ to: address, data: '0x313ce567' }, 'latest']),
          rpc('eth_call', [{ to: address, data: '0x95d89b41' }, 'latest']),
        ]);
        let symbol = address.slice(0, 8);
        try {
          const hex = sym.slice(2),
            len = parseInt(hex.slice(64, 128), 16);
          if (len > 0 && len < 64)
            symbol = new TextDecoder().decode(
              Uint8Array.from(
                hex
                  .slice(128, 128 + len * 2)
                  .match(/../g)!
                  .map((v: string) => parseInt(v, 16)),
              ),
            );
        } catch {}
        tokens.set(address, { dec: parseInt(dec, 16), symbol });
      } catch {}
    }),
  );
  const transfers: Transfer[] = unique
    .filter((l) => tokens.has(l.address))
    .slice(-100)
    .flatMap((l) => {
      const token = tokens.get(l.address),
        x = transfer(
          l.transactionHash + ':' + l.logIndex,
          l.transactionHash,
          '0x' + l.topics[1].slice(-40),
          '0x' + l.topics[2].slice(-40),
          BigInt(l.data).toString(),
          Math.min(token.dec, 36),
          token.symbol,
          l.address,
          undefined,
          'token',
        );
      return x ? [x] : [];
    });
  const transactions = transfers.map((t) => ({
    hash: t.hash,
    from: { hash: t.from },
    to: { hash: t.to },
    method: 'ERC20 Transfer',
    status: 'ok',
    token_amount: t.amount,
    token_symbol: t.symbol,
  }));
  return {
    data: { hash: q, coin_balance: BigInt(balance).toString(), is_contract: code !== '0x' },
    transactions,
    transfers,
    canonical_address: q,
    source: c.rpc,
    source_name: 'Public RPC',
    coverage: `Ограниченная выборка ERC-20, блоки ${parseInt(start, 16)}–${latest}. Нативная история и внутренние переводы недоступны без индексатора.`,
    warnings: [
      ...(logs.some((r) => r.status === 'rejected')
        ? ['Часть запросов ERC-20 отклонена RPC. Отсутствие связей не означает отсутствие переводов.']
        : []),
      'Использован резервный RPC; история за пределами диапазона не загружается.',
    ],
  };
}
async function tronAddress(v?: string): Promise<string> {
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
async function tronTx(t: any, block?: any) {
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
async function tronNode(path: string, body: unknown) {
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
async function tronHistory(url: string) {
  const fetchPage = async (target: string) => {
    const d = await read(target, undefined, { timeoutMs: 5500, retries: 0 });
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
async function tron(action: string, q: string) {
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
    tronHistory(base + `/v1/accounts/${q}/transactions?limit=100&only_confirmed=true`),
    tronHistory(base + `/v1/accounts/${q}/transactions/trc20?limit=100&only_confirmed=true`),
  ]);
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
async function bitcoin(action: string, q: string) {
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
  let history = await get('/address/' + encodeURIComponent(q) + '/txs'),
    incomplete = false;
  for (let page = 0; page < 3 && history.length < 100; page++) {
    const last = history.filter((t: any) => t.status.confirmed).at(-1);
    if (!last) break;
    try {
      const older = await get('/address/' + encodeURIComponent(q) + '/txs/chain/' + encodeURIComponent(last.txid));
      if (!older.length) break;
      const merged = [...new Map([...history, ...older].map((t: any) => [t.txid, t])).values()];
      if (merged.length === history.length) break;
      history = merged;
    } catch {
      incomplete = true;
      break;
    }
  }
  const bundle = pack(history.slice(0, 100), q);
  await stamp(bundle.transactions);
  return {
    ...source,
    data,
    canonical_address: q,
    ...bundle,
    warnings: incomplete ? ['Some Bitcoin history pages could not be loaded.'] : [],
    coverage:
      'Up to 100 recent confirmed and pending transactions. Graph shows outputs of single-input-address transactions; multi-party UTXO transactions are omitted to avoid inferred attribution.',
  };
}
function tonRaw(q: string) {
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
function tonBundle(d: any) {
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
function mergeTonJettons(bundle: ReturnType<typeof tonBundle>, jettons: any, raw: string) {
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
async function tonJettons(raw: string, range?: { from: number; to: number }) {
  const query = new URLSearchParams({
    owner_address: raw,
    limit: '100',
    sort: 'desc',
    ...(range ? { start_utime: String(range.from), end_utime: String(range.to) } : {}),
  });
  return read('https://toncenter.com/api/v3/jetton/transfers?' + query, undefined, {
    timeoutMs: 6500,
    retries: 0,
  }).catch(() => null);
}
async function ton(action: string, q: string) {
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
  const raw = tonRaw(q);
  const [a, d, jettons] = await Promise.all([
    tonBalance(raw),
    read(base + '/transactions?account=' + encodeURIComponent(raw) + '&limit=100&sort=desc'),
    tonJettons(raw),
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
    warnings,
    partial_history: warnings.length > 0,
    coverage: 'Up to 100 recent native transactions and 100 recent Jetton transfers from TON Center.',
  };
}
async function solana(action: string, q: string, extended = false, before = '', retry: string[] = []) {
  const base = 'https://api.mainnet-beta.solana.com',
    backup = 'https://solana-rpc.publicnode.com';
  const used = new Set<string>();
  const rpc = async (method: string, params: unknown[] = []) => {
    const signature = method === 'getTransaction' ? String(params[0]) : '';
    if (signature && solanaTransactionCache.has(signature)) {
      used.add(solanaTransactionCache.get(signature).source);
      return solanaTransactionCache.get(signature).value;
    }
    let last: unknown;
    const endpoints = signature && solanaThrottle.remaining() > 0 ? [backup, base] : [base, backup];
    for (const endpoint of endpoints) {
      try {
        if (signature && endpoint === base)
          await solanaThrottle.wait(context.getStore()?.signal || new AbortController().signal);
        const d = await read(
          endpoint,
          { jsonrpc: '2.0', id: 1, method, params },
          { timeoutMs: method === 'getTransaction' ? (extended ? 6000 : 3500) : 5000, retries: 0 },
        );
        if (d.result == null) throw Error('RPC не вернул данные ' + method);
        if (method === 'getSignaturesForAddress' && d.result.length === 0 && endpoint === base) continue;
        used.add(endpoint);
        if (signature) {
          solanaTransactionCache.set(signature, { value: d.result, source: endpoint });
          if (solanaTransactionCache.size > 500)
            solanaTransactionCache.delete(solanaTransactionCache.keys().next().value!);
        }
        return d.result;
      } catch (e) {
        last = e;
        if (signature && endpoint === base && (e as any)?.status === 429)
          solanaThrottle.backoff((e as any).retryAfterMs);
        if (context.getStore()?.signal.aborted) throw e;
      }
    }
    throw last || Error('Не удалось получить историю Solana');
  };
  if (action === 'overview') {
    const [slot, samples] = await Promise.all([
      rpc('getSlot', [{ commitment: 'finalized' }]),
      rpc('getRecentPerformanceSamples', [30]),
    ]);
    let time = Date.now();
    const chart = samples.map((s: any) => {
      const point = {
        date: new Date(time).toISOString(),
        transactions_count: s.numNonVoteTransactions ?? s.numTransactions,
      };
      time -= s.samplePeriodSecs * 1000;
      return point;
    });
    let transactions: any[] = [],
      feedFailed = false;
    try {
      const block = await rpc('getBlock', [
        slot,
        { encoding: 'jsonParsed', transactionDetails: 'full', rewards: false, maxSupportedTransactionVersion: 1 },
      ]);
      transactions = (block.transactions || [])
        .filter((t: any) => !t.transaction?.message?.instructions?.some((i: any) => i.program === 'vote'))
        .slice(0, 100)
        .map((t: any) => {
          const instructions = [
            ...(t.transaction?.message?.instructions || []),
            ...(t.meta?.innerInstructions || []).flatMap((i: any) => i.instructions),
          ].filter((i: any) => i.program === 'system' && i.parsed?.type === 'transfer');
          const first = instructions[0]?.parsed?.info;
          return {
            hash: t.transaction.signatures[0],
            from: first ? { hash: first.source } : undefined,
            to: first ? { hash: first.destination } : undefined,
            value: instructions
              .reduce((sum: bigint, i: any) => sum + BigInt(i.parsed.info.lamports || 0), 0n)
              .toString(),
            timestamp: iso(block.blockTime * 1000),
            block_number: slot,
            status: t.meta?.err ? 'error' : 'ok',
            method: 'Solana transaction',
          };
        });
    } catch {
      feedFailed = true;
    }
    return {
      stats: { total_blocks: slot },
      transactions,
      warnings: feedFailed ? ['Solana transaction feed is temporarily unavailable.'] : [],
      chart,
      activity_label: 'Solana: операции за интервалы RPC (~1 мин)',
      source: [...used].join(' · '),
      source_name: used.has('https://solana-rpc.publicnode.com') ? 'Solana RPC / PublicNode' : 'Solana RPC',
    };
  }
  const parsed = (d: any, hash: string) => {
    const transfers: Transfer[] = [],
      timestamp = iso(d.blockTime * 1000);
    if (!d.meta?.err) {
      const tokenAccounts = new Map<string, any>();
      for (const b of [...(d.meta?.preTokenBalances || []), ...(d.meta?.postTokenBalances || [])]) {
        const k = d.transaction.message.accountKeys[b.accountIndex];
        tokenAccounts.set(typeof k === 'string' ? k : k?.pubkey, b);
      }
      const instructions = [
        ...(d.transaction?.message?.instructions || []),
        ...(d.meta?.innerInstructions || []).flatMap((x: any) => x.instructions),
      ];
      instructions.forEach((i: any, index: number) => {
        const info = i.parsed?.info,
          type = i.parsed?.type;
        if (!info || !['transfer', 'transferChecked'].includes(type)) return;
        let x: Transfer | null = null;
        if (i.program === 'system')
          x = transfer(
            hash + ':' + index,
            hash,
            info.source,
            info.destination,
            info.lamports,
            9,
            'SOL',
            'native',
            timestamp,
          );
        else if (i.program === 'spl-token' || i.program === 'spl-token-2022') {
          const src = tokenAccounts.get(info.source),
            dst = tokenAccounts.get(info.destination),
            mint = info.mint || src?.mint || dst?.mint;
          x = transfer(
            hash + ':' + index,
            hash,
            src?.owner || info.source,
            dst?.owner || info.destination,
            info.tokenAmount?.amount || info.amount,
            info.tokenAmount?.decimals ?? src?.uiTokenAmount?.decimals ?? dst?.uiTokenAmount?.decimals ?? 0,
            mint?.slice(0, 6) || 'SPL',
            mint || 'token',
            timestamp,
            'token',
          );
        }
        if (x) transfers.push(x);
      });
    }
    const native = transfers.filter((t) => t.symbol === 'SOL' && (action !== 'address' || t.from === q || t.to === q));
    const total = native.reduce((sum, t) => {
      const [whole, fraction = ''] = t.amount.split('.');
      return sum + BigInt(whole) * 1000000000n + BigInt(fraction.padEnd(9, '0'));
    }, 0n);
    const first = native[0] || transfers[0];
    return {
      transaction: {
        hash,
        value: total.toString(),
        decoded: true,
        block_number: d.slot,
        status: d.meta?.err ? 'error' : 'ok',
        timestamp,
        from: first ? { hash: first.from } : undefined,
        to: first ? { hash: first.to } : undefined,
        method: 'Solana transaction',
        fee: { value: d.meta?.fee },
      },
      transfers,
    };
  };
  if (action === 'transaction') {
    const d = await rpc('getTransaction', [q, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 }]);
    if (!d) throw Error('Транзакция не найдена');
    const p = parsed(d, q);
    return {
      data: p.transaction,
      transfers: p.transfers,
      source: [...used].join(' · '),
      source_name: used.has('https://solana-rpc.publicnode.com') ? 'Solana RPC / PublicNode' : 'Solana RPC',
    };
  }
  const limit = extended ? 15 : 6;
  const [balance, history] = await Promise.all([
    rpc('getBalance', [q]).catch(() => ({ value: null })),
    retry.length
      ? Promise.resolve(retry.map((signature) => ({ signature })))
      : rpc('getSignaturesForAddress', [q, { limit, ...(before ? { before } : {}) }]),
  ]);
  const transactions: any[] = [],
    transfers: Transfer[] = [];
  let missing = 0,
    decoded = 0;
  const started = Date.now();
  for (const group of Array.from({ length: Math.ceil(history.length / 3) }, (_, i) =>
    history.slice(i * 3, i * 3 + 3),
  )) {
    if (context.getStore()?.signal.aborted || Date.now() - started > 42000) break;
    const list = await Promise.allSettled(
      group.map(async (t: any) => {
        const d = await rpc('getTransaction', [
          t.signature,
          { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 },
        ]);
        if (!d) throw Error('Нет данных');
        return parsed(d, t.signature);
      }),
    );
    list.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        decoded++;
        transactions.push(r.value.transaction);
        transfers.push(...r.value.transfers);
      } else {
        missing++;
        const t = group[i];
        transactions.push({
          hash: t.signature,
          decoded: false,
          decode_error: r.reason instanceof Error ? r.reason.message : 'Ошибка расшифровки',
          block_number: t.slot,
          status: t.err ? 'error' : 'ok',
          timestamp: iso(t.blockTime * 1000),
        });
      }
    });
  }
  for (const t of history.slice(transactions.length))
    transactions.push({
      hash: t.signature,
      decoded: false,
      decode_error: 'Не обработана до истечения времени',
      block_number: t.slot,
      status: t.err ? 'error' : 'ok',
      timestamp: iso(t.blockTime * 1000),
    });
  missing = transactions.filter((t) => t.decoded === false).length;
  return {
    data: { hash: q, coin_balance: balance.value },
    transactions,
    transfers: extended ? transfers : transfers.filter((t) => t.from === q || t.to === q),
    canonical_address: q,
    source: [...used].join(' · '),
    source_name: used.has('https://solana-rpc.publicnode.com') ? 'Solana RPC / PublicNode' : 'Solana RPC',
    signature_count: history.length,
    missing_signatures: transactions.filter((t) => t.decoded === false).map((t) => t.hash),
    partial_history: missing > 0 || transactions.length < history.length,
    decoded_count: decoded,
    history_error:
      history.length > 0 && decoded === 0
        ? 'RPC вернул подписи, но не удалось расшифровать транзакции. Повторите загрузку.'
        : undefined,
    mode: extended ? 'extended' : 'direct',
    next_before:
      !retry.length && transactions.length && (transactions.length < history.length || history.length === limit)
        ? transactions.at(-1)?.hash
        : null,
    coverage: `Проверено ${history.length} подписей на этой странице. SOL и SPL, включая внутренние инструкции. ${extended ? 'Расширенный анализ всех переводов в транзакциях.' : 'Только прямые отправители и получатели кошелька.'}`,
    warnings:
      missing || transactions.length < history.length
        ? [
            `Не удалось расшифровать ${missing + history.length - transactions.length} из ${history.length} транзакций. Граф неполный.`,
          ]
        : [],
  };
}

async function tonBalance(q: string) {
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

async function balanceOnly(n: string, q: string) {
  if (EVM[n]) {
    const c = EVM[n];
    try {
      const d = await read(
        c.rpc,
        { jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [q, 'latest'] },
        { timeoutMs: 4000, retries: 0 },
      );
      if (typeof d.result !== 'string') throw Error('RPC не вернул баланс');
      return {
        data: { hash: q, coin_balance: BigInt(d.result).toString() },
        canonical_address: q,
        source: c.rpc,
        source_name: 'Public RPC',
      };
    } catch (e) {
      if (context.getStore()?.signal.aborted) throw e;
      const d = await optionalRead(c.api + '/api/v2/addresses/' + q);
      return { data: d, canonical_address: d.hash || q, source: c.api, source_name: 'Blockscout' };
    }
  }
  if (n === 'tron') {
    const d = await tronNode('/wallet/getaccount', { address: q, visible: true });
    if (!d.address) throw Error('Адрес TRON не активирован или не найден');
    return {
      data: { hash: q, coin_balance: d.balance ?? 0 },
      canonical_address: q,
      source: d._source,
      source_name: d._source === 'https://api.trongrid.io' ? 'TronGrid' : 'PublicNode',
    };
  }
  if (n === 'ton') return tonBalance(q);
  let last: unknown;
  for (const endpoint of ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com']) {
    try {
      const d = await read(
        endpoint,
        { jsonrpc: '2.0', id: 1, method: 'getBalance', params: [q] },
        { timeoutMs: 3500, retries: 0 },
      );
      if (d.result?.value == null) throw Error('RPC не вернул баланс Solana');
      return { data: { hash: q, coin_balance: d.result.value }, canonical_address: q, source_name: 'Solana RPC' };
    } catch (e) {
      last = e;
    }
  }
  throw last;
}
