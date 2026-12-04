export const TRANSACTION_LIMIT = 100;
export const TRANSACTIONS_PER_PAGE = 10;
// Upper bound for history extended with "Load older operations".
export const HISTORY_MAX = 1000;
export function transactionSample<T extends { hash: string; timestamp?: string; status?: string }>(
  rows: T[],
  limit = TRANSACTION_LIMIT,
): T[] {
  return [...new Map(rows.filter((t) => t.hash).map((t) => [t.hash, t])).values()]
    .sort(
      (a, b) =>
        Number(b.status === 'pending') - Number(a.status === 'pending') ||
        (Date.parse(b.timestamp || '') || 0) - (Date.parse(a.timestamp || '') || 0),
    )
    .slice(0, Math.max(1, Math.min(HISTORY_MAX, limit)));
}
