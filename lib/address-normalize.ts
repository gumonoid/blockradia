// Canonical forms for exact-match screening. Matching never becomes fuzzy:
// only encodings that denote the same key/script are folded together.

export const evmNetworks = ['ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'bnb'];
export type AddressFamily = 'evm' | 'tron' | 'bitcoin' | 'litecoin' | 'solana' | 'ton' | 'unknown';

const base64Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function crc16(bytes: Uint8Array) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

function base64Bytes(value: string) {
  const text = value.replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]{48}$/.test(text)) return null;
  const out: number[] = [];
  let buffer = 0,
    bits = 0;
  for (const char of text) {
    buffer = (buffer << 6) | base64Alphabet.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }
  return new Uint8Array(out);
}

/** TON user-friendly (bounceable or not, base64 or base64url) → raw "wc:hex". Raw input is lower-cased. */
export function tonRaw(address: string) {
  const raw = address.trim().match(/^(-?\d+):([0-9a-fA-F]{64})$/);
  if (raw) return raw[1] + ':' + raw[2].toLowerCase();
  const bytes = base64Bytes(address.trim());
  if (!bytes || bytes.length !== 36) return null;
  if (crc16(bytes.subarray(0, 34)) !== ((bytes[34] << 8) | bytes[35])) return null;
  const workchain = bytes[1] > 127 ? bytes[1] - 256 : bytes[1];
  return workchain + ':' + [...bytes.subarray(2, 34)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function addressFamily(address: string): AddressFamily {
  const value = address.trim();
  if (/^0x[0-9a-f]{40}$/i.test(value)) return 'evm';
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(value)) return 'tron';
  if (/^(bc1|BC1)[02-9ac-hj-np-zAC-HJ-NP-Z]{8,87}$/.test(value) || /^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(value))
    return 'bitcoin';
  if (/^(ltc1|LTC1)[02-9ac-hj-np-zAC-HJ-NP-Z]{8,87}$/.test(value) || /^[LM][1-9A-HJ-NP-Za-km-z]{25,33}$/.test(value))
    return 'litecoin';
  if (tonRaw(value)) return 'ton';
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return 'solana';
  return 'unknown';
}

export function networkFamily(network: string): AddressFamily {
  if (evmNetworks.includes(network)) return 'evm';
  return (['tron', 'bitcoin', 'litecoin', 'solana', 'ton'] as string[]).includes(network)
    ? (network as AddressFamily)
    : 'unknown';
}

/** Network-independent canonical key: EVM and bech32 are case-insensitive, TON folds friendly/raw forms. */
export function canonicalAddress(address: string) {
  const value = String(address || '').trim();
  if (/^0x[0-9a-f]{40}$/i.test(value)) return value.toLowerCase();
  if (/^(bc1|tb1|ltc1)/i.test(value)) return value.toLowerCase();
  return tonRaw(value) || value;
}
