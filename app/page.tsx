'use client';
import { investigationStorage, privateInvestigation } from '../lib/investigation-storage';
import ResearchWorkspace from '../components/explorer/ResearchWorkspace';
import AMLPanel from '../components/explorer/AMLPanel';
import './globals.css';
import { version } from '../package.json';
import { csvCell } from '../lib/csv';
import './workspace.css';
import { useI18n, t as translate, tf, getLocale } from '../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  ArrowRight,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  HelpCircle,
  Layers,
  LayoutDashboard,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Wallet,
  X,
  ArrowLeftRight,
  RefreshCw,
  Command,
  Bookmark,
  ChartNoAxesCombined,
  Clock,
  GitBranch,
} from 'lucide-react';
import { TableTools, AddressAlerts, defaultFilters, type TableFilters } from '../components/explorer/ResearchTools';
import { filterTransactions } from '../lib/table-filters';
import { displayWalletAddress } from '../lib/wallet-address';
import { getExchangeLabel } from '../lib/exchanges';
import TransactionDrawer from '../components/explorer/TransactionDrawer';
import Hash from '../components/explorer/Hash';
import ExchangeBadge from '../components/explorer/ExchangeBadge';
import FullscreenExit from '../components/explorer/FullscreenExit';
import WalletAddress from '../components/explorer/WalletAddress';
import WalletGraph, { aliasKey } from '../components/explorer/WalletGraph';
import { mergeSolanaHistory } from '../lib/solana-history';
import { fetchExplorer } from '../lib/explorer-client';
import { largeTransfers, largeTransferRules } from '../lib/large-transfers';
import { transactionSample, TRANSACTIONS_PER_PAGE } from '../lib/transaction-sample';
import { mergeOlderHistory } from '../lib/history-pages';
import { HISTORY_MAX } from '../lib/transaction-sample';
import ServerWakeNotice from '../components/explorer/ServerWakeNotice';
import SeriesPlot from '../components/explorer/SeriesPlot';
import type { FeeQuote } from '../lib/network-fees';
import { MARKET_PERIODS, priceChange, balanceInUSD } from '../lib/market-data';
import HistoryPanel, { type HistoryEntry } from '../components/explorer/HistoryPanel';

