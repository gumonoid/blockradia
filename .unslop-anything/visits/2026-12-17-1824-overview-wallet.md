Dr. Unslopovich's treatment
Verdict: The explorer now remembers where it is: the address bar carries the wallet, Back steps between wallets, and the small print is readable on the dark graph.
Stack: React 19 + Vite web app served by a Node gateway (local Docker; same UI in the Telegram Mini App)
Reviewed: Overview and wallet (address) screens; tasks "check a wallet" and "trace a transfer"; running build with fixture API at 375, 768, 1280, 1920, light and dark OS scheme, 200% zoom; DOM probe, keyboard pass, detector, wiring record
Case: light (fix the findings, keep palette, type and layout)
Score: 20/24 Outpatient  Task path 3 · Truth 4 · Native fit 4 · States 3 · Access 3 · Specificity 3
Performance: Not profiled.

Changed
- URL state (lib/app-route.ts, app/page.tsx): network, wallet or transaction, and sidebar view live in the query string (?network=ethereum&kind=address&q=0x…, ?network=ethereum&view=history). Navigation pushes an entry, the first load and restored entries replace; popstate restores the view; the in-app back button uses browser history; reload and shared links reopen the wallet in the right network. Unknown networks, kinds and views in a URL are ignored.
- Headings (app/page.tsx, app/globals.css): wallet and transaction titles are the page h1.
- Contrast (app/workspace.css): dark graph inspector text and the trace "Steps" label #8f9ab6 / --muted -> #a3adc6 (5.6:1 or better); AML coverage badge uses --warning-ink / --success-ink.
- Targets (app/globals.css, app/workspace.css): wallet address links, graph text buttons, AML counterparty buttons at least 24 px high.
- Copy (lib/i18n.ts): fee row "Недоступно" translated; new "Skip to search" link.
- Theme (components/explorer/useTheme.ts): with no saved choice, a dark OS setting opens the dark theme.
- Graph (lib/graph-physics.ts, WalletGraph.tsx): bodies are wide ovals covering the ball and its address label (radius 48/52, aspect 1.3), so labels no longer collide.
- Phone (app/globals.css): the last wallet metric fills its row instead of leaving an empty grey cell.
- Icon (app/page.tsx): transaction header Zap -> ArrowLeftRight.
- Keyboard (app/page.tsx, app/globals.css): first Tab stop is "Skip to search".

Probe before -> after (wallet, 1280)
- h1: 0 -> 1 (also 375 and dark)
- targets under 24 px: 53 -> 27 (rest: 16 px checkboxes inside their labels, the 22 px edge amount label, the file-import label)
- contrast fails: light 43 -> 38, dark 43 -> 11; the remainder are SVG text measured by CSS colour, hidden tooltips, the decorative network glyph, and "!" on amber at 4.45:1
- horizontal overflow 0, 200% zoom overflow 0, page errors 0
- Wiring kept: 2/2 links, 1/1 fields, 174/174 handlers, 6/6 ids, 28/28 files

Navigation check (browser)
- open A, open B, reload: still B; Back: A; Forward: B; in-app back: A; History view then Back: A; deep link ?network=tron&kind=address&q=T…: wallet in TRON

Self-check
1. Cover the logo: still this product: dark relationship graph, mono addresses, AML coverage language.
2. Neighbour test: unchanged look by design (light case); no new template elements added.
3. Containers: unchanged count; one empty grey cell removed on phones.
4. Colours: only text colours changed, to pass contrast; no new accents.
5. Dots: none added.
6. Task: search and the wallet stay where they were; Back now returns to the previous wallet instead of leaving the app.
7. Detector on changed files: only the accepted hits listed in the chart.
8. Fresh look: no fresh-context reviewer was started in this session.
9. Not checked: performance, live provider data, a real screen reader pass, Telegram Mini App history behaviour, themes chosen in Settings other than dark.

Before -> after
Task path 3 -> 3 · Truth 3 -> 4 · Native fit 2 -> 4 · States 3 -> 3 · Access 2 -> 3 · Specificity 3 -> 3

Rewritten
- lib/i18n.ts "Недоступно" -> en "Unavailable", zh "不可用" (fee row showed Russian in English/Chinese)
- lib/i18n.ts new "Перейти к поиску" / "Skip to search" / "跳到搜索" (skip link)
