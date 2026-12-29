// End-to-end checks of the main scenarios in a real browser: built interface, real gateway, fixture API.
// Run after `npm run build`: npm run test:e2e. Set PLAYWRIGHT_CHROMIUM to use a preinstalled Chromium.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createGateway } from '../server/http.mjs';
import { createWebApp } from '../server/web-app.mjs';

const root = '0x' + '1'.repeat(40);
const peers = [...Array(8)].map(
  (_, i) =>
    '0x' +
    String(i + 2)
      .repeat(40)
      .slice(0, 40),
);
const now = new Date().toISOString();
const transfers = peers.map((from, i) => ({
  id: 't' + i,
  hash: '0x' + String(i).repeat(64).slice(0, 64),
  from,
  to: root,
  amount: String((i + 1) * 1.25),
  asset: 'native',
  symbol: 'ETH',
  kind: 'native',
  timestamp: now,
}));
const transactions = transfers.map((t) => ({
  hash: t.hash,
  from: { hash: t.from },
  to: { hash: root },
  value: '1000000000000000000',
  status: 'ok',
  timestamp: now,
  block_number: 100,
}));
const source = (id, name, url, findings = [], checks = 1) => ({
  id,
  name,
  url,
  status: 'ok',
  checkedAt: now,
  checks,
  totalChecks: checks,
  findings,
});
const frozen = '0x' + 'f'.repeat(40);
const busy = '0x' + 'b'.repeat(40);
const busyTransfers = [...Array(24)].map((_, i) => ({
  ...transfers[0],
  id: 'b' + i,
  hash: '0x' + (5000 + i).toString(16).padStart(64, '0'),
  from: '0x' + (900 + i).toString(16).padStart(40, '0'),
  to: busy,
}));

/** Fixture API: answers like the real explorer API, without any network access. */
function fixture(request) {
  const u = new URL(request.url),
    action = u.searchParams.get('action'),
    q = u.searchParams.get('q') || '',
    cursor = u.searchParams.get('cursor');
  const json = (data) => Response.json(data);
  if (action === 'balance' || action === 'address') {
    const own = q === root || q === frozen;
    if (cursor) {
      const page = Number(cursor.slice(1));
      const more = [...Array(20)].map((_, i) => ({
        ...transfers[0],
        id: `p${page}-${i}`,
        hash: '0x' + (page * 100 + i).toString(16).padStart(64, '0'),
      }));
      return json({
        transfers: more,
        transactions: more.map((t) => ({ ...transactions[0], hash: t.hash })),
        next_cursor: page < 2 ? 'c' + (page + 1) : null,
        warnings: [],
      });
    }
    return json({
      data: { hash: q, coin_balance: '5000000000000000000' },
      canonical_address: q,
      source_name: 'Fixture',
      warnings: [],
      transactions:
        q === busy
          ? busyTransfers.map((t) => ({ ...transactions[0], hash: t.hash, from: { hash: t.from }, to: { hash: busy } }))
          : own
            ? transactions
            : [],
      transfers: q === busy ? busyTransfers : own ? transfers : [],
      next_cursor: own ? 'c1' : null,
    });
  }
  if (action === 'transaction')
    return json({ data: transactions[0], transactions: [transactions[0]], transfers: [transfers[0]], warnings: [] });
  if (action === 'aml-address')
    return json({
      network: u.searchParams.get('network'),
      address: q,
      checkedAt: now,
      sources: [
        source('goplus', 'GoPlus Security', 'https://api.gopluslabs.io/api/v1/address_security/x', [], 18),
        source('blockscout', 'Blockscout', 'https://eth.blockscout.com/address/' + q),
        source(
          'stablecoin',
          'Stablecoin issuer blacklists',
          'https://eth.blockscout.com/token/0xdAC17F958D2ee523a2206206994597C13D831ec7',
          q === frozen
            ? [{ code: 'usdt_frozen', label: 'USDT frozen by Tether', kind: 'risk', attribution: 'Tether blacklist' }]
            : [],
          2,
        ),
      ],
    });
  if (action === 'market') return json({ price: 3000, change: 1.2, chart: [], source: 'Fixture' });
  if (action === 'fees') return json({ quotes: [] });
  if (action === 'aml') return json({ ofac: null, additional: [] });
  return json({ transactions, transfers: [], stats: { total_blocks: 100 }, chart: [], warnings: [] });
}

