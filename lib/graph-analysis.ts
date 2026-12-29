// Pure helpers behind the wallet graph's investigation tools:
// bridge labels, ownership-cluster hints, automatic tracing steps and the time slider.

export type GraphTransfer = {
  id: string;
  hash: string;
  from: string;
  to: string;
  amount: string;
  symbol: string;
  asset: string;
  timestamp?: string;
  kind: string;
  co_inputs?: string[];
};

const EVM = ['ethereum', 'base', 'arbitrum', 'polygon', 'optimism', 'bnb'];
const keyOf = (network: string, address: string) => (EVM.includes(network) ? address.toLowerCase() : address);

// ---------------------------------------------------------------------------
// Bridges
// Canonical bridge contracts published in each project's official documentation.
// A transfer to one of these usually means the funds continue on another network,
// which this explorer does not follow automatically.
export type BridgeLabel = { name: string; to: string; source: string };
const ARBITRUM_DOCS = 'https://docs.arbitrum.io/build-decentralized-apps/reference/contract-addresses';
const OPTIMISM_DOCS =
  'https://github.com/ethereum-optimism/superchain-registry/blob/main/superchain/configs/mainnet/op.toml';
const OP_PREDEPLOYS = 'https://specs.optimism.io/protocol/predeploys.html';
const BASE_DOCS = 'https://docs.base.org/base-chain/network-information/base-contracts';
const POLYGON_DOCS = 'https://static.polygon.technology/network/mainnet/v1/index.json';
const ACROSS_DOCS = 'https://github.com/across-protocol/contracts/blob/master/broadcast/deployed-addresses.md';
const BRIDGES: Record<string, Record<string, BridgeLabel>> = {
  ethereum: {
    '0x8315177ab297ba92a06054ce80a67ed4dbd7ed3a': {
      name: 'Arbitrum One Bridge',
      to: 'arbitrum',
      source: ARBITRUM_DOCS,
    },
    '0x4dbd4fc535ac27206064b68ffcf827b0a60bab3f': {
      name: 'Arbitrum Delayed Inbox',
      to: 'arbitrum',
      source: ARBITRUM_DOCS,
    },
    '0x72ce9c846789fdb6fc1f34ac4ad25dd9ef7031ef': {
      name: 'Arbitrum Gateway Router',
      to: 'arbitrum',
      source: ARBITRUM_DOCS,
    },
    '0xa3a7b6f88361f48403514059f1f16c8e78d60eec': {
      name: 'Arbitrum ERC-20 Gateway',
      to: 'arbitrum',
      source: ARBITRUM_DOCS,
    },
    '0x99c9fc46f92e8a1c0dec1b1747d010903e884be1': {
      name: 'OP Mainnet Standard Bridge',
      to: 'optimism',
      source: OPTIMISM_DOCS,
    },
    '0xbeb5fc579115071764c7423a4f12edde41f106ed': { name: 'OP Mainnet Portal', to: 'optimism', source: OPTIMISM_DOCS },
    '0x3154cf16ccdb4c6d922629664174b904d80f2c35': { name: 'Base Standard Bridge', to: 'base', source: BASE_DOCS },
    '0x49048044d57e1c92a77f79988d21fa8faf74e97e': { name: 'Base Portal', to: 'base', source: BASE_DOCS },
    '0xa0c68c638235ee32657e8f720a23cec1bfc77c77': {
      name: 'Polygon PoS RootChainManager',
      to: 'polygon',
      source: POLYGON_DOCS,
    },
    '0x8484ef722627bf18ca5ae6bcf031c23e6e922b30': {
      name: 'Polygon PoS Ether Predicate',
      to: 'polygon',
      source: POLYGON_DOCS,
    },
    '0x40ec5b33f54e0e8a33a975908c5ba1c14e5bbbdf': {
      name: 'Polygon PoS ERC-20 Predicate',
      to: 'polygon',
      source: POLYGON_DOCS,
    },
    '0x401f6c983ea34274ec46f84d70b31c151321188b': {
      name: 'Polygon Plasma Deposit Manager',
      to: 'polygon',
      source: POLYGON_DOCS,
    },
    '0x5c7bcd6e7de5423a257d81b442095a1a6ced35c5': { name: 'Across SpokePool', to: 'multichain', source: ACROSS_DOCS },
  },
  arbitrum: {
    '0x0000000000000000000000000000000000000064': {
      name: 'ArbSys (withdrawal to Ethereum)',
      to: 'ethereum',
      source: ARBITRUM_DOCS,
    },
    '0x5288c571fd7ad117bea99bf60fe0846c4e84f933': {
      name: 'Arbitrum L2 Gateway Router',
      to: 'ethereum',
      source: ARBITRUM_DOCS,
    },
  },
  optimism: {
    '0x4200000000000000000000000000000000000010': {
      name: 'OP L2 Standard Bridge',
      to: 'ethereum',
      source: OP_PREDEPLOYS,
    },
    '0x4200000000000000000000000000000000000016': {
      name: 'OP L2→L1 Message Passer',
      to: 'ethereum',
      source: OP_PREDEPLOYS,
    },
    '0x4200000000000000000000000000000000000007': {
      name: 'OP L2 Cross-Domain Messenger',
      to: 'ethereum',
      source: OP_PREDEPLOYS,
    },
  },
  base: {
    '0x4200000000000000000000000000000000000010': {
      name: 'Base L2 Standard Bridge',
      to: 'ethereum',
      source: BASE_DOCS,
    },
    '0x4200000000000000000000000000000000000016': {
      name: 'Base L2→L1 Message Passer',
      to: 'ethereum',
      source: BASE_DOCS,
    },
    '0x4200000000000000000000000000000000000007': {
      name: 'Base L2 Cross-Domain Messenger',
      to: 'ethereum',
      source: BASE_DOCS,
    },
  },
  polygon: {},
  bnb: {},
};
export function getBridgeLabel(network: string, address: string): BridgeLabel | undefined {
  if (!address) return undefined;
  return BRIDGES[network]?.[keyOf(network, address)];
}

