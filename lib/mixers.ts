// Known mixer contracts. A match is a risk indicator for review, not a sanctions finding.
import mixers from './mixers.json' with { type: 'json' };

export const mixerSource = { name: mixers.name, url: mixers.source };

const byKey = new Map(mixers.records.map((r) => [r.network + ':' + r.address, r.label]));

/** Label of a known mixer contract on this network, or null. EVM addresses are compared in lower case. */
export function mixerLabel(network: string, address: string): string | null {
  return byKey.get(network + ':' + address.trim().toLowerCase()) ?? null;
}
