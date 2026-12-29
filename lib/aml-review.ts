import { analyzeAML } from './aml.ts';
import { additionalSignals } from './aml-status.ts';
import { assessRisk } from './aml-risk.ts';
import type { CoverageGap, DeepCheck } from './aml-risk.ts';
import { currentAdditionalSources } from './aml-refresh.ts';
import type { ScannerFeed, ScannerSource, ScannerFinding } from './aml-scanner-types.ts';

import { chains, explorers, securityFlags } from './aml-scanner-types.ts';

/**
 * Scanner checks that must succeed for full coverage. TRONSCAN needs a server key: without one it is
 * reported as not configured (a non-essential gap, like Chainalysis), not as a failed check.
 */
function requiredChecks(network: string, feed?: ScannerFeed): Record<string, number> {
  if (Object.hasOwn(explorers, network)) return { goplus: securityFlags.length + 1, blockscout: 1 };
  if (network === 'bnb') return { goplus: securityFlags.length + 1 };
  if (network === 'tron')
    return feed?.sources.some((s) => s.id === 'tronscan' && s.status === 'not_configured')
      ? { goplus: securityFlags.length + 1 }
      : { goplus: securityFlags.length + 1, tronscan: 1 };
  return {};
}

function sourceOrigin(network: string, id: string) {
  if (id === 'goplus')
    return Object.hasOwn(chains, network) ? 'https://api.gopluslabs.io' : 'https://docs.gopluslabs.io';
  if (id === 'blockscout' && Object.hasOwn(explorers, network)) return 'https://' + explorers[network];
  if (id === 'tronscan' && network === 'tron') return 'https://tronscan.org';
  if (id === 'chainalysis') return 'https://public.chainalysis.com';
  if (id === 'stablecoin' && network === 'tron') return 'https://tronscan.org';
  if (id === 'stablecoin' && Object.hasOwn(explorers, network)) return 'https://' + explorers[network];
  return null;
}

export function validScannerFeed(value: any, network: string, address: string): value is ScannerFeed {
  const same =
    typeof value?.address === 'string' &&
    (/^0x/i.test(address) ? value.address.toLowerCase() === address.toLowerCase() : value.address === address);
  return (
    value?.network === network &&
    same &&
    Number.isFinite(Date.parse(value.checkedAt)) &&
    Array.isArray(value.sources) &&
    value.sources.length > 0 &&
    value.sources.length <= 5 &&
    value.sources.every((s: any) => {
      try {
        return (
          ['goplus', 'blockscout', 'tronscan', 'chainalysis', 'stablecoin'].includes(s.id) &&
          typeof s.name === 'string' &&
          s.name.length <= 50 &&
          new URL(s.url).origin === sourceOrigin(network, s.id) &&
          new URL(s.url).protocol === 'https:' &&
          !new URL(s.url).username &&
          !new URL(s.url).password &&
          ['ok', 'partial', 'unsupported', 'unavailable', 'not_configured'].includes(s.status) &&
          Number.isSafeInteger(s.checks) &&
          Number.isSafeInteger(s.totalChecks) &&
          s.checks >= 0 &&
          s.checks <= s.totalChecks &&
          s.totalChecks <= 100 &&
          (s.checkedAt === null || Number.isFinite(Date.parse(s.checkedAt))) &&
          Array.isArray(s.findings) &&
          s.findings.length <= 40 &&
          s.findings.every(
            (f: any) =>
              ['risk', 'label'].includes(f.kind) &&
              typeof f.code === 'string' &&
              f.code.length <= 80 &&
              typeof f.label === 'string' &&
              f.label.length <= 200 &&
              (f.attribution === undefined || (typeof f.attribution === 'string' && f.attribution.length <= 200)),
          )
        );
      } catch {
        return false;
      }
    })
  );
}