import { chains, type Tx } from '../components/explorer/chains';
import { parseRoute, routeSearch, type AppRoute } from '../lib/app-route';
import { short, fmt, TransactionTime, PriceChange } from '../components/explorer/format';
import { useTheme } from '../components/explorer/useTheme';
import SettingsModal from '../components/explorer/SettingsModal';
import NetworkSwitcher from '../components/explorer/NetworkSwitcher';
import WorkspaceTabs from '../components/explorer/WorkspaceTabs';
import { useWorkspace } from '../components/explorer/useWorkspace';
import NetworkPanel from '../components/explorer/NetworkPanel';
export default function Home() {
  const [drawer, setDrawer] = useState<{ network: string; hash: string } | null>(null);
  const [tableFilters, setTableFilters] = useState<TableFilters>(defaultFilters);
  const [pendingProject, setPendingProject] = useState<any>(null);
  useEffect(() => {
    try {
      const f = JSON.parse(investigationStorage.getItem('blockradia-table-settings') || 'null');
      if (f && Array.isArray(f.hidden))
        setTableFilters({
          ...defaultFilters,
          hidden: f.hidden.filter((n: any) => Number.isInteger(n) && n >= 0 && n < 8).slice(0, 7),
        });
    } catch {}
  }, []);
  function changeTableFilters(f: TableFilters) {
    if (f.status !== tableFilters.status) setFilter('Все операции');
    setTableFilters(f);
    setPage(0);
    try {
      investigationStorage.setItem('blockradia-table-settings', JSON.stringify({ hidden: f.hidden }));
    } catch {}
  }
  function restoreProject(project: any) {
    cancelSearch();
    setNetwork(project.network);
    setPendingProject(project);
  }
  const [dateRevision, setDateRevision] = useState(0);
  const [dated, setDated] = useState<any>(null),
    [dateLoading, setDateLoading] = useState(false),
    [dateError, setDateError] = useState('');
  const refreshBusy = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const { language } = useI18n();
  // The URL holds the network and the open wallet or view, so reload, Back and shared links work.
  const initialRoute = useRef<AppRoute | null>(null);
  if (!initialRoute.current)
    initialRoute.current =
      typeof window === 'undefined'
        ? { network: 'bitcoin' }
        : parseRoute(
            window.location.search,
            chains.map((c) => c.id),
            'bitcoin',
          );
  const [network, setNetwork] = useState(initialRoute.current.network),
    [view, setView] = useState(initialRoute.current.view || 'Обзор'),
    [route, setRoute] = useState<{ q: string; kind: string } | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [overview, setOverview] = useState<any>(null),
    [query, setQuery] = useState(''),
    [result, setResult] = useState<any>(null),
    [olderLoading, setOlderLoading] = useState(false),
    [olderError, setOlderError] = useState(''),
    [searching, setSearching] = useState(false),
    [notice, setNotice] = useState(''),
    [period, setPeriod] = useState('30Д'),
    [tab, setTab] = useState('Транзакции'),
    [bookmarks, setBookmarks] = useState<any[]>([]),
    [mobile, setMobile] = useState(false),
    [filter, setFilter] = useState('Все операции'),
    [page, setPage] = useState(0),
    [settings, setSettings] = useState(false),
    [auto, setAuto] = useState(true),
    [market, setMarket] = useState<any>(null),
    [marketLoading, setMarketLoading] = useState(true),
    [marketError, setMarketError] = useState(''),
    [chartMode, setChartMode] = useState('price'),
    [history, setHistory] = useState<HistoryEntry[]>([]),
    [names, setNames] = useState<Record<string, string>>({}),
    [searchStage, setSearchStage] = useState(''),
    [elapsed, setElapsed] = useState(0),
    [searchMode] = useState('extended');
  const [chartStyle, setChartStyle] = useState('line');
  const [feeQuote, setFeeQuote] = useState<FeeQuote | null>(null),
    [feesLoading, setFeesLoading] = useState(true),
    [feesError, setFeesError] = useState('');
  const feeRequestId = useRef(0);
  const [canGoBack, setCanGoBack] = useState(false),
    restoringRoute = useRef(false),
    routeReady = useRef(false);
  const historyIndex = () =>
    typeof window.history.state?.blockradia === 'number' ? window.history.state.blockradia : 0;
  function goBack() {
    if (historyIndex() > 0) window.history.back();
  }
  useEffect(() => {
    // On load with a wallet in the URL, wait until that search sets the route instead of rewriting the entry.
    if (!routeReady.current && !route && initialRoute.current?.q) return;
    const target = routeSearch(
      route ? { network, q: route.q, kind: route.kind as AppRoute['kind'] } : { network, view },
    );
    const restoring = restoringRoute.current;
    restoringRoute.current = false;
    if (window.location.search !== target) {
      const url = window.location.pathname + target + window.location.hash;
      // The first sync and a restored entry replace; a user's navigation adds an entry Back can return to.
      if (!routeReady.current || restoring) window.history.replaceState({ blockradia: historyIndex() }, '', url);
      else window.history.pushState({ blockradia: historyIndex() + 1 }, '', url);
    } else if (!routeReady.current)
      window.history.replaceState({ blockradia: historyIndex() }, '', window.location.href);
    routeReady.current = true;
    setCanGoBack(historyIndex() > 0);
  }, [network, view, route?.q, route?.kind]);
  useEffect(() => {
    const restore = () => {
      const next = parseRoute(
        window.location.search,
        chains.map((c) => c.id),
        'bitcoin',
      );
      restoringRoute.current = true;
      setCanGoBack(historyIndex() > 0);
      if (next.network !== network) {
        pendingBookmark.current = next.q ? { q: next.q, kind: next.kind } : null;
        if (!next.q) setView(next.view || 'Обзор');
        setNetwork(next.network);
      } else if (next.q) {
        setQuery(next.q);
        search(next.q, next.kind, searchMode, true);
      } else openView(next.view || 'Обзор');
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  });
  useEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : language;
  }, [language]);
  const themeState = useTheme(persist);
  const input = useRef<HTMLInputElement>(null),
    requestId = useRef(0),
    marketId = useRef(0),
    searchId = useRef(0),
    pendingBookmark = useRef<any>(
      initialRoute.current?.q ? { q: initialRoute.current.q, kind: initialRoute.current.kind } : null,
    ),
    searchController = useRef<AbortController | null>(null),
    searchStarted = useRef(0);
  const chain = chains.find((c) => c.id === network)!;
  function persist(key: string, value: any) {
    try {
      investigationStorage.setItem(key, JSON.stringify(value));
    } catch {
      setNotice('Не удалось сохранить данные на диск');
    }
  }
  useEffect(() => {
    try {
      const legacy = (suffix: string) => ['chain', 'lens-', suffix].join('');
      const load = (key: string, fallback: string) => {
        const current = investigationStorage.getItem('blockradia-' + key);
        if (current !== null) return current;
        const old = investigationStorage.getItem(legacy(key));
        if (old !== null) {
          investigationStorage.setItem('blockradia-' + key, old);
          return old;
        }
        return fallback;
      };
      setBookmarks(JSON.parse(load('bookmarks', '[]')));
      setHistory(JSON.parse(load('history', '[]')));
      setNames(JSON.parse(load('names', '{}')));
    } catch {}
    const fn = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        input.current?.focus();
      }
      if (e.key === 'Escape' && !e.defaultPrevented && !document.fullscreenElement) {
        if (document.querySelector('.modal-backdrop')) {
          setSettings(false);
          return;
        }
        cancelSearch();
      }
    };
    window.addEventListener('keydown', fn);
    return () => {
      searchController.current?.abort();
      window.removeEventListener('keydown', fn);
    };
  }, []);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => setNotice(''), 3500);
      return () => clearTimeout(t);
    }
  }, [notice]);
  async function refreshFees() {
    const id = ++feeRequestId.current;
    setFeesLoading(true);
    setFeesError('');
    try {
      const data = await fetchExplorer(`/api/explorer?network=${network}&action=fees&refresh=1`, { timeoutMs: 14000 });
      if (!data.metrics?.length) throw Error('Fee data unavailable');
      if (id === feeRequestId.current) setFeeQuote(data);
    } catch {
      if (id === feeRequestId.current) setFeesError('Данные комиссий временно недоступны.');
    } finally {
      if (id === feeRequestId.current) setFeesLoading(false);
    }
  }
  async function refreshMarket() {
    const id = ++marketId.current;
    setMarketLoading(true);
    setMarketError('');
    try {
      const d = await fetchExplorer(
        `/api/explorer?network=${network}&action=market&period=${encodeURIComponent(period)}`,
        { timeoutMs: 16000 },
      );
      if (id === marketId.current) setMarket(d);
    } catch (e) {
      if (id === marketId.current) setMarketError((e as Error).message);
    } finally {
      if (id === marketId.current) setMarketLoading(false);
    }
  }
  async function refresh() {
    const id = ++requestId.current;
    setError('');
    setLoading(true);
    try {
      const d = await fetchExplorer(`/api/explorer?network=${network}&refresh=1`, { timeoutMs: 16000 });
      if (id === requestId.current) setOverview(d);
    } catch (e) {
      if (id === requestId.current) setError((e as Error).message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }
  useEffect(() => {
    setRoute(null);
    searchController.current?.abort();
    searchId.current++;
    setSearchStage('');
    setSearching(false);
    setResult(null);
    setPage(0);
    setQuery('');
    setOverview(null);
    setMarket(null);
    setFeeQuote(null);
    refreshFees();
    refresh();
    if (pendingBookmark.current) {
      const b = pendingBookmark.current;
      pendingBookmark.current = null;
      setQuery(b.q);
      search(b.q, b.kind);
    }
  }, [network]);
  useEffect(() => {
    if (!pendingProject) return;
    setResult({
      ...pendingProject.bundle,
      query: pendingProject.root,
      kind: 'address',
      graphSnapshot: pendingProject,
      workspaceId:
        pendingProject.workspaceId || (pendingProject.id ? network + ':project:' + pendingProject.id : undefined),
      workspaceName: pendingProject.name || pendingProject.bundle.workspaceName,
    });
    setQuery(pendingProject.root);
    setView('Обзор');
    setPendingProject(null);
  }, [network, pendingProject]);
  useEffect(() => {
    refreshMarket();
  }, [network, period]);
  useEffect(() => {
    const focus = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      document.querySelectorAll('[data-wallet]').forEach((element) => {
        const address = element.getAttribute('data-wallet') || '';
        const same =
          detail && detail.network === network && aliasKey(network, address) === aliasKey(network, detail.address);
        element.classList.toggle('is-address-focused', !!same);
      });
    };
    window.addEventListener('blockradia-wallet-focus', focus);
    return () => window.removeEventListener('blockradia-wallet-focus', focus);
  }, [network]);
  function openTransaction(hash: string, n = network) {
    setDrawer({ hash, network: n });
  }
  const displayNames = { ...result?.graphSnapshot?.names, ...names };
  const { workspaceTabs, graphSnapshots, openWorkspaceTab, closeWorkspaceTab } = useWorkspace({
    network,
    result,
    restoreProject,
    clearResult: () => {
      cancelSearch();
      setRoute(null);
      setResult(null);
      setQuery('');
    },
  });
  const historyAddress = result?.kind === 'address' ? result.query : '';
  const dateKey = network + ':' + historyAddress + ':' + tableFilters.from + ':' + tableFilters.to + ':' + dateRevision;
  useEffect(() => {
    setDated(null);
    setDateError('');
    setDateLoading(false);
    if (!tableFilters.from && !tableFilters.to) return;
    const start = tableFilters.from ? new Date(tableFilters.from + 'T00:00:00').getTime() : 0,
      end = tableFilters.to ? Math.min(Date.now(), new Date(tableFilters.to + 'T23:59:59.999').getTime()) : Date.now();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
      setDateError(translate('Проверьте диапазон дат.'));
      return;
    }
    const controller = new AbortController();
    setDateLoading(true);
    const timer = setTimeout(async () => {
      try {
        const data = await fetchExplorer(
          '/api/explorer?' +
            new URLSearchParams({
              network,
              action: 'history',
              refresh: '1',
              q: historyAddress,
              start: String(start),
              end: String(end),
            }),
          { signal: controller.signal, timeoutMs: 68000 },
        );
        if (!controller.signal.aborted) {
          setDated({ ...data, key: dateKey });
          setPage(0);
        }
      } catch (e) {
        if (!controller.signal.aborted) setDateError((e as Error).message);
      } finally {
        if (!controller.signal.aborted) setDateLoading(false);
      }
    }, 700);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [dateKey]);

  async function refreshVisibleTransactions() {
    if (refreshBusy.current || searching || dateLoading) return;
    if (tableFilters.from || tableFilters.to) {
      setDateRevision((v) => v + 1);
      return;
    }
    refreshBusy.current = true;
    setRefreshing(true);
    try {
      if (!result) {
        await refresh();
        return;
      }
      const id = searchId.current;
      try {
        const fresh = await fetchExplorer(
          `/api/explorer?network=${network}&action=${result.kind}&q=${encodeURIComponent(result.query)}&mode=${searchMode}&refresh=1`,
          { timeoutMs: network === 'solana' ? 68000 : 25000 },
        );
        if (id !== searchId.current) return;
        setResult((old: any) => {
          if (!old || old.query !== result.query) return old;
          const transactions = [
            ...new Map(
              [...(old.transactions || []), ...(fresh.transactions || [])].map((tx: any) => [tx.hash, tx]),
            ).values(),
          ].sort((a: any, b: any) => (Date.parse(b.timestamp || '') || 0) - (Date.parse(a.timestamp || '') || 0));
          const transfers = [
            ...new Map([...(old.transfers || []), ...(fresh.transfers || [])].map((tx: any) => [tx.id, tx])).values(),
          ];
          return { ...old, ...fresh, transactions, transfers, kind: old.kind, query: old.query, mode: old.mode };
        });
      } catch (e) {
        if (id === searchId.current) setNotice((e as Error).message);
      }
    } finally {
      refreshBusy.current = false;
      setRefreshing(false);
    }
  }
  useEffect(() => {
    if (!auto) return;
    let busy = false;
    const update = async () => {
      if (busy) return;
      busy = true;
      try {
        await Promise.all([
          searching ? Promise.resolve() : refreshVisibleTransactions(),
          refreshMarket(),
          refreshFees(),
        ]);
      } finally {
        busy = false;
      }
    };
    const t = setInterval(update, 60000);
    const focus = () => {
      if (document.visibilityState === 'visible') void update();
    };
    document.addEventListener('visibilitychange', focus);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', focus);
    };
  }, [auto, network, searching, result?.query, result?.kind, period, tableFilters.from, tableFilters.to, dateLoading]);
  function remember(address: string, kind: string, n = network) {
    const id = aliasKey(n, address) + ':' + kind,
      now = new Date().toISOString();
    setHistory((old) => {
      const exists = old.find((h) => h.id === id);
      const next = [
        {
          id,
          network: n,
          q: address,
          kind,
          firstAt: exists?.firstAt || now,
          lastAt: now,
          visits: (exists?.visits || 0) + 1,
        },
        ...old.filter((h) => h.id !== id),
      ].slice(0, 500);
      persist('blockradia-history', next);
      return next;
    });
  }
  function rename(n: string, address: string, name: string) {
    setNames((old) => {
      const next = { ...old };
      if (name) next[aliasKey(n, address)] = name.slice(0, 50);
      else delete next[aliasKey(n, address)];
      persist('blockradia-names', next);
      return next;
    });
    setNotice('Никнейм сохранён');
  }
  function cancelSearch() {
    searchController.current?.abort();
    searchId.current++;
    setSearching(false);
    setSearchStage('');
    setResult((old: any) =>
      old?.history_loading
        ? {
            ...old,
            history_loading: false,
            history_error: 'Загрузка истории отменена. Можно повторить.',
            coverage: 'Загрузка истории отменена. Баланс сохранён; связи ещё не получены.',
            warnings: [...(old.warnings || []), 'История загружена не полностью.'],
          }
        : old,
    );
  }
  useEffect(() => {
    if (!searching) return;
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - searchStarted.current) / 1000)), 500);
    return () => clearInterval(timer);
  }, [searching]);
  useEffect(() => {
    setOlderError('');
  }, [result?.query]);
  async function loadOlder() {
    const current = result;
    if (!current?.next_cursor || current.kind !== 'address' || olderLoading) return;
    const address = current.query,
      cursor = current.next_cursor;
    setOlderLoading(true);
    setOlderError('');
    try {
      const d = await fetchExplorer(
        `/api/explorer?network=${network}&action=address&q=${encodeURIComponent(address)}&cursor=${encodeURIComponent(cursor)}`,
        { timeoutMs: 30000 },
      );
      setResult((old: any) =>
        old && old.query === address && old.next_cursor === cursor ? mergeOlderHistory(old, d) : old,
      );
    } catch (e) {
      setOlderError((e as Error).message);
    } finally {
      setOlderLoading(false);
    }
  }
  const latestResult = useRef<any>(null);
  latestResult.current = result;
  /** Loads older pages until the history limit, so AML exposure covers more than the first sample. */
  async function loadFullHistory() {
    let current = result;
    if (!current?.next_cursor || current.kind !== 'address' || olderLoading) return;
    const address = current.query;
    setOlderLoading(true);
    setOlderError('');
    try {
      while (current?.next_cursor && (current.transactions?.length || 0) < HISTORY_MAX) {
        const cursor = current.next_cursor;
        const d = await fetchExplorer(
          `/api/explorer?network=${network}&action=address&q=${encodeURIComponent(address)}&cursor=${encodeURIComponent(cursor)}`,
          { timeoutMs: 30000 },
        );
        const latest = latestResult.current;
        // Stop if the user opened another wallet or the table loaded a page meanwhile.
        if (!latest || latest.query !== address || latest.next_cursor !== cursor) break;
        const merged = mergeOlderHistory(latest, d);
        latestResult.current = merged;
        setResult(merged);
        current = merged;
      }
    } catch (e) {
      setOlderError((e as Error).message);
    } finally {
      setOlderLoading(false);
    }
  }
  async function search(value = query, kind?: string, mode = searchMode, back = false) {
    const q = value.trim();
    if (!q) {
      input.current?.focus();
      return;
    }
    const action =
      kind ||
      ((
        network === 'solana'
          ? q.length > 44
          : network === 'ton'
            ? /^(0:|-1:)/.test(q) || q.length === 48
              ? false
              : true
            : /^(0x)?[a-fA-F0-9]{64}$/.test(q)
      )
        ? 'transaction'
        : 'address');
    setRoute({ q, kind: action });
    searchController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    const id = ++searchId.current;
    searchStarted.current = Date.now();
    setElapsed(0);
    setSearchStage(action === 'address' ? 'Получаем баланс кошелька' : 'Получаем транзакцию');
    setSearching(true);
    setError('');
    void refreshMarket();
    setResult(null);
    setPage(0);
    setView('Обзор');
    let initial: any = null;
    try {
      if (action === 'address') {
        const balance = await fetchExplorer(
          `/api/explorer?network=${network}&action=balance&q=${encodeURIComponent(q)}`,
          { signal: controller.signal, timeoutMs: 11000 },
        ).catch((e) => {
          if ((network !== 'solana' && network !== 'tron') || controller.signal.aborted) throw e;
          return {
            data: { hash: q, coin_balance: null },
            canonical_address: q,
            warnings: ['Баланс временно недоступен. Загружаем историю независимо от баланса.'],
          };
        });
        if (id !== searchId.current) return;
        const address = balance.canonical_address || q;
        initial = {
          ...balance,
          mode,
          kind: 'address',
          query: address,
          transactions: [],
          transfers: [],
          history_loading: true,
          coverage: 'Загружаем историю переводов из сети…',
        };
        setResult(initial);
        remember(address, 'address');
        setSearchStage('Баланс получен. Загружаем историю и связи');
        try {
          let before = '';
          const advanced = network === 'solana' && mode === 'extended';
          let accumulated: any = { ...initial, mode, transactions: [], transfers: [], warnings: [] };
          for (let batch = 0; batch < (advanced ? 7 : 1); batch++) {
            const d = await fetchExplorer(
              `/api/explorer?network=${network}&action=address&q=${encodeURIComponent(q)}&mode=${mode}&before=${encodeURIComponent(before)}`,
              { signal: controller.signal, timeoutMs: advanced ? 68000 : 24000 },
            );
            if (id !== searchId.current) return;
            accumulated =
              network === 'solana'
                ? { ...mergeSolanaHistory(accumulated, d), mode, kind: 'address', query: address }
                : {
                    ...d,
                    mode,
                    kind: 'address',
                    query: d.canonical_address || address,
                    transactions: [
                      ...new Map(
                        [...accumulated.transactions, ...(d.transactions || [])].map((t: any) => [t.hash, t]),
                      ).values(),
                    ],
                    transfers: [
                      ...new Map(
                        [...accumulated.transfers, ...(d.transfers || [])].map((t: any) => [t.id, t]),
                      ).values(),
                    ],
                    warnings: [...new Set([...accumulated.warnings, ...(d.warnings || [])])],
                  };
            initial = accumulated;
            if (advanced && d.missing_signatures?.length) {
              setResult({ ...accumulated, history_loading: true });
              setSearchStage('Повторно загружаем пропущенные транзакции');
              try {
                await new Promise((resolve) => setTimeout(resolve, 1500));
                if (controller.signal.aborted || id !== searchId.current) return;
                const recovery = await fetchExplorer(
                  '/api/explorer?network=solana&action=address&mode=extended&q=' +
                    encodeURIComponent(q) +
                    '&retry=' +
                    encodeURIComponent(d.missing_signatures.join(',')),
                  { signal: controller.signal, timeoutMs: 68000 },
                );
                if (id !== searchId.current) return;
                accumulated = { ...mergeSolanaHistory(accumulated, recovery), kind: 'address', query: address, mode };
                initial = accumulated;
              } catch (retryError) {
                if (controller.signal.aborted || id !== searchId.current) return;
              }
            }
            const sample = transactionSample(accumulated.transactions);
            const hashes = new Set(sample.map((t: any) => t.hash));
            accumulated = {
              ...accumulated,
              transactions: sample,
              transfers: accumulated.transfers.filter((t: any) => hashes.has(t.hash)),
            };
            initial = accumulated;
            const more = advanced && accumulated.transactions.length < 100 && d.next_before && batch < 6;
            setResult({
              ...accumulated,
              history_loading: !!more,
              coverage: `${accumulated.transactions.length} транзакций в выборке.${d.coverage ? ' ' + d.coverage : ''}`,
            });
            if (!more) break;
            before = d.next_before;
            setSearchStage(
              `Расширенный анализ: получено ${accumulated.transactions.length} транзакций, загружаем следующую страницу`,
            );
          }
        } catch (e) {
          if (id !== searchId.current || controller.signal.aborted) return;
          setResult({
            ...initial,
            history_loading: false,
            history_error: (e as Error).message,
            coverage:
              'Баланс получен. История временно недоступна; отсутствие связей не означает отсутствие переводов.',
            warnings: [...(initial.warnings || []), (e as Error).message],
          });
        }
      } else {
        const d = await fetchExplorer(
          `/api/explorer?network=${network}&action=transaction&q=${encodeURIComponent(q)}`,
          { signal: controller.signal, timeoutMs: network === 'solana' ? 38000 : 16000 },
        );
        if (id === searchId.current) {
          setResult({ ...d, kind: action, query: q });
          remember(q, action);
        }
      }
    } catch (e) {
      if (id === searchId.current && !controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (id === searchId.current) {
        setSearching(false);
        setSearchStage('');
        searchController.current = null;
      }
    }
  }
  function openEntry(b: any) {
    if (!chains.some((c) => c.id === b.network)) return;
    if (b.kind === 'transaction') {
      openTransaction(b.q, b.network);
      return;
    }
    setDrawer(null);
    setMobile(false);
    if (!chains.some((c) => c.id === b.network)) {
      setNotice('Эта сеть временно отключена. Сохранённые данные доступны в истории.');
      return;
    }
    if (b.network !== network) {
      pendingBookmark.current = b;
      setNetwork(b.network);
    } else {
      setQuery(b.q);
      search(b.q, b.kind);
    }
  }
  function save(q: string, kind = 'address') {
    const b = bookmarks.some((x) => x.q === q && x.network === network)
      ? bookmarks.filter((x) => !(x.q === q && x.network === network))
      : [...bookmarks, { q, network, kind }];
    setBookmarks(b);
    persist('blockradia-bookmarks', b);
    setNotice('Избранное обновлено');
  }
  async function copy(s: string) {
    try {
      await navigator.clipboard.writeText(s);
      setNotice('Скопировано');
    } catch {
      setNotice('Копирование недоступно в этом браузере');
    }
  }
  const walletLabel = (address?: string) => (
    <WalletAddress
      network={network}
      address={address}
      nickname={address ? displayNames[aliasKey(network, address)] : undefined}
      onOpen={(address) => search(address, 'address')}
      onCopy={copy}
    />
  );
  const stats = overview?.stats || {};
  const dateRequested = !!(tableFilters.from || tableFilters.to);
  const tableSource = dateRequested ? (dated?.key === dateKey ? dated : null) : result || overview;
  const txs: Tx[] = transactionSample(tableSource?.transactions || [], tableSource?.history_limit);
  const filtered = [...txs]
    .sort(
      (a, b) =>
        Number(b.status === 'pending') - Number(a.status === 'pending') ||
        (Date.parse(b.timestamp || '') || 0) - (Date.parse(a.timestamp || '') || 0),
    )
    .filter(
      (t) =>
        filter === 'Все операции' ||
        (filter === 'Успешные' ? ['ok', 'SUCCESS'].includes(t.status || '') : t.status === 'error'),
    );
  const matched = filterTransactions(filtered, tableFilters, {
    wallet: result?.kind === 'address' ? result.query : '',
    decimals: chain.dec,
    symbol: chain.symbol,
    normalize: (a) => (['ethereum', 'base', 'arbitrum', 'polygon', 'optimism'].includes(network) ? a.toLowerCase() : a),
    identity: (a) =>
      displayWalletAddress(network, a) +
      ' ' +
      (displayNames[aliasKey(network, a)] || '') +
      ' ' +
      (getExchangeLabel(network, a)?.label || ''),
  });
  const visibleTransactions = tab === 'Крупные переводы' ? largeTransfers(network, matched) : matched;
  const latestTransactionTime = txs.reduce<string | undefined>((latest, tx) => {
    const time = Date.parse(tx.timestamp || '');
    return Number.isFinite(time) && (!latest || time > Date.parse(latest)) ? tx.timestamp : latest;
  }, undefined);
  const largeRule = largeTransferRules[network];
  const marketRange = MARKET_PERIODS[period];
  const priceRows = market?.period === period ? market.chart || [] : [];
  const shortPeriod = ['1Ч', '4Ч'].includes(period);
  const exchangeCandles = market?.period === period && Array.isArray(market.ohlc) ? market.ohlc : undefined;
  const canPriceCandles = !!exchangeCandles?.length;
  const showPriceCandles = chartMode === 'price' && chartStyle === 'candles' && canPriceCandles;
  const percentChange =
    market?.period === period && Number.isFinite(market.change_percent)
      ? market.change_percent
      : priceChange(priceRows, market?.price);
  const walletBalanceUSD = balanceInUSD(result?.data?.coin_balance, chain.dec, market?.price);
  const chartRows = (chartMode === 'price' ? priceRows : overview?.chart || [])
    .slice()
    .sort((a: any, b: any) => a.date.localeCompare(b.date));
  const chart: number[] = chartRows
    .map((d: any) => Number(chartMode === 'price' ? d.value : (d.transactions_count ?? d.tx_count)))
    .filter(Number.isFinite);
  function exportCSV() {
    if (!visibleTransactions.length) {
      setNotice('Нет транзакций для экспорта');
      return;
    }
    const csv =
      '\uFEFFhash,from,to,value,token_amount,token_symbol,block,status,timestamp\n' +
      visibleTransactions
        .map((t) =>
          [
            t.hash,
            t.from?.hash || '',
            t.to?.hash || '',
            t.value ?? '',
            t.token_amount || '',
            t.token_symbol || '',
            t.block_number || '',
            t.status || '',
            t.timestamp || '',
          ]
            .map(csvCell)
            .join(','),
        )
        .join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })),
      a = document.createElement('a');
    a.href = url;
    a.download = `blockradia-${network}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const warnings = [
    ...(result?.warnings || overview?.warnings || []).filter(
      (w: string) => !(network === 'solana' && result && w.startsWith('Расшифровано ')),
    ),
    ...(marketError ? [marketError] : []),
    ...(market?.warning ? [market.warning] : []),
  ];
  const navItems: [any, string][] = [
    [LayoutDashboard, 'Обзор'],
    [Activity, 'Транзакции'],
    [Box, 'Блоки'],
    [Star, 'Избранное'],
    [Clock, 'История'],
  ];
  function openView(label: string) {
    cancelSearch();
    setRoute(null);
    setView(label);
    setResult(null);
    setPage(0);
    setMobile(false);
  }
  const statusDot = loading || error ? 'amber-dot' : 'green-dot';
  const statusText = loading
    ? translate('Подключение…')
    : error
      ? translate('Есть ошибки API')
      : translate('Данные из интернета');
  const showOverview = view === 'Обзор' && !result;
  const metricCards = [
    {
      label:
        stats.transactions_24h !== undefined
          ? 'Транзакции за сутки'
          : stats.total_transactions
            ? 'Всего транзакций'
            : 'Операции в выборке',
      value: fmt(stats.transactions_24h ?? stats.total_transactions ?? txs.length),
      icon: Activity,
      foot:
        stats.transactions_24h !== undefined
          ? overview.statistics_source + ' · ' + overview.stats_date
          : stats.total_transactions
            ? 'За всё время'
            : 'Реальные операции источника',
    },
    {
      label: network === 'solana' ? 'Текущий слот' : 'Последний блок',
      value: fmt(stats.total_blocks),
      icon: Box,
      foot: 'Основная сеть',
    },
    {
      label:
        stats.active_addresses_24h !== undefined
          ? 'Активные адреса за сутки'
          : stats.total_addresses
            ? 'Адресов в сети'
            : 'Участники выборки',
      value: fmt(
        stats.active_addresses_24h ??
          stats.total_addresses ??
          new Set(txs.flatMap((t) => [t.from?.hash, t.to?.hash]).filter(Boolean)).size,
      ),
      icon: Wallet,
      foot: overview?.addresses_date
        ? overview.statistics_source + ' · ' + overview.addresses_date
        : stats.total_addresses
          ? 'Проиндексированные адреса'
          : 'Уникальные отправители и получатели',
    },
  ];
  return (
    <div
      className="app-shell"
      onClick={(event) => {
        const link = (event.target as HTMLElement).closest?.('a');
        if (!link || network !== 'ton') return;
        const url = new URL(link.href);
        if (url.hostname !== 'tonviewer.com') return;
        const parts = url.pathname.split('/').filter(Boolean);
        if (!parts.length) return;
        const kind = parts[0] === 'transaction' ? 'transaction' : 'address';
        const address = decodeURIComponent(kind === 'transaction' ? parts[1] || '' : parts[0]);
        if (!address) return;
        event.preventDefault();
        setQuery(address);
        search(address, kind);
      }}
    >
      <a
        className="skip-link"
        href="#search"
        onClick={(event) => {
          event.preventDefault();
          input.current?.focus();
        }}
      >
        {translate('Перейти к поиску')}
      </a>
      <aside className="sidebar rail" aria-label={translate('РАБОЧЕЕ ПРОСТРАНСТВО')}>
        <a className="brand" href="/" aria-label="BlockRadia" title="BlockRadia">
          <span className="brand-mark">
            <Layers size={20} />
          </span>
          {privateInvestigation && <small className="private-badge">{translate('Приватно')}</small>}
        </a>
        <nav className="rail-nav">
          {navItems.map(([Icon, label]) => (
            <button
              key={label}
              className={
                view === label && !(label === 'Обзор' && result && view !== 'Обзор') ? 'nav-item active' : 'nav-item'
              }
              aria-current={view === label ? 'page' : undefined}
              title={translate(label)}
              onClick={() => openView(label)}
            >
              <Icon size={20} />
              <span className="nav-label">{translate(label)}</span>
              {label === 'Избранное' && bookmarks.length > 0 && <span className="count">{bookmarks.length}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item" title={translate('Настройки и данные')} onClick={() => setSettings(true)}>
            <Settings size={20} />
            <span className="nav-label">{translate('Настройки и данные')}</span>
          </button>
          <div className="side-footer" title={translate('Mainnet') + ' · v' + version}>
            <span className="green-dot" />
            <span>v{version}</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <a className="topbar-brand" href="/" aria-label="BlockRadia">
            blockradia<span className="brand-dot">.</span>
          </a>
          <NetworkSwitcher network={network} setNetwork={setNetwork} />
          <form
            className="search-box"
            onSubmit={(e) => {
              e.preventDefault();
              search();
            }}
          >
            <button
              type="button"
              className="icon-button search-back"
              disabled={!canGoBack}
              onClick={goBack}
              aria-label={translate('Назад')}
              title={translate('Назад')}
            >
              <ChevronLeft size={18} />
            </button>
            <Search size={18} className="search-icon" />
            <input
              id="search"
              ref={input}
              aria-label={translate('Адрес или хеш транзакции')}
              placeholder={translate('Поиск по адресу или хешу транзакции')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <kbd className="search-kbd" aria-hidden="true">
              <Command size={11} />K
            </kbd>
            <button
              className="search-submit"
              aria-label={translate('Найти адрес или транзакцию')}
              type="submit"
              disabled={searching}
            >
              {searching ? <RefreshCw className="spin" size={17} /> : <ArrowRight size={18} />}
            </button>
          </form>
          <div className="header-right">
            <span className="mainnet" title={statusText}>
              <span className={statusDot} />
              <span className="mainnet-text">{statusText}</span>
            </span>
            <FullscreenExit />
            <button
              className="icon-button"
              aria-label={translate('Информация')}
              title={translate('Источники и ограничения')}
              onClick={() => setSettings(true)}
            >
              <HelpCircle size={19} />
            </button>
          </div>
        </header>
        {workspaceTabs.length > 0 && (
          <WorkspaceTabs
            workspaceTabs={workspaceTabs}
            activeId={result?.query ? result.workspaceId || network + ':' + result.query : ''}
            names={names}
            openWorkspaceTab={openWorkspaceTab}
            closeWorkspaceTab={closeWorkspaceTab}
          />
        )}
        <main>
          {drawer && (
            <TransactionDrawer
              key={drawer.network + drawer.hash}
              network={drawer.network}
              hash={drawer.hash}
              names={names}
              onClose={() => setDrawer(null)}
              onCopy={copy}
              onWallet={(n, address) => openEntry({ network: n, q: address, kind: 'address' })}
            />
          )}
          <AddressAlerts
            network={network}
            address={result?.kind === 'address' ? result.query : undefined}
            onOpen={openEntry}
          />
          {!result && (
            <div className="page-heading">
              <div>
                <div className="eyebrow">
                  <span className="coin tiny" style={{ color: chain.color, background: chain.color + '1c' }}>
                    {chain.icon}
                  </span>
                  {chain.name}
                  <ChevronRight size={12} />
                  {translate(view)}
                </div>
                <h1>{view === 'Обзор' ? chain.name + ' ' + translate('mainnet') : translate(view)}</h1>
                <p>
                  {view === 'Обзор'
                    ? tf('Последние транзакции, блоки и цена {symbol} из публичных источников', {
                        symbol: chain.symbol,
                      })
                    : tf('{name}, основная сеть', { name: chain.name })}
                </p>
              </div>
              <div className="search-hint">
                <span>{translate('Пример')}</span>
                <button
                  className="link"
                  onClick={() => {
                    setQuery(chain.example);
                    search(chain.example, 'address');
                  }}
                >
                  {network === 'ethereum' ? 'vitalik.eth · ' : ''}
                  <Hash value={short(chain.example)} />
                </button>
                <span className="hint-right">
                  <ShieldCheck size={14} />
                  {translate('Только чтение, кошелёк не подключается')}
                </span>
              </div>
            </div>
          )}
          {network === 'solana' && !result && (
            <div className="solana-search-modes">
              <span className="solana-mode-icon">
                <GitBranch size={17} />
              </span>
              <div>
                <strong>{translate('Расширенный анализ Solana')}</strong>
                <p>
                  {translate(
                    'До 100 транзакций с переводами SOL и SPL. Данные появляются по мере загрузки. Анализ может занять несколько минут.',
                  )}
                </p>
              </div>
            </div>
          )}
          {searching && (
            <div className="search-progress" role="status">
              <RefreshCw size={17} className="spin" />
              <div>
                <strong>{translate(searchStage)}</strong>
                <small>
                  {network === 'solana' && searchMode === 'extended' && elapsed >= 8
                    ? translate(
                        'Расширенный поиск занимает больше времени: расшифровываем транзакции Solana. Уже полученные связи остаются на графе. ',
                      )
                    : ''}
                  {elapsed}
                  {translate('сек. · ожидание ограничено; при сбое можно повторить запрос')}
                </small>
              </div>
              <button onClick={cancelSearch}>
                {translate('Отменить')}
                <X size={14} />
              </button>
            </div>
          )}
          {(result?.history_error || result?.partial_history) && (
            <div className="history-retry" role="alert">
              <span>{translate(result.history_error || 'Часть истории временно недоступна. Повторите загрузку.')}</span>
              <button onClick={() => search(result.query, 'address')}>
                {translate('Повторить загрузку истории')}
                <RefreshCw size={14} />
              </button>
            </div>
          )}
          {error && (
            <div className="error-banner" role="alert">
              <HelpCircle size={18} />
              <div>
                <strong>{translate('Не удалось получить данные')}</strong>
                <span>
                  {translate(error)}
                  {translate('. Попробуйте ещё раз или выберите другую сеть.')}
                </span>
              </div>
              <button onClick={() => (query.trim() ? search(query) : refresh())}>{translate('Повторить поиск')}</button>
              <button aria-label={translate('Скрыть ошибку')} onClick={() => setError('')}>
                <X size={17} />
              </button>
            </div>
          )}
          {warnings.length > 0 && (
            <div className="info-banner">
              <ShieldCheck size={16} />
              <span>{translate(warnings.join(' '))}</span>
            </div>
          )}
          {result && (
            <section className="result-card">
              <div className="result-top">
                <span className="wallet-icon" style={{ color: chain.color, background: chain.color + '1c' }}>
                  {result.kind === 'address' ? <Wallet size={22} /> : <ArrowLeftRight size={22} />}
                </span>
                <div className="result-title">
                  <div className="eyebrow">
                    {chain.name}
                    <ChevronRight size={12} />
                    {result.kind === 'address' ? translate('Обзор адреса') : translate('Детали транзакции')}
                  </div>
                  <h1>
                    {result.kind === 'address'
                      ? displayNames[aliasKey(network, result.query)] || translate('Обзор адреса')
                      : translate('Детали транзакции')}
                  </h1>
                  <div className="result-hash">
                    <ExchangeBadge network={network} address={result.query} />
                    <code>
                      <Hash value={result.query} />
                    </code>
                    <button
                      aria-label={translate('Скопировать')}
                      className="icon-button"
                      onClick={() => copy(result.query)}
                    >
                      <Copy size={15} />
                    </button>
                    <button
                      aria-label={translate('В избранное')}
                      className={
                        bookmarks.some((b) => b.q === result.query && b.network === network)
                          ? 'icon-button starred'
                          : 'icon-button'
                      }
                      onClick={() => save(result.query, result.kind)}
                    >
                      <Star size={16} />
                    </button>
                  </div>
                </div>
                <div className="result-actions">
                  <a
                    className="ghost-button"
                    target="_blank"
                    rel="noreferrer"
                    href={`${chain.scan}/${network === 'ton' ? (result.kind === 'address' ? '' : 'transaction/') : result.kind === 'address' ? 'address/' : 'tx/'}${encodeURIComponent(result.query)}`}
                  >
                    {translate('Открыть в обозревателе')}
                    <ExternalLink size={14} />
                  </a>
                  <button
                    className="icon-button"
                    aria-label={translate('Закрыть результат')}
                    onClick={() => {
                      cancelSearch();
                      setResult(null);
                    }}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
              <div className="result-grid">
                <div className="result-stat primary">
                  <small>{result.kind === 'address' ? translate('Баланс') : translate('Статус')}</small>
                  <div className="balance-value-line">
                    <strong>
                      {result.kind === 'address'
                        ? `${fmt(result.data.coin_balance == null ? null : Number(result.data.coin_balance) / 10 ** chain.dec, 6)} ${chain.symbol}`
                        : result.data.status || '—'}
                    </strong>
                    {result.kind === 'address' && (
                      <span
                        className="balance-usd"
                        aria-label={translate('Баланс в USD')}
                        title={translate('Оценка по текущей цене основной монеты сети')}
                      >
                        {walletBalanceUSD === null
                          ? translate(marketLoading ? 'Загружаем курс USD…' : 'Оценка USD недоступна')
                          : walletBalanceUSD > 0 && walletBalanceUSD < 0.01
                            ? '< $0.01'
                            : '≈ $' +
                              walletBalanceUSD.toLocaleString(getLocale(), {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                      </span>
                    )}
                  </div>
                </div>
                <div className="result-stat">
                  <small>{result.kind === 'address' ? translate('Тип адреса') : translate('Блок')}</small>
                  <strong>
                    {result.kind === 'address'
                      ? result.data.is_contract === undefined
                        ? translate('Уточняется')
                        : result.data.is_contract
                          ? translate('Смарт-контракт')
                          : translate('Аккаунт')
                      : fmt(result.data.block_number)}
                  </strong>
                </div>
                <div className="result-stat">
                  <small>{result.kind === 'address' ? translate('Транзакции в ответе') : translate('Сумма')}</small>
                  <strong>
                    {result.kind === 'address'
                      ? result.history_loading
                        ? translate('Загружаем…')
                        : txs.length
                      : result.data.value !== undefined
                        ? `${fmt(Number(result.data.value) / 10 ** chain.dec, 6)} ${chain.symbol}`
                        : '—'}
                  </strong>
                </div>
                <div className="result-stat">
                  <small>{translate('Цена') + ' ' + chain.symbol}</small>
                  <strong>
                    {market?.price
                      ? '$' + fmt(market.price, chain.symbol === 'TRX' || chain.symbol === 'POL' ? 5 : 2)
                      : '—'}
                  </strong>
                  <PriceChange value={percentChange} period={period} />
                </div>
              </div>
            </section>
          )}
          {result?.kind === 'address' && (
            <WalletGraph
              key={(result.workspaceId || network + ':' + result.query) + ':' + (result.mode || searchMode)}
              network={network}
              root={result.query}
              bundle={result}
              names={displayNames}
              onName={(a, name) => rename(network, a, name)}
              onVisit={(a) => remember(a, 'address')}
              onProject={restoreProject}
              onSnapshot={(snapshot) => {
                graphSnapshots.current[result.workspaceId || network + ':' + result.query] = snapshot;
              }}
              scan={chain.scan}
            />
          )}
          {result?.kind === 'address' && (
            <div className="wallet-columns">
              <AMLPanel
                network={network}
                address={result.query}
                bundle={result}
                onVisit={(a) => remember(a, 'address')}
                onLoadFullHistory={loadFullHistory}
                historyExtending={olderLoading}
              />
              <ResearchWorkspace
                network={network}
                address={result.query}
                bundle={result}
                onOpen={(a) => remember(a, 'address')}
              />
            </div>
          )}
          {view === 'История' ? (
            <HistoryPanel
              entries={history}
              names={names}
              chains={chains}
              onOpen={openEntry}
              onName={rename}
              onRemove={(id) =>
                setHistory((old) => {
                  const next = old.filter((h) => h.id !== id);
                  persist('blockradia-history', next);
                  return next;
                })
              }
            />
          ) : view === 'Избранное' ? (
            <section className="panel bookmark-panel">
              <div className="section-heading">
                <h2>{translate('Сохранённые адреса и транзакции')}</h2>
                <Bookmark size={20} />
              </div>
              {!bookmarks.length ? (
                <div className="empty">
                  <Star size={35} />
                  <h3>{translate('Важное всегда под рукой')}</h3>
                  <p>{translate('Найдите адрес или транзакцию и нажмите ☆, чтобы сохранить.')}</p>
                  <small>{translate('Избранное хранится только в этом браузере.')}</small>
                </div>
              ) : (
                bookmarks.map((b, i) => (
                  <div className="bookmark-row" key={i}>
                    <span>{chains.find((c) => c.id === b.network)?.name}</span>
                    <code>{names[aliasKey(b.network, b.q)] || short(b.q)}</code>
                    <button
                      onClick={() => {
                        openEntry(b);
                      }}
                    >
                      {translate('Открыть')}
                      <ArrowUpRight size={14} />
                    </button>
                    <button
                      aria-label={translate('Удалить')}
                      onClick={() => {
                        const next = bookmarks.filter((_, j) => i !== j);
                        setBookmarks(next);
                        investigationStorage.setItem('blockradia-bookmarks', JSON.stringify(next));
                      }}
                    >
                      <X size={17} />
                    </button>
                  </div>
                ))
              )}
            </section>
          ) : (
            <>
              {showOverview && (
                <div className="overview-grid">
                  <NetworkPanel
                    chain={chain}
                    market={market}
                    marketLoading={marketLoading}
                    percentChange={percentChange}
                    period={period}
                    feeQuote={feeQuote}
                    feesLoading={feesLoading}
                    feesError={feesError}
                    sourceName={overview?.source_name}
                  />
                  <div className="metrics">
                    {metricCards.map((m, i) => (
                      <div className="metric" key={i}>
                        <div className="metric-title">{translate(m.label)}</div>
                        <strong>{loading ? '…' : translate(m.value)}</strong>
                        <div className="metric-foot">{translate(m.foot)}</div>
                      </div>
                    ))}
                  </div>
                  <section className="panel chart-panel">
                    <div className="section-heading">
                      <div>
                        <h2>
                          {chartMode === 'price'
                            ? translate('Цена') + ' ' + chain.symbol + ' / USD'
                            : translate('Активность сети')}
                          {chartMode === 'price' && <PriceChange value={percentChange} period={period} />}
                        </h2>
                        <p>
                          {chartMode === 'price'
                            ? translate('Исторические котировки') + ' · ' + (market?.source_name || 'DefiLlama')
                            : translate(overview?.activity_label || 'Операции из API сети')}
                        </p>
                      </div>
                      <div className="chart-mode segmented">
                        <button className={chartMode === 'price' ? 'active' : ''} onClick={() => setChartMode('price')}>
                          {translate('Цена')}
                        </button>
                        <button
                          className={chartMode === 'activity' ? 'active' : ''}
                          onClick={() => setChartMode('activity')}
                        >
                          {translate('Активность')}
                        </button>
                      </div>
                    </div>
                    {chartMode === 'price' && (
                      <div className="price-chart-toolbar">
                        <div className="segmented price-periods">
                          {Object.keys(MARKET_PERIODS).map((p) => (
                            <button
                              key={p}
                              className={period === p ? 'active' : ''}
                              aria-pressed={period === p}
                              onClick={() => setPeriod(p)}
                            >
                              {translate(p)}
                            </button>
                          ))}
                        </div>
                        <div className="chart-style-picker segmented">
                          {[
                            ['line', 'Линия'],
                            ['candles', 'Японские свечи'],
                          ].map(([style, label]) => (
                            <button
                              key={style}
                              aria-pressed={style === 'candles' ? showPriceCandles : !showPriceCandles}
                              className={(style === 'candles' ? showPriceCandles : !showPriceCandles) ? 'active' : ''}
                              disabled={style === 'candles' && !canPriceCandles && !marketLoading}
                              onClick={() => setChartStyle(style)}
                            >
                              {translate(label)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {chart.length > 0 ? (
                      <SeriesPlot
                        rows={chartRows.map((d: any) => ({
                          date: d.date,
                          value: Number(chartMode === 'price' ? d.value : (d.transactions_count ?? d.tx_count)),
                        }))}
                        price={chartMode === 'price'}
                        candles={showPriceCandles}
                        candleIntervalMs={marketRange.candleMs}
                        ohlc={exchangeCandles}
                      />
                    ) : (
                      <div className="chart-empty">
                        {(chartMode === 'price' ? marketLoading : loading) ? (
                          <>
                            <RefreshCw size={22} className="spin" />
                            {translate('Загружаем данные из интернета…')}
                          </>
                        ) : (
                          <>
                            <ChartNoAxesCombined size={26} />
                            {translate('В источнике пока нет данных для графика')}
                          </>
                        )}
                      </div>
                    )}
                    {showPriceCandles && (
                      <p className="chart-style-note">
                        {translate('Свеча')}:{' '}
                        {translate(market?.candle_interval_ms === 14400000 ? '4 часа' : marketRange.candleLabel)} ·{' '}
                        {translate(
                          market?.candle_kind === 'exchange'
                            ? 'Биржевые OHLC · Kraken'
                            : 'По доступным котировкам источника',
                        )}
                      </p>
                    )}
                    <div className="chart-bottom">
                      <span>
                        <i />
                        {chartMode === 'price' ? translate('Цена в USD') : translate('Транзакции')}
                      </span>
                      <small>
                        {chartMode === 'price'
                          ? (market?.source_name || 'DefiLlama') + ' · ' + translate('Реальные котировки')
                          : translate(overview?.activity_label || 'Публичный API')}
                      </small>
                    </div>
                  </section>
                </div>
              )}
              <section className="panel transactions-panel">
                {view !== 'Блоки' && (
                  <TableTools
                    value={tableFilters}
                    onChange={changeTableFilters}
                    rows={txs}
                    remoteDates={dateRequested}
                    resultCount={visibleTransactions.length}
                  />
                )}
                {view !== 'Блоки' && (
                  <style>
                    {tableFilters.hidden
                      .map(
                        (n) =>
                          `.transactions-panel table th:nth-child(${n + 1}),.transactions-panel table td:nth-child(${n + 1}){display:none}`,
                      )
                      .join('')}
                  </style>
                )}
                <div className="section-heading table-heading">
                  <div className="table-tabs">
                    {(view === 'Блоки' ? ['Блоки'] : ['Транзакции', 'Крупные переводы']).map((t) => (
                      <button
                        key={translate(t)}
                        className={view === 'Блоки' || tab === t ? 'active' : ''}
                        onClick={() => {
                          setTab(t);
                          setPage(0);
                        }}
                      >
                        {translate(t)}
                        {t === 'Транзакции' ? (
                          <span>{txs.length}</span>
                        ) : (
                          largeRule && (
                            <span>
                              &gt; {largeRule.minimum} {largeRule.symbol === 'TON' ? 'GRAM(TON)' : largeRule.symbol}
                            </span>
                          )
                        )}
                      </button>
                    ))}
                  </div>
                  <div className="table-actions">
                    <div className="transaction-freshness">
                      <small>
                        {translate('Проверено')} <TransactionTime value={tableSource?.fetched_at} />
                      </small>
                      {view !== 'Блоки' && (
                        <small>
                          {translate('Последняя в выборке')} <TransactionTime value={latestTransactionTime} />
                        </small>
                      )}
                    </div>
                    <button
                      className="icon-button"
                      aria-label={translate('Обновить данные')}
                      onClick={() => {
                        void refreshVisibleTransactions();
                        void refreshMarket();
                        void refreshFees();
                      }}
                    >
                      <RefreshCw size={15} className={loading || refreshing ? 'spin' : ''} />
                    </button>
                    <select
                      aria-label={translate('Фильтр транзакций')}
                      value={filter}
                      onChange={(e) => {
                        setFilter(e.target.value);
                        setPage(0);
                      }}
                    >
                      {['Все операции', 'Успешные', 'Ошибки'].map((f) => (
                        <option key={f} value={f}>
                          {translate(f)}
                        </option>
                      ))}
                    </select>
                    <button className="export-button" onClick={exportCSV}>
                      <Download size={14} /> CSV
                    </button>
                  </div>
                </div>
                {!dateRequested && tableSource && view !== 'Блоки' && (
                  <p className="table-coverage" role="status">
                    {tableSource.source_name && <strong>{tableSource.source_name} · </strong>}
                    {tableSource.history_loading
                      ? translate('Загрузка истории')
                      : tableSource.partial_history || tableSource.history_error
                        ? translate('Данные неполные. Часть операций могла не загрузиться.')
                        : translate('Выборка до 100 транзакций')}
                  </p>
                )}
                <div className="table-scroll">
                  {dateRequested && (
                    <div className="sample-filter-warning" role="status">
                      {dateLoading
                        ? translate('Загружаем до 100 транзакций за выбранные даты из блокчейна…')
                        : dateError || translate('Архив за выбранный период · ') + (dated?.source_name || '')}
                      {dateLoading && (
                        <button
                          className="export-button"
                          onClick={() => changeTableFilters({ ...tableFilters, from: '', to: '' })}
                        >
                          {translate('Отменить загрузку')}
                        </button>
                      )}
                      {dated?.partial_history && (
                        <p>
                          {translate(
                            'Источник ограничил архивную выборку. Часть операций или деталей могла не загрузиться.',
                          )}
                        </p>
                      )}
                    </div>
                  )}
                  <table>
                    <thead>
                      <tr>
                        {(view === 'Блоки'
                          ? ['Блок', 'Транзакций в выборке', 'Сеть', 'Источник']
                          : [
                              'Хеш транзакции',
                              'Дата и время',
                              'Метод',
                              'Блок',
                              'Отправитель',
                              'Получатель',
                              'Сумма',
                              'Статус',
                            ]
                        ).map((h) => (
                          <th key={translate(h)}>{translate(h)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {view === 'Блоки'
                        ? [...new Set(txs.map((t) => t.block_number).filter(Boolean))]
                            .slice(page * TRANSACTIONS_PER_PAGE, page * TRANSACTIONS_PER_PAGE + TRANSACTIONS_PER_PAGE)
                            .map((b) => (
                              <tr key={b}>
                                <td>
                                  <a target="_blank" rel="noreferrer" href={`${chain.scan}/block/${b}`}>
                                    {b} <ExternalLink size={11} />
                                  </a>
                                </td>
                                <td>{txs.filter((t) => t.block_number === b).length}</td>
                                <td>{chain.name}</td>
                                <td>{translate('Публичный API')}</td>
                              </tr>
                            ))
                        : visibleTransactions
                            .slice(page * TRANSACTIONS_PER_PAGE, page * TRANSACTIONS_PER_PAGE + TRANSACTIONS_PER_PAGE)
                            .map((t, i) => (
                              <tr key={t.hash + ':' + i}>
                                <td>
                                  <div className="hash-cell">
                                    <button className="link mono" onClick={() => openTransaction(t.hash)}>
                                      <Hash value={short(t.hash)} />
                                    </button>
                                    <button
                                      className="copy-mini"
                                      aria-label={translate('Скопировать хеш')}
                                      onClick={() => copy(t.hash)}
                                    >
                                      <Copy size={12} />
                                    </button>
                                  </div>
                                </td>
                                <td>
                                  <TransactionTime value={t.timestamp} />
                                </td>
                                <td>
                                  <span className="method">{t.method || 'Transaction'}</span>
                                </td>
                                <td>
                                  <a target="_blank" rel="noreferrer" href={`${chain.scan}/block/${t.block_number}`}>
                                    {t.block_number || '—'}
                                  </a>
                                </td>
                                <td>{walletLabel(t.from?.hash)}</td>
                                <td>
                                  <div className="to-cell">
                                    <ArrowRight size={12} />
                                    {walletLabel(t.to?.hash)}
                                  </div>
                                </td>
                                <td className="amount">
                                  {t.token_amount !== undefined
                                    ? fmt(t.token_amount, 6) + ' ' + t.token_symbol
                                    : t.value !== undefined
                                      ? fmt(Number(t.value) / 10 ** chain.dec, 6) + ' ' + chain.symbol
                                      : '—'}
                                </td>
                                <td>
                                  <span
                                    className={
                                      ['ok', 'SUCCESS'].includes(t.status || '')
                                        ? 'status success'
                                        : ['confirmed', 'pending'].includes(t.status || '')
                                          ? 'status neutral'
                                          : 'status failed'
                                    }
                                  >
                                    {['ok', 'SUCCESS'].includes(t.status || '') ? (
                                      <Check size={12} />
                                    ) : (
                                      <HelpCircle size={12} />
                                    )}
                                    <span>
                                      {['ok', 'SUCCESS'].includes(t.status || '')
                                        ? translate('Успешно')
                                        : t.status === 'confirmed'
                                          ? translate('В блоке')
                                          : t.status === 'pending'
                                            ? translate('Ожидает подтверждения')
                                            : t.status || translate('Неизвестно')}
                                    </span>
                                  </span>
                                </td>
                              </tr>
                            ))}
                    </tbody>
                  </table>
                  {!txs.length && (
                    <div className="empty table-empty">
                      {loading || searching || dateLoading ? (
                        <>
                          <RefreshCw size={25} className="spin" />
                          <p>{translate('Получаем данные блокчейна…')}</p>
                        </>
                      ) : (
                        <>
                          <Layers size={28} />
                          <p>
                            {dateError
                              ? dateError
                              : dateRequested
                                ? translate(
                                    'В выбранном периоде источник не вернул операций. Измените даты или повторите запрос.',
                                  )
                                : result?.history_error
                                  ? translate('История не получена. Повторите загрузку.')
                                  : network === 'solana'
                                    ? translate('Найдите адрес Solana, чтобы увидеть историю операций.')
                                    : translate('Нет доступных транзакций в этой выборке.')}
                          </p>
                          <button
                            onClick={() => {
                              void refreshVisibleTransactions();
                            }}
                          >
                            {translate('Повторить запрос')}
                          </button>
                          {dateRequested && (
                            <button onClick={() => changeTableFilters({ ...tableFilters, from: '', to: '' })}>
                              {translate('Сбросить даты')}
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setQuery(chain.example);
                              search(chain.example, 'address');
                            }}
                          >
                            {translate('Исследовать пример адреса')}
                            <ArrowRight size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {!!txs.length && !visibleTransactions.length && view !== 'Блоки' && (
                    <div className="empty">
                      {translate(
                        'В загруженной выборке нет операций по выбранным фильтрам. Измените или сбросьте фильтры.',
                      )}
                      <button
                        className="export-button"
                        onClick={() => changeTableFilters({ ...defaultFilters, hidden: tableFilters.hidden })}
                      >
                        {translate('Сбросить фильтры')}
                      </button>
                    </div>
                  )}
                </div>
                <div className="table-footer">
                  <span>
                    {view === 'Блоки'
                      ? translate('Блоки из загруженной выборки')
                      : tf('Показано {shown} из {total} операций', {
                          shown: Math.min(
                            page * TRANSACTIONS_PER_PAGE + TRANSACTIONS_PER_PAGE,
                            visibleTransactions.length,
                          ),
                          total: visibleTransactions.length,
                        })}
                  </span>
                  {tableSource === result && result?.kind === 'address' && result?.next_cursor && view !== 'Блоки' && (
                    <button className="load-older" disabled={olderLoading} onClick={loadOlder}>
                      {olderLoading ? <RefreshCw size={13} className="spin" /> : null}
                      {olderLoading
                        ? translate('Загружаем более старые операции…')
                        : translate('Загрузить более старые операции')}
                    </button>
                  )}
                  {olderError && (
                    <span className="load-older-error" role="alert">
                      {translate(olderError)}
                    </span>
                  )}
                  <div>
                    <button
                      aria-label={translate('Предыдущая страница')}
                      disabled={page === 0}
                      onClick={() => setPage((p) => p - 1)}
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <span>{page + 1}</span>
                    <button
                      aria-label={translate('Следующая страница')}
                      disabled={
                        (page + 1) * TRANSACTIONS_PER_PAGE >=
                        (view === 'Блоки' ? new Set(txs.map((t) => t.block_number)).size : visibleTransactions.length)
                      }
                      onClick={() => setPage((p) => p + 1)}
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}
          <ServerWakeNotice />
          <footer className="main-footer">
            <span>
              © {new Date().getFullYear()} BlockRadia <span className="footer-dot">·</span>
              {translate('Блокчейн становится понятнее.')}
            </span>
            <button onClick={() => setSettings(true)}>
              {translate('Источники и ограничения')}
              <ArrowUpRight size={12} />
            </button>
          </footer>
        </main>
      </div>
      {notice && (
        <div className="toast" role="status">
          <Check size={17} />
          {translate(notice)}
        </div>
      )}
      {settings && (
        <SettingsModal onClose={() => setSettings(false)} auto={auto} setAuto={setAuto} themeState={themeState} />
      )}
    </div>
  );
}
