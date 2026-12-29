export type Tx = {
  hash: string;
  from?: { hash: string };
  to?: { hash: string };
  value?: string | number;
  token_amount?: string;
  token_symbol?: string;
  timestamp?: string;
  status?: string;
  block_number?: number;
  method?: string;
};
export type Chain = (typeof chains)[number];
export const chains = [
  {
    id: 'bitcoin',
    name: 'Bitcoin',
    symbol: 'BTC',
    icon: '₿',
    color: '#f7931a',
    scan: 'https://blockstream.info',
    example: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
    dec: 8,
  },
  {
    id: 'litecoin',
    name: 'Litecoin',
    symbol: 'LTC',
    icon: 'Ł',
    color: '#5b7fc7',
    scan: 'https://litecoinspace.org',
    example: 'ltc1q4jx0a0m6xs3a0s0lg8sgv26ncv705yarlx4660',
    dec: 8,
  },
  {
    id: 'ethereum',
    name: 'Ethereum',
    symbol: 'ETH',
    icon: '♦',
    color: '#7982b6',
    scan: 'https://etherscan.io',
    example: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
    dec: 18,
  },
  {
    id: 'tron',
    name: 'TRON',
    symbol: 'TRX',
    icon: '▽',
    color: '#ef575b',
    scan: 'https://tronscan.org/#',
    example: 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7',
    dec: 6,
  },
  {
    id: 'solana',
    name: 'Solana',
    symbol: 'SOL',
    icon: '≋',
    color: '#8d60da',
    scan: 'https://solscan.io',
    example: 'So11111111111111111111111111111111111111112',
    dec: 9,
  },
  {
    id: 'ton',
    name: 'GRAM(TON)',
    symbol: 'GRAM(TON)',
    icon: '◇',
    color: '#349ed8',
    scan: 'https://tonviewer.com',
    example: 'EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c',
    dec: 9,
  },
  {
    id: 'base',
    name: 'Base',
    symbol: 'ETH',
    icon: '●',
    color: '#3478f6',
    scan: 'https://basescan.org',
    example: '0x4200000000000000000000000000000000000006',
    dec: 18,
  },
  {
    id: 'arbitrum',
    name: 'Arbitrum',
    symbol: 'ETH',
    icon: '⬡',
    color: '#519acd',
    scan: 'https://arbiscan.io',
    example: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1',
    dec: 18,
  },
  {
    id: 'polygon',
    name: 'Polygon',
    symbol: 'POL',
    icon: '∞',
    color: '#a062e9',
    scan: 'https://polygonscan.com',
    example: '0x0000000000000000000000000000000000001010',
    dec: 18,
  },
  {
    id: 'bnb',
    name: 'BNB Chain',
    symbol: 'BNB',
    icon: '◈',
    color: '#d9a400',
    scan: 'https://bscscan.com',
    example: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c',
    dec: 18,
  },
  {
    id: 'optimism',
    name: 'Optimism',
    symbol: 'ETH',
    icon: 'OP',
    color: '#ef4d66',
    scan: 'https://optimistic.etherscan.io',
    example: '0x4200000000000000000000000000000000000006',
    dec: 18,
  },
];