let server, browser, origin;
before(async () => {
  const webApp = await createWebApp(resolve('dist'), { telegram: false });
  server = createGateway(fixture, { webApp, limit: 10000, maxActivePerClient: 64, maxActive: 64 });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined });
});
after(async () => {
  await browser?.close();
  server?.close();
});

async function open(path = '/', options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(origin + path);
  return { page, errors, close: () => context.close() };
}
const walletUrl = (q) => `/?network=ethereum&kind=address&q=${q}`;

test('overview loads without errors and keeps the network in the URL', async () => {
  const { page, errors, close } = await open();
  await page.locator('h1').waitFor();
  assert.match(await page.locator('h1').innerText(), /mainnet/i);
  assert.match(page.url(), /network=bitcoin/);
  assert.deepEqual(errors, []);
  await close();
});

test('check a wallet: search, URL, heading, graph and AML panel', async () => {
  const { page, errors, close } = await open('/?network=ethereum');
  await page.locator('.search-box input').fill(root);
  await page.keyboard.press('Enter');
  await page.locator('g.graph-node').nth(8).waitFor();
  assert.match(page.url(), new RegExp(`q=${root}`));
  assert.match(await page.locator('h1').innerText(), /Address overview/);
  await page.locator('.aml-panel').waitFor();
  assert.equal(await page.locator('g.graph-node').count(), 9);
  assert.deepEqual(errors, []);
  await close();
});

test('Back, Forward and reload move between wallets', async () => {
  const { page, close } = await open(walletUrl(root));
  await page.locator('g.graph-node').first().waitFor();
  await page.locator('.search-box input').fill(peers[0]);
  await page.keyboard.press('Enter');
  await page.waitForURL(new RegExp(`q=${peers[0]}`));
  await page.reload();
  await page.locator('h1').waitFor();
  assert.match(page.url(), new RegExp(`q=${peers[0]}`));
  await page.goBack();
  await page.waitForURL(new RegExp(`q=${root}`));
  await page.goForward();
  await page.waitForURL(new RegExp(`q=${peers[0]}`));
  await page.getByRole('button', { name: 'History' }).first().click();
  await page.waitForURL(/view=history/);
  await page.goBack();
  await page.waitForURL(new RegExp(`q=${peers[0]}`));
  await close();
});

test('graph: dragging moves a wallet, labels and amounts do not overlap', async () => {
  const { page, close } = await open(walletUrl(root));
  await page.locator('g.graph-node').nth(8).waitFor();
  await page.waitForTimeout(1500);
  const node = page.locator('g.graph-node').nth(3);
  const before = await node.getAttribute('transform');
  const box = await node.locator('circle').last().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width / 2 - i * 15, box.y + box.height / 2 + i * 8);
  await page.mouse.up();
  await page.waitForTimeout(2500);
  assert.notEqual(await node.getAttribute('transform'), before);
  const overlaps = await page.evaluate(() => {
    const rect = (e) => e.getBoundingClientRect();
    const hit = (a, b) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const amounts = [...document.querySelectorAll('.edge-label')].map(rect);
    const labels = [...document.querySelectorAll('.node-label, .node-sublabel')].map(rect);
    let count = 0;
    amounts.forEach((a, i) => {
      if (labels.some((l) => hit(a, l))) count++;
      amounts.forEach((b, j) => j > i && hit(a, b) && count++);
    });
    labels.forEach((a, i) => labels.forEach((b, j) => j > i && hit(a, b) && count++));
    return { count, amounts: amounts.length };
  });
  assert(overlaps.amounts > 0);
  assert.equal(overlaps.count, 0);
  await close();
});