// ---------------------------------------------------------------------------
// Ownership hints
// These are heuristics, never proof of common ownership:
// - common-input: addresses spending together in one Bitcoin or Litecoin transaction usually share a wallet,
//   unless the transaction is a CoinJoin;
// - common-funder: account wallets whose first loaded incoming native transfer came from the same
//   non-exchange, non-bridge address were often created by one operator. Only wallets whose own
//   history is loaded (`loaded`) qualify: for the others the sample shows only who paid them last.
export type ClusterHint = { kind: 'common-input' | 'common-funder'; members: string[]; via?: string };

export function ownershipHints(
  network: string,
  transfers: GraphTransfer[],
  options: {
    present?: (address: string) => boolean;
    loaded?: (address: string) => boolean;
    ignoreFunder?: (address: string) => boolean;
  } = {},
): ClusterHint[] {
  const present = options.present || (() => true),
    loaded = options.loaded || present;
  const hints: ClusterHint[] = [];
  // Union-find over co-spent inputs.
  const parent = new Map<string, string>();
  const find = (a: string): string => {
    let root = a;
    while (parent.get(root) !== root) root = parent.get(root)!;
    let x = a;
    while (parent.get(x) !== root) {
      const next = parent.get(x)!;
      parent.set(x, root);
      x = next;
    }
    return root;
  };
  const add = (a: string) => {
    if (!parent.has(a)) parent.set(a, a);
  };
  for (const t of transfers) {
    // Very wide input sets are typical of CoinJoin and say nothing about ownership.
    if (!Array.isArray(t.co_inputs) || t.co_inputs.length < 2 || t.co_inputs.length > 20) continue;
    const inputs = [...new Set(t.co_inputs.map((a) => keyOf(network, a)))];
    inputs.forEach(add);
    for (const other of inputs.slice(1)) parent.set(find(other), find(inputs[0]));
  }
  const groups = new Map<string, string[]>();
  for (const a of parent.keys()) {
    const r = find(a);
    groups.set(r, [...(groups.get(r) || []), a]);
  }
  for (const members of groups.values())
    if (members.length > 1 && members.some(present)) hints.push({ kind: 'common-input', members: members.sort() });
  // First funder for account-based networks.
  if (!['bitcoin', 'litecoin'].includes(network)) {
    const first = new Map<string, { from: string; time: number }>();
    for (const t of transfers) {
      if (t.asset !== 'native' || !t.timestamp) continue;
      const time = Date.parse(t.timestamp);
      if (!Number.isFinite(time)) continue;
      const to = keyOf(network, t.to),
        from = keyOf(network, t.from);
      if (to === from) continue;
      const old = first.get(to);
      if (!old || time < old.time) first.set(to, { from, time });
    }
    const funded = new Map<string, string[]>();
    for (const [to, { from }] of first) {
      if (!present(to) || !loaded(to) || options.ignoreFunder?.(from) || getBridgeLabel(network, from)) continue;
      funded.set(from, [...(funded.get(from) || []), to]);
    }
    for (const [via, members] of funded)
      if (members.length > 1) hints.push({ kind: 'common-funder', via, members: members.sort() });
  }
  return hints;
}

