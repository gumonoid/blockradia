// Rule-based AML risk assessment. Every level is traceable to named evidence; no probability is invented.
import type { ScannerFeed, ScannerFinding } from './aml-scanner-types.ts';
import type { AMLFlow } from './aml.ts';
import { canonicalAddress } from './address-normalize.ts';
import { mixerLabel, mixerSource } from './mixers.ts';

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type RiskSignal = {
  code: string;
  severity: Severity;
  subject: 'address' | 'counterparty' | 'second_hop' | 'exposure';
  address: string;
  source: string;
  detail: string;
  url?: string;
  via?: string;
};
export type CoverageGap = { code: string; essential: boolean; detail: string };
export type SecondHopResult = {
  address: string;
  status: 'ok' | 'failed';
  transferCount: number;
  partial: boolean;
  counterparties: number;
  flagged: { address: string; kind: 'sanctions' | 'list' | 'mixer'; detail: string; url?: string }[];
};
export type DeepCheck = {
  startedAt: string;
  finishedAt?: string;
  peers: string[];
  peerScans: Record<string, ScannerFeed | null>;
  secondHop: SecondHopResult[];
  running: boolean;
};
export const severityRank: Record<Severity, number> = { low: 1, medium: 2, high: 3, critical: 4 };

const scannerSeverity: Record<string, Severity> = {
  sanctioned: 'critical',
  stealing_attack: 'high',
  phishing_activities: 'high',
  money_laundering: 'high',
  cybercrime: 'high',
  financial_crime: 'high',
  darkweb_transactions: 'high',
  blackmail_activities: 'high',
  mixer: 'high',
  usdt_frozen: 'high',
  usdc_frozen: 'high',
  scam: 'high',
  risk_tag: 'high',
  malicious_contracts_created: 'high',
  blacklist_doubt: 'medium',
  honeypot_related_address: 'medium',
  fake_kyc: 'medium',
  malicious_mining_activities: 'medium',
  fake_token: 'medium',
  fake_standard_interface: 'medium',
  gas_abuse: 'low',
  reinit: 'low',
};
export function findingSeverity(f: ScannerFinding): Severity | null {
  if (f.kind !== 'risk') return null;
  if (scannerSeverity[f.code]) return scannerSeverity[f.code];
  return f.code.startsWith('chainalysis_') ? 'high' : 'medium';
}
const lower = (s: Severity, cap: Severity): Severity => (severityRank[s] > severityRank[cap] ? cap : s);

type Screening = {
  matches: { scope: string; entity: string; currency: string; programs: (string | null)[]; source: string }[];
  fresh: boolean;
  ageHours: number | null;
};
type Peer = { address: string; sanctions: Screening };
type ListItem = { name: string; kind: string; scope: string; comment?: string; date?: string | null; source: string };

