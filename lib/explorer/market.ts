import { MARKET_PERIODS } from '../market-data.ts';
import { exchangeMarket } from '../exchange-candles.ts';
import { COINS, read, iso } from './shared.ts';
export async function market(n: string, period = '30Д') {
  const range = MARKET_PERIODS[period];
  let exchangeUnavailable = false;
  if (MARKET_PERIODS[period]) {
    try {
      return await exchangeMarket(n, period, read);
    } catch {
      exchangeUnavailable = true;
    }
  }
  const marketRead = (url: string) =>
    read(url, undefined, exchangeUnavailable ? { timeoutMs: 3500, retries: 0 } : undefined);
  const id = 'coingecko:' + COINS[n];
  const now = Math.floor(Date.now() / 1000);
  const [p, c] = await Promise.allSettled([
    marketRead('https://coins.llama.fi/prices/current/' + id),
    marketRead(
      `https://coins.llama.fi/chart/${id}?start=${now - range.seconds}&span=${Math.floor(range.seconds / range.stepSeconds) + 1}&period=${range.step}`,
    ),
  ]);
  const price = p.status === 'fulfilled' ? p.value.coins?.[id] : null;
  const chart = c.status === 'fulfilled' ? c.value.coins?.[id]?.prices || [] : [];
  if (!price && !chart.length) throw Error('Источник рыночных цен недоступен. Повторите запрос.');
  return {
    source_name: 'DefiLlama',
    candle_kind: 'sampled',
    period,
    candle_interval_ms: range.candleMs,
    price: price?.price ?? chart.at(-1)?.price,
    updated_at: iso((price?.timestamp || chart.at(-1)?.timestamp) * 1000),
    chart: chart.flatMap((x: any) => {
      const date = iso(Number(x.timestamp) * 1000);
      return date && Number.isFinite(Number(x.price)) ? [{ date, value: x.price }] : [];
    }),
    source: 'DefiLlama Coins',
    source_url: 'https://coins.llama.fi',
    warning: exchangeUnavailable
      ? ['1Ч', '4Ч'].includes(period)
        ? 'Биржевые свечи временно недоступны. Показана линия.'
        : 'Биржевая история временно недоступна. Показаны котировки резервного источника.'
      : p.status === 'rejected'
        ? 'Текущая цена недоступна; показана последняя точка исторического ряда.'
        : undefined,
  };
}
