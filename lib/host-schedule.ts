// One queue per provider host, shared by the explorer adapters and the AML scanners, so that
// together they stay inside the limits of free public APIs.
export const hostSchedule = new Map<string, number>();
/**
 * How long a request may wait for its turn before it is refused. Opening a wallet and its deep
 * check queue dozens of requests at providers that allow about one per second; the wait is
 * cancelled together with the request.
 */
export const MAX_QUEUE_WAIT_MS = 20000;

const TRONGRID = 'api.trongrid.io';
const tronKey = () => process.env.TRONGRID_API_KEY?.trim();

/** Pause between requests to a host. */
export function hostInterval(host: string): number {
  // TronGrid without a key: 300 credits a second, then a 5 second suspension. History pages are
  // expensive, one a second is the fastest pace that is not suspended.
  if (host === TRONGRID) return tronKey() ? 100 : 1000;
  const intervals: Record<string, number> = {
    'api.kraken.com': 250,
    'toncenter.com': 1150,
    'api.mainnet-beta.solana.com': 250,
    'coins.llama.fi': 100,
  };
  return intervals[host] ?? 40;
}

/** Provider key headers. A key is only ever sent to its own host. */
export function hostHeaders(host: string): Record<string, string> {
  const key = host === TRONGRID ? tronKey() : undefined;
  return key ? { 'TRON-PRO-API-KEY': key } : {};
}

/** Reserves the next free slot of a host and returns how long to wait for it. */
export function reserveHost(host: string, now = Date.now()): number {
  const when = Math.max(now, hostSchedule.get(host) || 0);
  if (when - now > MAX_QUEUE_WAIT_MS) throw Error(host + ': очередь запросов занята. Повторите позже.');
  hostSchedule.set(host, when + hostInterval(host));
  return when - now;
}

/** Holds every later request to a host back after it reported a suspension. */
export function suspendHost(host: string, ms: number, now = Date.now()) {
  if (ms > 0) hostSchedule.set(host, Math.max(hostSchedule.get(host) || 0, now + Math.min(ms, 15000)));
}

/** Suspension announced in the body of a 429 answer ("suspended for 5 s"), with a small margin. */
export function suspensionMs(body: string): number {
  const seconds = Number(body.match(/suspended for (\d{1,3})\s*s\b/i)?.[1] || 0);
  return seconds ? seconds * 1000 + 700 : 0;
}
