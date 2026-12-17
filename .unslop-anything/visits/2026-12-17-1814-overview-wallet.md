Dr. Unslopovich's diagnosis
Verdict: A careful explorer that forgot it now lives in a browser: the address bar never changes, so Back leaves the app and a refresh drops the wallet you were reading.
Stack: React 19 + Vite web app served by a Node gateway (local Docker; same UI in the Telegram Mini App)
Reviewed: Overview and wallet (address) screens; tasks "check a wallet" and "trace a transfer"; running build with fixture API at 375, 768, 1280, 1920, light and dark OS scheme, 200% zoom; DOM probe, keyboard tab pass, detector
Score: 16/24 Outpatient  Task path 3 · Truth 3 · Native fit 2 · States 3 · Access 2 · Specificity 3
Performance: Not profiled. Static leads: main bundle 1.5 MB uncompressed and served without compression; transaction table paginates (10 rows), graph physics runs only while something moves.

Critical
- app/page.tsx (search/navigation, no pushState/replaceState anywhere) Opening a wallet or transaction leaves the URL at "/": browser Back exits the app, a reload returns to the network overview, and a wallet cannot be bookmarked or shared -> keep network, kind and query in the URL (?network=ethereum&address=0x…), push on navigation, read it on load and on popstate

Noticeable
- components/explorer/WalletGraph.tsx:1066-1070, app/workspace.css:1813 Trace "Steps" label uses --muted on the dark graph panel, 2.5:1 at 12px -> use the inspector's light text token (≥4.5:1)
- app/page.tsx:1162 The wallet and transaction views have no h1 (the overview has one at :1055); screen reader users lose the page heading -> render "Address overview" / "Transaction details" as h1
- probe: "Copy address" 93×18, "Open in explorer" 111×18 and table address buttons 278×18 are below the 24 px target -> min-height 24px with padding, keep the visual size
- components/explorer/NetworkPanel.tsx:72 "Недоступно" (and "Загружаем…") has no dictionary entry, so English and Chinese users see Russian in the fee row -> add both to lib/i18n.ts
- app/globals.css (no prefers-color-scheme) First run ignores the OS dark setting; a dark-mode user gets the light theme until they open Settings -> default the theme from prefers-color-scheme when nothing is saved
- WalletGraph.tsx node labels: balls no longer overlap, but address labels still collide with neighbouring nodes after expansion (seen on the expanded 0x2222… node) -> include the label box in the collision radius or offset labels away from the nearest neighbour

Minor
- app/globals.css:958 At 375 the three address metrics leave an empty grey fourth cell -> let the last item span both columns
- app/page.tsx:1154 Stock Lucide Zap as the transaction icon (default-lucide) -> a hash/receipt glyph consistent with the mono address signature
- Keyboard: seven sidebar stops before the search field; Ctrl+K exists but there is no skip link -> "Skip to search" as the first stop

Waived
- slop-gradient on theme swatches (globals.css:1931-1943), clickable-div on modal and drawer backdrops, status-dot on the live indicator and graph legend: as recorded in the 2026-12-02 visit
- Detector false positives confirmed in context: focus-removed on inputs (globals.css:181, ring at :186), graph nodes/edges (workspace.css:837/872, rings at :843 and :876); clickable-div on .app-shell (page.tsx:907, link delegation); hover-scale on the nav tooltip; reduced-motion (global override at globals.css:2169); template-punctuation on real metadata rows

Worth keeping
- Every control has a name (probe: 0 unnamed) and a visible 2 px focus ring; search shows focus on its container
- No horizontal page scroll at 375 or 200% zoom; wide tables scroll inside their own container
- Mobile gets a bottom tab bar, desktop a quiet sidebar; the dark relationship graph and mono address signature read as this product
- AML says "risk unknown" instead of green when checks are missing, with sources and limits listed
- Strict CSP (blocked even an injected probe until bypassed)

Not checked
- Performance (not profiled)
- Live provider data (fixtures only); price chart rendering with real market data
- Screen reader pass with VoiceOver/NVDA (headings and names checked by probe only)
- Dark themes selected in Settings (only the OS scheme was emulated, which the app ignores)

Previous visit (2026-12-02, after treatment, estimated): 19/24
Task path 3 -> 3 · Truth 3 -> 3 · Native fit 3 -> 2 · States 3 -> 3 · Access 3 -> 2 · Specificity 3 -> 3
(Native fit and Access dropped mainly because the app moved from Electron to the browser, where URLs, Back and OS theme now matter.)
