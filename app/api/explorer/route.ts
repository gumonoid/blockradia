import { collectScannerEvidence } from '../../../lib/aml-scanners.ts';
import { archiveHistory } from '../../../lib/archive-history.ts';
import { remoteExplorer } from '../../../lib/remote-explorer.ts';
import { alchemyAddress } from '../../../lib/alchemy.ts';
import { networkFees } from '../../../lib/network-fees.ts';
import { MARKET_PERIODS } from '../../../lib/market-data.ts';
import {
  EVM,
  COINS,
  context,
  cached,
  publicError,
  read,
  optionalRead,
  validAddress,
  pageCursor,
  readCursor,
} from '../../../lib/explorer/shared.ts';
import { market } from '../../../lib/explorer/market.ts';
import { evm } from '../../../lib/explorer/evm.ts';
import { tronTx, tronNode, tron } from '../../../lib/explorer/tron.ts';
import { bitcoinDateHistory, bitcoin, isUtxo } from '../../../lib/explorer/bitcoin.ts';
import { tonRaw, tonBundle, mergeTonJettons, tonJettons, ton, tonBalance } from '../../../lib/explorer/ton.ts';
import { solana } from '../../../lib/explorer/solana.ts';
export { bitcoinDateHistory } from '../../../lib/explorer/bitcoin.ts';
export async function GET(request: Request) {
  const url = new URL(request.url),
    action = url.searchParams.get('action');
  const directArchive = action === 'history' && ['solana', 'tron'].includes(url.searchParams.get('network') || '');
  if (!process.env.BLOCKRADIA_API_URL || directArchive) return localExplorer(request);
  const response = await remoteExplorer(request, process.env.BLOCKRADIA_API_URL);
  // Older shared servers may not yet expose this new action. Public adapters also work locally.
  if (action === 'aml-address' && [400, 404].includes(response.status)) return localExplorer(request);
  // Public providers often refuse data-center addresses while the user's own connection works,
  // so retry upstream failures of the shared server directly from this machine.
  if ([502, 503].includes(response.status) && !request.signal.aborted) {
    const local = await localExplorer(request).catch(() => null);
    if (local?.ok) return local;
  }
  return response;
}
export async function localExplorer(request: Request) {
  const u = new URL(request.url),
    n = u.searchParams.get('network') || 'ethereum',
    action = u.searchParams.get('action') || 'overview',
    period = u.searchParams.get('period') || '30Д',
    q = (u.searchParams.get('q') || '').trim(),
    extended = n === 'solana' && u.searchParams.get('mode') === 'extended',
    before = u.searchParams.get('before') || '',
    cursorText = u.searchParams.get('cursor') || '',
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
          isUtxo(n)
            ? bitcoinDateHistory(start, end, q, (url) => read(url, undefined, { timeoutMs: 5000, retries: 0 }), n)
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
  let cursor: Record<string, any> | null = null;
  if (cursorText) {
    if (action !== 'address' || n === 'solana')
      return Response.json({ error: 'Курсор истории поддерживается только для адресов' }, { status: 400 });
    try {
      cursor = readCursor(cursorText);
    } catch {
      return Response.json({ error: 'Неверный курсор истории' }, { status: 400 });
    }
  }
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
          ...(cursorText ? [cursorText] : []),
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
                : ['tron', 'ton'].includes(n)
                  ? 45000 // about one request a second at their free providers
                  : 22000
            : n === 'solana' && action === 'transaction'
              ? 35000
              : 14000,
      () =>
        pageCursor.run(cursor, () =>
          action === 'fees'
            ? networkFees(n, read)
            : isUtxo(n) && action !== 'market'
              ? bitcoin(action, q, n)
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
        ),
      u.searchParams.get('refresh') === '1' && action !== 'market',
      request.signal,
    );
    return Response.json({ ...d, fetched_at: new Date().toISOString() });
  } catch (e) {
    return Response.json({ error: publicError(e), network: n }, { status: 502 });
  }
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
      if (!c.api) return evm(n, 'address', q);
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
