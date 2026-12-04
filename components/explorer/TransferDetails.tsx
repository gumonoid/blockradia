'use client';
import { useState, useEffect } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useI18n, t, getLocale } from '../../lib/i18n';
type Item = {
  id: string;
  hash: string;
  from: string;
  to: string;
  amount: string;
  symbol: string;
  asset?: string;
  kind?: string;
  timestamp?: string;
};
export default function TransferDetails({
  items,
  scan,
  network,
  wallet,
}: {
  items: Item[];
  scan: string;
  network: string;
  wallet?: string;
}) {
  const { language } = useI18n();
  const [limit, setLimit] = useState(20);
  useEffect(() => setLimit(20), [wallet]);
  const list = [...items].sort((a, b) => (Date.parse(b.timestamp || '') || 0) - (Date.parse(a.timestamp || '') || 0));
  const key = (address: string) =>
    ['ethereum', 'base', 'arbitrum', 'optimism', 'polygon'].includes(network) ? address.toLowerCase() : address;
  function amount(value: string) {
    try {
      const [whole, fraction = ''] = value.split('.');
      const separator =
        new Intl.NumberFormat(getLocale()).formatToParts(1.1).find((p) => p.type === 'decimal')?.value || '.';
      const tail = fraction.replace(/0+$/, '');
      return new Intl.NumberFormat(getLocale()).format(BigInt(whole)) + (tail ? separator + tail : '');
    } catch {
      return value;
    }
  }
  return (
    <section className="inspector-transfers">
      <h4>
        {t('Сумма и дата переводов')} <span>{items.length}</span>
      </h4>
      {!items.length ? (
        <p>{t('Нет переводов в загруженной выборке.')}</p>
      ) : (
        <>
          <div className="inspector-transfer-list">
            {list.slice(0, limit).map((item) => {
              const date = item.timestamp ? new Date(item.timestamp) : null;
              const valid = date && !Number.isNaN(date.getTime());
              const direction = wallet
                ? key(item.from) === key(wallet) && key(item.to) === key(wallet)
                  ? t('Себе')
                  : key(item.to) === key(wallet)
                    ? t('Входящий')
                    : t('Исходящий')
                : '';
              return (
                <a
                  key={item.id}
                  href={scan + '/' + (network === 'ton' ? 'transaction' : 'tx') + '/' + encodeURIComponent(item.hash)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <div className="inspector-transfer-heading">
                    <span>{direction}</span>
                    <ArrowUpRight size={12} />
                  </div>
                  <strong title={item.amount + ' ' + (item.symbol === 'TON' ? 'GRAM(TON)' : item.symbol)}>
                    {amount(item.amount)} <span>{item.symbol === 'TON' ? 'GRAM(TON)' : item.symbol}</span>
                  </strong>
                  {item.kind === 'token' && (
                    <small title={item.asset}>
                      {language === 'ru' ? 'Токен' : language === 'zh' ? '代币' : 'Token'}
                      {item.asset && item.asset !== 'token' && item.asset !== 'native'
                        ? ' · ' +
                          (item.asset.length > 24 ? item.asset.slice(0, 12) + '…' + item.asset.slice(-8) : item.asset)
                        : ''}
                    </small>
                  )}
                  {valid ? (
                    <time dateTime={date!.toISOString()} title={date!.toISOString()}>
                      {date!.toLocaleString(getLocale(), {
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                        timeZoneName: 'short',
                      })}
                    </time>
                  ) : (
                    <small>{t('Дата не получена от источника')}</small>
                  )}
                  <code title={item.hash}>
                    {item.hash.slice(0, 10)}…{item.hash.slice(-7)}
                  </code>
                </a>
              );
            })}
          </div>
          {list.length > limit && (
            <button className="graph-button" onClick={() => setLimit((n) => n + 20)}>
              {t('Показать ещё')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
