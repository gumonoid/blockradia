// BNB Chain has no free public indexer. Without an Alchemy key the app reads recent transfers of these
// widely used tokens from a public node, which only answers log queries for named contracts.
export const BNB_RPC = 'https://bsc-rpc.publicnode.com';
export const BNB_BACKUP_RPC = 'https://bsc-dataseed.bnbchain.org';
/** Blocks per log query: about 75 minutes, the largest window the public node serves. */
export const BNB_LOG_BLOCKS = 9999;
/** Contracts, symbols and decimals (18 for every token here) were read from the chain. */
export const bnbTokens: { symbol: string; address: string }[] = [
  { symbol: 'USDT', address: '0x55d398326f99059ff775485246999027b3197955' },
  { symbol: 'USDC', address: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d' },
  { symbol: 'WBNB', address: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c' },
  { symbol: 'ETH', address: '0x2170ed0880ac9a755fd29b2688956bd959f933f8' },
  { symbol: 'BTCB', address: '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c' },
  { symbol: 'FDUSD', address: '0xc5f0f7b66764f6ec8c8dff7ba683102295e16409' },
  { symbol: 'CAKE', address: '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82' },
  { symbol: 'DAI', address: '0x1af3f329e8be154074d8769d1ffa4ee058b1dbc3' },
  { symbol: 'BUSD', address: '0xe9e7cea3dedca5984780bafc599bd69add087d56' },
  { symbol: 'USD1', address: '0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d' },
];
