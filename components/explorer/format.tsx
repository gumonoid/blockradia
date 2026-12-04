import { getLocale, t as translate } from '../../lib/i18n';
export const short = (s?: string) => (s ? s.slice(0, 8) + '…' + s.slice(-6) : '—');
export const fmt = (v: unknown, d = 0) =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v))
    ? '—'
    : Number(v).toLocaleString(getLocale(), { maximumFractionDigits: d });
export function TransactionTime({ value }: { value?: string }) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? (
    <time dateTime={date.toISOString()} title={date.toISOString()}>
      {date.toLocaleString(getLocale(), {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZoneName: 'short',
      })}
    </time>
  ) : (
    <span>—</span>
  );
}
export function PriceChange({ value, period }: { value: number | null; period: string }) {
  return value === null ? null : (
    <span
      className={'price-change ' + (value > 0 ? 'price-positive' : value < 0 ? 'price-negative' : 'price-neutral')}
      title={translate('Изменение за период') + ' ' + translate(period)}
    >
      {value > 0 ? '+' : ''}
      {value.toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%{' '}
      <span>· {translate(period)}</span>
    </span>
  );
}
