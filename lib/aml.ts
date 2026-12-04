import { screenSanctions } from './sanctions.ts';
import { getExchangeLabel } from './exchanges.ts';
import { displayWalletAddress } from './wallet-address.ts';
import { canonicalAddress, evmNetworks } from './address-normalize.ts';

/** co_inputs: every input address of a multi-input UTXO transaction (CoinJoin, consolidation). */
type Transfer = {
  id: string;
  hash: string;
  from: string;
  to: string;
  amount: string;
  asset: string;
  symbol: string;
  timestamp?: string;
  co_inputs?: string[];
};
export type AMLFlow = {
  hash: string;
  direction: 'in' | 'out';
  peers: string[];
  amount: number;
  asset: string;
  symbol: string;
  timestamp?: string;
  multiInput: boolean;
};
const key = (network: string, address: string) =>
  evmNetworks.includes(network)
    ? String(address).toLowerCase()
    : canonicalAddress(displayWalletAddress(network, address));

/** Evidence-only analysis of the supplied sample: direct counterparties and value flows per asset. */
export function analyzeAML(network: string, address: string, transfers: Transfer[] = []) {
  const root = key(network, address),
    seen = new Set<string>();
  const peers = new Map<
    string,
    {
      address: string;
      incoming: number;
      outgoing: number;
      hashes: string[];
      volume: Record<string, { symbol: string; in: number; out: number }>;
      exchange: ReturnType<typeof getExchangeLabel>;
    }
  >();
  const flows: AMLFlow[] = [];
  let count = 0,
    multiInput = 0;
  const touch = (peer: string, incoming: boolean, t: Transfer, amount: number) => {
    const k = key(network, peer);
    const row = peers.get(k) || {
      address: peer,
      incoming: 0,
      outgoing: 0,
      hashes: [],
      volume: {},
      exchange: getExchangeLabel(network, peer),
    };
    row[incoming ? 'incoming' : 'outgoing']++;
    if (!row.hashes.includes(t.hash)) row.hashes.push(t.hash);
    const v = row.volume[t.asset] || (row.volume[t.asset] = { symbol: t.symbol, in: 0, out: 0 });
    if (Number.isFinite(amount)) v[incoming ? 'in' : 'out'] += amount;
    peers.set(k, row);
  };
  for (const t of transfers) {
    if (!t || !t.id || !t.hash || typeof t.from !== 'string' || typeof t.to !== 'string' || seen.has(t.id)) continue;
    const inputs =
      Array.isArray(t.co_inputs) && t.co_inputs.length > 1
        ? [...new Set(t.co_inputs.filter((a) => typeof a === 'string'))]
        : null;
    const from = key(network, t.from),
      to = key(network, t.to);
    const rootSpends = inputs ? inputs.some((a) => key(network, a) === root) : from === root;
    if (!rootSpends && to !== root) continue;
    seen.add(t.id);
    count++;
    if (inputs) multiInput++;
    const amount = Number(t.amount);
    if (rootSpends && to === root) continue; // change output or self transfer
    const incoming = to === root;
    const counterparties = incoming ? (inputs || [t.from]).filter((a) => key(network, a) !== root) : [t.to];
    for (const peer of counterparties) touch(peer, incoming, t, amount);
    flows.push({
      hash: t.hash,
      direction: incoming ? 'in' : 'out',
      peers: counterparties,
      amount: Number.isFinite(amount) ? amount : 0,
      asset: t.asset,
      symbol: t.symbol,
      timestamp: t.timestamp,
      multiInput: !!inputs,
    });
  }
  return {
    network,
    address,
    generatedAt: new Date().toISOString(),
    sanctions: screenSanctions(network, address),
    riskScore: null,
    coverage: 'loaded_transfers_only',
    transferCount: count,
    multiInputTransfers: multiInput,
    flows,
    attribution: getExchangeLabel(network, address),
    counterparties: [...peers.values()].map((p) => ({ ...p, sanctions: screenSanctions(network, p.address) })),
  };
}