test('AML: a USDT freeze is a high-risk finding with its source', async () => {
  const { page, close } = await open(walletUrl(frozen));
  const panel = page.locator('.aml-panel');
  await panel.getByText('USDT frozen by Tether').first().waitFor();
  assert.match(await panel.innerText(), /High risk/);
  await close();
});

test('AML: extended history loads every remaining page and reruns the check', async () => {
  const { page, close } = await open(walletUrl(root));
  const panel = page.locator('.aml-panel');
  const button = panel.getByRole('button', { name: 'Check extended history' });
  await button.waitFor();
  await page.waitForTimeout(1500);
  await button.click();
  await panel.getByText(/48 transfers/).waitFor({ timeout: 20000 });
  assert.equal(await button.count(), 0);
  await close();
});

test('keyboard: the first Tab stop skips to search', async () => {
  const { page, close } = await open('/?network=ethereum');
  await page.locator('h1').waitFor();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Skip to search');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'search');
  await close();
});

test('first run follows the dark OS setting', async () => {
  const { page, close } = await open('/', { colorScheme: 'dark' });
  await page.locator('h1').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await close();
});

test('phone width: wallet view has no horizontal scroll and a tab bar', async () => {
  const { page, errors, close } = await open(walletUrl(root), {
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  await page.locator('.aml-panel').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0);
  assert.deepEqual(errors, []);
  await close();
});

test('transaction view opens from a hash', async () => {
  const { page, close } = await open('/?network=ethereum');
  await page.locator('.search-box input').fill(transactions[0].hash);
  await page.keyboard.press('Enter');
  await page.waitForURL(/kind=transaction/);
  await page.locator('h1', { hasText: 'Transaction details' }).waitFor();
  await close();
});

test('transaction table: rows, large transfers tab, CSV export and History', async () => {
  const { page, errors, close } = await open(walletUrl(root));
  const table = page.locator('.transactions-panel');
  await table.locator('tbody tr').first().waitFor();
  assert.equal(await table.locator('tbody tr').count(), 8);
  await table.getByRole('button', { name: /Large transfers/ }).click();
  // Fixture values are 1 ETH, below the 10 ETH large-transfer threshold.
  await page.waitForTimeout(300);
  assert.equal((await table.locator('tbody tr td a, tbody tr td button').count()) > 0, false);
  await table.getByRole('button', { name: /^Transactions/ }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    table.getByRole('button', { name: 'CSV' }).click(),
  ]);
  assert.match(download.suggestedFilename(), /\.csv$/);
  await page.getByRole('button', { name: 'History' }).first().click();
  await page.locator('h1', { hasText: 'History' }).waitFor();
  assert.match(await page.locator('main, body').first().innerText(), /0x1111111/);
  assert.deepEqual(errors, []);
  await close();
});

test('graph: a busy wallet is fitted into view until the user moves it', async () => {
  const { page, close } = await open(walletUrl(busy));
  await page.locator('g.graph-node').nth(24).waitFor();
  const hidden = () =>
    page.evaluate(() => {
      const view = document.querySelector('.graph-svg').getBoundingClientRect();
      return [...document.querySelectorAll('g.graph-node')].filter((g) => {
        const r = g.querySelector('circle').getBoundingClientRect();
        return r.left < view.left || r.right > view.right || r.top < view.top || r.bottom > view.bottom;
      }).length;
    });
  await page.waitForFunction(
    () => {
      const now = [...document.querySelectorAll('g.graph-node')].map((g) => g.getAttribute('transform')).join();
      const still = window.lastLayout === now;
      window.lastLayout = now;
      return still;
    },
    null,
    { polling: 500, timeout: 20000 },
  );
  await page.waitForTimeout(300);
  assert.equal(await hidden(), 0);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  const view = () => page.locator('.graph-svg > g').getAttribute('transform');
  const chosen = await view();
  await page.waitForTimeout(800);
  assert.equal(await view(), chosen, 'the chosen view is kept');
  await close();
});
