import { ChartNoAxesCombined, RefreshCw } from 'lucide-react';
import { t as translate } from '../../lib/i18n';
import { MARKET_PERIODS } from '../../lib/market-data';
import SeriesPlot from './SeriesPlot';
import { PriceChange } from './format';
import type { chains } from './chains';

type Chain = (typeof chains)[number];

/** Network chart on the overview: price in USD (line or candles) or network activity. */
export default function ChartPanel({
  chain,
  chartMode,
  onChartMode,
  period,
  onPeriod,
  percentChange,
  market,
  marketLoading,
  overview,
  loading,
  showPriceCandles,
  canPriceCandles,
  onChartStyle,
  hasData,
  chartRows,
  marketRange,
  exchangeCandles,
}: {
  chain: Chain;
  chartMode: string;
  onChartMode: (mode: string) => void;
  period: string;
  onPeriod: (period: string) => void;
  percentChange: number | null;
  market: any;
  marketLoading: boolean;
  overview: any;
  loading: boolean;
  showPriceCandles: boolean;
  canPriceCandles: boolean;
  onChartStyle: (style: string) => void;
  hasData: boolean;
  chartRows: any[];
  marketRange: { candleMs?: number; candleLabel: string };
  exchangeCandles: any;
}) {
  return (
    <section className="panel chart-panel">
      <div className="section-heading">
        <div>
          <h2>
            {chartMode === 'price' ? translate('Цена') + ' ' + chain.symbol + ' / USD' : translate('Активность сети')}
            {chartMode === 'price' && <PriceChange value={percentChange} period={period} />}
          </h2>
          <p>
            {chartMode === 'price'
              ? translate('Исторические котировки') + ' · ' + (market?.source_name || 'DefiLlama')
              : translate(overview?.activity_label || 'Операции из API сети')}
          </p>
        </div>
        <div className="chart-mode segmented">
          <button className={chartMode === 'price' ? 'active' : ''} onClick={() => onChartMode('price')}>
            {translate('Цена')}
          </button>
          <button className={chartMode === 'activity' ? 'active' : ''} onClick={() => onChartMode('activity')}>
            {translate('Активность')}
          </button>
        </div>
      </div>
      {chartMode === 'price' && (
        <div className="price-chart-toolbar">
          <div className="segmented price-periods">
            {Object.keys(MARKET_PERIODS).map((p) => (
              <button
                key={p}
                className={period === p ? 'active' : ''}
                aria-pressed={period === p}
                onClick={() => onPeriod(p)}
              >
                {translate(p)}
              </button>
            ))}
          </div>
          <div className="chart-style-picker segmented">
            {[
              ['line', 'Линия'],
              ['candles', 'Японские свечи'],
            ].map(([style, label]) => (
              <button
                key={style}
                aria-pressed={style === 'candles' ? showPriceCandles : !showPriceCandles}
                className={(style === 'candles' ? showPriceCandles : !showPriceCandles) ? 'active' : ''}
                disabled={style === 'candles' && !canPriceCandles && !marketLoading}
                onClick={() => onChartStyle(style)}
              >
                {translate(label)}
              </button>
            ))}
          </div>
        </div>
      )}
      {hasData ? (
        <SeriesPlot
          rows={chartRows.map((d: any) => ({
            date: d.date,
            value: Number(chartMode === 'price' ? d.value : (d.transactions_count ?? d.tx_count)),
          }))}
          price={chartMode === 'price'}
          candles={showPriceCandles}
          candleIntervalMs={marketRange.candleMs}
          ohlc={exchangeCandles}
        />
      ) : (
        <div className="chart-empty">
          {(chartMode === 'price' ? marketLoading : loading) ? (
            <>
              <RefreshCw size={22} className="spin" />
              {translate('Загружаем данные из интернета…')}
            </>
          ) : (
            <>
              <ChartNoAxesCombined size={26} />
              {translate('В источнике пока нет данных для графика')}
            </>
          )}
        </div>
      )}
      {showPriceCandles && (
        <p className="chart-style-note">
          {translate('Свеча')}:{' '}
          {translate(market?.candle_interval_ms === 14400000 ? '4 часа' : marketRange.candleLabel)} ·{' '}
          {translate(
            market?.candle_kind === 'exchange' ? 'Биржевые OHLC · Kraken' : 'По доступным котировкам источника',
          )}
        </p>
      )}
      <div className="chart-bottom">
        <span>
          <i />
          {chartMode === 'price' ? translate('Цена в USD') : translate('Транзакции')}
        </span>
        <small>
          {chartMode === 'price'
            ? (market?.source_name || 'DefiLlama') + ' · ' + translate('Реальные котировки')
            : translate(overview?.activity_label || 'Публичный API')}
        </small>
      </div>
    </section>
  );
}
