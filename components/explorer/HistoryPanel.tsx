'use client';
import { t as translate, getLocale } from '../../lib/i18n';
import { useMemo, useState } from 'react';
import { Clock, Download, Search, Trash2, ArrowUpRight, Save } from 'lucide-react';
import { useWords } from './ResearchTools';
import ExchangeBadge from './ExchangeBadge';
import { getExchangeLabel } from '../../lib/exchanges';
import { aliasKey } from './WalletGraph';
export type HistoryEntry = {
  id: string;
  network: string;
  q: string;
  kind: string;
  firstAt: string;
  lastAt: string;
  visits: number;
};
export default function HistoryPanel({
  entries,
  names,
  chains,
  onOpen,
  onName,
  onRemove,
}: {
  entries: HistoryEntry[];
  names: Record<string, string>;
  chains: any[];
  onOpen: (entry: HistoryEntry) => void;
  onName: (network: string, address: string, name: string) => void;
  onRemove: (id: string) => void;
}) {
  const w = useWords();
  const [since, setSince] = useState(''),
    [until, setUntil] = useState(''),
    [kind, setKind] = useState('all'),
    [chainFilter, setChainFilter] = useState('all');
  const [filter, setFilter] = useState('');
  const from = since ? Date.parse(since + 'T00:00:00') : -Infinity;
  const to = until ? Date.parse(until + 'T23:59:59.999') : Infinity;
  const list = useMemo(
    () =>
      entries
        .filter(
          (e) =>
            Date.parse(e.lastAt) >= from &&
            Date.parse(e.lastAt) <= to &&
            (kind === 'all' || kind === e.kind) &&
            (chainFilter === 'all' || chainFilter === e.network),
        )
        .filter((e) =>
          (e.q + ' ' + e.network + ' ' + (names[aliasKey(e.network, e.q)] || ''))
            .toLowerCase()
            .includes(filter.toLowerCase()),
        ),
    [entries, filter, names, from, to, kind, chainFilter],
  );
  function download() {
    const data = { version: 1, exportedAt: new Date().toISOString(), history: entries, nicknames: names },
      a = document.createElement('a'),
      url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.href = url;
    a.download = 'blockradia-history.json';
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <section className="panel history-panel">
      <div className="section-heading">
        <div>
          <h2>
            <Clock size={18} />
            {translate('История исследований')}
            <span>{entries.length}</span>
          </h2>
          <p>{translate('Адреса и транзакции, которые вы открывали. Никнеймы видны в графе и таблицах.')}</p>
        </div>
        <button className="export-button" onClick={download}>
          <Download size={14} />
          {translate('Экспорт JSON')}
        </button>
      </div>
      <div className="research-tools">
        <label>
          {w('From', 'С даты', '开始日期')}
          <input type="date" value={since} onChange={(e) => setSince(e.target.value)} />
        </label>
        <label>
          {w('Until', 'По дату', '结束日期')}
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </label>
        <select
          aria-label={w('Network', 'Сеть', '网络')}
          value={chainFilter}
          onChange={(e) => setChainFilter(e.target.value)}
        >
          <option value="all">{translate('Все сети')}</option>
          {chains.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label={w('Record type', 'Тип записи', '记录类型')}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="all">{translate('Все операции')}</option>
          <option value="address">{translate('Кошелёк')}</option>
          <option value="transaction">{translate('Транзакция')}</option>
        </select>
      </div>
      <label className="history-search">
        <Search size={16} />
        <input
          aria-label={translate('Поиск в истории')}
          placeholder={translate('Адрес, никнейм или сеть')}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      {!list.length ? (
        <div className="empty">
          <Clock size={32} />
          <h3>{entries.length ? translate('Ничего не найдено') : translate('История пока пуста')}</h3>
          <p>{translate('Выполните поиск кошелька или раскройте узел графа — запись появится здесь.')}</p>
        </div>
      ) : (
        <div className="history-rows">
          {list.map((e) => (
            <article className="history-row" key={e.id}>
              <span className="history-chain" style={{ color: chains.find((c) => c.id === e.network)?.color }}>
                {chains.find((c) => c.id === e.network)?.icon}
              </span>
              <div className="history-address">
                <ExchangeBadge network={e.network} address={e.q} />
                <strong>
                  {names[aliasKey(e.network, e.q)] ||
                    getExchangeLabel(e.network, e.q)?.label ||
                    (e.kind === 'address' ? translate('Кошелёк') : translate('Транзакция'))}
                </strong>
                <code title={e.q}>{e.q}</code>
                <small>
                  {chains.find((c) => c.id === e.network)?.name} ·{' '}
                  {new Date(e.lastAt).toLocaleString(getLocale(), { timeZoneName: 'short' })}
                  {translate('· Открытий:')}
                  {e.visits}
                </small>
              </div>
              {e.kind === 'address' && (
                <form
                  className="history-nickname"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    onName(e.network, e.q, String(form.get('name') || '').trim());
                  }}
                >
                  <input
                    key={names[aliasKey(e.network, e.q)] || ''}
                    aria-label={w('Nickname', 'Никнейм', '昵称') + ' ' + e.q}
                    name="name"
                    maxLength={50}
                    defaultValue={names[aliasKey(e.network, e.q)] || ''}
                    placeholder={translate('Добавить никнейм')}
                  />
                  <button
                    title={translate('Сохранить никнейм')}
                    aria-label={w('Save nickname', 'Сохранить никнейм', '保存昵称') + ' ' + e.q}
                  >
                    <Save size={15} />
                  </button>
                </form>
              )}
              <button className="history-open" onClick={() => onOpen(e)}>
                {translate('Открыть')}
                <ArrowUpRight size={14} />
              </button>
              <button
                className="icon-button"
                aria-label={w('Delete record', 'Удалить запись', '删除记录') + ' ' + e.q}
                onClick={() => onRemove(e.id)}
              >
                <Trash2 size={15} />
              </button>
            </article>
          ))}
        </div>
      )}
      <div className="history-foot">
        {translate(
          'История и ваши никнеймы сохраняются локально на этом компьютере. Это ваши метки, не подтверждённая идентификация владельцев.',
        )}
      </div>
    </section>
  );
}
