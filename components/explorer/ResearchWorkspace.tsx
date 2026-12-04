'use client';
import { investigationStorage } from '../../lib/investigation-storage';
import { useEffect, useRef, useState } from 'react';
import { fetchExplorer } from '../../lib/explorer-client';
import { coverage, compareWallets, researchSnapshot, changesSince } from '../../lib/research';
import { analyzeAML } from '../../lib/aml';
import { refreshAML } from '../../lib/aml-refresh';
import { useWords } from './ResearchTools';

export default function ResearchWorkspace({
  network,
  address,
  bundle,
  onOpen,
}: {
  network: string;
  address: string;
  bundle: any;
  onOpen: (address: string) => void;
}) {
  const w = useWords(),
    [wallets, setWallets] = useState<{ network: string; address: string }[]>([]),
    [portfolio, setPortfolio] = useState<any[]>([]),
    [comparison, setComparison] = useState<any>(null),
    [other, setOther] = useState(''),
    [change, setChange] = useState<any>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [amlState, setAMLState] = useState('');
  const last = useRef<any>(null),
    info = coverage(bundle),
    abort = useRef<AbortController | null>(null);
  useEffect(() => {
    try {
      const data = JSON.parse(investigationStorage.getItem('blockradia-portfolio') || '[]');
      if (Array.isArray(data))
        setWallets(data.filter((r) => typeof r.address === 'string' && typeof r.network === 'string').slice(0, 20));
    } catch {}
    return () => abort.current?.abort();
  }, []);
  useEffect(() => {
    if (bundle.history_loading || last.current === bundle) return;
    last.current = bundle;
    try {
      const key = 'blockradia-research-snapshots',
        data = JSON.parse(investigationStorage.getItem(key) || '{}'),
        id = network + ':' + address;
      const next = researchSnapshot(bundle, analyzeAML(network, address, bundle.transfers || []));
      setChange(changesSince(data[id], next));
      // Failed history is not a new baseline.
      if (!info.partial) {
        delete data[id];
        data[id] = next;
        investigationStorage.setItem(key, JSON.stringify(Object.fromEntries(Object.entries(data).slice(-30))));
      }
    } catch {
      setError(w('Не удалось сохранить исходную проверку.'));
    }
  }, [bundle, network, address]);
  useEffect(() => {
    setComparison(null);
    setOther('');
  }, [network, address]);
  async function updateAML(force = false) {
    try {
      await refreshAML(() => fetchExplorer('/api/explorer?action=aml'), force);
      setAMLState(w('Источники проверены'));
      window.dispatchEvent(new Event('blockradia-aml-updated'));
    } catch {
      setAMLState(w('Обновление не удалось; проверьте даты источников в AML.'));
    }
  }
  useEffect(() => {
    void updateAML();
    const timer = setInterval(() => void updateAML(), 60000);
    return () => clearInterval(timer);
  }, []);
  function saveWallets(next: typeof wallets) {
    try {
      investigationStorage.setItem('blockradia-portfolio', JSON.stringify(next));
      setWallets(next);
    } catch {
      setError(w('Хранилище недоступно'));
    }
  }
  async function loadPortfolio() {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError('');
    const result = [];
    try {
      for (const wallet of wallets) {
        try {
          result.push(
            await fetchExplorer(
              '/api/explorer?' +
                new URLSearchParams({ network: wallet.network, action: 'portfolio', q: wallet.address }),
              { signal: controller.signal, timeoutMs: 65000 },
            ),
          );
        } catch {
          if (controller.signal.aborted) return;
          result.push({ ...wallet, error: w('Баланс недоступен') });
        }
      }
      setPortfolio(result);
    } finally {
      setBusy(false);
    }
  }
  async function compare() {
    if (!other.trim() || other.length > 128) return;
    setBusy(true);
    setError('');
    try {
      const data = await fetchExplorer(
        '/api/explorer?' + new URLSearchParams({ network, action: 'address', q: other.trim() }),
        { timeoutMs: 65000 },
      );
      setComparison(compareWallets(network, address, other.trim(), bundle, data));
    } catch {
      setError(w('Сравнение недоступно. Проверьте адрес и повторите.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="research-panel">
      <h2>{w('Рабочее пространство исследования')}</h2>
      <p>
        {w('Покрытие')}: {info.rows} {w('операций')} · {info.from || '—'} — {info.to || '—'} · {info.source} ·{' '}
        {info.partial ? w('Неполное') : w('Загруженная выборка')}
      </p>
      <p>
        {change?.baseline
          ? w('Первая проверка создаёт исходный снимок.')
          : change
            ? w('С прошлой проверки') +
              ': ' +
              change.newHashes.length +
              ' ' +
              w('новых операций') +
              ' · ' +
              w('Изменились метки') +
              ': ' +
              String(change.labelsChanged)
            : ''}
      </p>
      {change?.newHashes?.length > 0 && (
        <details>
          <summary>{w('Хеши новых операций')}</summary>
          {change.newHashes.map((hash: string) => (
            <p key={hash}>
              <code>{hash}</code>
            </p>
          ))}
        </details>
      )}
      <button onClick={() => updateAML(true)}>{w('Обновить AML-источники')}</button>
      <span role="status"> {amlState}</span>
      <details>
        <summary>{w('Сравнить кошельки')}</summary>
        <label>
          {w('Второй адрес в этой сети')}
          <input value={other} maxLength={128} onChange={(e) => setOther(e.target.value)} />
        </label>
        <button disabled={busy} onClick={compare}>
          {w('Сравнить')}
        </button>
        {comparison && (
          <div>
            <p>
              {w('Прямые переводы')}: {comparison.direct.length} · {w('Общие контрагенты')}: {comparison.common.length}
            </p>
            {comparison.coverage.some((c: any) => c.partial) && <p>{w('Сравнение использует неполную историю.')}</p>}
            {comparison.common.map((a: string) => (
              <button key={a} onClick={() => onOpen(a)}>
                <code>{a}</code>
              </button>
            ))}
            {comparison.direct.slice(0, 30).map((t: any) => (
              <p key={t.id}>
                {t.amount} {t.symbol} · <code>{t.hash}</code>
              </p>
            ))}
          </div>
        )}
      </details>
      <details>
        <summary>
          {w('Портфель по сетям')} · {wallets.length}/20
        </summary>
        <button
          disabled={wallets.length >= 20 || wallets.some((r) => r.network === network && r.address === address)}
          onClick={() => saveWallets([...wallets, { network, address }])}
        >
          {w('Добавить кошелёк')}
        </button>
        <button disabled={busy || !wallets.length} onClick={loadPortfolio}>
          {busy ? w('Загрузка…') : w('Обновить балансы')}
        </button>
        {wallets.map((r) => (
          <div className="research-row" key={r.network + r.address}>
            <code>
              {r.network} · {r.address}
            </code>
            <button onClick={() => saveWallets(wallets.filter((x) => x !== r))}>{w('Удалить')}</button>
          </div>
        ))}
        <p>
          {w('Известная сумма USD')}: ${portfolio.reduce((s, r) => s + (r.knownUSD || 0), 0).toFixed(2)} ·{' '}
          {w('Активы без оценки')}: {portfolio.reduce((s, r) => s + (r.unpriced || 0), 0)}
        </p>
        {portfolio.map((r, i) => (
          <div key={i}>
            <p>
              {r.network} · {r.address} · {r.error || r.source} {r.partial ? '⚠' : ''}
            </p>
            {r.assets?.map((a: any) => (
              <p key={a.asset}>
                {a.symbol}: {a.balance ?? '—'} · {a.usd == null ? 'USD —' : '$' + a.usd.toFixed(2)}
              </p>
            ))}
          </div>
        ))}
      </details>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
