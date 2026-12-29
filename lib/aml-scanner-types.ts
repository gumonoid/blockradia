export type ScannerFinding = { code: string; label: string; kind: 'risk' | 'label'; attribution?: string };
export type ScannerSource = {
  id: string;
  name: string;
  url: string;
  status: 'ok' | 'partial' | 'unavailable' | 'not_configured' | 'unsupported';
  checkedAt: string | null;
  checks: number;
  totalChecks: number;
  findings: ScannerFinding[];
};
export type ScannerFeed = { network: string; address: string; checkedAt: string; sources: ScannerSource[] };

export const securityFlags = [
  'phishing_activities',
  'stealing_attack',
  'blackmail_activities',
  'money_laundering',
  'sanctioned',
  'mixer',
  'blacklist_doubt',
  'honeypot_related_address',
  'cybercrime',
  'financial_crime',
  'darkweb_transactions',
  'fake_kyc',
  'malicious_mining_activities',
  'gas_abuse',
  'reinit',
  'fake_standard_interface',
  'fake_token',
] as const;

export const chains: Record<string, string> = {
  ethereum: '1',
  base: '8453',
  arbitrum: '42161',
  optimism: '10',
  polygon: '137',
  bnb: '56',
  tron: 'tron',
};
export const explorers: Record<string, string> = {
  ethereum: 'eth.blockscout.com',
  base: 'base.blockscout.com',
  arbitrum: 'arbitrum.blockscout.com',
  optimism: 'optimism.blockscout.com',
  polygon: 'polygon.blockscout.com',
};

/** Stablecoin contracts whose issuers can freeze addresses; checked with a read-only contract call. */
export const stablecoinBlacklists: Record<
  string,
  { rpc: string; tokens: { symbol: string; issuer: string; contract: string; selector: string }[] }
> = {
  ethereum: {
    rpc: 'https://ethereum-rpc.publicnode.com',
    tokens: [
      // isBlackListed(address)
      {
        symbol: 'USDT',
        issuer: 'Tether',
        contract: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
        selector: 'e47d6060',
      },
      // isBlacklisted(address)
      {
        symbol: 'USDC',
        issuer: 'Circle',
        contract: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        selector: 'fe575a87',
      },
    ],
  },
  base: {
    rpc: 'https://mainnet.base.org',
    tokens: [
      {
        symbol: 'USDC',
        issuer: 'Circle',
        contract: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        selector: 'fe575a87',
      },
    ],
  },
  arbitrum: {
    rpc: 'https://arb1.arbitrum.io/rpc',
    tokens: [
      {
        symbol: 'USDC',
        issuer: 'Circle',
        contract: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
        selector: 'fe575a87',
      },
    ],
  },
  optimism: {
    rpc: 'https://mainnet.optimism.io',
    tokens: [
      {
        symbol: 'USDC',
        issuer: 'Circle',
        contract: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85',
        selector: 'fe575a87',
      },
    ],
  },
  polygon: {
    rpc: 'https://polygon-bor-rpc.publicnode.com',
    tokens: [
      {
        symbol: 'USDC',
        issuer: 'Circle',
        contract: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
        selector: 'fe575a87',
      },
    ],
  },
  tron: {
    rpc: 'https://api.trongrid.io',
    tokens: [
      {
        symbol: 'USDT',
        issuer: 'Tether',
        contract: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
        selector: 'isBlackListed(address)',
      },
    ],
  },
};
