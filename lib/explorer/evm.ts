import { alchemyAddress, alchemyNetworks } from '../alchemy.ts';
import { networkStatistics } from '../network-statistics.ts';
import { BNB_BACKUP_RPC, BNB_LOG_BLOCKS, bnbTokens } from '../bnb.ts';
import type { Transfer } from './shared.ts';
import {
  EVM,
  context,
  cached,
  read,
  optionalRead,
  indexerTransactions,
  iso,
  transfer,
  activity,
  compact,
  currentCursor,
  writeCursor,
  withParams,
} from './shared.ts';
export const evmSnapshots = new Map<string, { stats?: any; statsAt?: number; chart?: any; chartAt?: number }>();
/** BNB Chain: full history through Alchemy when a key is set, otherwise a recent sample from a public node. */
async function bnb(action: string, q: string) {
  if (action === 'address' && process.env.ALCHEMY_API_KEY)
    try {
      const data = await alchemyAddress('bnb', q, process.env.ALCHEMY_API_KEY, read);
      if (!data.history_error) return data;
    } catch (e) {
      if (context.getStore()?.signal.aborted) throw e;
    }
  return evmRPC('bnb', action, q);
}
export async function evm(n: string, action: string, q: string) {
  if (n === 'bnb') return bnb(action, q);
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
    const older = currentCursor(),
      streams = [
        base + '/addresses/' + q + '/transactions',
        base + '/addresses/' + q + '/token-transfers?type=ERC-20',
        base + '/addresses/' + q + '/internal-transactions',
      ];
    const results = await Promise.allSettled(
      streams.map((url, i) =>
        older && !older.s?.[i]
          ? Promise.resolve({
              items: [],
              partial: false,
              next_page_params: null,
            })
          : indexerTransactions(withParams(url, older?.s?.[i]), addressRead),
      ),
    );
    const transactions = results[0].status === 'fulfilled' ? results[0].value.items.map(compact) : [];
    const incompleteIndexer = results.some((r) => r.status === 'rejected' || r.value.partial);
    if (
      !older &&
      ((n === 'ethereum' && incompleteIndexer) || (!transactions.length && results[0].status === 'rejected'))
    ) {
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
    const nextPages = results.map((r) =>
      r.status === 'fulfilled' && r.value.next_page_params && r.value.items.length ? r.value.next_page_params : null,
    );
    return {
      data: d,
      transactions,
      transfers,
      canonical_address: d.hash || q,
      source: c.api,
      source_name: 'Blockscout',
      next_cursor: nextPages.some(Boolean) ? writeCursor({ s: nextPages }) : null,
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
    if (context.getStore()?.signal.aborted || currentCursor()) throw e;
    if (action === 'address') {
      const alternate = await alternateHistory();
      if (alternate) return alternate;
    }
    const fallback = await evmRPC(n, action, q);
    // Blockscout's public site refuses some connections (Cloudflare check); its API with a key does not.
    if (action === 'address' && (e as any)?.status === 403 && !process.env.BLOCKSCOUT_API_KEY?.trim())
      return { ...fallback, warnings: [...((fallback as any).warnings || []), BLOCKSCOUT_KEY_HINT] };
    return fallback;
  }
}
const BLOCKSCOUT_KEY_HINT =
  'Blockscout отклоняет запросы с этого подключения. Для полной истории добавьте BLOCKSCOUT_API_KEY в файл .env.';
export async function evmRPC(n: string, action: string, q: string) {
  const c = EVM[n];
  const rpc = (method: string, params: unknown[] = []) => {
    const ask = (url: string) =>
      read(
        url,
        { jsonrpc: '2.0', id: 1, method, params },
        { timeoutMs: method === 'eth_call' ? 2000 : method === 'eth_getLogs' ? 3500 : 5000, retries: 0 },
      ).then((d) => d.result);
    // The backup node refuses log queries, everything else can go there.
    return n === 'bnb' && method !== 'eth_getLogs' ? ask(c.rpc).catch(() => ask(BNB_BACKUP_RPC)) : ask(c.rpc);
  };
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
    start = '0x' + Math.max(0, latest - (n === 'bnb' ? BNB_LOG_BLOCKS : 1999)).toString(16),
    topic = '0x' + q.slice(2).padStart(64, '0').toLowerCase(),
    signature = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
  const range = {
    fromBlock: start,
    toBlock: head,
    ...(n === 'bnb' ? { address: bnbTokens.map((t) => t.address) } : {}),
  };
  const logs = await Promise.allSettled([
    rpc('eth_getLogs', [{ ...range, topics: [signature, topic] }]),
    rpc('eth_getLogs', [{ ...range, topics: [signature, null, topic] }]),
  ]);
  const all = logs
    .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    .filter((l: any) => l.topics.length === 3 && l.data !== '0x');
  const unique = [...new Map(all.map((l: any) => [l.transactionHash + ':' + l.logIndex, l])).values()] as any[];
  unique.sort((a, b) => parseInt(a.blockNumber, 16) - parseInt(b.blockNumber, 16));
  const tokens = new Map<string, any>(
    n === 'bnb' ? bnbTokens.map((t) => [t.address, { dec: 18, symbol: t.symbol }]) : [],
  );
  const contracts = [...new Set(unique.map((l) => l.address))].filter((a) => !tokens.has(a)).slice(0, 6);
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
          /^0x[\da-f]+$/i.test(l.blockTimestamp || '') ? iso(parseInt(l.blockTimestamp, 16) * 1000) : undefined,
          'token',
        );
      return x ? [x] : [];
    });
  const transactions = transfers.map((t) => ({
    hash: t.hash,
    from: { hash: t.from },
    to: { hash: t.to },
    timestamp: t.timestamp,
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
      n === 'bnb'
        ? 'BNB Chain без ключа Alchemy: только переводы 10 основных токенов примерно за последний час. Для полной истории добавьте ALCHEMY_API_KEY в файл .env.'
        : 'Использован резервный RPC; история за пределами диапазона не загружается.',
    ],
  };
}
