export const networkUnits: Record<string, { symbol: string; decimals: number }> = {
  bitcoin: { symbol: 'BTC', decimals: 8 },
  litecoin: { symbol: 'LTC', decimals: 8 },
  ethereum: { symbol: 'ETH', decimals: 18 },
  tron: { symbol: 'TRX', decimals: 6 },
  solana: { symbol: 'SOL', decimals: 9 },
  ton: { symbol: 'GRAM(TON)', decimals: 9 },
  base: { symbol: 'ETH', decimals: 18 },
  arbitrum: { symbol: 'ETH', decimals: 18 },
  polygon: { symbol: 'POL', decimals: 18 },
  bnb: { symbol: 'BNB', decimals: 18 },
  optimism: { symbol: 'ETH', decimals: 18 },
};
export function localDay(date: Date) {
  return (
    date.getFullYear() +
    '-' +
    String(date.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(date.getDate()).padStart(2, '0')
  );
}
export function quickPeriod(kind: 'today' | 'yesterday' | 'week', now = new Date()) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate()),
    start = new Date(end);
  if (kind === 'yesterday') {
    start.setDate(start.getDate() - 1);
    end.setDate(end.getDate() - 1);
  }
  if (kind === 'week') start.setDate(start.getDate() - 6);
  return { from: localDay(start), to: localDay(end) };
}
export function alertMatches(tx: any, minimum: string, decimals: number) {
  if (!minimum || Number(minimum) === 0) return true;
  if (tx.token_amount !== undefined || tx.value == null || !/^\d+$/.test(String(tx.value))) return false;
  if (/e/i.test(minimum)) {
    const number = Number(minimum);
    if (!Number.isFinite(number) || number < 0) return false;
    minimum = number.toFixed(decimals);
  }
  const parts = minimum.split('.');
  if (!/^\d+(\.\d+)?$/.test(minimum)) return false;
  const threshold =
    BigInt(parts[0]) * 10n ** BigInt(decimals) +
    BigInt((parts[1] || '').padEnd(decimals, '0').slice(0, decimals) || '0');
  return BigInt(tx.value) >= threshold;
}
