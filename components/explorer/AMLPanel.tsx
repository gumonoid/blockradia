'use client';
import { useMemo, useState, useEffect, useRef } from 'react';
import { fetchExplorer } from '../../lib/explorer-client';
import { downloadReportPDF } from '../../lib/pdf-download';
import { t, tf, useI18n } from '../../lib/i18n';
import ExchangeBadge from './ExchangeBadge';
import {
  buildAMLReview,
  amlExplanation,
  validScannerFeed,
  scannerStatus,
  scannerFindingLabel,
  levelLabel,
  confidenceLabel,
} from '../../lib/aml-review';
import { runDeepCheck } from '../../lib/aml-deep';
import type { DeepCheck } from '../../lib/aml-risk';
import type { ScannerFeed } from '../../lib/aml-scanner-types';

const fmtAmount = (value: number) =>
  value >= 1000
    ? value.toLocaleString(undefined, { maximumFractionDigits: 0 })
    : value.toLocaleString(undefined, { maximumFractionDigits: 6 });

export default function AMLPanel({
  network,
  address,
  bundle,
  onVisit,
  onLoadFullHistory,
  historyExtending = false,
}: {
  network: string;
  address: string;
  bundle: any;
  onVisit: (address: string) => void;
  /** Loads older history pages (up to the history limit) for a wider exposure analysis. */
  onLoadFullHistory?: () => Promise<void>;
  historyExtending?: boolean;
}) {
  const { language } = useI18n();
  const w = t;
  const [amlVersion, setAMLVersion] = useState(0);
  useEffect(() => {
    const update = () => setAMLVersion((v) => v + 1);
    window.addEventListener('blockradia-aml-updated', update);
    return () => window.removeEventListener('blockradia-aml-updated', update);
  }, []);
  const [scan, setScan] = useState<ScannerFeed | null>(null),
    [scanLoading, setScanLoading] = useState(true),
    [scanFailed, setScanFailed] = useState(false),
    [scanAttempt, setScanAttempt] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setScanAttempt((v) => v + 1), 300000);
    return () => clearInterval(timer);
  }, [network, address]);
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setScan(null);
    setScanLoading(true);
    setScanFailed(false);
    fetchExplorer('/api/explorer?' + new URLSearchParams({ network, action: 'aml-address', q: address }), {
      signal: controller.signal,
      timeoutMs: 75000,
    })
      .then((data) => {
        if (!validScannerFeed(data, network, address)) throw Error('Invalid scanner response');
        if (!cancelled) setScan(data);
      })
      .catch(() => {
        if (!cancelled) setScanFailed(true);
      })
      .finally(() => {
        if (!cancelled) setScanLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [network, address, scanAttempt]);

  // Deep check: live scanners for the most active counterparties and their own counterparties (second hop).
  const [deep, setDeep] = useState<DeepCheck | null>(null),
    [deepRun, setDeepRun] = useState(0);
  const deepKey = useRef('');
  const historyReady = !bundle.history_loading,
    hasTransfers = !!bundle.transfers?.length;
  useEffect(() => {
    setDeep(null);
    deepKey.current = '';
  }, [network, address]);
  useEffect(() => {
    if (!historyReady) return;
    // A failed history that loads on retry brings the first counterparties: check them then.
    const key = network + ':' + address + ':' + deepRun + ':' + hasTransfers;
    if (deepKey.current === key) return;
    deepKey.current = key;
    const report = buildAMLReview(network, address, bundle, null).report;
    if (!report.counterparties.length) {
      setDeep({
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        peers: [],
        peerScans: {},
        secondHop: [],
        running: false,
      });
      return;
    }
    const controller = new AbortController();
    setDeep({ startedAt: new Date().toISOString(), peers: [], peerScans: {}, secondHop: [], running: true });
    runDeepCheck({
      network,
      address,
      report,
      signal: controller.signal,
      onProgress: (state) => {
        if (!controller.signal.aborted) setDeep(state);
      },
      fetchJSON: (path, signal) => fetchExplorer(path, { signal, timeoutMs: 60000 }),
      limit: 12,
    })
      .then((state) => {
        if (!controller.signal.aborted) setDeep(state);
      })
      .catch(() => {});
    return () => {
      controller.abort();
      deepKey.current = '';
    };
  }, [network, address, historyReady, hasTransfers, deepRun]);

  const review = useMemo(
    () => buildAMLReview(network, address, bundle, scan, deep),
    [network, address, bundle, scan, deep, amlVersion],
  );
  const { report, rating, scanners, risk } = review;
  const date = (value: string | null | undefined) =>
    value && Number.isFinite(Date.parse(value))
      ? new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : language === 'zh' ? 'zh-CN' : 'en-GB', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(value))
      : w('Не проверено');
  const [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState('');
  const signals = review.signals.map((p) => ({ address: p.address, signals: p.items }));
  const explanation = amlExplanation(review, language);
  async function download() {
    setExporting(true);
    setExportError('');
    try {
      const data = {
        ...report,
        rating,
        risk,
        deep,
        additionalSignals: signals,
        scannerEvidence: scanners,
        listSources: review.additionalSources,
        explanation,
        warnings: bundle.warnings,
      };
      await downloadReportPDF('aml', data, 'blockradia-aml-' + network + '.pdf');
    } catch {
      setExportError(w('Не удалось создать PDF. Повторите попытку.'));
    } finally {
      setExporting(false);
    }
  }
  const sev = (s: string) =>
    (
      ({
        critical: w('Критический'),
        high: w('Высокий'),
        medium: w('Средний'),
        low: w('Низкий'),
      }) as Record<string, string>
    )[s] || s;
  const subject = (s: string) =>
    (
      ({
        address: w('Этот адрес'),
        counterparty: w('Контрагент'),
        second_hop: w('Второй шаг'),
        exposure: w('Экспозиция'),
      }) as Record<string, string>
    )[s] || s;
  const flagFor = (a: string) => risk.signals.filter((s) => s.address === a && s.subject === 'counterparty');
  const scannedPeers = deep ? deep.peers.filter((p) => deep.peerScans[p]).length : 0;
  const hopsOk = deep ? deep.secondHop.filter((h) => h.status === 'ok').length : 0;
  const checks: [boolean | null, string, string][] = [
    [
      report.sanctions.fresh ? true : false,
      'OFAC SDN',
      report.sanctions.fresh
        ? tf('Актуален · {count} адресов для этой сети', { count: report.sanctions.coveredRecords })
        : tf('Списку {hours} ч — новые записи могут отсутствовать', { hours: report.sanctions.ageHours ?? '?' }),
    ],
    [
      scanners
        ? review.risk.gaps.some((g) => g.code === 'scanners_incomplete')
          ? false
          : true
        : scanLoading
          ? null
          : false,
      w('Онлайн-сканеры · этот адрес'),
      scanners
        ? scanners.sources.map((s) => s.name + ': ' + scannerStatus(s, language)).join(' · ')
        : scanLoading
          ? w('Проверяем…')
          : w('Недоступны'),
    ],
    [
      !review.historyIncomplete,
      w('История переводов'),
      `${report.transferCount} ${w('переводов')}${report.multiInputTransfers ? ` · ${report.multiInputTransfers} multi-input` : ''}${bundle.history_loading ? ' · ' + w('загружается') : ''}`,
    ],
    [true, w('Контрагенты по спискам'), `${report.counterparties.length}`],
    [
      deep?.running ? null : deep ? scannedPeers === deep.peers.length : false,
      w('Сканеры контрагентов'),
      deep ? `${scannedPeers}/${deep.peers.length}` : w('Ждём историю'),
    ],
    [
      deep?.running ? null : deep ? hopsOk === deep.secondHop.length : false,
      w('Второй шаг'),
      deep
        ? `${hopsOk}/${deep.secondHop.length} ${w('историй')} · ${deep.secondHop.reduce((n, h) => n + h.counterparties, 0)} ${w('адресов')}`
        : '—',
    ],
    ...(['ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'bnb'].includes(network)
      ? [
          [
            !review.additionalStale,
            w('Списки адресов'),
            review.additionalSources.map((s) => s.name + ' (' + s.recordCount + ')').join(' · '),
          ] as [boolean | null, string, string],
        ]
      : []),
  ];
  return (
    <section className="result-card aml-panel">
      <div className="section-heading">
        <div>
          <h2>{w('AML-проверка')}</h2>
          <p>{w('Санкции, онлайн-сканеры, контрагенты, второй шаг и экспозиция по суммам')}</p>
        </div>
        <div className="aml-actions">
          <button
            disabled={!!deep?.running || !historyReady}
            onClick={() => {
              setScanAttempt((v) => v + 1);
              setDeepRun((v) => v + 1);
            }}
          >
            {deep?.running || scanLoading ? w('Проверяем…') : w('Перепроверить')}
          </button>
          {onLoadFullHistory && bundle.next_cursor && (
            <button
              disabled={historyExtending || !!deep?.running || !historyReady}
              title={w('Загрузить до 1000 операций и пересчитать экспозицию и контрагентов')}
              onClick={async () => {
                await onLoadFullHistory();
                setDeepRun((v) => v + 1);
              }}
            >
              {historyExtending ? w('Загружаем историю…') : w('Проверить по расширенной истории')}
            </button>
          )}
          <button disabled={exporting} onClick={download}>
            {exporting ? w('Создаём PDF…') : w('Отчёт PDF')}
          </button>
        </div>
      </div>
      {exportError && <p role="alert">{exportError}</p>}
      <div className={'aml-verdict aml-level-' + rating.level} role="status">
        <div className="aml-verdict-main">
          <span className="aml-level-dot" />
          <div>
            <strong>{levelLabel(rating.level, language)}</strong>
            <span className={'aml-confidence aml-confidence-' + rating.confidence}>
              {confidenceLabel(rating.confidence, language)}
            </span>
          </div>
        </div>
        <p>{explanation[0]}</p>
        <small>
          {w('Проверено')}: {date(report.generatedAt)}
          {deep?.running ? ' · ' + w('идёт углублённая проверка') : ''}
        </small>
      </div>

      {risk.signals.length > 0 && (
        <div className="aml-block">
          <h3>
            {w('Найденные признаки')} <span>{risk.signals.length}</span>
          </h3>
          <ul className="aml-signals">
            {risk.signals.slice(0, 40).map((s, i) => (
              <li key={i} className="aml-signal">
                <span className={'sev-pill sev-' + s.severity}>{sev(s.severity)}</span>
                <div>
                  <div className="aml-signal-head">
                    <b>{subject(s.subject)}</b>
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noreferrer">
                        {s.source}
                      </a>
                    ) : (
                      <span>{s.source}</span>
                    )}
                  </div>
                  <p>
                    {s.code.startsWith('scanner_') || s.code.startsWith('counterparty_scanner_')
                      ? scannerFindingLabel(
                          { code: s.code.replace(/^(counterparty_)?scanner_/, ''), label: s.detail, kind: 'risk' },
                          language,
                        )
                      : s.detail}
                  </p>
                  {s.subject !== 'address' && s.subject !== 'exposure' && (
                    <button className="aml-address" onClick={() => onVisit(s.address)}>
                      <code>{s.address}</code>
                    </button>
                  )}
                  {s.via && (
                    <small>
                      {w('через')} <code>{s.via}</code>
                    </small>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {risk.exposure.length > 0 && (
        <div className="aml-block">
          <h3>{w('Экспозиция по суммам в загруженной выборке')}</h3>
          <div className="table-scroll">
            <table className="aml-exposure">
              <thead>
                <tr>
                  <th>{w('Актив')}</th>
                  <th>{w('Получено')}</th>
                  <th>{w('От рискованных')}</th>
                  <th>{w('От санкционных')}</th>
                  <th>{w('Отправлено')}</th>
                  <th>{w('Рискованным')}</th>
                </tr>
              </thead>
              <tbody>
                {risk.exposure.map((e) => (
                  <tr key={e.asset}>
                    <td>
                      <b>{e.symbol}</b>
                    </td>
                    <td>
                      {fmtAmount(e.incoming)} <small>· {e.transfersIn}</small>
                    </td>
                    <td className={e.flaggedInShare ? 'aml-hot' : ''}>{e.flaggedInShare}%</td>
                    <td className={e.sanctionedInShare ? 'aml-hot' : ''}>{e.sanctionedInShare}%</td>
                    <td>
                      {fmtAmount(e.outgoing)} <small>· {e.transfersOut}</small>
                    </td>
                    <td className={e.flaggedOutShare ? 'aml-hot' : ''}>{e.flaggedOutShare}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="aml-note">
            {w(
              'Доли считаются по сумме отдельно для каждого актива, только прямые контрагенты. Разные активы не суммируются.',
            )}
          </p>
        </div>
      )}

      <div className="aml-block">
        <h3>{w('Покрытие проверки')}</h3>
        <ul className="aml-coverage">
          {checks.map(([ok, label, detail]) => (
            <li key={label} className={ok === null ? 'pending' : ok ? 'ok' : 'gap'}>
              <span aria-hidden="true">{ok === null ? '…' : ok ? '✓' : '!'}</span>
              <div>
                <b>{label}</b>
                <small>{detail}</small>
              </div>
            </li>
          ))}
        </ul>
        {risk.gaps.length > 0 && (
          <details>
            <summary>
              {w('Ограничения этого результата')} ({risk.gaps.length})
            </summary>
            {risk.gaps.map((g) => (
              <p key={g.code}>
                {g.essential ? '● ' : '○ '}
                {g.detail}
              </p>
            ))}
          </details>
        )}
        {scanFailed && <p role="alert">{w('Не удалось загрузить результаты сканеров. Проверка неполная.')}</p>}
      </div>

      {scanners && (
        <details className="aml-block">
          <summary>{w('Данные онлайн-сканеров · этот адрес')}</summary>
          <div className="aml-source-grid">
            {scanners.sources.map((source) => (
              <article className="aml-source-card" key={source.id}>
                <h4>
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.name}
                  </a>
                </h4>
                <p>
                  {scannerStatus(source, language)}
                  {source.totalChecks > 0 ? ` · ${source.checks}/${source.totalChecks}` : ''}
                </p>
                <small>{date(source.checkedAt)}</small>
                {source.findings.map((finding, i) => (
                  <p key={i}>
                    <strong>{finding.kind === 'risk' ? w('Метка риска') : w('Публичная метка')}</strong>:{' '}
                    {scannerFindingLabel(finding, language)}
                    {finding.attribution ? ' · ' + finding.attribution : ''}
                  </p>
                ))}
              </article>
            ))}
          </div>
        </details>
      )}

      <details className="aml-block">
        <summary>
          {w('Контрагенты')} ({report.counterparties.length})
        </summary>
        {report.counterparties.slice(0, 200).map((p) => {
          const flags = flagFor(p.address);
          return (
            <div className={'aml-peer' + (flags.length ? ' flagged' : '')} key={p.address}>
              <button onClick={() => onVisit(p.address)}>
                <code>{p.address}</code>
              </button>
              <ExchangeBadge network={network} address={p.address} />
              <span>
                ↓ {p.incoming} · ↑ {p.outgoing}
              </span>
              {flags.map((f, i) => (
                <span key={i} className={'sev-pill sev-' + f.severity}>
                  {f.source}
                </span>
              ))}
              {deep?.peerScans[p.address] && !flags.length && (
                <span className="aml-clean">{w('Проверен · меток нет')}</span>
              )}
              <details>
                <summary>
                  {w('Транзакции')} ({p.hashes.length})
                </summary>
                {p.hashes.map((h) => (
                  <code className="aml-hash" key={h}>
                    {h}
                  </code>
                ))}
              </details>
            </div>
          );
        })}
      </details>

      <details className="aml-block">
        <summary>{w('Методика и источники')}</summary>
        {explanation.slice(1).map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p>
          <a href={report.sanctions.source} target="_blank" rel="noreferrer">
            OFAC SDN
          </a>{' '}
          · {date(report.sanctions.retrievedAt)} · {report.sanctions.recordCount} {w('записей')} · SHA-256{' '}
          {String(report.sanctions.sha256).slice(0, 12)}…
        </p>
        {review.additionalSources.map((source) => (
          <p key={source.source}>
            <a href={source.source} target="_blank" rel="noreferrer">
              {source.name}
            </a>{' '}
            · {date(source.retrievedAt)} · {source.recordCount} {w('записей')}
          </p>
        ))}
        {report.attribution && (
          <p>
            <ExchangeBadge network={network} address={address} />{' '}
            <a href={report.attribution.source} target="_blank" rel="noreferrer">
              {w('Источник метки адреса')}
            </a>
          </p>
        )}
      </details>
    </section>
  );
}
