'use client';
import { useI18n, t as translate, getLocale, tf } from '../../lib/i18n';
import { useWords } from './ResearchTools';
import Investigations from './Investigations';
import TransferDetails from './TransferDetails';
import { downloadReportPDF } from '../../lib/pdf-download';
import ExchangeBadge from './ExchangeBadge';
import { getExchangeLabel } from '../../lib/exchanges';
import { fetchExplorer } from '../../lib/explorer-client';
import {
  getBridgeLabel,
  ownershipHints,
  outgoingAssets,
  timeBounds,
  traceTargets,
  visibleAt,
} from '../../lib/graph-analysis';
import { useEffect, useMemo, useRef, useState } from 'react';
import { stepPhysics, type Velocity } from '../../lib/graph-physics';
import { placeEdgeLabels } from '../../lib/graph-labels';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Expand,
  GitBranch,
  LoaderCircle,
  Minus,
  Plus,
  RefreshCw,
  Route,
  Save,
  Search,
  Wallet,
  X,
} from 'lucide-react';
const TRACE_WIDTH = 4,
  TRACE_FETCH_LIMIT = 15;
const NETWORK_NAMES: Record<string, string> = {
  ethereum: 'Ethereum',
  arbitrum: 'Arbitrum',
  optimism: 'OP Mainnet',
  base: 'Base',
  polygon: 'Polygon',
  multichain: 'multichain',
};
const day = (time: number) =>
  new Date(time).toLocaleDateString(getLocale(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
export type Transfer = {
  id: string;
  hash: string;
  from: string;
  to: string;
  amount: string;
  symbol: string;
  asset: string;
  timestamp?: string;
  kind: string;
  co_inputs?: string[];
};
type Node = { id: string; address: string; x: number; y: number };
const short = (s: string) => (s.length > 22 ? s.slice(0, 9) + '…' + s.slice(-7) : s);
export const addressKey = (network: string, address: string) =>
  ['ethereum', 'base', 'arbitrum', 'polygon', 'optimism'].includes(network) ? address.toLowerCase() : address;
export const aliasKey = (network: string, address: string) => network + ':' + addressKey(network, address);
function sum(values: string[]) {
  const decimals = Math.min(36, Math.max(0, ...values.map((v) => (v.split('.')[1] || '').length)));
  try {
    const b = values
      .reduce((s, v) => {
        const [whole, frac = ''] = v.split('.');
        return s + BigInt(whole + frac.padEnd(decimals, '0').slice(0, decimals));
      }, BigInt(0))
      .toString()
      .padStart(decimals + 1, '0');
    return decimals ? b.slice(0, -decimals) + '.' + b.slice(-decimals) : b;
  } catch {
    return '0';
  }
}
function number(s: string) {
  return Number(s).toLocaleString(getLocale(), { maximumFractionDigits: 6 });
}
export default function WalletGraph({
  network,
  root,
  bundle,
  names,
  onName,
  onVisit,
  onProject,
  onSnapshot,
  scan,
}: {
  network: string;
  root: string;
  bundle: any;
  names: Record<string, string>;
  onName: (address: string, name: string) => void;
  onVisit: (address: string, data: any) => void;
  onProject: (data: any) => void;
  onSnapshot?: (data: any) => void;
  scan: string;
}) {
  useI18n();
  const w = useWords();
  const undoStack = useRef<any[]>([]),
    stateRef = useRef<any>(null),
    restoredSnapshot = useRef<any>(null),
    initialFit = useRef(false);
  const [undoCount, setUndoCount] = useState(0),
    [pinned, setPinned] = useState<string[]>(bundle.graphSnapshot?.pinned || []);
  const [graphFullscreen, setGraphFullscreen] = useState(false);
  const fullscreenLabel = graphFullscreen ? translate('Выйти из полноэкранного режима') : translate('Полный экран');
  useEffect(() => {
    const changed = () => setGraphFullscreen(document.fullscreenElement === panel.current);
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !panel.current || document.fullscreenElement !== panel.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) void toggleGraphFullscreen();
    };
    document.addEventListener('fullscreenchange', changed);
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      window.removeEventListener('keydown', escape, true);
    };
  }, []);
  async function toggleGraphFullscreen() {
    try {
      if (document.fullscreenElement === panel.current) {
        const controls = (window as Window & { blockradiaWindow?: { exitFullscreen: () => void } }).blockradiaWindow;
        try {
          await document.exitFullscreen();
        } catch (error) {
          if (controls) controls.exitFullscreen();
          else throw error;
        }
      } else await panel.current?.requestFullscreen();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const canonical = addressKey(network, root),
    svg = useRef<SVGSVGElement>(null),
    alive = useRef(true),
    drag = useRef<any>(null),
    panel = useRef<HTMLDivElement>(null),
    expandController = useRef<AbortController | null>(null),
    velocities = useRef<Record<string, Velocity>>({}),
    frame = useRef(0),
    lastFrame = useRef(0),
    nodesRef = useRef<Record<string, Node>>({}),
    pinnedRef = useRef<string[]>([]);
  const [nodes, setNodes] = useState<Record<string, Node>>(bundle.graphSnapshot?.nodes || {}),
    [transfers, setTransfers] = useState<Transfer[]>(bundle.graphSnapshot?.transfers || []),
    [selected, setSelected] = useState(canonical),
    [edgeId, setEdgeId] = useState(''),
    [expanded, setExpanded] = useState<string[]>(bundle.graphSnapshot?.expanded || []),
    [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [warnings, setWarnings] = useState<string[]>([]),
    [zoom, setZoom] = useState<number>(bundle.graphSnapshot?.zoom || 1),
    [pan, setPan] = useState(bundle.graphSnapshot?.pan || { x: 0, y: 0 }),
    [nickname, setNickname] = useState(''),
    [filter, setFilter] = useState('all'),
    [focusText, setFocusText] = useState(''),
    [limits, setLimits] = useState(false);
  const [timeRange, setTimeRange] = useState<{
      from: number;
      to: number;
    } | null>(null),
    [traceHops, setTraceHops] = useState(2),
    [traceMin, setTraceMin] = useState(''),
    [traceAsset, setTraceAsset] = useState(''),
    [traceStatus, setTraceStatus] = useState('');
  const bounds = useMemo(() => timeBounds(transfers), [transfers]);
  const hints = useMemo(
    () =>
      ownershipHints(network, transfers, {
        present: (a) => !!nodes[a],
        loaded: (a) => expanded.includes(a) && !getBridgeLabel(network, a),
        ignoreFunder: (a) => !!getExchangeLabel(network, a),
      }),
    [transfers, nodes, network, expanded],
  );
  useEffect(() => {
    const state = { nodes, transfers, expanded, zoom, pan, pinned };
    stateRef.current = state;
    onSnapshot?.(state);
  }, [nodes, transfers, expanded, zoom, pan, pinned]);
  function focusNode(id: string) {
    const node = nodes[id];
    if (!node) return;
    setSelected(id);
    setEdgeId('');
    setPan({ x: 500 - node.x * zoom, y: 280 - node.y * zoom });
  }
  function undoExpansion() {
    expandController.current?.abort();
    const previous = undoStack.current.pop();
    if (!previous) return;
    setNodes(previous.nodes);
    setTransfers(previous.transfers);
    setExpanded(previous.expanded);
    setZoom(previous.zoom);
    setPan(previous.pan);
    setPinned(previous.pinned || []);
    setSelected(canonical);
    setEdgeId('');
    setBusy('');
    setUndoCount(undoStack.current.length);
  }
  const label = (address: string) =>
    names[aliasKey(network, address)] ||
    getExchangeLabel(network, address)?.label ||
    getBridgeLabel(network, address)?.name ||
    short(address);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      expandController.current?.abort();
    };
  }, []);
  useEffect(() => {
    const saved = bundle.graphSnapshot;
    if (saved && restoredSnapshot.current !== saved) {
      restoredSnapshot.current = saved;
      setNodes(saved.nodes || {});
      setTransfers(saved.transfers || []);
      setExpanded(saved.expanded || []);
      setZoom(saved.zoom || 1);
      setPan(saved.pan || { x: 0, y: 0 });
      setPinned(saved.pinned || []);
      setSelected(addressKey(network, root));
      setEdgeId('');
    } else if (!saved) merge(root, bundle, Object.keys(nodes).length === 0);
  }, [bundle]);
  useEffect(() => {
    if (Object.keys(nodes).length && !bundle.graphSnapshot && !initialFit.current) {
      initialFit.current = true;
      fit();
    }
  }, [Object.keys(nodes).length]);
  useEffect(() => {
    setNickname(names[aliasKey(network, nodes[selected]?.address || root)] || '');
  }, [selected, names, nodes[selected]?.address]);
  function merge(address: string, data: any, initial = false) {
    const center = addressKey(network, address),
      received: Transfer[] = (data.transfers || [])
        .map((t: Transfer) => ({
          ...t,
          timestamp: t.timestamp || (data.transactions || []).find((tx: any) => tx.hash === t.hash)?.timestamp,
        }))
        .filter(
          (t: any) =>
            t.from &&
            t.to &&
            Number(t.amount) > 0 &&
            !(Array.isArray(t.co_inputs) && addressKey(network, t.from) !== center),
        );
    setTransfers((old) => [...new Map([...old, ...received].map((t) => [t.id, t])).values()].slice(0, 800));
    setNodes((old) => {
      const next = { ...old };
      if (!next[center]) next[center] = { id: center, address, x: 500, y: 285 };
      const c = next[center];
      const addresses = [...new Set(received.flatMap((t) => [t.from, t.to]))];
      const missing = addresses.filter((a) => !next[addressKey(network, a)]);
      missing.slice(0, Math.max(0, 180 - Object.keys(next).length)).forEach((a, i) => {
        const ring = Math.floor(i / 14),
          index = i % 14,
          count = Math.min(14, missing.length - ring * 14);
        const angle = (index / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2 + ring * 0.2;
        const r = initial ? 140 + ring * 115 : 125 + ring * 100;
        const id = addressKey(network, a);
        let x = c.x + Math.cos(angle) * r,
          y = c.y + Math.sin(angle) * r;
        for (let step = 1; step < 24 && Object.values(next).some((n) => Math.hypot(n.x - x, n.y - y) < 90); step++) {
          const turn = angle + step * 0.45,
            radius = r + Math.floor(step / 7) * 80;
          x = c.x + Math.cos(turn) * radius;
          y = c.y + Math.sin(turn) * radius;
        }
        next[id] = { id, address: a, x, y };
      });
      if (missing.length + Object.keys(old).length > 180) setLimits(true);
      return next;
    });
    if (!data.history_loading && !data.history_error && !data.partial_history)
      setExpanded((old) => [...new Set([...old, center])]);
    setWarnings(data.warnings || []);
  }
  async function expand(address: string) {
    const key = addressKey(network, address);
    if (expanded.includes(key)) return;
    expandController.current?.abort();
    const controller = new AbortController();
    expandController.current = controller;
    setBusy(key);
    setError('');
    try {
      const d = await fetchExplorer(
        `/api/explorer?network=${network}&action=address&q=${encodeURIComponent(address)}&mode=${bundle.mode || 'direct'}`,
        { signal: controller.signal, timeoutMs: bundle.mode === 'extended' ? 68000 : 24000 },
      );
      if (!alive.current || expandController.current !== controller) return;
      undoStack.current.push(stateRef.current);
      undoStack.current = undoStack.current.slice(-20);
      setUndoCount(undoStack.current.length);
      merge(address, d);
      onVisit(d.canonical_address || address, d);
      if (!d.transfers?.length)
        setError(
          'Источник не вернул переводов для этого узла. Отсутствие связей в выборке не означает отсутствие истории.',
        );
    } catch (e) {
      if (alive.current && expandController.current === controller && !controller.signal.aborted)
        setError((e as Error).message);
    } finally {
      if (alive.current && expandController.current === controller) setBusy('');
    }
  }
  async function trace(start: string) {
    if (busy || bundle.history_loading) return;
    const assets = outgoingAssets(network, transfers, start),
      asset = assets.some((a) => a.asset === traceAsset) ? traceAsset : assets[0]?.asset;
    if (!asset && expanded.includes(addressKey(network, start))) {
      setError(w('У этого кошелька нет исходящих переводов в загруженной выборке.'));
      return;
    }
    expandController.current?.abort();
    const controller = new AbortController();
    expandController.current = controller;
    undoStack.current.push(stateRef.current);
    undoStack.current = undoStack.current.slice(-20);
    setUndoCount(undoStack.current.length);
    const visited = new Set(expanded),
      min = Math.max(0, Number(traceMin) || 0),
      stopAt = (a: string) => !!getExchangeLabel(network, a) || !!getBridgeLabel(network, a);
    let known: Transfer[] = [...transfers],
      frontier = [start],
      fetched = 0,
      chosen = asset,
      reached = 0;
    setBusy(addressKey(network, start));
    setError('');
    try {
      for (let hop = 0; hop < traceHops && frontier.length; hop++) {
        const next: string[] = [];
        for (const address of frontier) {
          const key = addressKey(network, address);
          if (!visited.has(key) && !stopAt(address)) {
            if (fetched >= TRACE_FETCH_LIMIT) break;
            setTraceStatus(tf('Шаг {v0}: загружаем {v1}', { v0: hop + 1, v1: short(address) }));
            const d = await fetchExplorer(
              `/api/explorer?network=${network}&action=address&q=${encodeURIComponent(address)}&mode=${bundle.mode || 'direct'}`,
              {
                signal: controller.signal,
                timeoutMs: bundle.mode === 'extended' ? 68000 : 24000,
              },
            );
            if (!alive.current || expandController.current !== controller) return;
            fetched++;
            visited.add(key);
            merge(address, d);
            onVisit(d.canonical_address || address, d);
            known = [...known, ...(d.transfers || [])];
          }
          if (stopAt(address)) continue;
          if (!chosen) chosen = outgoingAssets(network, known, address)[0]?.asset;
          if (!chosen) continue;
          for (const target of traceTargets(network, known, address, {
            asset: chosen,
            minAmount: min,
            limit: TRACE_WIDTH,
          }))
            next.push(target.address);
        }
        reached += next.length;
        frontier = [...new Map(next.map((a) => [addressKey(network, a), a])).values()];
      }
      setTraceStatus('');
      if (!reached) setError(w('Ни один исходящий перевод не подошёл под настройки трассировки.'));
      else if (fetched >= TRACE_FETCH_LIMIT)
        setError(
          tf('Трассировка остановлена после {v0} кошельков. Продолжите с более дальнего узла.', {
            v0: TRACE_FETCH_LIMIT,
          }),
        );
    } catch (e) {
      if (alive.current && expandController.current === controller && !controller.signal.aborted)
        setError((e as Error).message);
    } finally {
      if (alive.current && expandController.current === controller) {
        setBusy('');
        setTraceStatus('');
      }
    }
  }
  const edges = useMemo(() => {
    const map = new Map<string, any>();
    for (const t of transfers) {
      const from = addressKey(network, t.from),
        to = addressKey(network, t.to);
      if (!nodes[from] || !nodes[to] || from === to) continue;
      if (!visibleAt(t, timeRange)) continue;
      if (filter !== 'all' && t.kind !== 'token' && filter === 'token') continue;
      if (filter === 'native' && t.kind === 'token') continue;
      const id = from + '>' + to + ':' + t.asset;
      const e = map.get(id) || { id, from, to, symbol: t.symbol, asset: t.asset, items: [] };
      e.items.push(t);
      map.set(id, e);
    }
    return [...map.values()].map((e) => ({ ...e, total: sum(e.items.map((t: Transfer) => t.amount)) }));
  }, [transfers, nodes, filter, network, timeRange]);
  const [direction, setDirection] = useState('all');
  const focusedEdges = edges.filter(
    (e) => (direction !== 'in' && e.from === selected) || (direction !== 'out' && e.to === selected),
  );
  const focusedNodes = new Set([selected, ...focusedEdges.flatMap((e) => [e.from, e.to])]);
  const edge = edges.find((e) => e.id === edgeId),
    current = nodes[selected];
  const selectedHints = hints.filter((h) => h.members.includes(selected)),
    clusterMates = new Set(selectedHints.flatMap((h) => h.members).filter((id) => id !== selected));
  const currentAssets = current ? outgoingAssets(network, transfers, current.address) : [];
  const currentTransfers: Transfer[] = [
    ...new Map(focusedEdges.flatMap((e) => e.items as Transfer[]).map((t: Transfer) => [t.id, t])).values(),
  ];
  nodesRef.current = nodes;
  pinnedRef.current = pinned;
  function tick(time: number) {
    const dt = lastFrame.current ? Math.min(3, (time - lastFrame.current) / 16.7) : 1;
    lastFrame.current = time;
    const fixed = new Set(pinnedRef.current);
    const d = drag.current;
    if (d?.id) {
      fixed.add(d.id);
      if (performance.now() - d.time > 60) d.vx = d.vy = 0; // pointer is held still
      // Velocity of the dragged ball, so it shoves whatever it hits.
      const v = (velocities.current[d.id] ||= { vx: 0, vy: 0 });
      v.vx = d.vx;
      v.vy = d.vy;
    }
    const { positions, moving } = stepPhysics(
      nodesRef.current,
      velocities.current,
      fixed,
      // Each body covers the ball and its address label below it, so labels do not collide either.
      // Vertically: ball, label and an amount label between two wallets; across: two address labels.
      (id) => (id === canonical ? 62 : 58),
      dt,
      1.1,
    );
    if (Object.keys(positions).length) {
      const next = { ...nodesRef.current };
      for (const id in positions) if (next[id]) next[id] = { ...next[id], ...positions[id] };
      nodesRef.current = next;
      setNodes(next);
    }
    if (moving || d?.id) frame.current = requestAnimationFrame(tick);
    else frame.current = lastFrame.current = 0;
  }
  function kick() {
    if (!frame.current && alive.current) frame.current = requestAnimationFrame(tick);
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(kick, [Object.keys(nodes).length]);
  /** Endpoints and control point of an edge's curve, shared by the path and its amount label. */
  function edgeCurve(e: { from: string; to: string }) {
    const a = nodes[e.from],
      b = nodes[e.to],
      dx = b.x - a.x,
      dy = b.y - a.y,
      d = Math.hypot(dx, dy) || 1,
      x1 = a.x + (dx / d) * 29,
      y1 = a.y + (dy / d) * 29,
      x2 = b.x - (dx / d) * 34,
      y2 = b.y - (dy / d) * 34;
    return { a, b, dx, dy, x1, y1, x2, y2, cx: (x1 + x2) / 2 - dy * 0.06, cy: (y1 + y2) / 2 + dx * 0.06 };
  }
  const edgeText = (e: { total: any; symbol: string }) =>
    `${number(e.total)} ${e.symbol === 'TON' ? 'GRAM(TON)' : e.symbol}`;
  const labelSpots = placeEdgeLabels(
    edges
      .filter((e) => (e.id === edgeId || focusedEdges.includes(e)) && nodes[e.from] && nodes[e.to])
      .map((e) => ({ id: e.id, ...edgeCurve(e), text: edgeText(e) })),
    Object.values(nodes).map((n) => ({
      x: n.x,
      y: n.y,
      label: label(n.address),
      sublabel: n.id === canonical || !!getBridgeLabel(network, n.address),
    })),
  );
  function fit() {
    const list = Object.values(nodes);
    if (!list.length) return;
    const minX = Math.min(...list.map((n) => n.x)) - 75,
      maxX = Math.max(...list.map((n) => n.x)) + 75,
      minY = Math.min(...list.map((n) => n.y)) - 70,
      maxY = Math.max(...list.map((n) => n.y)) + 70;
    const z = Math.min(1.4, 940 / (maxX - minX), 510 / (maxY - minY));
    setZoom(z);
    setPan({ x: 500 - ((minX + maxX) / 2) * z, y: 280 - ((minY + maxY) / 2) * z });
  }
  function coordinate(e: React.PointerEvent) {
    const b = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - b.left) / b.width) * 1000, y: ((e.clientY - b.top) / b.height) * 560 };
  }
  function begin(e: React.PointerEvent, id?: string) {
    if (e.button !== 0) return;
    if (id && pinned.includes(id)) {
      setSelected(id);
      setEdgeId('');
      e.stopPropagation();
      return;
    }
    const p = coordinate(e);
    drag.current = { id, p, node: id ? nodes[id] : null, pan, last: p, time: performance.now(), vx: 0, vy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (id) {
      setSelected(id);
      setEdgeId('');
      velocities.current[id] = { vx: 0, vy: 0 };
      kick();
    }
    e.stopPropagation();
  }
  function release() {
    const d = drag.current;
    drag.current = null;
    if (!d?.id) return;
    if (performance.now() - d.time > 60) d.vx = d.vy = 0;
    // Throw: the ball keeps the speed it was dragged with.
    velocities.current[d.id] = { vx: d.vx, vy: d.vy };
    kick();
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = coordinate(e);
    if (d.id) {
      const now = performance.now(),
        frames = Math.max(0.25, (now - d.time) / 16.7),
        k = 0.5;
      d.vx = d.vx * (1 - k) + ((p.x - d.last.x) / zoom / frames) * k;
      d.vy = d.vy * (1 - k) + ((p.y - d.last.y) / zoom / frames) * k;
      d.last = p;
      d.time = now;
      const next = {
        ...nodesRef.current,
        [d.id]: { ...nodesRef.current[d.id], x: d.node.x + (p.x - d.p.x) / zoom, y: d.node.y + (p.y - d.p.y) / zoom },
      };
      nodesRef.current = next;
      setNodes(next);
      kick();
    } else setPan({ x: d.pan.x + p.x - d.p.x, y: d.pan.y + p.y - d.p.y });
  }
  async function download() {
    const data = {
      version: 1,
      network,
      root,
      created_at: new Date().toISOString(),
      coverage: bundle.coverage,
      nodes: Object.values(nodes).map((n) => ({
        ...n,
        nickname: names[aliasKey(network, n.address)] || '',
        exchange: getExchangeLabel(network, n.address)
          ? {
              name: getExchangeLabel(network, n.address)!.name,
              label: getExchangeLabel(network, n.address)!.label,
              source: getExchangeLabel(network, n.address)!.source,
              checkedAt: getExchangeLabel(network, n.address)!.checkedAt,
            }
          : undefined,
      })),
      transfers,
    };
    try {
      await downloadReportPDF('investigation', data, 'blockradia-graph-' + network + '.pdf');
    } catch {
      setError(w('Не удалось создать PDF. Повторите попытку.'));
    }
  }

  return (
    <section className="graph-panel" ref={panel}>
      <div className="graph-heading">
        <div>
          <h2>
            <GitBranch size={19} />
            {translate('Граф связей кошелька')}
            <span>
              {Object.keys(nodes).length}
              {translate('узлов ·')}
              {edges.length}
              {translate('связей')}
            </span>
          </h2>
        </div>
        <div className="graph-actions">
          <form
            className="graph-node-search"
            onSubmit={(e) => {
              e.preventDefault();
              const found = Object.values(nodes).find((n) =>
                (n.address + ' ' + label(n.address)).toLowerCase().includes(focusText.trim().toLowerCase()),
              );
              if (found && focusText.trim()) focusNode(found.id);
              else setError(w('Узел не найден в этом графе'));
            }}
          >
            <input
              aria-label={w('Найти узел графа')}
              placeholder={w('Адрес или метка')}
              value={focusText}
              onChange={(e) => setFocusText(e.target.value)}
            />
            <button aria-label={w('Найти узел')}>
              <Search size={14} />
            </button>
          </form>
          <button disabled={!undoCount} onClick={undoExpansion}>
            {w('Отменить раскрытие')}
          </button>
          <button onClick={() => focusNode(canonical)}>{w('Исходный кошелёк')}</button>
          <button
            aria-pressed={pinned.includes(selected)}
            onClick={() =>
              setPinned((old) => (old.includes(selected) ? old.filter((id) => id !== selected) : [...old, selected]))
            }
          >
            {pinned.includes(selected) ? w('Открепить узел') : w('Закрепить узел')}
          </button>
          <select
            aria-label={translate('Тип переводов графа')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">{translate('Все переводы')}</option>
            <option value="native">{translate('Нативная монета')}</option>
            <option value="token">{translate('Токены')}</option>
          </select>
          <button onClick={download} title={w('Экспорт графа PDF')}>
            <Download size={16} />
          </button>
          <button
            onClick={toggleGraphFullscreen}
            aria-pressed={graphFullscreen}
            aria-label={fullscreenLabel}
            title={fullscreenLabel}
          >
            <Expand size={16} />
          </button>
        </div>
      </div>
      <Investigations
        capture={() => ({
          network,
          root,
          nodes,
          transfers,
          expanded,
          zoom,
          pan,
          pinned,
          names: Object.fromEntries(
            [root, ...Object.values(nodes).map((node) => node.address)]
              .map((address) => aliasKey(network, address))
              .filter((key) => Object.hasOwn(names, key))
              .map((key) => [key, names[key]]),
          ),
          bundle: { ...bundle, graphSnapshot: undefined },
        })}
        restore={onProject}
      />
      <div className="graph-layout">
        <div className="graph-canvas">
          <div className="graph-status">
            <span className="green-dot" />
            {translate('Реальные переводы ·')}
            {bundle.source_name || 'Blockchain API'}
            <span>{translate('Выборка, не полная история')}</span>
          </div>
          <svg
            ref={svg}
            viewBox="0 0 1000 560"
            className="graph-svg"
            aria-label={translate('Интерактивный граф переводов кошелька')}
            onPointerDown={(e) => begin(e)}
            onPointerMove={move}
            onPointerUp={release}
            onPointerCancel={release}
          >
            <defs>
              <pattern id="graph-dots" width="22" height="22" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r=".8" fill="#273047" />
              </pattern>
              <marker
                id="arrow-normal"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#6d789c" />
              </marker>
              <marker
                id="arrow-selected"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#b59aff" />
              </marker>
            </defs>
            <rect width="1000" height="560" fill="url(#graph-dots)" />
            <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
              {edges.map((e) => {
                const { a, b, x1, y1, x2, y2, cx, cy } = edgeCurve(e),
                  active = e.id === edgeId || focusedEdges.includes(e),
                  spot = labelSpots[e.id];
                return (
                  <g
                    key={e.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${label(a.address)} → ${label(b.address)}, ${edgeText(e)}`}
                    onPointerDown={(ev) => ev.stopPropagation()}
                    onClick={() => {
                      setEdgeId(e.id);
                    }}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter') setEdgeId(e.id);
                    }}
                    className="graph-edge"
                    opacity={active ? 1 : 0.25}
                  >
                    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth="18" />
                    <path
                      d={`M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`}
                      stroke={active ? '#ad92f1' : '#485574'}
                      strokeWidth={active ? 1.8 : 1.1}
                      fill="none"
                      markerEnd={active ? 'url(#arrow-selected)' : 'url(#arrow-normal)'}
                    />
                    {active && spot && (
                      <text x={spot.x} y={spot.y} textAnchor="middle" className="edge-label">
                        {edgeText(e)}
                      </text>
                    )}
                  </g>
                );
              })}
              {Object.values(nodes).map((n) => {
                const isRoot = n.id === canonical,
                  active = n.id === selected,
                  exchange = getExchangeLabel(network, n.address),
                  bridge = getBridgeLabel(network, n.address),
                  color = isRoot
                    ? '#ab8afa'
                    : bridge
                      ? '#e58f5a'
                      : edges.some((e) => e.from === n.id && e.to === canonical)
                        ? '#e0b26b'
                        : '#6fc5b1';
                return (
                  <g
                    key={n.id}
                    transform={`translate(${n.x} ${n.y})`}
                    role="button"
                    tabIndex={0}
                    aria-label={`Кошелёк ${label(n.address)}`}
                    data-wallet={n.address}
                    opacity={focusedNodes.has(n.id) || edge?.from === n.id || edge?.to === n.id ? 1 : 0.45}
                    onMouseEnter={() =>
                      window.dispatchEvent(
                        new CustomEvent('blockradia-wallet-focus', { detail: { network, address: n.address } }),
                      )
                    }
                    onMouseLeave={() =>
                      window.dispatchEvent(new CustomEvent('blockradia-wallet-focus', { detail: null }))
                    }
                    className={'graph-node' + (pinned.includes(n.id) ? ' pinned-node' : '')}
                    onPointerDown={(e) => begin(e, n.id)}
                    onDoubleClick={() => expand(n.address)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        setSelected(n.id);
                        setEdgeId('');
                      }
                      if (e.key === ' ') {
                        e.preventDefault();
                        expand(n.address);
                      }
                    }}
                  >
                    {active && <circle r="37" fill={color + '0e'} stroke={color + '60'} strokeDasharray="4 4" />}
                    {clusterMates.has(n.id) && (
                      <circle r="34" fill="none" stroke="#e0b26b" strokeWidth="1.4" strokeDasharray="2 3">
                        <title>{w('Возможно, тот же владелец')}</title>
                      </circle>
                    )}
                    <circle
                      r={isRoot ? 29 : 25}
                      fill={isRoot ? '#493469' : '#1e2b41'}
                      stroke={color}
                      strokeWidth={active ? 2 : 1.2}
                    />
                    <path
                      opacity={exchange ? 0 : 1}
                      d="M -10 -7 L 9 -7 Q 12 -7 12 -4 L 12 8 L -10 8 Z M 4 -2 L 13 -2 L 13 4 L 4 4 Z"
                      fill="none"
                      stroke={color}
                      strokeWidth="1.7"
                    />
                    {exchange && (
                      <image
                        href={exchange.logo}
                        x={-16}
                        y={-16}
                        width={32}
                        height={32}
                        preserveAspectRatio="xMidYMid meet"
                      />
                    )}
                    {expanded.includes(n.id) && <circle cx="20" cy="-19" r="4" fill="#71c7a5" />}
                    <text y="49" textAnchor="middle" className="node-label">
                      {label(n.address)}
                    </text>
                    {isRoot && (
                      <text y="64" textAnchor="middle" className="node-sublabel">
                        {translate('Исходный кошелёк')}
                      </text>
                    )}
                    {!isRoot && bridge && (
                      <text y="64" textAnchor="middle" className="node-sublabel">
                        {w('Мост')} → {NETWORK_NAMES[bridge.to] || bridge.to}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
          {!transfers.length && (
            <div className="graph-empty">
              {bundle.history_loading ? <RefreshCw size={29} className="spin" /> : <GitBranch size={29} />}
              <strong>
                {bundle.history_loading
                  ? translate('Загружаем реальные связи…')
                  : bundle.history_error
                    ? translate('Не удалось расшифровать историю')
                    : bundle.transactions?.length
                      ? translate('В этой выборке нет распознанных переводов')
                      : translate('Источник не вернул историю')}
              </strong>
              <p>
                {bundle.history_loading
                  ? translate('Баланс уже получен. Загрузка истории ограничена по времени.')
                  : bundle.history_error
                    ? translate('Используйте кнопку повторной загрузки истории.')
                    : translate(
                        'Это не означает, что у кошелька нет транзакций. Попробуйте повторную загрузку истории.',
                      )}
              </p>
            </div>
          )}
          <div className="graph-controls">
            <button aria-label={translate('Уменьшить граф')} onClick={() => setZoom((z) => Math.max(0.15, z / 1.2))}>
              <Minus size={16} />
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button aria-label={translate('Увеличить граф')} onClick={() => setZoom((z) => Math.min(4, z * 1.2))}>
              <Plus size={16} />
            </button>
            <i />
            <button onClick={fit}>
              <Expand size={14} />
              {translate('Вписать')}
            </button>
          </div>
          <div className="graph-legend">
            <span>
              <i className="legend-root" />
              {translate('Исходный')}
            </span>
            <span>
              <i className="legend-in" />
              {translate('Отправитель')}
            </span>
            <span>
              <i className="legend-out" />
              {translate('Получатель')}
            </span>
            <span>
              <i className="legend-bridge" />
              {w('Мост')}
            </span>
          </div>
        </div>
        <aside className="graph-inspector">
          {edge ? (
            <>
              <span className="graph-eyebrow">{w('Связь и переводы')}</span>
              <h3>
                {label(nodes[edge.from].address)} <ArrowUpRight size={15} />
              </h3>
              <h3>{label(nodes[edge.to].address)}</h3>
              <div className="edge-total">
                {number(edge.total)} <small>{edge.symbol === 'TON' ? 'GRAM(TON)' : edge.symbol}</small>
              </div>
              <p>
                {edge.items.length}
                {translate('переводов в загруженной выборке. Нажмите на хеш для просмотра в обозревателе.')}
              </p>
              <TransferDetails items={edge.items} network={network} scan={scan} />
              <button className="graph-button" onClick={() => setEdgeId('')}>
                {translate('Вернуться к узлу')}
              </button>
            </>
          ) : current ? (
            <>
              <span className="graph-eyebrow">{w('Выбранный кошелёк')}</span>
              <div className="inspector-wallet">
                <Wallet size={24} />
              </div>
              <h3>{label(current.address)}</h3>
              <ExchangeBadge network={network} address={current.address} />
              {getExchangeLabel(network, current.address) && (
                <a
                  className="graph-text-button"
                  href={getExchangeLabel(network, current.address)!.source}
                  target="_blank"
                  rel="noreferrer"
                >
                  {translate('Источник метки')} · {getExchangeLabel(network, current.address)!.checkedAt}
                  <ArrowUpRight size={13} />
                </a>
              )}
              <code className="inspector-address">{current.address}</code>
              <button
                className="graph-text-button"
                onClick={() =>
                  navigator.clipboard.writeText(current.address).catch(() => setError('Копирование недоступно'))
                }
              >
                <Copy size={12} />
                {translate('Скопировать адрес')}
              </button>
              {getBridgeLabel(network, current.address) && (
                <div className="graph-note bridge-note">
                  <b>
                    {w('Контракт моста')}: {getBridgeLabel(network, current.address)!.name}
                  </b>
                  <span>
                    {w('Средства, отправленные сюда, обычно продолжают путь в сети')}{' '}
                    {NETWORK_NAMES[getBridgeLabel(network, current.address)!.to] ||
                      getBridgeLabel(network, current.address)!.to}
                    . {w('Чтобы продолжить, найдите получателя в той сети.')}
                  </span>
                  <a
                    className="graph-text-button"
                    href={getBridgeLabel(network, current.address)!.source}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {w('Источник метки')}
                    <ArrowUpRight size={13} />
                  </a>
                </div>
              )}
              {selectedHints.map((h) => (
                <div key={h.kind + (h.via || '')} className="graph-note cluster-note">
                  <b>
                    {h.kind === 'common-input'
                      ? w('Тратились вместе в одной транзакции')
                      : w('Общий первый отправитель средств')}
                  </b>
                  <span>
                    {h.kind === 'common-input'
                      ? w(
                          'Эвристика общих входов: адреса могут принадлежать одному кошельку. CoinJoin нарушает это правило.',
                        )
                      : tf(
                          'Первый загруженный входящий перевод этих кошельков пришёл от {v0}. Это подсказка, а не доказательство одного владельца.',
                          { v0: label(h.via!) },
                        )}
                  </span>
                  <ul>
                    {h.members
                      .filter((id) => id !== selected)
                      .slice(0, 8)
                      .map((id) => (
                        <li key={id}>
                          {nodes[id] ? (
                            <button className="graph-text-button" onClick={() => focusNode(id)}>
                              {label(nodes[id].address)}
                            </button>
                          ) : (
                            <code>{short(id)}</code>
                          )}
                        </li>
                      ))}
                    {h.members.length > 9 && <li>+{h.members.length - 9}</li>}
                  </ul>
                </div>
              ))}
              <div className="graph-direction" role="group" aria-label={w('Направление переводов')}>
                {[
                  ['all', w('Все')],
                  ['in', w('Входящие')],
                  ['out', w('Исходящие')],
                ].map(([id, label]) => (
                  <button key={id} aria-pressed={direction === id} onClick={() => setDirection(id)}>
                    {label}
                  </button>
                ))}
              </div>
              <TransferDetails items={currentTransfers} network={network} scan={scan} wallet={current.address} />
              <label className="nickname-label">
                {translate('Мой никнейм')}
                <input
                  aria-label={translate('Никнейм выбранного кошелька')}
                  maxLength={50}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder={translate('Например, Биржа / Основной')}
                />
              </label>
              <button className="graph-button" onClick={() => onName(current.address, nickname.trim())}>
                <Save size={14} />
                {translate('Сохранить никнейм')}
              </button>
              <div className="inspector-stats">
                <div>
                  <span>{translate('Входящие связи')}</span>
                  <b>{edges.filter((e) => e.to === selected).length}</b>
                </div>
                <div>
                  <span>{translate('Исходящие связи')}</span>
                  <b>{edges.filter((e) => e.from === selected).length}</b>
                </div>
              </div>
              <button
                className="expand-node"
                disabled={!!busy || bundle.history_loading || expanded.includes(selected)}
                onClick={() => expand(current.address)}
              >
                {busy === selected ? <LoaderCircle size={16} className="spin" /> : <GitBranch size={16} />}{' '}
                {busy === selected
                  ? translate('Загрузка из сети…')
                  : expanded.includes(selected)
                    ? translate('Связи загружены')
                    : translate('Раскрыть связи кошелька')}
              </button>
              {busy && (
                <button
                  className="graph-text-button"
                  onClick={() => {
                    expandController.current?.abort();
                    setBusy('');
                    setError('Раскрытие узла отменено.');
                  }}
                >
                  {translate('Отменить загрузку узла')}
                  <X size={13} />
                </button>
              )}
              <div className="graph-trace">
                <span className="graph-eyebrow">
                  <Route size={13} /> {w('Проследить исходящие средства')}
                </span>
                <div className="graph-trace-fields">
                  <label>
                    {w('Шагов')}
                    <select value={traceHops} onChange={(e) => setTraceHops(Number(e.target.value))}>
                      {[1, 2, 3].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  {currentAssets.length > 1 && (
                    <label>
                      {w('Актив')}
                      <select
                        value={currentAssets.some((a) => a.asset === traceAsset) ? traceAsset : currentAssets[0].asset}
                        onChange={(e) => setTraceAsset(e.target.value)}
                      >
                        {currentAssets.map((a) => (
                          <option key={a.asset} value={a.asset}>
                            {a.symbol === 'TON' ? 'GRAM(TON)' : a.symbol}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    {w('Мин. сумма')}
                    <input
                      inputMode="decimal"
                      value={traceMin}
                      onChange={(e) => setTraceMin(e.target.value.replace(',', '.'))}
                      placeholder="0"
                    />
                  </label>
                </div>
                <button
                  className="graph-button"
                  disabled={!!busy || bundle.history_loading}
                  onClick={() => trace(current.address)}
                >
                  {busy && traceStatus ? <LoaderCircle size={14} className="spin" /> : <Route size={14} />}
                  {w('Проследить')}
                </button>
                {traceStatus && (
                  <p className="graph-instruction" role="status">
                    {traceStatus}
                  </p>
                )}
                <p className="graph-instruction">
                  {tf('На каждом шаге идёт к {v0} крупнейшим получателям. Останавливается на биржах и мостах.', {
                    v0: TRACE_WIDTH,
                  })}
                </p>
              </div>
              <a
                className="graph-text-button"
                target="_blank"
                rel="noreferrer"
                href={`${scan}/${network === 'ton' ? '' : 'address/'}${encodeURIComponent(current.address)}`}
              >
                {translate('Открыть в обозревателе')}
                <ArrowUpRight size={13} />
              </a>
              <p className="graph-instruction">
                {translate(
                  'Перетаскивайте узлы и фон. Выберите узел и раскройте его связи. Нажмите на линию, чтобы увидеть переводы.',
                )}
              </p>
            </>
          ) : null}
        </aside>
      </div>
      {bounds && bounds.max > bounds.min && (
        <div className="graph-timeline" role="group" aria-label={w('Фильтр по времени')}>
          <span>{day(timeRange?.from ?? bounds.min)}</span>
          <input
            type="range"
            aria-label={w('Показывать переводы с')}
            min={bounds.min}
            max={bounds.max}
            step={Math.max(1, Math.round((bounds.max - bounds.min) / 200))}
            value={timeRange?.from ?? bounds.min}
            onChange={(e) => {
              const from = Math.min(Number(e.target.value), timeRange?.to ?? bounds.max);
              setTimeRange({ from, to: timeRange?.to ?? bounds.max });
            }}
          />
          <input
            type="range"
            aria-label={w('Показывать переводы до')}
            min={bounds.min}
            max={bounds.max}
            step={Math.max(1, Math.round((bounds.max - bounds.min) / 200))}
            value={timeRange?.to ?? bounds.max}
            onChange={(e) => {
              const to = Math.max(Number(e.target.value), timeRange?.from ?? bounds.min);
              setTimeRange({ from: timeRange?.from ?? bounds.min, to });
            }}
          />
          <span>{day(timeRange?.to ?? bounds.max)}</span>
          {timeRange && <button onClick={() => setTimeRange(null)}>{w('Всё время')}</button>}
        </div>
      )}
      <div className="graph-coverage">
        <span>{translate(bundle.coverage) || translate('Только переводы, возвращённые публичным API.')}</span>
        {limits && <b>{translate('Достигнут лимит 180 узлов.')}</b>}
      </div>
      {!!warnings.length && <div className="graph-warning">{translate(warnings.join(' '))}</div>}
      {error && (
        <div className="graph-warning" role="alert">
          {translate(error)}
          <button onClick={() => setError('')} aria-label={translate('Скрыть сообщение графа')}>
            <X size={14} />
          </button>
        </div>
      )}
    </section>
  );
}
