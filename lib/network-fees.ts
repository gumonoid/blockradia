type Read = (url: string, body?: unknown, options?: { timeoutMs?: number; retries?: number }) => Promise<any>;
type Metric = { label: string; value: number; unit: string };
export type FeeQuote = {
  metrics: Metric[];
  source: string;
  source_name: string;
  updated_at: string;
  description: string;
  sample_count?: number;
  block_number?: number;
};
const endpoints: Record<string, string[]> = {
  ethereum: ['https://ethereum-rpc.publicnode.com', 'https://eth.llamarpc.com'],
  base: ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'],
  arbitrum: ['https://arb1.arbitrum.io/rpc', 'https://arbitrum-one-rpc.publicnode.com'],
  polygon: ['https://polygon-bor-rpc.publicnode.com', 'https://polygon-rpc.com'],
  optimism: ['https://mainnet.optimism.io', 'https://optimism-rpc.publicnode.com'],
  bnb: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.bnbchain.org'],
};
function mean(values: unknown[], scale: number) {
  const valid = values.flatMap((value) => {
    try {
      if (typeof value === 'number' && !Number.isSafeInteger(value)) return [];
      if (typeof value !== 'string' && typeof value !== 'number') return [];
      if (!/^(?:\d+|0x[0-9a-f]+)$/i.test(String(value))) return [];
      const n = BigInt(value);
      return n >= 0n ? [n] : [];
    } catch {
      return [];
    }
  });
  if (!valid.length) throw Error('No fee observations');
  const result = Number(valid.reduce((sum, n) => sum + n, 0n)) / valid.length / scale;
  if (!Number.isFinite(result)) throw Error('Invalid fee observations');
  return { value: result, count: valid.length };
}
function finite(value: unknown) {
  if (
    !['number', 'string'].includes(typeof value) ||
    String(value).trim() === '' ||
    !Number.isFinite(Number(value)) ||
    Number(value) < 0
  )
    throw Error('Invalid fee quote');
  return Number(value);
}
export async function networkFees(network: string, read: Read): Promise<FeeQuote> {
  const get = (url: string, body?: unknown) => read(url, body, { timeoutMs: 3500, retries: 0 });
  const rpc = async (url: string, method: string, params: unknown[]) => {
    const d = await get(url, { jsonrpc: '2.0', id: 1, method, params });
    if (d.error || d.result == null) throw Error('Fee RPC unavailable');
    return d.result;
  };
  const quote = (
    source: string,
    source_name: string,
    metrics: Metric[],
    description: string,
    extra: Partial<FeeQuote> = {},
  ): FeeQuote => ({ source, source_name, metrics, description, updated_at: new Date().toISOString(), ...extra });
  if (endpoints[network]) {
    for (const url of endpoints[network]) {
      try {
        const block = await rpc(url, 'eth_getBlockByNumber', ['latest', true]);
        const values = (block.transactions || []).map((tx: any) => tx?.gasPrice);
        if (values.some((v: unknown) => v != null)) {
          const avg = mean(values, 1e9);
          return quote(
            url,
            'Public RPC',
            [{ label: 'Газ, средняя цена', value: avg.value, unit: 'Gwei' }],
            ['base', 'arbitrum', 'optimism'].includes(network)
              ? 'Среднее по последнему блоку. Дополнительная L1-комиссия не включена.'
              : 'Среднее по операциям последнего блока.',
            { sample_count: avg.count, block_number: parseInt(block.number, 16) },
          );
        }
        const price = await rpc(url, 'eth_gasPrice', []);
        return quote(
          url,
          'Public RPC',
          [{ label: 'Цена газа (оценка)', value: mean([price], 1e9).value, unit: 'Gwei' }],
          'Оценка цены газа от RPC.',
        );
      } catch {}
    }
    throw Error('Fee providers unavailable');
  }
  if (network === 'bitcoin') {
    for (const url of ['https://mempool.space/api/v1/fees/recommended', 'https://blockstream.info/api/fee-estimates']) {
      try {
        const d = await get(url);
        return quote(
          url,
          url.includes('mempool.space') ? 'mempool.space' : 'Blockstream Esplora',
          [
            {
              label: 'Комиссия, ~30 минут',
              value: finite(url.includes('mempool.space') ? d.halfHourFee : d['3']),
              unit: 'sat/vB',
            },
          ],
          'Оценка ставки для подтверждения примерно за 3 блока.',
        );
      } catch {}
    }
    throw Error('Fee providers unavailable');
  }
  if (network === 'litecoin') {
    const url = 'https://litecoinspace.org/api/v1/fees/recommended',
      d = await get(url);
    return quote(
      url,
      'litecoinspace.org',
      [{ label: 'Комиссия, ~8 минут', value: finite(d.halfHourFee), unit: 'litoshi/vB' }],
      'Оценка ставки для подтверждения примерно за 3 блока.',
    );
  }
  if (network === 'tron') {
    for (const url of [
      'https://api.trongrid.io/wallet/getchainparameters',
      'https://tron-rpc.publicnode.com/wallet/getchainparameters',
    ]) {
      try {
        const d = await get(url, {});
        const parameters = new Map((d.chainParameter || []).map((p: any) => [p.key, p.value]));
        return quote(
          url,
          url.includes('trongrid') ? 'TronGrid' : 'PublicNode',
          [
            { label: 'Цена Energy', value: finite(parameters.get('getEnergyFee')), unit: 'SUN/Energy' },
            { label: 'Цена Bandwidth', value: finite(parameters.get('getTransactionFee')), unit: 'SUN/byte' },
          ],
          'Тариф сжигания TRX при недостатке ресурсов.',
        );
      } catch {}
    }
    throw Error('Fee providers unavailable');
  }
  if (network === 'ton') {
    const url = 'https://toncenter.com/api/v3/transactions?workchain=0&limit=100&sort=desc',
      d = await get(url);
    const avg = mean(
      (d.transactions || []).map((tx: any) => tx.total_fees),
      1e9,
    );
    return quote(
      url,
      'TON Center',
      [{ label: 'Комиссия, средняя', value: avg.value, unit: 'TON' }],
      'Среднее по последним операциям источника.',
      { sample_count: avg.count },
    );
  }
  if (network === 'solana') {
    for (const url of ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com']) {
      try {
        const slot = await rpc(url, 'getSlot', [{ commitment: 'finalized' }]);
        const block = await rpc(url, 'getBlock', [
          slot,
          { encoding: 'jsonParsed', transactionDetails: 'full', rewards: false, maxSupportedTransactionVersion: 1 },
        ]);
        const rows = (block.transactions || []).filter(
          (tx: any) => !tx.transaction?.message?.instructions?.some((i: any) => i.program === 'vote'),
        );
        const avg = mean(
          rows.map((tx: any) => tx.meta?.fee),
          1e9,
        );
        return quote(
          url,
          'Solana RPC',
          [{ label: 'Комиссия, средняя', value: avg.value, unit: 'SOL' }],
          'Среднее по последнему блоку, без голосований валидаторов.',
          { sample_count: avg.count, block_number: slot },
        );
      } catch {}
    }
    throw Error('Fee providers unavailable');
  }
  throw Error('Unsupported network');
}
