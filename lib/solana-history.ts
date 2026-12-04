type Row = { hash: string; decoded?: boolean; timestamp?: string; [key: string]: any };
export function mergeSolanaHistory(previous: any, page: any) {
  const rows = new Map<string, Row>((previous.transactions || []).map((t: Row) => [t.hash, t]));
  for (const item of page.transactions || []) {
    const old = rows.get(item.hash);
    if (old?.decoded === true && item.decoded === false) continue;
    rows.set(item.hash, { ...old, ...item, timestamp: item.timestamp ?? old?.timestamp });
  }
  const transactions = [...rows.values()],
    missing = transactions.filter((t) => t.decoded === false).map((t) => t.hash),
    decoded = transactions.filter((t) => t.decoded === true).length;
  const warnings = [
    ...new Set<string>(
      [...(previous.warnings || []), ...(page.warnings || [])].filter(
        (w) => !/^Не удалось расшифровать |^Расшифровано /.test(w),
      ),
    ),
  ];
  if (missing.length)
    warnings.push(
      'Расшифровано ' +
        decoded +
        ' из ' +
        transactions.length +
        ' транзакций. Не загружено: ' +
        missing.length +
        '. Граф неполный.',
    );
  return {
    ...previous,
    ...page,
    data: { ...previous.data, ...page.data },
    transactions,
    transfers: [
      ...new Map([...(previous.transfers || []), ...(page.transfers || [])].map((t: any) => [t.id, t])).values(),
    ],
    decoded_count: decoded,
    missing_signatures: missing,
    partial_history: missing.length > 0,
    history_error: missing.length && decoded === 0 ? page.history_error : undefined,
    warnings,
  };
}
