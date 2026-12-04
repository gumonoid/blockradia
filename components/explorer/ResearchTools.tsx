import { investigationStorage, privateInvestigation } from '../../lib/investigation-storage';
import { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Bell, SlidersHorizontal, X } from 'lucide-react';
import { useI18n } from '../../lib/i18n';
import { fetchExplorer } from '../../lib/explorer-client';
import { matchesAlert, researchSnapshot, changesSince } from '../../lib/research';
import { additionalSignals } from '../../lib/aml-status';
import { analyzeAML } from '../../lib/aml';
import { refreshAML } from '../../lib/aml-refresh';
import { quickPeriod, networkUnits, alertMatches } from '../../lib/workspace-ux';
export function useWords() {
  const { language } = useI18n();
  return (en: string, ru: string, zh: string) => (language === 'ru' ? ru : language === 'zh' ? zh : en);
}
export type TableFilters = {
  text: string;
  status: string;
  from: string;
  to: string;
  direction: string;
  minimum: string;
  asset: string;
  hidden: number[];
};
export const defaultFilters: TableFilters = {
  text: '',
  status: 'all',
  from: '',
  to: '',
  direction: 'all',
  minimum: '',
  asset: '',
  hidden: [],
};
export function TableTools({
  value,
  onChange,
  rows = [],
  remoteDates = false,
  resultCount = 0,
}: {
  value: TableFilters;
  onChange: (v: TableFilters) => void;
  rows?: { timestamp?: string; status?: string }[];
  remoteDates?: boolean;
  resultCount?: number;
}) {
  const w = useWords(),
    [open, setOpen] = useState(false),
    fromDate = useRef<HTMLInputElement>(null),
    set = (key: keyof TableFilters, v: any) => onChange({ ...value, [key]: v });
  const labels = [
    w('Hash', 'Хеш', '哈希'),
    w('Date / time', 'Дата и время', '时间'),
    w('Method', 'Метод', '方法'),
    w('Block', 'Блок', '区块'),
    w('Sender', 'Отправитель', '发送方'),
    w('Recipient', 'Получатель', '接收方'),
    w('Amount', 'Сумма', '金额'),
    w('Status', 'Статус', '状态'),
  ];
  const chipKeys = (['from', 'to', 'direction', 'asset', 'minimum'] as const).filter(
    (k) => value[k] && value[k] !== 'all',
  );
  const dates = rows.map((r) => Date.parse(r.timestamp || '')).filter(Number.isFinite);
  const chipLabels = {
    from: w('From', 'С даты', '开始'),
    to: w('Until', 'По дату', '结束'),
    direction: w('Direction', 'Направление', '方向'),
    asset: w('Asset', 'Монета', '币种'),
    minimum: w('Min.', 'От', '最低'),
    text: w('Search', 'Поиск', '搜索'),
  };
  return (
    <div className="table-toolbox">
      <div className="compact-tools">
        <div
          className="research-tabs"
          role="group"
          aria-label={w('Transaction status', 'Статус транзакций', '交易状态')}
        >
          {[
            ['all', w('All', 'Все', '全部')],
            ['confirmed', w('Confirmed', 'Подтверждённые', '已确认')],
            ['pending', w('Pending', 'Ожидающие', '待确认')],
          ].map(([id, label]) => (
            <button key={id} aria-pressed={value.status === id} onClick={() => set('status', id)}>
              {label}
            </button>
          ))}
        </div>
        <input
          className="table-search"
          aria-label={w('Search table', 'Поиск в таблице', '搜索表格')}
          value={value.text}
          onChange={(e) => set('text', e.target.value)}
          placeholder={w('Address, hash or label', 'Адрес, хеш или метка', '地址、哈希或标签')}
        />
        <button className="filter-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <SlidersHorizontal size={14} />
          {w('Filters', 'Фильтры', '筛选')}
          {chipKeys.length > 0 && <b>{chipKeys.length}</b>}
        </button>
        <details className="column-picker">
          <summary>{w('Columns', 'Столбцы', '列')}</summary>
          <div>
            {labels.map((label, i) => (
              <label key={i}>
                <input
                  type="checkbox"
                  checked={!value.hidden.includes(i)}
                  onChange={() =>
                    set(
                      'hidden',
                      value.hidden.includes(i)
                        ? value.hidden.filter((n) => n !== i)
                        : value.hidden.length < 7
                          ? [...value.hidden, i]
                          : value.hidden,
                    )
                  }
                />
                {label}
              </label>
            ))}
          </div>
        </details>
      </div>
      {open && (
        <div className="period-shortcuts">
          {(['today', 'yesterday', 'week'] as const).map((id, i) => (
            <button key={id} onClick={() => onChange({ ...value, ...quickPeriod(id) })}>
              {
                [
                  w('Today', 'Сегодня', '今天'),
                  w('Yesterday', 'Вчера', '昨天'),
                  w('Last 7 days', 'Последние 7 дней', '最近7天'),
                ][i]
              }
            </button>
          ))}
          <button onClick={() => fromDate.current?.focus()}>{w('Custom period', 'Свой период', '自定义时间')}</button>
          <small>
            {w(
              'Up to 100 latest transactions for the selected period',
              'До 100 последних операций за выбранный период',
              '所选时段最新最多100笔交易',
            )}
          </small>
        </div>
      )}
      {open && (
        <div className="advanced-filters">
          <label>
            {w('From', 'С даты', '开始日期')}
            <input ref={fromDate} type="date" value={value.from} onChange={(e) => set('from', e.target.value)} />
          </label>
          <label>
            {w('Until', 'По дату', '结束日期')}
            <input type="date" min={value.from} value={value.to} onChange={(e) => set('to', e.target.value)} />
          </label>
          <label>
            {w('Direction (wallet)', 'Направление (кошелёк)', '方向（钱包）')}
            <select value={value.direction} onChange={(e) => set('direction', e.target.value)}>
              <option value="all">{w('All', 'Все', '全部')}</option>
              <option value="in">{w('Incoming', 'Входящие', '转入')}</option>
              <option value="out">{w('Outgoing', 'Исходящие', '转出')}</option>
            </select>
          </label>
          <label>
            {w('Asset', 'Монета', '币种')}
            <input value={value.asset} placeholder="BTC, ETH, USDT…" onChange={(e) => set('asset', e.target.value)} />
          </label>
          <label>
            {w('Minimum amount', 'Минимальная сумма', '最低金额')}
            <input
              type="number"
              min="0"
              step="any"
              value={value.minimum}
              onChange={(e) => set('minimum', e.target.value)}
            />
          </label>
        </div>
      )}
      {chipKeys.length > 0 && (
        <div className="active-filter-chips">
          {chipKeys.map((k) => (
            <button key={k} onClick={() => set(k, k === 'direction' ? 'all' : '')}>
              {chipLabels[k]}: {value[k]} <X size={11} />
            </button>
          ))}
          <button onClick={() => onChange({ ...defaultFilters, hidden: value.hidden })}>
            {w('Clear filters', 'Сбросить фильтры', '清除筛选')}
          </button>
        </div>
      )}
      <p className="sample-caption">
        {w('Matching transactions', 'Подходящие операции', '匹配的交易')} · {resultCount}
      </p>
      {dates.length > 0 && (
        <p className="sample-caption">
          {w('Loaded dates', 'Даты выборки', '已加载日期')}: {new Date(Math.min(...dates)).toLocaleDateString()} —{' '}
          {new Date(Math.max(...dates)).toLocaleDateString()} · {Intl.DateTimeFormat().resolvedOptions().timeZone}
          {remoteDates ? ' · ' + w('Archive', 'Архив', '历史') : ''}
        </p>
      )}
    </div>
  );
}
type Watch = {
  network: string;
  address: string;
  seen: string[];
  ready: boolean;
  minimum?: string;
  asset?: string;
  direction?: string;
  amlSnapshot?: any;
};
type AlertEvent = { id: string; network: string; address: string; hash: string; at: string; read: boolean };
export function AddressAlerts({
  network,
  address,
  onOpen,
}: {
  network: string;
  address?: string;
  onOpen: (entry: any) => void;
}) {
  const w = useWords(),
    lastPoll = useRef(0),
    box = useRef<HTMLDivElement>(null),
    [target, setTarget] = useState<Element | null>(null),
    [open, setOpen] = useState(false),
    [items, setItems] = useState<Watch[]>([]),
    [events, setEvents] = useState<AlertEvent[]>([]),
    [hydrated, setHydrated] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    setTarget(document.querySelector('.header-right'));
    try {
      const rows = JSON.parse(investigationStorage.getItem('blockradia-watches') || '[]'),
        saved = JSON.parse(investigationStorage.getItem('blockradia-alert-events') || '[]');
      if (Array.isArray(rows))
        setItems(
          rows
            .filter(
              (r) => typeof r.address === 'string' && Object.hasOwn(networkUnits, r.network) && Array.isArray(r.seen),
            )
            .slice(0, 10),
        );
      if (Array.isArray(saved))
        setEvents(
          saved
            .filter(
              (r) =>
                typeof r.hash === 'string' &&
                typeof r.address === 'string' &&
                typeof r.at === 'string' &&
                Object.hasOwn(networkUnits, r.network),
            )
            .slice(0, 100),
        );
    } catch {}
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (hydrated)
      try {
        investigationStorage.setItem('blockradia-alert-events', JSON.stringify(events));
      } catch {
        setError(w('Could not save notifications', 'Не удалось сохранить уведомления', '无法保存通知'));
      }
  }, [events, hydrated]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
        if (!box.current?.contains(e.target as Node)) setOpen(false);
      },
      key = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopImmediatePropagation();
          setOpen(false);
        }
      };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  function save(rows: Watch[]) {
    try {
      investigationStorage.setItem('blockradia-watches', JSON.stringify(rows));
      setItems(rows);
    } catch {
      setError(w('Unable to save watches', 'Не удалось сохранить адреса', '无法保存监控地址'));
    }
  }
  useEffect(() => {
    if (!items.length) return;
    let stopped = false;
    const controller = new AbortController();
    async function poll() {
      lastPoll.current = Date.now();
      const next = [...items];
      let failed = false;
      for (let i = 0; i < next.length && !stopped; i++) {
        const row = next[i];
        try {
          await refreshAML(() => fetchExplorer('/api/explorer?action=aml', { signal: controller.signal })).catch(
            () => {},
          );
          if (stopped) return;
          const amlSnapshot = researchSnapshot(
            {},
            {
              ...analyzeAML(row.network, row.address, []),
              additionalSignals: [{ address: row.address, signals: additionalSignals(row.network, row.address) }],
            },
          );
          if (row.amlSnapshot && changesSince(row.amlSnapshot, amlSnapshot).labelsChanged) {
            const event = {
              id: 'aml:' + row.network + ':' + row.address + ':' + Date.now(),
              network: row.network,
              address: row.address,
              hash: row.address,
              at: new Date().toISOString(),
              read: false,
            };
            setEvents((old) => [event, ...old].slice(0, 100));
            if (!privateInvestigation && typeof Notification !== 'undefined' && Notification.permission === 'granted')
              new Notification('BlockRadia AML', {
                body: row.address + ' · ' + w('Attribution changed', 'Изменились метки', '标签变化'),
              });
          }
          next[i] = { ...row, amlSnapshot };
          const data = await fetchExplorer(
            '/api/explorer?' +
              new URLSearchParams({ network: row.network, action: 'address', q: row.address, refresh: '1' }),
            { signal: controller.signal, timeoutMs: 25000 },
          );
          if (stopped) return;
          if (data.history_error) {
            failed = true;
            continue;
          }
          if (data.partial_history) failed = true;
          const txs: any[] = [...new Map((data.transactions || []).map((tx: any) => [tx.hash, tx])).values()] as any[];
          const hashes = txs.map((tx) => tx.hash).filter(Boolean);
          const allowed = new Set(
            (data.transfers || [])
              .filter((t: any) =>
                matchesAlert(
                  {
                    network: row.network,
                    asset: row.asset || networkUnits[row.network].symbol,
                    minimum: row.minimum,
                    direction: row.direction,
                  },
                  row.address,
                  t,
                ),
              )
              .map((t: any) => t.hash),
          );
          const fresh = txs.filter(
            (tx) =>
              !row.seen.includes(tx.hash) &&
              (row.asset || (row.direction && row.direction !== 'all')
                ? allowed.has(tx.hash)
                : alertMatches(tx, row.minimum || '', networkUnits[row.network].decimals)),
          );
          if (row.ready && fresh.length) {
            const additions = fresh.map((tx) => ({
              id: row.network + ':' + tx.hash + ':' + row.address,
              network: row.network,
              address: row.address,
              hash: tx.hash,
              at: new Date().toISOString(),
              read: false,
            }));
            setEvents((old) => [...additions, ...old].slice(0, 100));
            if (!privateInvestigation && typeof Notification !== 'undefined' && Notification.permission === 'granted')
              new Notification('BlockRadia', {
                body: row.address + ' · ' + fresh.length + ' ' + w('new transactions', 'новых транзакций', '笔新交易'),
              });
          }
          next[i] = { ...row, amlSnapshot, ready: true, seen: [...new Set([...hashes, ...row.seen])].slice(0, 1000) };
        } catch {
          failed = true;
        }
      }
      if (!stopped) {
        setError(
          failed
            ? w(
                'Some checks were incomplete; retrying next cycle.',
                'Часть проверок не завершена; повторим в следующем цикле.',
                '部分检查未完成，将在下一周期重试。',
              )
            : '',
        );
        save(next);
      }
    }
    const timer = setTimeout(poll, Math.max(0, 60000 - (Date.now() - lastPoll.current)));
    return () => {
      stopped = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [items]);
  const watching = items.some((r) => r.network === network && r.address === address),
    unread = events.filter((e) => !e.read).length;
  const { language } = useI18n();
  const backgroundControl = privateInvestigation
    ? undefined
    : (typeof window === 'undefined'
        ? undefined
        : (window as Window & {
            blockradiaWindow?: { watchInBackground?: (enabled: boolean, language: string) => Promise<boolean> };
          })
      )?.blockradiaWindow?.watchInBackground;
  const [background, setBackground] = useState(false);
  const [backgroundError, setBackgroundError] = useState(false);
  async function changeBackground(enabled: boolean) {
    if (!backgroundControl) return;
    try {
      const active = await backgroundControl(enabled, language);
      setBackground(active);
      setBackgroundError(enabled && !active);
      investigationStorage.setItem('blockradia-background-watch', String(active));
    } catch {
      setBackgroundError(true);
    }
  }
  useEffect(() => {
    if (backgroundControl && investigationStorage.getItem('blockradia-background-watch') === 'true')
      void changeBackground(true);
  }, []);
  const content = (
    <div className="notification-center" ref={box}>
      <button
        className="icon-button notification-bell"
        title={w('Notifications', 'Уведомления', '通知')}
        aria-label={w('Notifications', 'Уведомления', '通知') + ' · ' + unread}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell size={19} />
        {unread > 0 && <b>{unread}</b>}
      </button>
      {open && (
        <section
          className="notification-popover"
          role="dialog"
          aria-label={w('Notification center', 'Центр уведомлений', '通知中心')}
        >
          <header>
            <h2>{w('Notifications', 'Уведомления', '通知')}</h2>
            <button className="icon-button" onClick={() => setOpen(false)} aria-label={w('Close', 'Закрыть', '关闭')}>
              <X size={18} />
            </button>
          </header>
          <p>
            {w(
              'Checks run while BlockRadia is running. The first check establishes a baseline.',
              'Проверяем, пока BlockRadia запущена. Первая проверка запоминает исходные операции.',
              '应用打开时检查。首次检查建立基线。',
            )}
          </p>
          {backgroundControl && (
            <label className="background-watch">
              <input type="checkbox" checked={background} onChange={(e) => void changeBackground(e.target.checked)} />
              {w(
                'Keep checking in the system tray when the window closes',
                'Продолжать проверку в системном трее после закрытия окна',
                '关闭窗口后在系统托盘中继续检查',
              )}
            </label>
          )}
          {backgroundError && (
            <p role="status">
              {w('The system tray could not be enabled.', 'Не удалось включить системный трей.', '无法启用系统托盘。')}
            </p>
          )}
          {address ? (
            <button
              className="export-button"
              disabled={!watching && items.length >= 10}
              onClick={async () => {
                if (
                  !watching &&
                  !privateInvestigation &&
                  typeof Notification !== 'undefined' &&
                  Notification.permission === 'default'
                )
                  await Notification.requestPermission();
                save(
                  watching
                    ? items.filter((r) => r.network !== network || r.address !== address)
                    : [...items, { network, address, seen: [], ready: false }],
                );
              }}
            >
              {watching
                ? w('Stop watching this wallet', 'Не отслеживать кошелёк', '停止监控钱包')
                : w('Watch this wallet', 'Отслеживать кошелёк', '监控钱包')}
            </button>
          ) : (
            <p>
              {w('Open a wallet to watch it.', 'Открой кошелёк, чтобы включить отслеживание.', '打开钱包以启用监控。')}
            </p>
          )}
          <details>
            <summary>
              {w('Watched wallets', 'Отслеживаемые кошельки', '监控的钱包')} · {items.length}/10
            </summary>
            {items.map((row) => (
              <div className="watch-row" key={row.network + row.address}>
                <button
                  className="link mono"
                  title={row.address}
                  onClick={() => {
                    onOpen({ network: row.network, q: row.address, kind: 'address' });
                    setOpen(false);
                  }}
                >
                  {row.network} · {row.address.slice(0, 10)}…{row.address.slice(-6)}
                </button>
                <label>
                  {w('Minimum amount', 'Минимальная сумма', '最低金额')} (
                  {row.asset || networkUnits[row.network].symbol})
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={row.minimum || ''}
                    onChange={(e) => save(items.map((r) => (r === row ? { ...r, minimum: e.target.value } : r)))}
                  />
                </label>
                <label>
                  {w('Asset (empty = native)', 'Актив (пусто = основная монета)', '资产（空白=原生币）')}
                  <input
                    value={row.asset || ''}
                    maxLength={128}
                    onChange={(e) => save(items.map((r) => (r === row ? { ...r, asset: e.target.value } : r)))}
                  />
                </label>
                <label>
                  {w('Direction', 'Направление', '方向')}
                  <select
                    value={row.direction || 'all'}
                    onChange={(e) => save(items.map((r) => (r === row ? { ...r, direction: e.target.value } : r)))}
                  >
                    <option value="all">{w('All', 'Все', '全部')}</option>
                    <option value="in">{w('Incoming', 'Входящие', '转入')}</option>
                    <option value="out">{w('Outgoing', 'Исходящие', '转出')}</option>
                  </select>
                </label>
                <button
                  className="icon-button"
                  aria-label={w('Stop watching', 'Отключить', '停止监控')}
                  onClick={() => save(items.filter((r) => r !== row))}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </details>
          {error && <p role="status">{error}</p>}
          <button className="link" onClick={() => setEvents((old) => old.map((e) => ({ ...e, read: true })))}>
            {w('Mark all read', 'Прочитать все', '全部已读')}
          </button>
          {!events.length && (
            <div className="notification-empty">{w('No new events yet', 'Новых событий пока нет', '暂无新事件')}</div>
          )}
          {events.map((e) => (
            <button
              className={'notification-event ' + (!e.read ? 'unread' : '')}
              key={e.id}
              onClick={() => {
                setEvents((old) => old.map((row) => (row.id === e.id ? { ...row, read: true } : row)));
                onOpen({ network: e.network, q: e.hash, kind: e.id.startsWith('aml:') ? 'address' : 'transaction' });
                setOpen(false);
              }}
            >
              <strong>
                {e.id.startsWith('aml:')
                  ? w('AML labels changed', 'Изменились метки AML', 'AML 标签变化')
                  : w('New transaction', 'Новая транзакция', '新交易')}{' '}
                · {e.network}
              </strong>
              <span>
                {e.hash.slice(0, 16)}… · {e.address.slice(0, 10)}…
              </span>
              <time>{new Date(e.at).toLocaleString(undefined, { timeZoneName: 'short' })}</time>
            </button>
          ))}
        </section>
      )}
    </div>
  );
  return target ? createPortal(content, target) : null;
}
