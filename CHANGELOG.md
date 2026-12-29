# Changelog

## Unreleased

- Add Litecoin everywhere Bitcoin is supported: overview, pending transactions, wallets, graph, date history, fees, price candles, large transfers, AML, exchange labels and the Telegram bot. The balance of the private MWEB pool is not counted as a transfer.
- Add BNB Chain: overview, wallets, transactions, graph, fees, price candles, large transfers, AML, exchange labels, portfolio and the Telegram bot. Full wallet history needs `ALCHEMY_API_KEY`; without it the app shows recent transfers of 10 major tokens and says so.
- Checked on real wallets, see `docs/LIVE_CHECKS.md`. TRON and TON history no longer breaks on provider limits; an optional `TRONGRID_API_KEY` speeds TRON up.
- A clean TRON wallet is no longer "risk unknown" only because the optional TRONSCAN key is missing.
- The graph of a busy wallet is fitted into view while it loads.
- The interface is served compressed: the main script is about four times smaller.
- AML: check whether Tether or Circle froze the address (USDT on Ethereum and TRON, USDC on five EVM networks).
- AML: flag direct and second-hop interaction with Tornado Cash pools and routers.
- AML: optionally analyse up to 1,000 operations with **Check extended history**; the deep check now covers 12 counterparties.
- Docker: pass `CHAINALYSIS_API_KEY` and `TRONSCAN_API_KEY` from `.env` to the container.
- Run BlockRadia locally with Docker: `docker compose up -d --build`, then open http://localhost:8080. Requests go to blockchain providers directly from your connection.
- Remove the Electron desktop applications for Windows, macOS and Linux, their packaging and release workflows. Version 1.1.8 is the last desktop release.
- Serve report fonts and images from the web server, and run the interface without Telegram scripts outside the Mini App.
- Make per-client request limits configurable for single-user local servers.

## 1.1.8

- Load Bitcoin and other network data directly from your connection when the shared server cannot reach a provider such as mempool.space or Blockstream.

## 1.1.7

- Drag and throw wallets in the graph: nodes bounce off each other, never overlap and come to rest. Pinned nodes stay in place.
- Load older operations beyond the first 100 for EVM networks indexed by Blockscout, Bitcoin, TRON and TON (up to 1,000 rows). Requires the updated shared API.
- Explain long waits while the shared data server wakes up after inactivity.
- Label canonical Arbitrum, OP Mainnet, Base, Polygon PoS and Across bridge contracts on the graph and point to the destination network.
- Trace outgoing funds automatically for 1–3 steps, following the largest recipients of one asset and stopping at exchanges and bridges.
- Show ownership hints: Bitcoin common-input clusters and wallets sharing the same first funder. Hints are labelled as heuristics, not proof.
- Filter the wallet graph by time with a date range slider.

## 1.1.6

- Customize the theme with a HEX color or select one of six presets. Settings shows the active preset's HEX value.
- Remove the keyboard shortcut badge from the search bar.
- Focus the date field when choosing a custom period and translate history controls in all interface languages.
- Improve wallet data recovery when TON Center or EVM indexers limit requests.
- Protect the shared API against browser requests from other sites and remove sensitive provider diagnostics from public errors.
- Verify theme persistence, wallet navigation, graph fullscreen and desktop startup in packaged builds.

## 1.1.4

- Show transaction timestamps separately from refresh times, with clearer history coverage and filters.
- Focus the wallet graph on incoming or outgoing transfers and reveal complete addresses in tables.
- Include indexed Jetton transfers in TON wallet history and load more indexed token and internal transfers on supported EVM networks.
- Import investigation snapshots and optionally keep address monitoring active in the Windows system tray after closing the window.
- Reject backslash paths in the local desktop HTTP server consistently across platforms.
- Check packaged desktop startup in the release pipeline.

## 1.1.3

- Pace Solana transaction requests through a shared queue and honor RPC rate-limit cooldowns.
- Retain decoded transactions in a bounded in-memory cache to reduce repeat requests.
- Allow additional time for queued Solana transaction lookups while keeping cancellation and deadlines.

## 1.1.2

- Publish the complete desktop application source in `main`.
- Add native packaging for Windows x64, macOS Intel / Apple Silicon, and Linux x64.
- Add a verified, cross-platform GitHub Actions release pipeline and SHA-256 checksums.
- Add English project documentation and platform download links.

## 1.1.1

- Load the native balance independently from transaction history.
- Bound client and server operations, including API queues, retries, and response decoding.
- Keep the balance visible when history fails; add cancellation, status, elapsed time, and retry.
- Deduplicate simultaneous requests and avoid caching failures.
- Limit Solana decoding to six recent signatures per expansion.
- Pause background polling while an address search is active.

## 1.1.0

- Add TON, independent market prices, interactive relationship graphs, local nicknames, and search history.
- Add graph JSON and transaction CSV exports.
