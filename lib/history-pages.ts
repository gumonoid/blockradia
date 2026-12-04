import { HISTORY_MAX } from './transaction-sample.ts';

// Appends an older history page (returned for `cursor`) to the loaded address result.
// Rows are de-duplicated by hash / transfer id; the cursor stops once HISTORY_MAX rows are loaded.
export function mergeOlderHistory(current: any, older: any) {
  const transactions = [
    ...new Map(
      [...(current.transactions || []), ...(older.transactions || [])]
        .filter((t: any) => t?.hash)
        .map((t: any) => [t.hash, t]),
    ).values(),
  ];
  const transfers = [
    ...new Map(
      [...(current.transfers || []), ...(older.transfers || [])].filter((t: any) => t?.id).map((t: any) => [t.id, t]),
    ).values(),
  ];
  const full = transactions.length >= HISTORY_MAX;
  const added = transactions.length - (current.transactions || []).length;
  return {
    ...current,
    transactions,
    transfers,
    history_limit: Math.min(HISTORY_MAX, Math.max(current.history_limit || 0, transactions.length)),
    loaded_pages: (current.loaded_pages || 1) + 1,
    // A page that adds nothing new means the provider is repeating itself: stop paging.
    next_cursor: full || added <= 0 ? null : older.next_cursor || null,
    partial_history: !!(current.partial_history || older.partial_history),
    warnings: [...new Set([...(current.warnings || []), ...(older.warnings || [])])],
    history_capped: full,
  };
}
