// Server-side adapters. Provider URLs are fixed; keys never enter the report.
import { securityFlags, chains, explorers, stablecoinBlacklists } from './aml-scanner-types.ts';
import { addressFamily, networkFamily } from './address-normalize.ts';
import { hostHeaders, reserveHost, suspendHost, suspensionMs } from './host-schedule.ts';
import type { ScannerFeed, ScannerSource, ScannerFinding } from './aml-scanner-types.ts';

const clean = (value: unknown) =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 180) : '';
const object = (value: any) => value && typeof value === 'object' && !Array.isArray(value);

async function readJSON(url: string, headers: Record<string, string> = {}, body?: unknown) {
  const host = new URL(url).hostname,
    wait = reserveHost(host);
  if (wait) await new Promise((done) => setTimeout(done, wait));
  const response = await fetch(url, {
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    headers: {
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...hostHeaders(host),
      ...headers,
    },
    redirect: 'error',
    signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) {
    if (response.status === 429)
      suspendHost(host, suspensionMs((await response.text().catch(() => '')).slice(0, 2000)));
    else await response.body?.cancel();
    throw Error('Source unavailable');
  }
  const reader = response.body?.getReader();
  if (!reader) throw Error('Empty response');
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 131072) throw Error('Response too large');
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function parseGoPlus(data: any) {
  if (data?.code !== 1 || !object(data.result)) throw Error('Invalid GoPlus response');
  const result = data.result,
    findings: ScannerFinding[] = [];
  let checks = 0;
  for (const code of securityFlags) {
    const value = result[code];
    if (value === '0' || value === 0 || value === '1' || value === 1) checks++;
    if (value === '1' || value === 1)
      findings.push({ code, label: code.replaceAll('_', ' '), kind: 'risk', attribution: clean(result.data_source) });
  }
  const count = result.number_of_malicious_contracts_created;
  if (
    ((typeof count === 'string' && /^\d+$/.test(count)) || typeof count === 'number') &&
    Number.isSafeInteger(Number(count)) &&
    Number(count) >= 0
  ) {
    checks++;
    if (Number(count) > 0)
      findings.push({
        code: 'malicious_contracts_created',
        label: 'Malicious contracts created: ' + count,
        kind: 'risk',
        attribution: clean(result.data_source),
      });
  }
  if (!checks) throw Error('No recognized GoPlus checks');
  return {
    findings,
    checks,
    totalChecks: securityFlags.length + 1,
    status: checks === securityFlags.length + 1 ? 'ok' : 'partial',
  } as const;
}

export function parseBlockscout(data: any, address: string) {
  if (!object(data) || typeof data.hash !== 'string' || data.hash.toLowerCase() !== address.toLowerCase())
    throw Error('Address mismatch');
  const findings: ScannerFinding[] = [];
  if (data.is_scam === true) findings.push({ code: 'scam', label: 'Explorer scam flag', kind: 'risk' });
  // Public names are attribution only. Verification and "ok" reputation never prove safety.
  for (const label of [
    data.name,
    ...(Array.isArray(data.public_tags) ? data.public_tags.slice(0, 15).map((t: any) => t?.label) : []),
  ]) {
    if (clean(label) && !findings.some((f) => f.label === clean(label)))
      findings.push({ code: 'public_label', label: clean(label), kind: 'label' });
  }
  const valid = typeof data.is_scam === 'boolean';
  return { findings, checks: valid ? 1 : 0, totalChecks: 1, status: valid ? 'ok' : 'partial' } as const;
}

export function parseTronscan(data: any) {
  if (!object(data) || !['redTag', 'blueTag', 'greyTag', 'publicTag'].every((key) => typeof data[key] === 'string'))
    throw Error('Invalid TRONSCAN tags');
  const findings: ScannerFinding[] = [];
  for (const key of ['redTag', 'blueTag', 'greyTag', 'publicTag']) {
    if (clean(data[key]))
      findings.push({
        code: key === 'redTag' ? 'risk_tag' : 'public_label',
        label: clean(data[key]),
        kind: key === 'redTag' ? 'risk' : 'label',
      });
  }
  return { findings, checks: 1, totalChecks: 1, status: 'ok' } as const;
}

export function parseChainalysis(data: any) {
  if (!object(data) || !Array.isArray(data.identifications)) throw Error('Invalid Chainalysis response');
  const findings: ScannerFinding[] = data.identifications
    .slice(0, 20)
    .filter(object)
    .map((item: any) => ({
      code:
        item.category === 'sanctions'
          ? 'sanctioned'
          : 'chainalysis_' +
            clean(item.category)
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .slice(0, 40),
      label: clean(item.name) || clean(item.category) || 'Chainalysis identification',
      kind: 'risk' as const,
      attribution: clean(item.url || item.description),
    }));
  return { findings, checks: 1, totalChecks: 1, status: 'ok' } as const;
}

const base58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** 20-byte account hex of a TRON base58 address (without the 0x41 prefix). */
export function tronAccountHex(address: string) {
  let value = 0n;
  for (const char of address) {
    const digit = base58.indexOf(char);
    if (digit < 0) throw Error('Invalid TRON address');
    value = value * 58n + BigInt(digit);
  }
  const hex = value.toString(16).padStart(50, '0');
  if (hex.length !== 50 || !hex.startsWith('41')) throw Error('Invalid TRON address');
  return hex.slice(2, 42);
}
const truthyWord = (hex: unknown) => {
  if (typeof hex !== 'string' || !/^(0x)?[\da-f]{64}$/i.test(hex)) throw Error('Invalid contract result');
  return BigInt('0x' + hex.replace(/^0x/i, '')) !== 0n;
};
/** Parses one issuer blacklist answer: an EVM eth_call result or a TronGrid constant call. */
export function parseBlacklistCall(data: any, tron: boolean) {
  if (tron) {
    if (!data?.result?.result || !Array.isArray(data.constant_result)) throw Error('Invalid TRON call');
    return truthyWord(data.constant_result[0]);
  }
  if (data?.error || typeof data?.result !== 'string') throw Error('Invalid RPC call');
  return truthyWord(data.result);
}

export function createScannerCollector(
  read: typeof readJSON = readJSON,
  env: Record<string, string | undefined> = process.env,
  { retries = 1, retryDelayMs = 900 }: { retries?: number; retryDelayMs?: number } = {},
) {
  const cache = new Map<string, { expires: number; value: Promise<ScannerFeed> }>();
  let active = 0;
  return async function collect(network: string, address: string): Promise<ScannerFeed> {
    if (!['bitcoin', 'litecoin', 'solana', 'ton', ...Object.keys(chains)].includes(network))
      throw Error('Invalid network');
    if (!chains[network] && addressFamily(address) !== networkFamily(network)) throw Error('Invalid address');
    if (
      chains[network] &&
      (network === 'tron' ? !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address) : !/^0x[\da-f]{40}$/i.test(address))
    )
      throw Error('Invalid address');
    const key = network + ':' + (explorers[network] ? address.toLowerCase() : address),
      cached = cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value;
    const source = (id: string, name: string, url: string): ScannerSource => ({
      id,
      name,
      url,
      status: 'unavailable',
      checkedAt: null,
      checks: 0,
      totalChecks: 0,
      findings: [],
    });
    const run = async () => {
      const sources: ScannerSource[] = [];
      const tasks: Promise<void>[] = [];
      const query = (
        s: ScannerSource,
        url: string,
        parse: (data: any) => Partial<ScannerSource>,
        headers: Record<string, string> = {},
      ) => {
        sources.push(s);
        tasks.push(
          (async () => {
            if (active >= 8) return;
            active++;
            try {
              Object.assign(s, parse(await read(url, headers)), { checkedAt: new Date().toISOString() });
            } catch {
              s.status = 'unavailable';
            } finally {
              active--;
            }
          })(),
        );
      };
      if (chains[network]) {
        const url =
          'https://api.gopluslabs.io/api/v1/address_security/' +
          encodeURIComponent(address) +
          '?chain_id=' +
          chains[network];
        query(source('goplus', 'GoPlus Security', url), url, parseGoPlus);
      } else {
        sources.push({
          ...source('goplus', 'GoPlus Security', 'https://docs.gopluslabs.io/reference/addresscontractusingget_1'),
          status: 'unsupported',
        });
      }
      if (explorers[network]) {
        const origin = 'https://' + explorers[network];
        const url = env.BLOCKSCOUT_API_KEY
          ? 'https://api.blockscout.com/' +
            chains[network] +
            '/api/v2/addresses/' +
            address +
            '?apikey=' +
            encodeURIComponent(env.BLOCKSCOUT_API_KEY)
          : origin + '/api/v2/addresses/' + address;
        query(source('blockscout', 'Blockscout', origin + '/address/' + address), url, (data) =>
          parseBlockscout(data, address),
        );
      }
      if (network === 'tron') {
        const s = source('tronscan', 'TRONSCAN', 'https://tronscan.org/#/address/' + address);
        if (env.TRONSCAN_API_KEY)
          query(s, 'https://apilist.tronscanapi.com/api/account/tag?address=' + address, parseTronscan, {
            'TRON-PRO-API-KEY': env.TRONSCAN_API_KEY,
          });
        else sources.push({ ...s, status: 'not_configured' });
      }
      if (stablecoinBlacklists[network]) {
        const config = stablecoinBlacklists[network],
          tron = network === 'tron',
          first = config.tokens[0];
        const s = source(
          'stablecoin',
          'Stablecoin issuer blacklists',
          tron
            ? 'https://tronscan.org/#/contract/' + first.contract
            : 'https://' + explorers[network] + '/token/' + first.contract,
        );
        s.totalChecks = config.tokens.length;
        sources.push(s);
        tasks.push(
          (async () => {
            if (active >= 8) return;
            active++;
            try {
              const account = tron ? tronAccountHex(address) : address.slice(2).toLowerCase();
              const results = await Promise.allSettled(
                config.tokens.map(async (token) => {
                  // Free public nodes rate-limit bursts (TronGrid answers 429 right after a history load):
                  // try once more after a pause before calling the check unavailable.
                  const call = () =>
                    tron
                      ? read(
                          config.rpc + '/wallet/triggerconstantcontract',
                          {},
                          {
                            owner_address: address,
                            contract_address: token.contract,
                            function_selector: token.selector,
                            parameter: account.padStart(64, '0'),
                            visible: true,
                          },
                        )
                      : read(
                          config.rpc,
                          {},
                          {
                            jsonrpc: '2.0',
                            id: 1,
                            method: 'eth_call',
                            params: [
                              { to: token.contract, data: '0x' + token.selector + account.padStart(64, '0') },
                              'latest',
                            ],
                          },
                        );
                  for (let attempt = 0; ; attempt++) {
                    try {
                      return { token, frozen: parseBlacklistCall(await call(), tron) };
                    } catch (error) {
                      if (attempt >= retries) throw error;
                      await new Promise((done) => setTimeout(done, retryDelayMs));
                    }
                  }
                }),
              );
              const done = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
              s.checks = done.length;
              s.findings = done
                .filter((r) => r.frozen)
                .map((r) => ({
                  code: r.token.symbol.toLowerCase() + '_frozen',
                  label: `${r.token.symbol} frozen by ${r.token.issuer}`,
                  kind: 'risk' as const,
                  attribution: `${r.token.issuer} blacklist in the ${r.token.symbol} contract ${r.token.contract}`,
                }));
              s.status = done.length === config.tokens.length ? 'ok' : done.length ? 'partial' : 'unavailable';
              s.checkedAt = new Date().toISOString();
            } catch {
              s.status = 'unavailable';
            } finally {
              active--;
            }
          })(),
        );
      }
      {
        const s = source('chainalysis', 'Chainalysis Sanctions API', 'https://public.chainalysis.com/');
        if (env.CHAINALYSIS_API_KEY)
          query(s, 'https://public.chainalysis.com/api/v1/address/' + encodeURIComponent(address), parseChainalysis, {
            'X-API-Key': env.CHAINALYSIS_API_KEY,
          });
        else sources.push({ ...s, status: 'not_configured' });
      }
      await Promise.all(tasks);
      return { network, address, checkedAt: new Date().toISOString(), sources };
    };
    const value = run();
    if (cache.size >= 300) cache.delete(cache.keys().next().value!);
    const entry = { expires: Date.now() + 300000, value };
    cache.set(key, entry);
    value.then(
      (feed) => {
        if (feed.sources.some((s) => s.status === 'unavailable' || s.status === 'partial'))
          entry.expires = Date.now() + 30000;
      },
      () => cache.delete(key),
    );
    return value;
  };
}
export const collectScannerEvidence = createScannerCollector();
