# AML screening

BlockRadia screens an address with rule-based checks. Every result names the evidence behind it; no probability or percentage risk score is invented.

## Risk levels

| Level | When |
|---|---|
| Critical | The address is on the OFAC SDN list (exact match on this network, or the same EVM key on another EVM network) — regardless of snapshot age; a scanner reports a sanctions identification; or ≥50% of the value received (or sent) in one asset went directly from (to) sanctioned addresses. |
| High | A direct counterparty is sanctioned; a strong scanner flag on the address (theft, phishing, laundering, mixer, darknet, cybercrime, explorer scam flag, TRONSCAN red tag, Chainalysis identification); an unverified third-party sanctions list match; or ≥25% of value received in one asset came from high-risk counterparties. |
| Medium | Historical community reports; weaker scanner flags; reports or scanner flags on counterparties (capped at high); sanctioned addresses one hop further (second hop). |
| Low | No signals in the checked sources. |

The level is the most severe finding. Separately, **coverage** (full / partial / insufficient) states whether the checks could be completed: missing or loading history, a stale OFAC snapshot, no OFAC coverage for the network or missing live scanner results are essential gaps. With an essential gap and no findings the result is "risk unknown", never green.

## What is checked

1. **Sanctions (OFAC SDN).** Exact address match after canonicalisation: EVM and bech32 are case-insensitive; TON friendly and raw forms are folded (checksum verified). Currency tags are mapped to networks; multi-ledger stablecoin tags (USDT, USDC…) are scoped by address format, so a USDT record with a Tron address is a Tron match. An EVM record matched on another EVM network is reported as `same_key`. A stale snapshot never clears a listed address.
2. **Live scanners for the address.** GoPlus (EVM, Tron), Blockscout (EVM), TRONSCAN (Tron, server key), Chainalysis Sanctions API (all networks, optional server key `CHAINALYSIS_API_KEY`). For Docker, put the keys in `.env` next to `docker-compose.yml`.
2a. **Stablecoin issuer freezes.** A read-only contract call checks whether Tether (USDT on Ethereum and TRON) or Circle (USDC on Ethereum, Base, Arbitrum, Optimism and Polygon) has blacklisted the address. BNB Chain is not covered: USDT and USDC there are Binance-Peg tokens without a blacklist function. A freeze is a high-risk finding; an unavailable check is a non-essential coverage gap.
2b. **Known mixers.** Official Tornado Cash pool and router contracts (`lib/mixers.json`) on Ethereum, Polygon, Arbitrum, Optimism and BNB Chain. Direct interaction is high risk and counts towards value exposure; a mixer one hop further is medium. OFAC delisted Tornado Cash in March 2025, so a match is a risk indicator, not a sanctions finding.
3. **Direct counterparties** in the loaded sample against OFAC and the address lists. Bitcoin and Litecoin multi-input transactions (CoinJoin, consolidations) are no longer dropped: every input is treated as a counterparty because inputs cannot be tied to outputs.
4. **Deep check** (runs automatically when the history has loaded): live scanners for the 12 most active counterparties (4 in the Telegram bot) and their own transfer histories (second hop), screened against sanctions and address lists. Counterparties labelled as known exchanges are scanned but not expanded.
5. **Value exposure** per asset: share of received and sent value linked to high-risk and sanctioned direct counterparties. Different assets are never added together. The first history page is analysed by default; **Check extended history** loads up to 1,000 operations and reruns the deep check.

## OFAC screening

The snapshot is downloaded from the official OFAC Sanctions List Service. It retains entity IDs, currency tags, programs, publication date, retrieval date and SHA-256 of the source XML. Refresh it with `python scripts/import-ofac.py`, then rebuild the Docker image. Refresh is currently maintainer-operated, not automatic in installed applications. The importer atomically replaces the snapshot only after successful parsing and rejects empty exports; removed entries disappear on replacement.

A snapshot older than 24 hours is explicitly stale. Historical matches remain visible for review but are not current findings. Matching is exact after canonicalisation (see above). No fuzzy identity matching is performed. Networks without OFAC address records (currently TON) are reported as an essential coverage gap.

Only OFAC SDN explicit digital-currency identifiers are screened directly. UK (partial third-party extraction), EU and UN lists, entity ownership rules, off-chain identity, exposure beyond the second hop and behavioural detection are outside current coverage. The module is not a complete compliance or AML service. Transfer evidence covers the loaded sample only. No percentage of illicit funds or pass/fail clearance is inferred.

Source documentation: https://ofac.treasury.gov/sanctions-list-service


## Additional researched sources and colors

- MyEtherWallet address darklist: 715 valid Ethereum address records imported on 2026-11-10. Historical community warnings, not a current sanctions list or independently verified ownership finding. Each entry retains its original comment and date. https://github.com/MyEtherWallet/ethereum-lists/blob/master/src/addresses/addresses-darklist.json
- Safe Research UK extraction: six EVM addresses imported from the UK release asset on 2026-11-10. This third-party extraction does not supply per-entry entity identity or chain scope, so matches require verification and never independently produce red. https://github.com/safe-fndn/sanctions-address-lists
- ScamSniffer: researched but excluded because its address list is no longer maintained (domain detection is a different task). https://github.com/scamsniffer/scam-database
- MetaMask phishing detection: domain blocklist, not wallet attribution; excluded from address screening. https://github.com/MetaMask/eth-phishing-detect
- EU extraction in Safe Research was researched but has not been imported or validated here. No EU coverage is claimed.

Additional snapshot provenance and raw-file SHA-256 are stored in lib/aml-additional.json. MIT attribution and license texts are retained in AML_DATA_LICENSES.md. These snapshots are bundled; installed apps do not automatically refresh them.

Colors: red = critical or high, yellow = medium or risk unknown, green = low with no essential coverage gap. Green does not mean safe or globally screened. Every exported report contains the level, coverage, findings, value exposure, limitations and source provenance.

## Runtime updates

The web app and bot also request the shared API AML feed. The updated API refreshes OFAC and additional address sources hourly. The bundled files remain a fallback. Each source retains its own retrieval date. See [research workspace](RESEARCH_WORKSPACE.md) for runtime coverage and deployment. Earlier snapshot import commands apply to the bundled fallback files.

## Limitations

- Attribution of addresses to services (exchanges, mixers, darknet markets, scams) comes only from the bundled exchange registry, public explorer labels and the configured scanners. Commercial attribution graphs (Chainalysis Reactor/KYT, TRM, Elliptic) are not included.
- The transfer sample is limited (for example, the last 100 Bitcoin transactions); exposure percentages describe that sample only.
- Second hop covers the most active counterparties, not all of them.
- Incoming transfers can be unsolicited (dusting); a counterparty finding does not establish ownership, intent or the origin of every coin.