export function assessRisk(input: {
  network: string;
  address: string;
  rootSanctions: Screening;
  peers: Peer[];
  flows: AMLFlow[];
  rootScanners?: ScannerFeed;
  rootLists: ListItem[];
  peerLists: Record<string, ListItem[]>;
  deep?: DeepCheck | null;
}) {
  const { address, rootSanctions, peers, flows, rootScanners, rootLists, peerLists, deep } = input;
  const signals: RiskSignal[] = [];
  const flagged = new Map<string, { severity: Severity; sanctions: boolean }>();
  const flag = (a: string, severity: Severity, sanctions = false) => {
    const k = canonicalAddress(a),
      old = flagged.get(k);
    flagged.set(k, {
      severity: old && severityRank[old.severity] > severityRank[severity] ? old.severity : severity,
      sanctions: sanctions || !!old?.sanctions,
    });
  };
  const rootMixer = mixerLabel(input.network, address);
  if (rootMixer)
    signals.push({
      code: 'mixer_contract',
      severity: 'high',
      subject: 'address',
      address,
      source: mixerSource.name,
      url: mixerSource.url,
      detail: rootMixer + ' · known mixer contract',
    });
  const age = rootSanctions.fresh ? '' : ` (snapshot ${rootSanctions.ageHours ?? '?'} h old)`;

  for (const m of rootSanctions.matches) {
    const confirmed = m.scope !== 'network_unconfirmed';
    signals.push({
      code: confirmed ? 'sanctions_direct' : 'sanctions_other_ledger',
      severity: confirmed ? 'critical' : 'high',
      subject: 'address',
      address,
      source: 'OFAC SDN',
      url: m.source,
      detail: `${m.entity} · ${m.currency} · ${m.programs.filter(Boolean).join(', ') || 'program n/a'} · ${m.scope}${age}`,
    });
  }
  for (const s of rootScanners?.sources || [])
    for (const f of s.findings) {
      const severity = findingSeverity(f);
      if (!severity) continue;
      signals.push({
        code: 'scanner_' + f.code,
        severity,
        subject: 'address',
        address,
        source: s.name,
        url: s.url,
        detail: f.label + (f.attribution ? ' · ' + f.attribution : ''),
      });
    }
  for (const item of rootLists) {
    const sanctions = item.kind === 'third_party_sanctions';
    signals.push({
      code: sanctions ? 'list_sanctions_unverified' : 'list_historical_report',
      severity: sanctions ? 'high' : 'medium',
      subject: 'address',
      address,
      source: item.name,
      url: item.source,
      detail: [item.comment, item.date].filter(Boolean).join(' · ') || item.name,
    });
  }

  for (const p of peers) {
    for (const m of p.sanctions.matches) {
      const confirmed = m.scope !== 'network_unconfirmed';
      flag(p.address, confirmed ? 'high' : 'medium', confirmed);
      signals.push({
        code: 'sanctions_counterparty',
        severity: confirmed ? 'high' : 'medium',
        subject: 'counterparty',
        address: p.address,
        source: 'OFAC SDN',
        url: m.source,
        detail: `${m.entity} · ${m.currency} · ${m.scope}`,
      });
    }
    const mixer = mixerLabel(input.network, p.address);
    if (mixer) {
      flag(p.address, 'high', false);
      signals.push({
        code: 'mixer_counterparty',
        severity: 'high',
        subject: 'counterparty',
        address: p.address,
        source: mixerSource.name,
        url: mixerSource.url,
        detail: mixer + ' · direct interaction with a mixer',
      });
    }
    for (const item of peerLists[p.address] || []) {
      const sanctions = item.kind === 'third_party_sanctions';
      flag(p.address, 'medium', false);
      signals.push({
        code: sanctions ? 'counterparty_list_sanctions' : 'counterparty_report',
        severity: 'medium',
        subject: 'counterparty',
        address: p.address,
        source: item.name,
        url: item.source,
        detail: [item.comment, item.date].filter(Boolean).join(' · ') || item.name,
      });
    }
    const scan = deep?.peerScans[p.address];
    for (const s of scan?.sources || [])
      for (const f of s.findings) {
        const raw = findingSeverity(f);
        if (!raw) continue;
        const severity = lower(raw, 'high'),
          sanctions = f.code === 'sanctioned';
        flag(p.address, severity, sanctions);
        signals.push({
          code: 'counterparty_scanner_' + f.code,
          severity,
          subject: 'counterparty',
          address: p.address,
          source: s.name,
          url: s.url,
          detail: f.label,
        });
      }
  }
  for (const hop of deep?.secondHop || [])
    for (const f of hop.flagged) {
      signals.push({
        code:
          f.kind === 'sanctions'
            ? 'sanctions_second_hop'
            : f.kind === 'mixer'
              ? 'mixer_second_hop'
              : 'second_hop_report',
        severity: f.kind === 'sanctions' || f.kind === 'mixer' ? 'medium' : 'low',
        subject: 'second_hop',
        address: f.address,
        via: hop.address,
        source: f.kind === 'sanctions' ? 'OFAC SDN' : f.kind === 'mixer' ? mixerSource.name : 'Address list',
        url: f.url,
        detail: f.detail,
      });
    }

  // Value exposure per asset. Amounts of different assets are never added together.
  const exposure = new Map<
    string,
    {
      asset: string;
      symbol: string;
      incoming: number;
      outgoing: number;
      flaggedIn: number;
      flaggedOut: number;
      sanctionedIn: number;
      sanctionedOut: number;
      transfersIn: number;
      transfersOut: number;
    }
  >();
  for (const f of flows) {
    const row = exposure.get(f.asset) || {
      asset: f.asset,
      symbol: f.symbol,
      incoming: 0,
      outgoing: 0,
      flaggedIn: 0,
      flaggedOut: 0,
      sanctionedIn: 0,
      sanctionedOut: 0,
      transfersIn: 0,
      transfersOut: 0,
    };
    const hits = f.peers.map((p) => flagged.get(canonicalAddress(p))).filter(Boolean) as {
      severity: Severity;
      sanctions: boolean;
    }[];
    const risky = hits.some((h) => severityRank[h.severity] >= severityRank.high),
      sanctioned = hits.some((h) => h.sanctions);
    if (f.direction === 'in') {
      row.incoming += f.amount;
      row.transfersIn++;
      if (risky) row.flaggedIn += f.amount;
      if (sanctioned) row.sanctionedIn += f.amount;
    } else {
      row.outgoing += f.amount;
      row.transfersOut++;
      if (risky) row.flaggedOut += f.amount;
      if (sanctioned) row.sanctionedOut += f.amount;
    }
    exposure.set(f.asset, row);
  }
  const share = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 1000) / 10 : 0);
  const exposureRows = [...exposure.values()].map((r) => ({
    ...r,
    flaggedInShare: share(r.flaggedIn, r.incoming),
    flaggedOutShare: share(r.flaggedOut, r.outgoing),
    sanctionedInShare: share(r.sanctionedIn, r.incoming),
    sanctionedOutShare: share(r.sanctionedOut, r.outgoing),
  }));
  for (const r of exposureRows) {
    if (r.sanctionedInShare >= 50)
      signals.push({
        code: 'majority_sanctioned_funds',
        severity: 'critical',
        subject: 'exposure',
        address,
        source: 'Loaded transfers',
        detail: `${r.sanctionedInShare}% of received ${r.symbol} in the sample came directly from sanctioned addresses`,
      });
    else if (r.flaggedInShare >= 25)
      signals.push({
        code: 'high_risk_funding',
        severity: 'high',
        subject: 'exposure',
        address,
        source: 'Loaded transfers',
        detail: `${r.flaggedInShare}% of received ${r.symbol} in the sample came from high-risk counterparties`,
      });
    if (r.sanctionedOutShare >= 50)
      signals.push({
        code: 'majority_to_sanctioned',
        severity: 'critical',
        subject: 'exposure',
        address,
        source: 'Loaded transfers',
        detail: `${r.sanctionedOutShare}% of sent ${r.symbol} in the sample went directly to sanctioned addresses`,
      });
  }
  signals.sort((a, b) => severityRank[b.severity] - severityRank[a.severity]);
  const level: Severity = signals.length ? signals[0].severity : 'low';
  return { level, signals, exposure: exposureRows };
}
