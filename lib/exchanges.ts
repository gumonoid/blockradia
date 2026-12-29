import bulk from './exchange-registry.json' with { type: 'json' };
const seedBrands = {
  binance: {
    name: 'Binance',
    logo: 'data:image/jpeg;base64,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',
    logoSource: 'https://coin-images.coingecko.com/markets/images/52/small/binance.jpg?1706864274',
  },
  coinbase: {
    name: 'Coinbase',
    logo: 'data:image/png;base64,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',
    logoSource: 'https://coin-images.coingecko.com/markets/images/23/small/Coinbase_Coin_Primary.png?1706864258',
  },
  okx: {
    name: 'OKX',
    logo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADIAAAAyCAAAAAA7VNdtAAAABGdBTUEAALGPC/xhBQAAAAJiS0dEAP+Hj8y/AAAAB3RJTUUH5gERDgYR73jhCwAAASxJREFUSMftlL9OwzAQxj8317QBqZ34t5Ql4gFggZGJjYGxA2/GI3Tt1IGtYmZDMBAQE6IM0DS51mawLVvCqtQFXKmeTp/vd47v8lkorLoaKxMbJFKEXCiLqdEOW0aqn1kHWS8JIcXViwAApDcXRhpflwAAtT84CiHT13fzsRMrfb7NdTD/XoOORYt4TaZUF1BJE1LXa9JCAIBMvTzhvF/dfggAUK3iTivqJJ9pqXueOUb9XrJvNy85sB28y/JXJ9om/yMiliLeVOvxxLjy+EsH8nRUAQBU96ztEt2IHnoNIiKi9kAxMzOr4bZWkoN7l+edwqXUv5as7eF1ZYxcchQdW1PEa3K2V5tRdqzU2TEP7K5nSs/IiyczdMptwuxRV1FbOYWQuK6/Qf4A+QF2Jo0r56kNvAAAACV0RVh0ZGF0ZTpjcmVhdGUAMjAyMi0wMS0xN1QxNDowNjoxNyswMDowMNbU2asAAAAldEVYdGRhdGU6bW9kaWZ5ADIwMjItMDEtMTdUMTQ6MDY6MTcrMDA6MDCniWEXAAAAAElFTkSuQmCC',
    logoSource: 'https://coin-images.coingecko.com/markets/images/96/small/WeChat_Image_20220117220452.png?1706864283',
  },
  kraken: {
    name: 'Kraken',
    logo: 'data:image/jpeg;base64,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',
    logoSource: 'https://coin-images.coingecko.com/markets/images/29/small/kraken.jpg?1706864265',
  },
  bybit: {
    name: 'Bybit',
    logo: 'data:image/png;base64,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',
    logoSource: 'https://coin-images.coingecko.com/markets/images/698/small/bybit_spot.png?1706864649',
  },
  mexc: {
    name: 'MEXC',
    logo: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAyADIDASIAAhEBAxEB/8QAGgABAAMBAQEAAAAAAAAAAAAAAAUGBwgEA//EADEQAAEDAwEFBgUFAQAAAAAAAAEAAgMEBREGEiExQYEHExRRYZEVIiRxoRYyM0KSsf/EABkBAAMBAQEAAAAAAAAAAAAAAAAEBQMGAv/EACoRAAEEAQIEBAcAAAAAAAAAAAEAAgMEEQUhBhIxQSJRcbETYYHB0eHw/9oADAMBAAIRAxEAPwDdERQ2p9Qw6Zsr6+WPvXlwjiizjbefXkMAkrWON0rwxgySvDnBjS53QKZRZ1pXtMfeLxHbrlSQwGc7MMsRONrk1wJ5+fmpjWutGaWihhghZUV04LmseSGsaN20cb+O4D0Kcfptls4rlviPRYttROjMgOwVtRU3ROuP1Q+ekqqdlPWxN7wCMktkbnBIzvBGR7q5JaxXkryGOUYIWkUrZW8zDsiIixWiLGe1W8+Mv8VsjdmKhZ84HOR28+wwPda7ca6K2Wyqrpv46eJ0jh54HDrwXNVXVS11bPVzu2pppHSPPqTkro+HKvPM6c9G9PU/r3UvVJuWMRjuvnG98cjXxOLZGkFpbxBHDCmtX1FzqdS1L7uwMrAGNcxvBo2RjHvn7kr29n9l+M6spxI3ap6X6iXPA7J+UdXY/KtPa3Zt9Je428fp5yOpYf8Ao9leluxMvsgI3IO/lnoPrj2U5kDzWdIOmVQ9M3d1i1FR3DJ7uOTEo82Hc78H8Lo1rmuaHNIc0jII5jzXLi3js6vBu2koGSOJnoz4d5PMAZaf84HRTOJKuWtsDtsft/fNN6VNgmI+qtiIi5FWl47tb2Xa0VdvkcWsqInRlw/rngehwsJq9DakpK003wqomOcNkhbtMd6g8uuF0EipafqktIEMAIPmlbNRk+C7YhVPQWlpNNWmQ1Yb46qcHShpzsNH7W558ST6lTl8tMV8stVbZjstnZgPxnYcN7XdCApBErLalkmM7j4s5/C2ZExkfwwNlz7VaG1LS1hpjaaiU5w2SFu0x3qHcMffC1rQmm5tNWJ0VUW+LqJO9la05DN2A3PPA4/dWhE9d1ie3EIngAd8d0tBRjhfztRERSU6iIiEIiIhCIiIQiIiEL//2Q==',
    logoSource:
      'https://coin-images.coingecko.com/markets/images/409/small/164286be-32a5-4b58-978c-d072eea00eb9.jpeg?1775619316',
  },
} as const;

