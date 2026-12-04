import { ArrowUpRight, ExternalLink } from 'lucide-react';
import { getLocale, t as translate } from '../../lib/i18n';
import type { FeeQuote } from '../../lib/network-fees';
import type { Chain } from './chains';
import { fmt, PriceChange, TransactionTime } from './format';
export default function NetworkPanel({
  chain,
  market,
  marketLoading,
  percentChange,
  period,
  feeQuote,
  feesLoading,
  feesError,
  sourceName,
}: {
  chain: Chain;
  market: any;
  marketLoading: boolean;
  percentChange: number | null;
  period: string;
  feeQuote: FeeQuote | null;
  feesLoading: boolean;
  feesError: string;
  sourceName?: string;
}) {
  return (
    <section className="network-panel">
      <div className="network-panel-top">
        <span className="hero-coin" style={{ color: chain.color, background: chain.color + '1c' }}>
          {chain.icon}
        </span>
        <div>
          <h2>
            {chain.name} <span>{translate('Mainnet')}</span>
          </h2>
        </div>
      </div>
      <div className="network-price">
        <small>
          {translate('Цена')} {chain.symbol}
        </small>
        <strong>
          {market?.price
            ? '$' + fmt(market.price, chain.symbol === 'TRX' || chain.symbol === 'POL' ? 5 : 2)
            : marketLoading
              ? '…'
              : translate('Недоступна')}
        </strong>
        <PriceChange value={percentChange} period={period} />
        <span className="network-price-source">
          {market?.updated_at
            ? (market.source_name || 'DefiLlama') +
              ' · ' +
              new Date(market.updated_at).toLocaleTimeString(getLocale(), { timeZoneName: 'short' })
            : translate('Рыночные данные из интернета')}
        </span>
      </div>
      <div className="network-fees" aria-live="polite">
        {feeQuote ? (
          feeQuote.metrics.map((metric) => (
            <div className="network-facts" key={metric.label}>
              <span>{translate(metric.label)}</span>
              <b>
                {fmt(metric.value, 9)} {metric.unit === 'TON' ? 'GRAM(TON)' : metric.unit}
              </b>
            </div>
          ))
        ) : (
          <div className="network-facts">
            <span>{translate('Комиссия сети')}</span>
            <b>{translate(feesLoading ? 'Загружаем…' : 'Недоступно')}</b>
          </div>
        )}
        {feeQuote && (
          <>
            <p className="fee-description">{translate(feeQuote.description)}</p>
            <div className="fee-provenance">
              <a href={feeQuote.source} target="_blank" rel="noreferrer">
                {feeQuote.source_name}
                <ExternalLink size={10} />
              </a>
              <span>{feesLoading ? '…' : <TransactionTime value={feeQuote.updated_at} />}</span>
            </div>
          </>
        )}
        {feesError && <small className="fee-error">{translate(feesError)}</small>}
      </div>
      <div className="network-facts">
        <span>{translate('Источник данных')}</span>
        <b>{sourceName || translate('Подключение…')}</b>
      </div>
      <a className="network-link" href={chain.scan} target="_blank" rel="noreferrer">
        {translate('Официальный обозреватель')}
        <ArrowUpRight size={16} />
      </a>
    </section>
  );
}
