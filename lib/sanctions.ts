import { currentAMLSnapshot } from './aml-refresh.ts';
import { addressFamily, canonicalAddress, networkFamily } from './address-normalize.ts';
type RecordEntry = { currency: string; address: string; entity: string; uid: string; programs: (string | null)[] };
export type SanctionsSnapshot = {
  source: string;
  retrievedAt: string;
  publishedAt: string | null;
  sha256: string;
  records: RecordEntry[];
};
/**
 * Scope of a match:
 * - network_match: the record's currency tag names this network, or a token tag (USDT…) on an address of this network's format.
 * - same_key: an EVM record matched on another EVM network. The same private key controls the address on every EVM chain.
 * - network_unconfirmed: the string matches but the tag points to a different ledger.
 */
export type MatchScope = 'network_match' | 'same_key' | 'network_unconfirmed';
const nativeTags: Record<string, string[]> = {
  bitcoin: ['XBT', 'BTC'],
  litecoin: ['LTC'],
  ethereum: ['ETH'],
  tron: ['TRX'],
  solana: ['SOL'],
  ton: ['TON'],
  polygon: ['MATIC', 'POL'],
  bnb: ['BNB', 'BSC'],
  base: [],
  arbitrum: ['ARB'],
  optimism: [],
};
// Multi-ledger stablecoins: the address format decides the ledger. BSC/BNB records are EVM keys.
const evmTags = new Set(['ETH', 'ARB', 'MATIC', 'POL', 'OP', 'BASE']);
const tokenTags = new Set(['USDT', 'USDC', 'DAI', 'BUSD', 'TUSD', 'USDP', 'PYUSD', 'BSC', 'BNB']);
export const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export function matchScope(network: string, record: { currency: string; address: string }): MatchScope {
  const tag = String(record.currency || '').toUpperCase(),
    family = addressFamily(record.address),
    target = networkFamily(network);
  if (nativeTags[network]?.includes(tag)) return 'network_match';
  // Token tags (USDT, USDC…) are issued on several ledgers; the address format identifies which one.
  if (tokenTags.has(tag) && family !== 'unknown' && family === target)
    return target === 'evm' && network !== 'ethereum' ? 'same_key' : 'network_match';
  if (target === 'evm' && family === 'evm' && (evmTags.has(tag) || tokenTags.has(tag))) return 'same_key';
  return 'network_unconfirmed';
}

const indexes = new WeakMap<object, { byKey: Map<string, RecordEntry[]>; coverage: Map<string, number> }>();
function indexOf(data: SanctionsSnapshot) {
  let index = indexes.get(data);
  if (!index) {
    const byKey = new Map<string, RecordEntry[]>();
    for (const r of data.records) {
      const key = canonicalAddress(r.address);
      byKey.set(key, [...(byKey.get(key) || []), r]);
    }
    index = { byKey, coverage: new Map() };
    indexes.set(data, index);
  }
  return index;
}
export function sanctionsCoverage(network: string, data: SanctionsSnapshot) {
  const index = indexOf(data);
  if (!index.coverage.has(network))
    index.coverage.set(network, data.records.filter((r) => matchScope(network, r) !== 'network_unconfirmed').length);
  return index.coverage.get(network)!;
}

export function screenSanctions(
  network: string,
  address: string,
  data: SanctionsSnapshot = currentAMLSnapshot(),
  now = Date.now(),
) {
  const age = now - Date.parse(data.retrievedAt);
  const fresh = Number.isFinite(age) && age >= 0 && age <= STALE_AFTER_MS;
  const key = canonicalAddress(address);
  const matches = (indexOf(data).byKey.get(key) || []).map((r) => ({
    ...r,
    scope: matchScope(network, r),
    source: `https://sanctionssearch.ofac.treas.gov/Details.aspx?id=${encodeURIComponent(r.uid)}`,
  }));
  const covered = sanctionsCoverage(network, data);
  // A listed address stays a match on an old snapshot: OFAC removals are rare and are reported as stale, not cleared.
  return {
    status: matches.length ? 'match' : !fresh ? 'stale' : !covered ? 'network_unconfirmed' : 'no_match',
    fresh,
    ageHours: Number.isFinite(age) ? Math.max(0, Math.round(age / 3600000)) : null,
    matches,
    coveredRecords: covered,
    source: data.source,
    retrievedAt: data.retrievedAt,
    publishedAt: data.publishedAt,
    sha256: data.sha256,
    recordCount: data.records.length,
  };
}
