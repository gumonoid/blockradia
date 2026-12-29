import sources from './aml-additional.json' with { type: 'json' };
import { screenSanctions } from './sanctions.ts';
import { currentAdditionalSources } from './aml-refresh.ts';
const evm = ['ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'bnb'];
export function additionalSignals(network: string, address: string) {
  if (!evm.includes(network)) return [];
  return currentAdditionalSources().flatMap((s) =>
    s.records
      .filter((r) => r.address === address.toLowerCase().trim())
      .map((r) => ({
        ...r,
        source: s.source,
        name: s.name,
        kind: s.kind,
        retrievedAt: s.retrievedAt,
        sha256: s.sha256,
        scope: s.scope === 'ethereum' && network === 'ethereum' ? 'network_match' : 'network_unconfirmed',
      })),
  );
}
type Screening = ReturnType<typeof screenSanctions>;
/** Sanctions-only summary, used where scanner and transfer evidence are unavailable. */
export function amlStatus(
  root: Pick<Screening, 'fresh' | 'status' | 'matches'>,
  peers: Pick<Screening, 'fresh' | 'status' | 'matches'>[],
  additionalCount: number,
  incomplete: boolean,
) {
  const confirmed = (s: Pick<Screening, 'matches'>) => s.matches.some((m) => m.scope !== 'network_unconfirmed');
  if (confirmed(root)) return { color: 'red', reason: 'direct_sanctions_match' } as const;
  if (peers.some(confirmed)) return { color: 'red', reason: 'high_risk_signals' } as const;
  if (root.matches.length || peers.some((p) => p.matches.length) || additionalCount)
    return { color: 'yellow', reason: 'review_signals' } as const;
  if (incomplete || !root.fresh || root.status !== 'no_match' || peers.some((p) => !p.fresh || p.status !== 'no_match'))
    return { color: 'yellow', reason: 'incomplete_checks' } as const;
  return { color: 'green', reason: 'no_signals_in_checked_sample' } as const;
}