// ---------------------------------------------------------------------------
// Automatic tracing
// Picks the next wallets to expand: recipients of `from` in one asset, largest first.
export type TraceTarget = { address: string; total: number; transfers: number };
export function traceTargets(
  network: string,
  transfers: GraphTransfer[],
  from: string,
  options: { asset: string; minAmount: number; limit: number; skip?: (address: string) => boolean },
): TraceTarget[] {
  const source = keyOf(network, from),
    totals = new Map<string, TraceTarget>();
  for (const t of transfers) {
    if (keyOf(network, t.from) !== source || t.asset !== options.asset) continue;
    const to = keyOf(network, t.to);
    if (to === source) continue;
    const entry = totals.get(to) || { address: t.to, total: 0, transfers: 0 };
    entry.total += Number(t.amount) || 0;
    entry.transfers++;
    totals.set(to, entry);
  }
  return [...totals.values()]
    .filter((t) => t.total >= options.minAmount && !options.skip?.(t.address))
    .sort((a, b) => b.total - a.total)
    .slice(0, Math.max(0, options.limit));
}
// Assets sent by `from`, most frequent first, for the trace asset picker.
export function outgoingAssets(network: string, transfers: GraphTransfer[], from: string) {
  const source = keyOf(network, from),
    assets = new Map<string, { asset: string; symbol: string; count: number }>();
  for (const t of transfers) {
    if (keyOf(network, t.from) !== source) continue;
    const entry = assets.get(t.asset) || { asset: t.asset, symbol: t.symbol, count: 0 };
    entry.count++;
    assets.set(t.asset, entry);
  }
  return [...assets.values()].sort((a, b) => b.count - a.count);
}

// ---------------------------------------------------------------------------
// Timeline
export function timeBounds(transfers: GraphTransfer[]): { min: number; max: number } | null {
  let min = Infinity,
    max = -Infinity;
  for (const t of transfers) {
    const time = Date.parse(t.timestamp || '');
    if (!Number.isFinite(time)) continue;
    if (time < min) min = time;
    if (time > max) max = time;
  }
  return Number.isFinite(min) ? { min, max } : null;
}
// Transfers without a timestamp stay visible: hiding them would suggest they happened later.
export function visibleAt(t: GraphTransfer, range: { from: number; to: number } | null) {
  if (!range) return true;
  const time = Date.parse(t.timestamp || '');
  return !Number.isFinite(time) || (time >= range.from && time <= range.to);
}
