// Counterparty scanning and second-hop exposure. Runs against the same explorer API the UI and bot use.
import type { analyzeAML } from './aml.ts';
import { analyzeAML as analyze } from './aml.ts';
import { additionalSignals } from './aml-status.ts';
import { mixerLabel, mixerSource } from './mixers.ts';
import { validScannerFeed } from './aml-review.ts';
import type { DeepCheck, SecondHopResult } from './aml-risk.ts';
import { canonicalAddress } from './address-normalize.ts';

type Report = ReturnType<typeof analyzeAML>;
type FetchJSON = (path: string, signal?: AbortSignal) => Promise<any>;

/** Most active counterparties first: transfer count, then the largest single-asset volume. */
export function priorityCounterparties(report: Report, limit = 6) {
  const volume = (p: Report['counterparties'][number]) =>
    Math.max(0, ...Object.values(p.volume || {}).map((v) => v.in + v.out));
  return [...report.counterparties]
    .sort((a, b) => b.incoming + b.outgoing - (a.incoming + a.outgoing) || volume(b) - volume(a))
    .slice(0, limit)
    .map((p) => p.address);
}

async function pool<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(size, queue.length) }, async () => {
      while (queue.length) await run(queue.shift()!);
    }),
  );
}

export async function runDeepCheck({
  network,
  address,
  report,
  fetchJSON,
  limit = 6,
  signal,
  onProgress,
}: {
  network: string;
  address: string;
  report: Report;
  fetchJSON: FetchJSON;
  limit?: number;
  signal?: AbortSignal;
  onProgress?: (state: DeepCheck) => void;
}): Promise<DeepCheck> {
  const peers = priorityCounterparties(report, limit);
  const state: DeepCheck = { startedAt: new Date().toISOString(), peers, peerScans: {}, secondHop: [], running: true };
  const emit = () => onProgress?.({ ...state, peerScans: { ...state.peerScans }, secondHop: [...state.secondHop] });
  const root = canonicalAddress(address);
  const query = (action: string, q: string) =>
    '/api/explorer?' + new URLSearchParams({ network, action, q }).toString();
  await Promise.all([
    pool(peers, 3, async (peer) => {
      if (signal?.aborted) return;
      try {
        const feed = await fetchJSON(query('aml-address', peer), signal);
        state.peerScans[peer] = validScannerFeed(feed, network, peer) ? feed : null;
      } catch {
        state.peerScans[peer] = null;
      }
      emit();
    }),
    pool(
      peers.filter((p) => !report.counterparties.find((c) => c.address === p)?.exchange),
      2,
      async (peer) => {
        if (signal?.aborted) return;
        const result: SecondHopResult = {
          address: peer,
          status: 'failed',
          transferCount: 0,
          partial: false,
          counterparties: 0,
          flagged: [],
        };
        try {
          const bundle = await fetchJSON(query('address', peer), signal);
          const hop = analyze(network, peer, bundle?.transfers || []);
          result.status = 'ok';
          result.transferCount = hop.transferCount;
          result.partial = !!(bundle?.partial_history || bundle?.history_error || bundle?.warnings?.length);
          const next = hop.counterparties.filter((c) => canonicalAddress(c.address) !== root);
          result.counterparties = next.length;
          for (const c of next) {
            const confirmed = c.sanctions.matches.filter((m) => m.scope !== 'network_unconfirmed');
            if (confirmed.length)
              result.flagged.push({
                address: c.address,
                kind: 'sanctions',
                detail: confirmed.map((m) => m.entity + ' · ' + m.currency).join('; '),
                url: confirmed[0].source,
              });
            else if (mixerLabel(network, c.address))
              result.flagged.push({
                address: c.address,
                kind: 'mixer',
                detail: mixerLabel(network, c.address) + ' · known mixer contract',
                url: mixerSource.url,
              });
            else {
              const lists = additionalSignals(network, c.address);
              if (lists.length)
                result.flagged.push({
                  address: c.address,
                  kind: 'list',
                  detail: lists
                    .map((l) => l.name + (l.comment ? ': ' + l.comment : ''))
                    .join('; ')
                    .slice(0, 240),
                  url: lists[0].source,
                });
            }
          }
        } catch {}
        state.secondHop.push(result);
        emit();
      },
    ),
  ]);
  state.running = false;
  state.finishedAt = new Date().toISOString();
  emit();
  return state;
}
