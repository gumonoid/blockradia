<div align="center">

<img src="docs/assets/blockradia-banner.svg" alt="BlockRadia — connect the dots across blockchains" width="100%" />

# BlockRadia

**A self-hosted blockchain explorer and wallet investigation workspace**

Explore eleven networks, trace transfers in an interactive graph, and save your research locally.

[**Run with Docker**](#run-with-docker) · [First investigation](#your-first-investigation) · [Networks](#supported-networks) · [Development](#development)

</div>

## Run with Docker

BlockRadia runs on your own computer in Docker and opens in the browser. Requests to blockchain providers go out directly from your connection.

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows, macOS) or Docker Engine with the Compose plugin (Linux), and start it.
2. Get the source and start BlockRadia:

```bash
git clone https://github.com/gumonoid/blockradia.git
cd blockradia
docker compose up -d --build
```

3. Open **http://localhost:8080**.

| Task | Command |
| :--- | :--- |
| Stop | `docker compose down` |
| Update to the latest version | `git pull` then `docker compose up -d --build` |
| View logs | `docker compose logs -f` |

The app is reachable only from this computer. To open it from other devices on your network, change the port line in `docker-compose.yml` to `'8080:8080'`. Optional provider keys can be placed in a `.env` file next to `docker-compose.yml`: `ALCHEMY_API_KEY` (needed for full BNB Chain history), `BLOCKSCOUT_API_KEY` and `TRONGRID_API_KEY` for history (see [Indexer API access](#indexer-api-access)), and for AML `CHAINALYSIS_API_KEY` ([free sanctions API key](https://public.chainalysis.com/), the only online scanner for Bitcoin, Solana and GRAM(TON)) and `TRONSCAN_API_KEY`. Restart with `docker compose up -d` after changing it. The interface defaults to English and also supports Russian and Simplified Chinese.

## Features

| Find activity | Follow transfers | Save your work |
| :--- | :--- | :--- |
| Search addresses, hashes and exchange labels | Expand and pin wallets on the relationship graph | Keep several wallets and investigations open in tabs |
| Load up to 100 operations for a date range | Open transaction details alongside the table | Save graph positions, labels and investigation notes |
| Filter by asset, amount, direction and status | Compare native balances and market charts | Watch up to ten wallets and review notifications |
| Customize columns and use your local time zone | Switch between price lines and Kraken candles | Export transaction tables as CSV and graphs as JSON |

Exchange labels include their source and coverage notes. [Exchange address registry](docs/EXCHANGE_LABELS.md)

### Explainable AML

The AML panel and Telegram bot combine OFAC and additional public lists with GoPlus security flags, Blockscout public labels/scam flags, and TRONSCAN tags when a server key is configured. Each result explains its color, distinguishes direct findings from counterparty matches, and shows source availability and retrieval times. Missing data is never treated as a clean result. Online scanner coverage varies by network; there is no invented risk percentage. [Sources, coverage and interpretation](docs/AML_SOURCES.md).

## Supported networks

Base and Polygon wallet history uses Alchemy when `ALCHEMY_API_KEY` is set. Their overview combines recent RPC blocks with growthepie analytics: network-wide daily transactions, daily active addresses, and a 30-day activity chart. Daily statistics show their UTC date and source; they are not all-time transaction or address totals. The current incomplete UTC day is excluded. [growthepie definitions and coverage](https://docs.growthepie.com/).

| Network | Native asset | Date history | Token and graph coverage | Pending feed | Recent history limit |
| :--- | :---: | :--- | :--- | :---: | :--- |
| Bitcoin | BTC | Esplora block and address archive | UTXO outputs; graph attribution requires a single input address | Yes | 100 displayed rows |
| Litecoin | LTC | litecoinspace.org block and address archive | UTXO outputs, as for Bitcoin; payments inside the private MWEB pool are not visible | Yes | 100 displayed rows |
| Ethereum | ETH | Blockscout or bounded RPC archive | Native, ERC-20 and internal transfers with the indexer | — | Up to 100 rows per indexed stream |
| TRON | TRX | TronGrid account archive or TRON block archive | Native and TRC-20 transfers | — | 100 native and 100 token operations |
| Solana | SOL | Solana RPC archive, subject to node retention | Parsed system and supported SPL transfer instructions | — | Up to 100 signatures in extended analysis |
| GRAM(TON) | GRAM(TON) | TON Center archive | Native internal messages and indexed Jetton wallet transfers with known precision | — | 100 native transactions and 100 Jetton transfers |
| Base | ETH | Alchemy, Blockscout or bounded RPC archive | Native, internal and ERC-20 transfers with an indexer | — | Up to 100 incoming and 100 outgoing via Alchemy |
| Arbitrum | ETH | Blockscout or bounded RPC archive | Indexed transfers; restricted ERC-20 log fallback | — | Up to 100 rows per indexed stream |
| Polygon | POL | Alchemy, Blockscout or bounded RPC archive | Native, internal and ERC-20 transfers with an indexer | — | Up to 100 incoming and 100 outgoing via Alchemy |
| BNB Chain | BNB | Alchemy or bounded RPC archive | Native and BEP-20 transfers with an Alchemy key; without it, 10 major tokens from about the last hour | — | Up to 100 incoming and 100 outgoing via Alchemy |
| Optimism | ETH | Blockscout or bounded RPC archive | Indexed transfers; restricted ERC-20 log fallback | — | Up to 100 rows per indexed stream |

Date search returns up to 100 rows per selected range. Provider availability and retention can reduce coverage. The transaction table displays up to 100 rows, even when the graph loads additional token or internal transfers.

The pending feed shows unconfirmed Bitcoin and Litecoin transactions from the mempool. For other networks, the pending filter applies only to transactions already loaded.

Kraken supplies USD candles for every price period. DefiLlama provides a line-chart fallback. Activity charts identify whether they show indexed network statistics, RPC performance intervals, or only the downloaded transaction sample.

### What the graph means

A line represents transfers returned by the selected provider, grouped by direction and asset. Selecting it shows the underlying transactions. A nickname is your own annotation; it does not establish the real-world identity of a wallet owner.

This is a lightweight explorer using public APIs, **not a complete blockchain indexer or an AML attribution database**. Limits and partial failures are shown in the interface:

- EVM indexer responses use the latest available pages. RPC fallback covers a bounded block range and may be restricted by the provider.
- TRON loads up to 100 recent native operations and 100 token operations. Unknown token precision is not guessed.
- GRAM(TON) combines native messages and indexed Jetton transfers. If token precision is missing, the transfer is skipped and the sample is marked partial.
- Solana decodes up to 100 recent signatures progressively in extended wallet analysis. Unsupported or unavailable details remain explicitly incomplete.

**No visible connection does not prove that no transfer exists.**

## Your first investigation

1. Select the correct network and paste a public wallet address or transaction hash. Use **Ctrl + K** to focus search.
2. Review the native balance as soon as it arrives; history and graph data follow separately.
3. Select a node, add a nickname, then choose **Expand wallet relationships** in the inspector.
4. Select a connection to inspect its amounts and transaction hashes. Drag the graph or use zoom / fit controls to adjust the view.
5. Open **History** to rename or revisit wallets. Export rows as CSV, or save the graph and notes under **Saved investigations**. Export an investigation as JSON and import it from the same panel on another computer.
6. To watch a wallet, open **Notifications** and choose **Watch this wallet**. Checks run while the BlockRadia tab is open.

<details>
<summary>Market charts, fee estimates and transaction coverage</summary>

Network fees refresh independently on load, once per minute when automatic updates are enabled, on returning to the tab, and with the refresh button. Each quote shows its source and observation time. EVM networks report the mean observed gas price in the latest block (Gwei), with a labelled RPC estimate for empty blocks; additional L1 fees on rollups are excluded. Bitcoin shows a three-block confirmation fee estimate in sat/vB, TRON shows live Energy and Bandwidth burn tariffs in SUN, and Solana/GRAM(TON) show mean observed transaction fees in their native currency. Failed refreshes retain the previous quote with an unavailable notice and its original timestamp.

Fee definitions: [Ethereum execution API](https://ethereum.github.io/execution-apis/next/api/methods/eth_getBlockByNumber/), [Bitcoin fee estimates](https://github.com/Blockstream/esplora/blob/master/API.md#fee-estimates), [TRON resource prices](https://developers.tron.network/docs/bandwidth-and-energy), [Solana fees](https://solana.com/docs/core/fees), and [GRAM(TON) transaction fields](https://docs.ton.org/api/v3/blockchain-data/get-transactions).

The transaction table displays up to 100 recent unique transactions, ten per page. Large transfers are selected from that same sample using the native-currency threshold for each network. Public provider failures or a shorter wallet history can result in fewer rows.

Price charts offer line and Japanese candlestick views for 1H, 4H, 24H, 7D, 14D, 30D, 90D, and 1Y. The 1H range uses 60 one-minute exchange candles; 4H uses 48 five-minute candles from [Kraken public OHLC](https://docs.kraken.com/api-reference/market-data/get-ohlc-data). The current unfinished candle is identified in its tooltip. All networks and periods use Kraken USD OHLC: 24H uses hourly candles, 7D and 14D use four-hour candles, and 30D, 90D and 1Y use daily candles. Exchange failures fall back to a labelled DefiLlama line chart; synthetic candles are not shown. Activity charts use line view only. The price card and chart display signed change over the selected period, green for growth and red for decline. Native wallet balances include an approximate USD valuation using the current available coin price; missing balances or quotes are never treated as zero. Large GRAM(TON) transfers must exceed 500 GRAM(TON); exactly 500 GRAM(TON) is excluded, and outgoing native messages are included.

</details>

## Development

### Telegram chat bot

The feature/telegram-chat-bot branch includes a command-based Telegram bot with wallet detection in group messages, AML reports, transaction filters, charts, exports and private address watches. On Windows, open bot/start-local.cmd for a local launch with hidden token input. See [bot setup and commands](docs/TELEGRAM_BOT.md).

### Run without Docker

Requires Node.js **22.13 or newer**.

```bash
npm ci
npm start
```

`npm start` builds the interface into `dist/` and serves it with the API at http://localhost:8080 (macOS and Linux shells; on Windows use Docker or set `BLOCKRADIA_WEB_DIR=dist` and `BLOCKRADIA_TELEGRAM=0` before `npm run server:start`).

The same Docker image also runs the hosted Telegram Mini App; see [server deployment](docs/SHARED_SERVER.md).

### Indexer API access

Set `BLOCKSCOUT_API_KEY` in the environment (or in `.env` for Docker) before starting BlockRadia to use the official multichain Blockscout API. The key stays in the backend and is never included in API responses or the UI bundle. Access depends on your key's network permissions and plan; Base requires a paid tier according to [Blockscout's Base API documentation](https://docs.blockscout.com/base-api).

Without a key, public explorer endpoints are used. Some endpoints restrict automated access. If an indexer refuses access, the overview loads up to 48 recent blocks as needed to fill the 100-transaction sample through public RPC and labels the activity chart as a sample. Network-wide transaction and address totals remain unavailable rather than being estimated.

### Checks

```bash
npm run check
npm test
npm run build
```

Tests cover address validation, token amount precision, GRAM(TON) address canonicalization, independent market-data failures, request deadlines, cancellation, shared in-flight requests, and slow Solana history responses.

## Source map

```text
app/
  page.tsx                     Main explorer and search state
  globals.css                  Responsive UI styles
  api/explorer/route.ts         Read-only API adapters and request budgets
components/explorer/
  WalletGraph.tsx              Interactive transfer graph and node expansion
  HistoryPanel.tsx             Research history and nickname editor
lib/explorer-client.ts         Client deadlines and cancellation
web/                          React entry point for the browser interface
server/                       HTTP gateway serving the interface and API
scripts/build-ui.mjs          Builds the interface into dist/
Dockerfile, docker-compose.yml Local and hosted container
tests/                        Adapter and timeout regression tests
.github/workflows/             Checks, Docker image test and security scans
```

## Checks in CI

The **Verify changes** workflow runs formatting, type checks, tests and a build on every pull request, then builds the Docker image with Compose and checks that it serves the interface and API. Official GitHub Actions are pinned to specific commits.

## Data and privacy

- **Read-only:** no private keys, wallet signatures, or fund transfers are used.
- **Local annotations:** history, bookmarks, and nicknames are stored in your browser's storage for `localhost:8080`. Sharing exports is an explicit action.
- **Internet lookups:** your local container sends public addresses and transaction hashes directly to the blockchain providers that handle the lookup. Market quotes use Kraken and DefiLlama.
- **Local only by default:** Docker publishes the app on `127.0.0.1`, and the API rejects cross-origin browser requests.

---

<div align="center">

**BlockRadia — make blockchain relationships easier to explore.**

[Run with Docker](#run-with-docker) · [Changelog](CHANGELOG.md)

</div>
