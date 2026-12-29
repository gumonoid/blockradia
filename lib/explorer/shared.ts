import { AsyncLocalStorage } from 'node:async_hooks';
import { readBoundedJSON, rpcResponseLimit } from '../bounded-json.ts';
import { createSolanaThrottle } from '../solana-throttle.ts';
import { tonRaw } from './ton.ts';
// Internet-only adapters. No synthetic market, balance, or activity data.
export const EVM: Record<string, { api: string; rpc: string; symbol: string }> = {
  ethereum: { api: 'https://eth.blockscout.com', rpc: 'https://ethereum-rpc.publicnode.com', symbol: 'ETH' },
  base: { api: 'https://base.blockscout.com', rpc: 'https://mainnet.base.org', symbol: 'ETH' },
  arbitrum: { api: 'https://arbitrum.blockscout.com', rpc: 'https://arb1.arbitrum.io/rpc', symbol: 'ETH' },
  polygon: { api: 'https://polygon.blockscout.com', rpc: 'https://polygon-bor-rpc.publicnode.com', symbol: 'POL' },
  optimism: { api: 'https://optimism.blockscout.com', rpc: 'https://mainnet.optimism.io', symbol: 'ETH' },
};
export const COINS: Record<string, string> = {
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
export type Transfer = {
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
export const context = new AsyncLocalStorage<{ signal: AbortSignal }>();
// Older-page cursor for address history, set per request in localExplorer.
export const pageCursor = new AsyncLocalStorage<Record<string, any> | null>();
export function readCursor(value: string): Record<string, any> {
  if (value.length > 2000) throw Error('Invalid history cursor');
  const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Invalid history cursor');
  return parsed;
}
export const writeCursor = (value: Record<string, any> | null) =>
  value ? Buffer.from(JSON.stringify(value)).toString('base64url') : null;
export const currentCursor = () => pageCursor.getStore() || null;
export function withParams(url: string, params?: Record<string, any> | null) {
  if (!params) return url;
  const next = new URL(url);
  for (const [key, value] of Object.entries(params))
    if (typeof value === 'string' || typeof value === 'number') next.searchParams.set(key, String(value));
  return next.href;
}
export const cache = new Map<string, { expires: number; value: any }>();
export type InFlightOperation = { controller: AbortController; promise: Promise<any>; waiters: number };
export const inFlight = new Map<string, InFlightOperation>();
export function aborted(signal: AbortSignal) {
  return signal.reason instanceof Error ? signal.reason : new Error('Запрос отменён');
}
export function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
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
export function pause(ms: number, signal: AbortSignal) {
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
export async function bounded<T>(ms: number, controller: AbortController, fn: () => Promise<T>) {
  const timer = setTimeout(() => controller.abort(new Error('Источник не ответил вовремя. Повторите загрузку.')), ms);
  try {
    return await context.run({ signal: controller.signal }, () =>
      abortable(Promise.resolve().then(fn), controller.signal),
    );
  } finally {
    clearTimeout(timer);
  }
}
export async function cached(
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
export const solanaThrottle = createSolanaThrottle();
export const solanaTransactionCache = new Map<string, any>();
export const hostSchedule = new Map<string, number>();
/**
 * How long a request may wait for its turn at a rate-limited provider before it is refused.
 * Opening a wallet and its deep check queue dozens of requests at providers that allow about
 * one per second (TON Center); waiting is cancelled with the request, so a longer queue only
 * delays, it never exceeds the provider's own limit.
 */
export const MAX_QUEUE_WAIT_MS = 20000;
export const blockscoutChains: Record<string, string> = {
  'eth.blockscout.com': '1',
  'base.blockscout.com': '8453',
  'arbitrum.blockscout.com': '42161',
  'polygon.blockscout.com': '137',
  'optimism.blockscout.com': '10',
};
export function indexerURL(url: string) {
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
export function publicError(error: unknown) {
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
export async function read(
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
    if (when - now > MAX_QUEUE_WAIT_MS) throw Error(host + ': очередь запросов занята. Повторите позже.');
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
export const optionalRead = (url: string) => read(url, undefined, { timeoutMs: 3500, retries: 0 });
export async function indexerTransactions(url: string, readPage = optionalRead) {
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
export const iso = (value: any): string | undefined => {
  if (value == null || value === '') return undefined;
  const date = new Date(typeof value === 'string' && !/^[-+]?\d+(\.\d+)?$/.test(value) ? value : Number(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
};
export const units = (v: any, dec = 18) => {
  try {
    const b = BigInt(v || 0),
      neg = b < BigInt(0),
      s = (neg ? -b : b).toString().padStart(dec + 1, '0');
    return (neg ? '-' : '') + (dec ? s.slice(0, -dec) + '.' + s.slice(-dec) : s);
  } catch {
    return '0';
  }
};
export function transfer(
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
export function validAddress(n: string, q: string) {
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
export function activity(transactions: any[]) {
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
export const compact = (tx: any) => ({
  hash: tx.hash,
  from: tx.from,
  to: tx.to,
  value: tx.value,
  status: tx.status,
  block_number: tx.block_number,
  timestamp: tx.timestamp,
  method: tx.method,
});
