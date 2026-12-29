# Checks on real wallets

Run on 2026-12-22 and 2026-12-29 against the live public providers, in local (Docker) mode without any provider keys. Ordinary wallets were picked at random from fresh blocks; the sanctioned ones at random from the OFAC snapshot; the frozen one from recent `AddedBlackList` events of the TRON USDT contract.

| Scenario | Network | Wallet | Expected | Result |
| --- | --- | --- | --- | --- |
| Ordinary, 74+ transactions | Bitcoin | `bc1qk0yz3c3f0cemfxzd7lznm00n5gwf436x2rmjkw` | no findings | Low risk, 180 wallets in the graph |
| Very active, 1.5 million transactions | Bitcoin | `1FWQiwK27EnGXb6BiBMRLJvunJQZZPMcGd` | loads a sample | Low risk on the first 100 operations |
| OFAC listed | Bitcoin | `bc1qea942uw640l7nvtf3vplv6jd6wvuy06c58cd4k` | critical | Critical risk, 5 findings |
| Ordinary | TRON | `TVcuioTDWZHre12ssvEqfk34PLse514Lhk` | no findings | Low risk |
| USDT frozen by Tether | TRON | `TPhmezRqqZTTF8FusJJ4QzEX2G4PkzYNU9` | high | High risk, freeze found |
| OFAC listed, also frozen | TRON | `TCFD8N3vM5b4Gr5f1kkajQsodRVNyyAq1d` | critical | Critical risk, 7 findings |
| Ordinary | Solana | `BFWFTgWiqwQGUAEKBtwXKXpTKJ624Tx27WJxbTGQRvcw` | no findings | Low risk; loading took from 23 seconds to over 2 minutes |
| Ordinary | GRAM(TON) | `UQBKbCekL5PMoWEJIWCminnxGhiICU6iQaw8g-pVZvNQt8mu` | unknown | Risk unknown: OFAC lists no TON addresses |
| Ordinary, very active | BNB Chain | `0x4540c69b4d42d190c99afce5a0aa4912beb6acb6` | sample only | 100 wallets in the graph; risk unknown, because history without an Alchemy key is a sample |
| OFAC listed EVM key | BNB Chain | `0x53b6936513e738f44FB50d2b9476730C0Ab3Bfc1` | critical | Critical risk |
| Ordinary | Litecoin | `ltc1qz9e3syp89yklyakh57m6ktrqqpdu0le8n097da` | no findings | Low risk |
| Withdrew from the private MWEB pool | Litecoin | `ltc1q4jx0a0m6xs3a0s0lg8sgv26ncv705yarlx4660` | no findings | Low risk, 180 wallets in the graph |
| HTX exchange wallet | Litecoin | `MNky8PL58UjL14mcZm3ESvEkYQkzMY9kfu` | labelled | Low risk |
| OFAC listed | Litecoin | `LNwgtMxcKUQ51dw7bQL1yPQjBVZh6QEqsd` | critical | Critical risk |

Contract calls on Ethereum: all 127 EVM addresses in the OFAC snapshot are blacklisted by both USDT and USDC; 15 random transaction senders are not. All 20 Ethereum mixer entries are deployed contracts.

## Found and fixed

- TronGrid suspends a client for 5 seconds after a burst. Requests are now paced, and a suspension pauses every request to that host.
- Requests that waited more than 3.5 seconds for a provider were dropped, which lost deep-check histories on TON and TRON.
- A missing optional TRONSCAN key left every clean TRON wallet at "risk unknown".
- The deep check did not run again when a failed history loaded on retry.
- The graph of a busy wallet opened zoomed into its centre.

## Not verified

- Ethereum and other EVM history: Blockscout answered with a Cloudflare check from the test network. The app then falls back to RPC, which has no long history, and suggests `BLOCKSCOUT_API_KEY`.
- A wallet that used a mixer on live data, because it needs that history. Covered by tests with fixtures.
- BNB Chain history with an Alchemy key: covered by tests with fixtures.
- Arbitrum, Optimism and Polygon, Chainalysis and TRONSCAN with a key.
