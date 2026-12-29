import { useEffect, useRef, useState } from 'react';
import { X, RefreshCw, ArrowRight } from 'lucide-react';
import { fetchExplorer } from '../../lib/explorer-client';
import { networkUnits } from '../../lib/workspace-ux';
import { useWords } from './ResearchTools';
import WalletAddress from './WalletAddress';
export default function TransactionDrawer({
  network,
  hash,
  names,
  onClose,
  onWallet,
  onCopy,
}: {
  network: string;
  hash: string;
  names: Record<string, string>;
  onClose: () => void;
  onWallet: (network: string, address: string) => void;
  onCopy: (value: string) => void;
}) {
  const w = useWords(),
    [data, setData] = useState<any>(null),
    [price, setPrice] = useState<number | null>(null),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0),
    panel = useRef<HTMLElement>(null);
  const unit = networkUnits[network];
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose();
      }
      if (event.key === 'Tab') {
        const list = Array.from(
          panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,select,textarea') || [],
        );
        const index = list.indexOf(document.activeElement as HTMLElement);
        if (event.shiftKey && index <= 0) {
          event.preventDefault();
          list.at(-1)?.focus();
        } else if (!event.shiftKey && index === list.length - 1) {
          event.preventDefault();
          list[0]?.focus();
        }
      }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      previous?.focus();
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError('');
    setPrice(null);
    void fetchExplorer(
      '/api/explorer?' + new URLSearchParams({ network, action: 'transaction', q: hash, refresh: '1' }),
      { signal: controller.signal, timeoutMs: 38000 },
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          const tx = result.data || result.transactions?.[0];
          if (!tx) throw Error(w('Источник не вернул транзакцию'));
          setData(tx);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    void fetchExplorer('/api/explorer?' + new URLSearchParams({ network, action: 'market', period: '1Ч' }), {
      signal: controller.signal,
      timeoutMs: 16000,
    })
      .then((result) => {
        if (
          !controller.signal.aborted &&
          result.price != null &&
          Number.isFinite(Number(result.price)) &&
          Number(result.price) > 0
        )
          setPrice(Number(result.price));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [network, hash, retry]);
  const address = (value: any) => (typeof value === 'string' ? value : value?.hash);
  const amount = (raw: any) =>
    raw == null ? '—' : (Number(raw) / 10 ** unit.decimals).toLocaleString(undefined, { maximumFractionDigits: 9 });
  const native = data?.value != null && !data?.token_amount;
  const nickname = (a: string) =>
    names[
      network +
        ':' +
        (['ethereum', 'base', 'arbitrum', 'polygon', 'optimism', 'bnb'].includes(network) ? a.toLowerCase() : a)
    ];
  const wallet = (a?: string) => (
    <WalletAddress
      network={network}
      address={a}
      nickname={a ? nickname(a) : undefined}
      onOpen={(a) => onWallet(network, a)}
      onCopy={onCopy}
    />
  );
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        ref={panel}
        className="transaction-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={w('Детали транзакции')}
        onClick={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <small>{network.charAt(0).toUpperCase() + network.slice(1)}</small>
            <h2>{w('Детали транзакции')}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label={w('Закрыть детали')}>
            <X size={20} />
          </button>
        </header>
        <button className="drawer-hash" title={w('Скопировать хеш')} onClick={() => onCopy(hash)}>
          {hash}
        </button>
        {error ? (
          <div role="alert">
            <p>{error}</p>
            <button className="export-button" onClick={() => setRetry((v) => v + 1)}>
              {w('Повторить')}
            </button>
          </div>
        ) : !data ? (
          <div className="drawer-loading" role="status">
            <RefreshCw className="spin" size={20} />
            {w('Загружаем транзакцию из сети…')}
          </div>
        ) : (
          <>
            <div className="drawer-amount">
              <small>{w('Сумма')}</small>
              <strong>
                {data.token_amount !== undefined
                  ? Number(data.token_amount).toLocaleString() + ' ' + data.token_symbol
                  : amount(data.value) + ' ' + unit.symbol}
              </strong>
              {native && price !== null && (
                <span>
                  ≈{' '}
                  {((Number(data.value) / 10 ** unit.decimals) * price).toLocaleString(undefined, {
                    style: 'currency',
                    currency: 'USD',
                  })}{' '}
                  · {w('текущий курс')}
                </span>
              )}
            </div>
            <div className="drawer-route">
              {wallet(address(data.from))}
              <ArrowRight size={16} />
              {wallet(address(data.to))}
            </div>
            <dl>
              {[
                [
                  w('Дата и время'),
                  data.timestamp && Number.isFinite(Date.parse(data.timestamp))
                    ? new Date(data.timestamp).toLocaleString(undefined, { timeZoneName: 'short' })
                    : '—',
                ],
                [
                  w('Статус'),
                  data.status === 'pending'
                    ? w('Ожидает')
                    : data.status === 'error'
                      ? w('Ошибка')
                      : ['ok', 'SUCCESS', 'confirmed'].includes(data.status)
                        ? w('Подтверждена')
                        : w('Неизвестно'),
                ],
                [w('Блок'), data.block_number ?? '—'],
                [w('Подтверждения'), data.confirmations ?? w('Источник не передал количество')],
                [
                  data.fee?.kind === 'execution' ? w('Комиссия исполнения') : w('Комиссия сети'),
                  data.fee?.value != null
                    ? amount(data.fee.value) + ' ' + unit.symbol
                    : w('Источник не передал комиссию'),
                ],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <button className="export-button" onClick={() => setRetry((v) => v + 1)}>
              {w('Обновить транзакцию')}
            </button>
          </>
        )}
      </aside>
    </div>
  );
}