const evm = ['ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'bnb'];
export type { DeepCheck } from './aml-risk.ts';

export function buildAMLReview(
  network: string,
  address: string,
  bundle: any,
  feed?: ScannerFeed | null,
  deep?: DeepCheck | null,
) {
  const report = analyzeAML(network, address, bundle.transfers || []);
  const rootLists = additionalSignals(network, address);
  const peerLists: Record<string, ReturnType<typeof additionalSignals>> = {};
  for (const p of report.counterparties) {
    const items = additionalSignals(network, p.address);
    if (items.length) peerLists[p.address] = items;
  }
  const signals = [
    { address, items: rootLists },
    ...report.counterparties.map((p) => ({ address: p.address, items: peerLists[p.address] || [] })),
  ].filter((p) => p.items.length);
  const scanners = validScannerFeed(feed, network, address) ? feed : undefined;
  const age = scanners ? Date.now() - Date.parse(scanners.checkedAt) : Infinity;
  const scannerFresh =
    age >= -300000 &&
    age < 900000 &&
    !!scanners?.sources.every((s) => {
      if (!['ok', 'partial'].includes(s.status)) return true;
      const age = Date.now() - Date.parse(s.checkedAt || '');
      return Number.isFinite(age) && age >= -300000 && age < 900000;
    });
  const scannerRisk = scanners?.sources.flatMap((s) => s.findings.filter((f) => f.kind === 'risk')) || [];
  const historyIncomplete =
    !!bundle.history_loading ||
    !!bundle.partial_history ||
    !!bundle.history_error ||
    !!bundle.warnings?.length ||
    !report.transferCount;
  const additionalSources = currentAdditionalSources();
  const additionalStale =
    evm.includes(network) &&
    additionalSources.some((s) => {
      const age = Date.now() - Date.parse(s.retrievedAt);
      return !Number.isFinite(age) || age < 0 || age > 86400000;
    });
  const required = Object.entries(requiredChecks(network, scanners));
  const completeCoverage =
    required.length > 0 &&
    !!scanners &&
    required.every(
      ([id, expected]) =>
        scanners.sources.filter((source) => source.id === id).length === 1 &&
        scanners.sources.some(
          (source) =>
            source.id === id && source.status === 'ok' && source.checks === expected && source.totalChecks === expected,
        ),
    ) &&
    scanners.sources.every(
      (source) =>
        required.some(([id]) => id === source.id) ||
        ['chainalysis', 'stablecoin'].includes(source.id) ||
        (source.id === 'tronscan' && source.status === 'not_configured'),
    );
  const scannersIncomplete = required.length > 0 && (!scannerFresh || !completeCoverage);
  const peerScreenings = report.counterparties.map((p) => ({ address: p.address, sanctions: p.sanctions }));
  const risk = assessRisk({
    network,
    address,
    rootSanctions: report.sanctions,
    peers: peerScreenings,
    flows: report.flows,
    rootScanners: scanners,
    rootLists,
    peerLists,
    deep,
  });

  const gaps: CoverageGap[] = [];
  const gap = (code: string, essential: boolean, detail: string) => gaps.push({ code, essential, detail });
  if (bundle.history_loading) gap('history_loading', true, 'Transfer history is still loading.');
  else if (!report.transferCount) gap('empty_sample', true, 'No transfers of this address were loaded.');
  else if (bundle.partial_history || bundle.history_error || bundle.warnings?.length)
    gap('history_partial', true, 'Part of the transfer history could not be loaded.');
  if (!report.sanctions.fresh)
    gap(
      'sanctions_stale',
      true,
      `The OFAC snapshot is ${report.sanctions.ageHours ?? '?'} hours old; newer designations are not covered.`,
    );
  if (!report.sanctions.coveredRecords)
    gap('sanctions_no_coverage', true, 'OFAC publishes no address identifiers for this network.');
  if (scannersIncomplete)
    gap('scanners_incomplete', true, 'Live scanner results for this address are missing, partial or expired.');
  if (!required.length)
    gap(
      'scanners_unsupported',
      false,
      'No live address scanner is integrated for this network; screening relies on sanctions lists and transfer analysis.',
    );
  if (scanners?.sources.some((s) => s.id === 'tronscan' && s.status === 'not_configured'))
    gap('tronscan_not_configured', false, 'TRONSCAN account tags are not configured on the server (TRONSCAN_API_KEY).');
  if (scanners?.sources.some((s) => s.id === 'chainalysis' && s.status === 'not_configured'))
    gap('chainalysis_not_configured', false, 'Chainalysis Sanctions API is not configured on the server.');
  if (scanners?.sources.some((s) => s.id === 'stablecoin' && s.status !== 'ok'))
    gap('stablecoin_incomplete', false, 'Some stablecoin issuer blacklists (USDT/USDC freezes) could not be checked.');
  if (additionalStale) gap('lists_stale', false, 'Additional address lists are older than 24 hours.');
  if (report.multiInputTransfers)
    gap(
      'utxo_attribution',
      false,
      `${report.multiInputTransfers} multi-input transfers: every input is treated as a counterparty because inputs cannot be tied to outputs.`,
    );
  if (!deep || deep.running)
    gap('deep_check_pending', false, 'Counterparty scanners and second-hop exposure have not been checked yet.');
  else {
    const failedScans = deep.peers.filter((p) => !deep.peerScans[p]).length,
      failedHops = deep.secondHop.filter((h) => h.status === 'failed').length;
    if (failedScans)
      gap('deep_scans_partial', false, `${failedScans} of ${deep.peers.length} counterparty scans failed.`);
    if (failedHops)
      gap(
        'second_hop_partial',
        false,
        `${failedHops} of ${deep.secondHop.length} second-hop histories could not be loaded.`,
      );
    if (report.counterparties.length > deep.peers.length)
      gap(
        'deep_check_limited',
        false,
        `Deep check covers the ${deep.peers.length} most active of ${report.counterparties.length} counterparties.`,
      );
  }
  const confidence: 'high' | 'medium' | 'low' = gaps.some((g) => g.essential) ? 'low' : gaps.length ? 'medium' : 'high';
  const level = risk.level;
  const hasSignals = risk.signals.length > 0;
  const color =
    level === 'critical' || level === 'high'
      ? 'red'
      : level === 'medium' || (!hasSignals && confidence === 'low')
        ? 'yellow'
        : 'green';
  const reason = risk.signals.some((s) => s.code === 'sanctions_direct')
    ? 'direct_sanctions_match'
    : color === 'red'
      ? 'high_risk_signals'
      : level === 'medium'
        ? 'review_signals'
        : color === 'yellow'
          ? 'incomplete_checks'
          : 'no_signals_in_checked_sample';
  const rating = {
    color,
    reason,
    level: hasSignals ? level : confidence === 'low' ? 'unknown' : 'low',
    confidence,
  } as const;
  return {
    report,
    signals,
    rating,
    risk: { ...risk, gaps, confidence },
    deep: deep || null,
    scanners,
    scannerFresh,
    historyIncomplete,
    additionalStale,
    additionalSources: additionalSources.map((s) => ({
      name: s.name,
      source: s.source,
      retrievedAt: s.retrievedAt,
      recordCount: s.records.length,
      scope: s.scope,
      sha256: s.sha256,
    })),
    scannerRisk,
  };
}
export type AMLReview = ReturnType<typeof buildAMLReview>;
export const amlWords = (language: string, en: string, ru: string, zh: string) =>
  language === 'ru' ? ru : language === 'zh' ? zh : en;

export function scannerFindingLabel(finding: ScannerFinding, language = 'en') {
  const labels: Record<string, [string, string]> = {
    phishing_activities: ['Фишинг', '网络钓鱼'],
    stealing_attack: ['Кража средств', '资金盗窃'],
    blackmail_activities: ['Вымогательство', '勒索'],
    money_laundering: ['Отмывание средств', '洗钱'],
    sanctioned: ['Санкционная метка источника', '来源制裁标签'],
    mixer: ['Миксер', '混币器'],
    blacklist_doubt: ['Подозрение на вредоносный адрес', '疑似恶意地址'],
    honeypot_related_address: ['Связь с мошенническими токенами', '关联蜜罐代币'],
    cybercrime: ['Киберпреступления', '网络犯罪'],
    financial_crime: ['Финансовые преступления', '金融犯罪'],
    darkweb_transactions: ['Операции в даркнете', '暗网交易'],
    fake_kyc: ['Поддельная проверка KYC', '虚假 KYC'],
    malicious_mining_activities: ['Вредоносный майнинг', '恶意挖矿'],
    gas_abuse: ['Злоупотребление газом', 'Gas 滥用'],
    reinit: ['Повторное развёртывание контракта', '合约重新部署'],
    fake_standard_interface: ['Поддельный стандартный интерфейс', '伪造标准接口'],
    fake_token: ['Поддельный токен', '假冒代币'],
    scam: ['Метка мошенничества обозревателя', '浏览器诈骗标签'],
    usdt_frozen: ['USDT заморожен эмитентом Tether', 'USDT 已被 Tether 冻结'],
    usdc_frozen: ['USDC заморожен эмитентом Circle', 'USDC 已被 Circle 冻结'],
  };
  const translation = labels[finding.code];
  return translation ? amlWords(language, finding.label, ...translation) : finding.label;
}

export function scannerStatus(source: ScannerSource, language = 'en') {
  const w = (en: string, ru: string, zh: string) => amlWords(language, en, ru, zh);
  switch (source.status) {
    case 'ok':
      return w('Checked', 'Проверено', '已检查');
    case 'partial':
      return w('Some checks missing', 'Часть проверок отсутствует', '部分检查缺失');
    case 'not_configured':
      return w('Server API key required', 'Нужен ключ API на сервере', '需要服务器 API 密钥');
    case 'unsupported':
      return w('Not integrated for this network', 'Для этой сети не подключён', '此网络未接入');
    default:
      return w(
        'Source unavailable — not a clean result',
        'Источник недоступен — результат неизвестен',
        '来源不可用 — 结果未知',
      );
  }
}

export const levelLabel = (level: string, language = 'en') => {
  const w = (en: string, ru: string, zh: string) => amlWords(language, en, ru, zh);
  return (
    (
      {
        critical: w('Critical risk', 'Критический риск', '严重风险'),
        high: w('High risk', 'Высокий риск', '高风险'),
        medium: w('Medium risk', 'Средний риск', '中等风险'),
        low: w('Low risk', 'Низкий риск', '低风险'),
        unknown: w('Risk unknown', 'Риск не определён', '风险未知'),
      } as Record<string, string>
    )[level] || level
  );
};
export const confidenceLabel = (confidence: string, language = 'en') => {
  const w = (en: string, ru: string, zh: string) => amlWords(language, en, ru, zh);
  return (
    (
      {
        high: w('Full coverage', 'Полное покрытие', '完整覆盖'),
        medium: w('Partial coverage', 'Частичное покрытие', '部分覆盖'),
        low: w('Insufficient coverage', 'Недостаточное покрытие', '覆盖不足'),
      } as Record<string, string>
    )[confidence] || confidence
  );
};

export function amlExplanation(review: AMLReview, language = 'en') {
  const w = (en: string, ru: string, zh: string) => amlWords(language, en, ru, zh),
    { report, rating, risk, deep } = review;
  const top = risk.signals[0];
  const reason =
    rating.reason === 'direct_sanctions_match'
      ? w(
          'The address itself is listed by OFAC (exact address match on this network or the same EVM key). Transacting with it may violate sanctions regardless of the snapshot age.',
          'Сам адрес внесён в список OFAC (точное совпадение адреса в этой сети или тот же EVM-ключ). Операции с ним могут нарушать санкции независимо от возраста списка.',
          '该地址本身被 OFAC 列名（此网络上的精确地址匹配或相同 EVM 密钥）。无论快照新旧，与其交易都可能违反制裁。',
        )
      : rating.reason === 'high_risk_signals'
        ? w(
            `High-risk evidence was found: ${top?.detail || ''}. It requires a decision before accepting or sending funds.`,
            `Найдены признаки высокого риска: ${top?.detail || ''}. Перед приёмом или отправкой средств нужно принять решение.`,
            `发现高风险证据：${top?.detail || ''}。接收或发送资金前需要做出决定。`,
          )
        : rating.reason === 'review_signals'
          ? w(
              'One or more sources reported a signal. A provider label or a counterparty match requires review; it is not proof that this wallet committed a crime.',
              'Один или несколько источников сообщили о сигнале. Метка источника или совпадение у контрагента требует проверки и не доказывает нарушение владельцем кошелька.',
              '一个或多个来源报告了信号。来源标签或交易对手匹配需要审查，并不证明此钱包有违法行为。',
            )
          : rating.reason === 'incomplete_checks'
            ? w(
                'No risk signals were found, but essential checks are missing (see coverage). Missing history, stale lists or unavailable scanners cannot be treated as a clean result.',
                'Признаков риска не найдено, но не хватает обязательных проверок (см. покрытие). Неполная история, устаревшие списки и недоступные сканеры не означают отсутствие рисков.',
                '未发现风险信号，但缺少必要检查（见覆盖范围）。历史缺失、名单过期或扫描服务不可用不表示没有风险。',
              )
            : w(
                'No risk signals were found in the checked sources, counterparties and loaded transfers. This does not guarantee safety or cover the entire transaction history.',
                'В проверенных источниках, у контрагентов и в загруженных переводах признаков риска не найдено. Это не гарантирует безопасность и не охватывает всю историю.',
                '在已检查来源、交易对手和已加载转账中未发现风险信号。这不保证安全，也不覆盖完整历史。',
              );
  const scanned = deep ? Object.values(deep.peerScans).filter(Boolean).length : 0,
    hops = deep ? deep.secondHop.filter((h) => h.status === 'ok').length : 0;
  return [
    reason,
    w(
      `Scope: ${report.transferCount} loaded transfers, ${report.counterparties.length} direct counterparties screened against sanctions and address lists, ${scanned} counterparties scanned live, ${hops} second-hop histories checked.`,
      `Охват: ${report.transferCount} загруженных переводов, ${report.counterparties.length} прямых контрагентов проверены по санкционным спискам, ${scanned} контрагентов проверены онлайн-сканерами, ${hops} историй второго шага.`,
      `范围：${report.transferCount} 笔已加载转账，${report.counterparties.length} 个直接交易对手已对照制裁和地址名单，${scanned} 个交易对手经在线扫描，${hops} 个二跳历史已检查。`,
    ),
    w(
      'Levels: critical — the address is sanctioned or most received funds came directly from sanctioned addresses; high — direct sanctioned counterparty, strong scanner flag or ≥25% of received value from high-risk counterparties; medium — reports, weaker flags or second-hop sanctions exposure; low — no signals.',
      'Уровни: критический — адрес под санкциями или большая часть полученных средств пришла напрямую от санкционных адресов; высокий — прямой санкционный контрагент, сильная метка сканера или ≥25% полученных средств от рискованных контрагентов; средний — сообщения, слабые метки или санкционная связь через один шаг; низкий — признаков нет.',
      '等级：严重 — 地址受制裁或大部分收到资金直接来自受制裁地址；高 — 直接受制裁交易对手、强扫描标记或 ≥25% 收到价值来自高风险交易对手；中 — 报告、较弱标记或二跳制裁关联；低 — 无信号。',
    ),
    w(
      'Incoming transfers can be unsolicited (dusting). A counterparty flag does not establish ownership, intent or the origin of every coin.',
      'Входящий перевод может быть нежелательным (пылевая атака). Метка контрагента не устанавливает владельца, умысел или происхождение всех средств.',
      '入账可能并非自愿接受（粉尘攻击）。交易对手标签不能确定所有权、意图或全部资金来源。',
    ),
    w(
      'Exchange labels and verified contract code are context, not a safety guarantee. Sources may reuse the same reports and are not independent votes. Commercial attribution databases (Chainalysis Reactor, TRM) are not included unless configured.',
      'Метка биржи и проверенный код контракта — контекст, а не гарантия безопасности. Источники могут использовать одни и те же сообщения: это не независимые голоса. Коммерческие базы атрибуции (Chainalysis Reactor, TRM) не используются, если не подключены.',
      '交易所标签和已验证合约代码仅提供背景，不保证安全。来源可能复用同一报告，不能视为独立投票。除非已配置，否则不包含商业归因数据库（Chainalysis Reactor、TRM）。',
    ),
  ];
}
