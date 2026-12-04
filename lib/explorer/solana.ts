import type { Transfer } from './shared.ts';
import { context, solanaThrottle, solanaTransactionCache, read, iso, transfer } from './shared.ts';
export async function solana(action: string, q: string, extended = false, before = '', retry: string[] = []) {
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