const exchangeBrands: Record<string, { name: string; logo: string; logoSource: string }> = {
  ...bulk.brands,
  ...seedBrands,
};
export type ExchangeId = string;
export type ExchangeAddress = {
  network: string;
  address: string;
  exchange: ExchangeId;
  label: string;
  source: string;
  checkedAt: string;
};
// Public explorer labels, scoped to an exact address and network. No attribution through counterparties.
const seedAddresses: ExchangeAddress[] = [
  {
    network: 'ethereum',
    address: '0x28c6c06298d514db089934071355e5743bf21d60',
    exchange: 'binance',
    label: 'Binance 14',
    source: 'https://etherscan.io/address/0x28c6c06298d514db089934071355e5743bf21d60',
    checkedAt: '2026-11-02',
  },
  {
    network: 'ethereum',
    address: '0xa9d1e08c7793af67e9d92fe308d5697fb81d3e43',
    exchange: 'coinbase',
    label: 'Coinbase 10',
    source: 'https://blockscan.com/Address/0xa9d1e08c7793af67e9d92fe308d5697fb81d3e43',
    checkedAt: '2026-11-02',
  },
  {
    network: 'ethereum',
    address: '0x98ec059dc3adfbdd63429454aeb0c990fba4a128',
    exchange: 'okx',
    label: 'OKX 6',
    source: 'https://etherscan.io/address/0x98ec059dc3adfbdd63429454aeb0c990fba4a128',
    checkedAt: '2026-11-02',
  },
  {
    network: 'ethereum',
    address: '0xe86f8d2a844c1c34d23303b0b6e3a6e93c9d4da5',
    exchange: 'bybit',
    label: 'Bybit Deposit',
    source: 'https://etherscan.io/address/0xe86f8d2a844c1c34d23303b0b6e3a6e93c9d4da5',
    checkedAt: '2026-11-02',
  },
  {
    network: 'solana',
    address: '38xCLm9kSExfGU1GdyVuX4vop7SZns9kU2mQyTmmMdUP',
    exchange: 'binance',
    label: 'Binance Cold Wallet',
    source: 'https://solscan.io/account/38xCLm9kSExfGU1GdyVuX4vop7SZns9kU2mQyTmmMdUP',
    checkedAt: '2026-11-02',
  },
  {
    network: 'solana',
    address: '3vxheE5C46XzK4XftziRhwAf8QAfipD7HXXWj25mgkom',
    exchange: 'coinbase',
    label: 'Coinbase Prime: Hot Wallet',
    source: 'https://solscan.io/account/3vxheE5C46XzK4XftziRhwAf8QAfipD7HXXWj25mgkom',
    checkedAt: '2026-11-02',
  },
  {
    network: 'solana',
    address: '2YxQCXt9spMwoQZiwFLwdjHtscVvXi4nmxCkQCD6Rvgg',
    exchange: 'okx',
    label: 'OKX Hot Wallet',
    source: 'https://solscan.io/account/2YxQCXt9spMwoQZiwFLwdjHtscVvXi4nmxCkQCD6Rvgg',
    checkedAt: '2026-11-02',
  },
  {
    network: 'solana',
    address: '6LY1JzAFVZsP2a2xKrtU6znQMQ5h4i7tocWdgrkZzkzF',
    exchange: 'kraken',
    label: 'Kraken Hot Wallet',
    source: 'https://solscan.io/account/6LY1JzAFVZsP2a2xKrtU6znQMQ5h4i7tocWdgrkZzkzF',
    checkedAt: '2026-11-02',
  },
  {
    network: 'tron',
    address: 'TYJNL3xjpycZsGSvuuZ7zJJ8F2RQHyMQjR',
    exchange: 'okx',
    label: 'OKX Hot Wallet 8',
    source: 'https://tronscan.org/data/analytics/account/portrait/TYJNL3xjpycZsGSvuuZ7zJJ8F2RQHyMQjR',
    checkedAt: '2026-11-02',
  },
  {
    network: 'tron',
    address: 'TEPSrSYPDSQ7yXpMFPq91Fb1QEWpMkRGfn',
    exchange: 'mexc',
    label: 'MEXC Wallet',
    source: 'https://trx.tokenview.io/en/address/TEPSrSYPDSQ7yXpMFPq91Fb1QEWpMkRGfn',
    checkedAt: '2026-11-02',
  },
];
export const exchangeAddresses: ExchangeAddress[] = [...seedAddresses, ...bulk.records];
function tonKey(address: string) {
  if (/^(0|-1):[0-9a-fA-F]{64}$/.test(address)) return address.toLowerCase();
  try {
    const b = Uint8Array.from(atob(address.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    if (b.length !== 36 || b[0] & 128 || ![17, 81].includes(b[0])) return address;
    let crc = 0;
    for (const n of b.slice(0, 34)) {
      crc ^= n << 8;
      for (let i = 0; i < 8; i++) crc = crc & 32768 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 65535;
    }
    if (((b[34] << 8) | b[35]) !== crc) return address;
    return (
      (b[1] === 255 ? -1 : b[1]) +
      ':' +
      Array.from(b.slice(2, 34))
        .map((x) => x.toString(16).padStart(2, '0'))
        .join('')
    );
  } catch {
    return address;
  }
}
const key = (network: string, address: string) =>
  network +
  ':' +
  (['ethereum', 'base', 'arbitrum', 'polygon', 'optimism', 'bnb'].includes(network)
    ? address.toLowerCase()
    : network === 'ton'
      ? tonKey(address)
      : address);
const index = new Map(
  exchangeAddresses.map((row) => [key(row.network, row.address), { ...row, ...exchangeBrands[row.exchange] }]),
);
export function getExchangeLabel(network: string, address?: string) {
  return address ? index.get(key(network, address)) : undefined;
}
