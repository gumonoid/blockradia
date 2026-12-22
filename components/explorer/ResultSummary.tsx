import { ArrowLeftRight, ChevronRight, Copy, ExternalLink, Star, Wallet, X } from 'lucide-react';
import { t as translate, getLocale } from '../../lib/i18n';
import ExchangeBadge from './ExchangeBadge';
import Hash from './Hash';
import { fmt, PriceChange } from './format';
import type { chains } from './chains';

type Chain = (typeof chains)[number];

/** Header of an opened wallet or transaction: title, address, actions and the key numbers. */
export default function ResultSummary({
  result,
  chain,
  network,
  displayName,
  starred,
  transactionCount,
  walletBalanceUSD,
  marketLoading,
  market,
  percentChange,
  period,
  onCopy,
  onStar,
  onClose,
}: {
  result: any;
  chain: Chain;
  network: string;
  displayName?: string;
  starred: boolean;
  transactionCount: number;
  walletBalanceUSD: number | null;
  marketLoading: boolean;
  market: any;
  percentChange: number | null;
  period: string;
  onCopy: () => void;
  onStar: () => void;
  onClose: () => void;
}) {
  return (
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
            {result.kind === 'address' ? displayName || translate('Обзор адреса') : translate('Детали транзакции')}
          </h1>
          <div className="result-hash">
            <ExchangeBadge network={network} address={result.query} />
            <code>
              <Hash value={result.query} />
            </code>
            <button aria-label={translate('Скопировать')} className="icon-button" onClick={onCopy}>
              <Copy size={15} />
            </button>
            <button
              aria-label={translate('В избранное')}
              className={starred ? 'icon-button starred' : 'icon-button'}
              onClick={onStar}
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
          <button className="icon-button" aria-label={translate('Закрыть результат')} onClick={onClose}>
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
                : transactionCount
              : result.data.value !== undefined
                ? `${fmt(Number(result.data.value) / 10 ** chain.dec, 6)} ${chain.symbol}`
                : '—'}
          </strong>
        </div>
        <div className="result-stat">
          <small>{translate('Цена') + ' ' + chain.symbol}</small>
          <strong>
            {market?.price ? '$' + fmt(market.price, chain.symbol === 'TRX' || chain.symbol === 'POL' ? 5 : 2) : '—'}
          </strong>
          <PriceChange value={percentChange} period={period} />
        </div>
      </div>
    </section>
  );
}
