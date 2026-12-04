'use client';
import { useMemo, useState, useEffect, useRef } from 'react';
import { fetchExplorer } from '../../lib/explorer-client';
import { downloadReportPDF } from '../../lib/pdf-download';
import { useI18n } from '../../lib/i18n';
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
}: {
  network: string;
  address: string;
  bundle: any;
  onVisit: (address: string) => void;
}) {
  const { language } = useI18n();
  const w = (en: string, ru: string, zh: string) => (language === 'ru' ? ru : language === 'zh' ? zh : en);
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
  const historyReady = !bundle.history_loading;
  useEffect(() => {
    setDeep(null);
    deepKey.current = '';
  }, [network, address]);
  useEffect(() => {
    if (!historyReady) return;
    const key = network + ':' + address + ':' + deepRun;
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
    })
      .then((state) => {
        if (!controller.signal.aborted) setDeep(state);
      })
      .catch(() => {});
    return () => {
      controller.abort();
      deepKey.current = '';
    };
  }, [network, address, historyReady, deepRun]);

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
      : w('Not checked', 'Не проверено', '未检查');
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
      setExportError(
        w(
          'Could not create PDF. Please retry.',
          'Не удалось создать PDF. Повторите попытку.',
          '无法创建 PDF，请重试。',
        ),
      );
    } finally {
      setExporting(false);
    }
  }
  const sev = (s: string) =>
    (
      ({
        critical: w('Critical', 'Критический', '严重'),
        high: w('High', 'Высокий', '高'),
        medium: w('Medium', 'Средний', '中'),
        low: w('Low', 'Низкий', '低'),
      }) as Record<string, string>
    )[s] || s;
  const subject = (s: string) =>
    (
      ({
        address: w('This address', 'Этот адрес', '此地址'),
        counterparty: w('Counterparty', 'Контрагент', '交易对手'),
        second_hop: w('Second hop', 'Второй шаг', '二跳'),
        exposure: w('Exposure', 'Экспозиция', '敞口'),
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
        ? w(
            `Fresh · ${report.sanctions.coveredRecords} addresses for this network`,
            `Актуален · ${report.sanctions.coveredRecords} адресов для этой сети`,
            `最新 · 此网络 ${report.sanctions.coveredRecords} 个地址`,
          )
        : w(
            `Snapshot ${report.sanctions.ageHours ?? '?'} h old — new designations may be missing`,
            `Списку ${report.sanctions.ageHours ?? '?'} ч — новые записи могут отсутствовать`,
            `快照已 ${report.sanctions.ageHours ?? '?'} 小时 — 可能缺少新指定`,
          ),
    ],
    [
      scanners
        ? review.risk.gaps.some((g) => g.code === 'scanners_incomplete')
          ? false
          : true
        : scanLoading
          ? null
          : false,
      w('Live scanners · this address', 'Онлайн-сканеры · этот адрес', '在线扫描 · 此地址'),
      scanners
        ? scanners.sources.map((s) => s.name + ': ' + scannerStatus(s, language)).join(' · ')
        : scanLoading
          ? w('Checking…', 'Проверяем…', '检查中…')
          : w('Unavailable', 'Недоступны', '不可用'),
    ],
    [
      !review.historyIncomplete,
      w('Transfer history', 'История переводов', '转账历史'),
      `${report.transferCount} ${w('transfers', 'переводов', '笔转账')}${report.multiInputTransfers ? ` · ${report.multiInputTransfers} multi-input` : ''}${bundle.history_loading ? ' · ' + w('loading', 'загружается', '加载中') : ''}`,
    ],
    [
      true,
      w('Counterparties vs. lists', 'Контрагенты по спискам', '交易对手对照名单'),
      `${report.counterparties.length}`,
    ],
    [
      deep?.running ? null : deep ? scannedPeers === deep.peers.length : false,
      w('Counterparty scanners', 'Сканеры контрагентов', '交易对手扫描'),
      deep ? `${scannedPeers}/${deep.peers.length}` : w('Waiting for history', 'Ждём историю', '等待历史'),
    ],
    [
      deep?.running ? null : deep ? hopsOk === deep.secondHop.length : false,
      w('Second hop', 'Второй шаг', '二跳'),
      deep
        ? `${hopsOk}/${deep.secondHop.length} ${w('histories', 'историй', '历史')} · ${deep.secondHop.reduce((n, h) => n + h.counterparties, 0)} ${w('addresses', 'адресов', '地址')}`
        : '—',
    ],
    ...(['ethereum', 'base', 'arbitrum', 'optimism', 'polygon'].includes(network)
      ? [
          [
            !review.additionalStale,
            w('Address lists', 'Списки адресов', '地址名单'),
            review.additionalSources.map((s) => s.name + ' (' + s.recordCount + ')').join(' · '),
          ] as [boolean | null, string, string],
        ]
      : []),
  ];
  return (
    <section className="result-card aml-panel">
      <div className="section-heading">
        <div>
          <h2>{w('AML screening', 'AML-проверка', 'AML 筛查')}</h2>
          <p>
            {w(
              'Sanctions, live scanners, counterparties, second hop and value exposure',
              'Санкции, онлайн-сканеры, контрагенты, второй шаг и экспозиция по суммам',
              '制裁、在线扫描、交易对手、二跳和价值敞口',
            )}
          </p>
        </div>
        <div className="aml-actions">
          <button
            disabled={!!deep?.running || !historyReady}
            onClick={() => {
              setScanAttempt((v) => v + 1);
              setDeepRun((v) => v + 1);
            }}
          >
            {deep?.running || scanLoading
              ? w('Checking…', 'Проверяем…', '检查中…')
              : w('Re-run checks', 'Перепроверить', '重新检查')}
          </button>
          <button disabled={exporting} onClick={download}>
            {exporting ? w('Creating PDF…', 'Создаём PDF…', '正在生成 PDF…') : w('PDF report', 'Отчёт PDF', 'PDF 报告')}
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
          {w('Checked', 'Проверено', '检查时间')}: {date(report.generatedAt)}
          {deep?.running ? ' · ' + w('deep check in progress', 'идёт углублённая проверка', '深度检查进行中') : ''}
        </small>
      </div>

      {risk.signals.length > 0 && (
        <div className="aml-block">
          <h3>
            {w('Findings', 'Найденные признаки', '发现')} <span>{risk.signals.length}</span>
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
                      {w('via', 'через', '经由')} <code>{s.via}</code>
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
          <h3>
            {w(
              'Value exposure in the loaded sample',
              'Экспозиция по суммам в загруженной выборке',
              '已加载样本中的价值敞口',
            )}
          </h3>
          <div className="table-scroll">
            <table className="aml-exposure">
              <thead>
                <tr>
                  <th>{w('Asset', 'Актив', '资产')}</th>
                  <th>{w('Received', 'Получено', '收到')}</th>
                  <th>{w('From high-risk', 'От рискованных', '来自高风险')}</th>
                  <th>{w('From sanctioned', 'От санкционных', '来自受制裁')}</th>
                  <th>{w('Sent', 'Отправлено', '发送')}</th>
                  <th>{w('To high-risk', 'Рискованным', '发往高风险')}</th>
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
              'Shares are by value per asset, direct counterparties only. Different assets are never added together.',
              'Доли считаются по сумме отдельно для каждого актива, только прямые контрагенты. Разные активы не суммируются.',
              '按每种资产的价值计算比例，仅限直接交易对手。不同资产不会相加。',
            )}
          </p>
        </div>
      )}

      <div className="aml-block">
        <h3>{w('Coverage', 'Покрытие проверки', '覆盖范围')}</h3>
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
              {w('Limitations of this result', 'Ограничения этого результата', '此结果的限制')} ({risk.gaps.length})
            </summary>
            {risk.gaps.map((g) => (
              <p key={g.code}>
                {g.essential ? '● ' : '○ '}
                {g.detail}
              </p>
            ))}
          </details>
        )}
        {scanFailed && (
          <p role="alert">
            {w(
              'Scanner results could not be loaded. This check is incomplete.',
              'Не удалось загрузить результаты сканеров. Проверка неполная.',
              '无法加载扫描结果。检查不完整。',
            )}
          </p>
        )}
      </div>

      {scanners && (
        <details className="aml-block">
          <summary>
            {w('Live scanner evidence · this address', 'Данные онлайн-сканеров · этот адрес', '在线扫描证据 · 此地址')}
          </summary>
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
                    <strong>
                      {finding.kind === 'risk'
                        ? w('Risk flag', 'Метка риска', '风险标记')
                        : w('Public label', 'Публичная метка', '公开标签')}
                    </strong>
                    : {scannerFindingLabel(finding, language)}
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
          {w('Counterparties', 'Контрагенты', '交易对手')} ({report.counterparties.length})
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
                <span className="aml-clean">{w('Scanned · no flags', 'Проверен · меток нет', '已扫描 · 无标记')}</span>
              )}
              <details>
                <summary>
                  {w('Transactions', 'Транзакции', '交易')} ({p.hashes.length})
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
        <summary>{w('Methodology and sources', 'Методика и источники', '方法与来源')}</summary>
        {explanation.slice(1).map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p>
          <a href={report.sanctions.source} target="_blank" rel="noreferrer">
            OFAC SDN
          </a>{' '}
          · {date(report.sanctions.retrievedAt)} · {report.sanctions.recordCount} {w('records', 'записей', '条记录')} ·
          SHA-256 {String(report.sanctions.sha256).slice(0, 12)}…
        </p>
        {review.additionalSources.map((source) => (
          <p key={source.source}>
            <a href={source.source} target="_blank" rel="noreferrer">
              {source.name}
            </a>{' '}
            · {date(source.retrievedAt)} · {source.recordCount} {w('records', 'записей', '条记录')}
          </p>
        ))}
        {report.attribution && (
          <p>
            <ExchangeBadge network={network} address={address} />{' '}
            <a href={report.attribution.source} target="_blank" rel="noreferrer">
              {w('Address attribution source', 'Источник метки адреса', '地址标签来源')}
            </a>
          </p>
        )}
      </details>
    </section>
  );
}
