Dr. Unslopovich's diagnosis
Verdict: A careful explorer dressed as a template: violet glow on the logo, nine-pixel captions everywhere and three identical stat cards ahead of the data.
Stack: React 19 + Vite (desktop Electron, Telegram Mini App), web
Reviewed: Overview and wallet (address) screens, tasks "check a wallet" and "trace a transfer"; running build with mocked API at 375 and 1280, light and dark
Score: 15/24 Admitted  Task path 3 · Truth 3 · Native fit 3 · States 3 · Access 1 · Specificity 2
Performance: Not profiled.

Critical
- app/globals.css (many rules) Text at 9–11px appeared 160–390 times per screen; the probe also counted 101 targets under 24px -> 12px floor, 28px copy buttons
- app/globals.css .status.success/.neutral Status text 3.5–4.1:1 on its tint -> dedicated --success-ink / --warning-ink

Noticeable
- app/globals.css .brand-mark Gradient tile with glow -> flat brand-colour mark
- app/globals.css .network-panel::before Radial violet wash -> removed
- app/globals.css .metric / .metric-icon Three equal bordered stat cards with icon tiles -> one strip, numbers only
- app/page.tsx headline "Blockchain without borders" -> "<Network> mainnet" with what the page actually shows
- tracked caps (NETWORKS, EXPLORING, ON-CHAIN INVESTIGATION…) and weights 700–800 -> sentence case, 400–600
- glow rings on status dots, accent on hint chips, counts and links -> accent only on the primary action, selection and chart
- several entrance animations -> one

Waived
- slop-gradient on .swatch-* (theme picker previews of real theme colours)
- clickable-div on modal/drawer backdrops (click-outside to close; Escape and close buttons also work)
- status-dot for the live data indicator and graph legend (real status/legend with text)

Worth keeping
- Seven themes with the violet brand accent, dense tables, the dark relationship graph

Not checked
- Performance (not profiled), 768/1920 widths, 200% zoom, screen reader pass
- Fresh-context reviewer sub-agent (not started in this session)

After treatment
- Font IBM Plex Sans + IBM Plex Mono; type floor 12px; weights 400–600
- Signature: addresses and hashes in mono with the first and last four characters set apart (components/explorer/Hash.tsx)
- Probe after: targets under 24px 101 -> 50; status contrast fixed; detector 14 -> 11 hits, all waived above
- Score after (estimated): 19/24 Outpatient  Access 1 -> 3 · Specificity 2 -> 3
