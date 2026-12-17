# Chart

Stack: React 19 + Vite, served by a Node gateway (server/) in Docker; the same build runs as a Telegram Mini App
Platforms: web (desktop and phone browsers), Telegram Mini App
Visits: on

## Top tasks
1. Check a wallet: search an address, read balance, history and the AML verdict (wallet view)
2. Trace a transfer: expand and drag wallets in the relationship graph, follow outgoing funds (wallet view, graph)
3. Glance at a network: price, fees, latest activity (overview)

## Users and context
Investigators and holders at a desk, often several wallets open in tabs; occasionally on a phone or inside Telegram.

## Brand
- Color: violet accent --purple (#8159cc light), seven themes plus a custom HEX theme (app/globals.css)
- Type: IBM Plex Sans; IBM Plex Mono for addresses and hashes
- Keep: dark relationship graph; mono addresses with the first and last characters set apart (components/explorer/Hash.tsx)
- Style: none

## Accepted
- slop-gradient on .swatch-* (app/globals.css theme picker): previews of real theme colours, 2026-12-02
- clickable-div on modal and drawer backdrops: click outside to close; Escape and close buttons also work, 2026-12-02
- clickable-div on .app-shell (app/page.tsx): delegates TON explorer links to in-app search, the links themselves are real anchors, 2026-12-17
- status-dot for the live data indicator and graph legend: real status with text, 2026-12-02
- focus-removed on inputs and graph nodes/edges: replaced by box-shadow rings and :focus-visible strokes, 2026-12-17
- hover-scale on .nav-label: a tooltip sliding in, not a card growing, 2026-12-17
- reduced-motion in app/workspace.css: covered by the global override in app/globals.css, 2026-12-17
