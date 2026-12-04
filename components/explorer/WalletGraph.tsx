'use client';
import { useI18n, t as translate, getLocale } from '../../lib/i18n';
import { useWords } from './ResearchTools';
import Investigations from './Investigations';
import TransferDetails from './TransferDetails';
import { downloadReportPDF } from '../../lib/pdf-download';
import ExchangeBadge from './ExchangeBadge';
import { getExchangeLabel } from '../../lib/exchanges';
import { fetchExplorer } from '../../lib/explorer-client';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  Save,
  Search,
  Wallet,
  X,
} from 'lucide-react';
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
  const { language, setLanguage } = useI18n();
  const w = useWords();
  const undoStack = useRef<any[]>([]),
    stateRef = useRef<any>(null),
    restoredSnapshot = useRef<any>(null),
    initialFit = useRef(false);
  const [undoCount, setUndoCount] = useState(0),
    [pinned, setPinned] = useState<string[]>(bundle.graphSnapshot?.pinned || []);
  const [graphFullscreen, setGraphFullscreen] = useState(false);
  const fullscreenLabel = graphFullscreen
    ? language === 'ru'
      ? 'Выйти из полноэкранного режима'
      : language === 'zh'
        ? '退出全屏'
        : 'Exit fullscreen'
    : translate('Полный экран');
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
    expandController = useRef<AbortController | null>(null);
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
    names[aliasKey(network, address)] || getExchangeLabel(network, address)?.label || short(address);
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
        next[id] = { id, address: a, x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r };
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
  const edges = useMemo(() => {
    const map = new Map<string, any>();
    for (const t of transfers) {
      const from = addressKey(network, t.from),
        to = addressKey(network, t.to);
      if (!nodes[from] || !nodes[to] || from === to) continue;
      if (filter !== 'all' && t.kind !== 'token' && filter === 'token') continue;
      if (filter === 'native' && t.kind === 'token') continue;
      const id = from + '>' + to + ':' + t.asset;
      const e = map.get(id) || { id, from, to, symbol: t.symbol, asset: t.asset, items: [] };
      e.items.push(t);
      map.set(id, e);
    }
    return [...map.values()].map((e) => ({ ...e, total: sum(e.items.map((t: Transfer) => t.amount)) }));
  }, [transfers, nodes, filter, network]);
  const [direction, setDirection] = useState('all');
  const focusedEdges = edges.filter(
    (e) => (direction !== 'in' && e.from === selected) || (direction !== 'out' && e.to === selected),
  );
  const focusedNodes = new Set([selected, ...focusedEdges.flatMap((e) => [e.from, e.to])]);
  const edge = edges.find((e) => e.id === edgeId),
    current = nodes[selected];
  const currentTransfers: Transfer[] = [
    ...new Map(focusedEdges.flatMap((e) => e.items as Transfer[]).map((t: Transfer) => [t.id, t])).values(),
  ];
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
    drag.current = { id, p, node: id ? nodes[id] : null, pan };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (id) {
      setSelected(id);
      setEdgeId('');
    }
    e.stopPropagation();
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = coordinate(e);
    if (d.id)
      setNodes((old) => ({
        ...old,
        [d.id]: { ...old[d.id], x: d.node.x + (p.x - d.p.x) / zoom, y: d.node.y + (p.y - d.p.y) / zoom },
      }));
    else setPan({ x: d.pan.x + p.x - d.p.x, y: d.pan.y + p.y - d.p.y });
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
      setError(
        w(
          'Could not create PDF. Please retry.',
          'Не удалось создать PDF. Повторите попытку.',
          '无法创建 PDF，请重试。',
        ),
      );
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
              else setError(w('Node not found in this graph', 'Узел не найден в этом графе', '此图谱中未找到节点'));
            }}
          >
            <input
              aria-label={w('Find graph node', 'Найти узел графа', '查找图谱节点')}
              placeholder={w('Find address or label', 'Адрес или метка', '地址或标签')}
              value={focusText}
              onChange={(e) => setFocusText(e.target.value)}
            />
            <button aria-label={w('Find node', 'Найти узел', '查找节点')}>
              <Search size={14} />
            </button>
          </form>
          <button disabled={!undoCount} onClick={undoExpansion}>
            {w('Undo expansion', 'Отменить раскрытие', '撤销展开')}
          </button>
          <button onClick={() => focusNode(canonical)}>{w('Root wallet', 'Исходный кошелёк', '根钱包')}</button>
          <button
            aria-pressed={pinned.includes(selected)}
            onClick={() =>
              setPinned((old) => (old.includes(selected) ? old.filter((id) => id !== selected) : [...old, selected]))
            }
          >
            {pinned.includes(selected)
              ? w('Unpin node', 'Открепить узел', '取消固定')
              : w('Pin node', 'Закрепить узел', '固定节点')}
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
          <button onClick={download} title={w('Export graph PDF', 'Экспорт графа PDF', '导出图谱 PDF')}>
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
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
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
                const a = nodes[e.from],
                  b = nodes[e.to],
                  dx = b.x - a.x,
                  dy = b.y - a.y,
                  d = Math.hypot(dx, dy) || 1,
                  x1 = a.x + (dx / d) * 29,
                  y1 = a.y + (dy / d) * 29,
                  x2 = b.x - (dx / d) * 34,
                  y2 = b.y - (dy / d) * 34,
                  active = e.id === edgeId || focusedEdges.includes(e);
                return (
                  <g
                    key={e.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${label(a.address)} → ${label(b.address)}, ${number(e.total)} ${e.symbol === 'TON' ? 'GRAM(TON)' : e.symbol}`}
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
                      d={`M ${x1} ${y1} Q ${(x1 + x2) / 2 - dy * 0.06} ${(y1 + y2) / 2 + dx * 0.06} ${x2} ${y2}`}
                      stroke={active ? '#ad92f1' : '#485574'}
                      strokeWidth={active ? 1.8 : 1.1}
                      fill="none"
                      markerEnd={active ? 'url(#arrow-selected)' : 'url(#arrow-normal)'}
                    />
                    {active && (
                      <text
                        x={(x1 + x2) / 2 - dy * 0.03}
                        y={(y1 + y2) / 2 + dx * 0.03 - 8}
                        textAnchor="middle"
                        className="edge-label"
                      >
                        {number(e.total)} {e.symbol === 'TON' ? 'GRAM(TON)' : e.symbol}
                      </text>
                    )}
                  </g>
                );
              })}
              {Object.values(nodes).map((n) => {
                const isRoot = n.id === canonical,
                  active = n.id === selected,
                  exchange = getExchangeLabel(network, n.address),
                  color = isRoot
                    ? '#ab8afa'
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
          </div>
        </div>
        <aside className="graph-inspector">
          {edge ? (
            <>
              <span className="graph-eyebrow">{w('Link and transfers', 'Связь и переводы', '关联与转账')}</span>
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
              <span className="graph-eyebrow">{w('Selected wallet', 'Выбранный кошелёк', '已选钱包')}</span>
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
              <div
                className="graph-direction"
                role="group"
                aria-label={w('Transfer direction', 'Направление переводов', '转账方向')}
              >
                {[
                  ['all', w('All', 'Все', '全部')],
                  ['in', w('Incoming', 'Входящие', '转入')],
                  ['out', w('Outgoing', 'Исходящие', '转出')],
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
