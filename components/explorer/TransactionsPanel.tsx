import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  HelpCircle,
  Layers,
  RefreshCw,
} from 'lucide-react';
import { t as translate, tf } from '../../lib/i18n';
import { TRANSACTIONS_PER_PAGE } from '../../lib/transaction-sample';
import type { Dispatch, SetStateAction } from 'react';
import { TableTools, defaultFilters, type TableFilters } from './ResearchTools';
import type { Tx } from './chains';
import Hash from './Hash';
import { short, fmt, TransactionTime } from './format';

/** Everything the transaction table needs from the page: data, table state and actions. */
export type TransactionsPanelProps = {
  chain: any;
  changeTableFilters: any;
  copy: any;
  dateError: any;
  dateLoading: any;
  dateRequested: any;
  dated: any;
  error: any;
  exportCSV: any;
  filter: any;
  largeRule: any;
  latestTransactionTime: any;
  loadOlder: any;
  loading: any;
  network: any;
  olderError: any;
  olderLoading: any;
  openTransaction: any;
  page: number;
  refreshFees: any;
  refreshMarket: any;
  refreshVisibleTransactions: any;
  refreshing: any;
  result: any;
  search: any;
  searching: any;
  setFilter: any;
  setPage: Dispatch<SetStateAction<number>>;
  setQuery: any;
  setTab: any;
  tab: any;
  tableFilters: TableFilters;
  tableSource: any;
  txs: Tx[];
  view: any;
  visibleTransactions: Tx[];
  walletLabel: any;
};

/** Transactions and blocks table with filters, pagination, large transfers and CSV export. */
export default function TransactionsPanel(props: TransactionsPanelProps) {
  const {
    chain,
    changeTableFilters,
    copy,
    dateError,
    dateLoading,
    dateRequested,
    dated,
    error,
    exportCSV,
    filter,
    largeRule,
    latestTransactionTime,
    loadOlder,
    loading,
    network,
    olderError,
    olderLoading,
    openTransaction,
    page,
    refreshFees,
    refreshMarket,
    refreshVisibleTransactions,
    refreshing,
    result,
    search,
    searching,
    setFilter,
    setPage,
    setQuery,
    setTab,
    tab,
    tableFilters,
    tableSource,
    txs,
    view,
    visibleTransactions,
    walletLabel,
  } = props;
  return (
    <section className="panel transactions-panel">
      {view !== 'Блоки' && (
        <TableTools
          value={tableFilters}
          onChange={changeTableFilters}
          rows={txs}
          remoteDates={dateRequested}
          resultCount={visibleTransactions.length}
        />
      )}
      {view !== 'Блоки' && (
        <style>
          {tableFilters.hidden
            .map(
              (n) =>
                `.transactions-panel table th:nth-child(${n + 1}),.transactions-panel table td:nth-child(${n + 1}){display:none}`,
            )
            .join('')}
        </style>
      )}
      <div className="section-heading table-heading">
        <div className="table-tabs">
          {(view === 'Блоки' ? ['Блоки'] : ['Транзакции', 'Крупные переводы']).map((t) => (
            <button
              key={translate(t)}
              className={view === 'Блоки' || tab === t ? 'active' : ''}
              onClick={() => {
                setTab(t);
                setPage(0);
              }}
            >
              {translate(t)}
              {t === 'Транзакции' ? (
                <span>{txs.length}</span>
              ) : (
                largeRule && (
                  <span>
                    &gt; {largeRule.minimum} {largeRule.symbol === 'TON' ? 'GRAM(TON)' : largeRule.symbol}
                  </span>
                )
              )}
            </button>
          ))}
        </div>
        <div className="table-actions">
          <div className="transaction-freshness">
            <small>
              {translate('Проверено')} <TransactionTime value={tableSource?.fetched_at} />
            </small>
            {view !== 'Блоки' && (
              <small>
                {translate('Последняя в выборке')} <TransactionTime value={latestTransactionTime} />
              </small>
            )}
          </div>
          <button
            className="icon-button"
            aria-label={translate('Обновить данные')}
            onClick={() => {
              void refreshVisibleTransactions();
              void refreshMarket();
              void refreshFees();
            }}
          >
            <RefreshCw size={15} className={loading || refreshing ? 'spin' : ''} />
          </button>
          <select
            aria-label={translate('Фильтр транзакций')}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(0);
            }}
          >
            {['Все операции', 'Успешные', 'Ошибки'].map((f) => (
              <option key={f} value={f}>
                {translate(f)}
              </option>
            ))}
          </select>
          <button className="export-button" onClick={exportCSV}>
            <Download size={14} /> CSV
          </button>
        </div>
      </div>
      {!dateRequested && tableSource && view !== 'Блоки' && (
        <p className="table-coverage" role="status">
          {tableSource.source_name && <strong>{tableSource.source_name} · </strong>}
          {tableSource.history_loading
            ? translate('Загрузка истории')
            : tableSource.partial_history || tableSource.history_error
              ? translate('Данные неполные. Часть операций могла не загрузиться.')
              : translate('Выборка до 100 транзакций')}
        </p>
      )}
      <div className="table-scroll">
        {dateRequested && (
          <div className="sample-filter-warning" role="status">
            {dateLoading
              ? translate('Загружаем до 100 транзакций за выбранные даты из блокчейна…')
              : dateError || translate('Архив за выбранный период · ') + (dated?.source_name || '')}
            {dateLoading && (
              <button
                className="export-button"
                onClick={() => changeTableFilters({ ...tableFilters, from: '', to: '' })}
              >
                {translate('Отменить загрузку')}
              </button>
            )}
            {dated?.partial_history && (
              <p>
                {translate('Источник ограничил архивную выборку. Часть операций или деталей могла не загрузиться.')}
              </p>
            )}
          </div>
        )}
        <table>
          <thead>
            <tr>
              {(view === 'Блоки'
                ? ['Блок', 'Транзакций в выборке', 'Сеть', 'Источник']
                : ['Хеш транзакции', 'Дата и время', 'Метод', 'Блок', 'Отправитель', 'Получатель', 'Сумма', 'Статус']
              ).map((h) => (
                <th key={translate(h)}>{translate(h)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view === 'Блоки'
              ? [...new Set(txs.map((t) => t.block_number).filter(Boolean))]
                  .slice(page * TRANSACTIONS_PER_PAGE, page * TRANSACTIONS_PER_PAGE + TRANSACTIONS_PER_PAGE)
                  .map((b) => (
                    <tr key={b}>
                      <td>
                        <a target="_blank" rel="noreferrer" href={`${chain.scan}/block/${b}`}>
                          {b} <ExternalLink size={11} />
                        </a>
                      </td>
                      <td>{txs.filter((t) => t.block_number === b).length}</td>
                      <td>{chain.name}</td>
                      <td>{translate('Публичный API')}</td>
                    </tr>
                  ))
              : visibleTransactions
                  .slice(page * TRANSACTIONS_PER_PAGE, page * TRANSACTIONS_PER_PAGE + TRANSACTIONS_PER_PAGE)
                  .map((t, i) => (
                    <tr key={t.hash + ':' + i}>
                      <td>
                        <div className="hash-cell">
                          <button className="link mono" onClick={() => openTransaction(t.hash)}>
                            <Hash value={short(t.hash)} />
                          </button>
                          <button
                            className="copy-mini"
                            aria-label={translate('Скопировать хеш')}
                            onClick={() => copy(t.hash)}
                          >
                            <Copy size={12} />
                          </button>
                        </div>
                      </td>
                      <td>
                        <TransactionTime value={t.timestamp} />
                      </td>
                      <td>
                        <span className="method">{t.method || 'Transaction'}</span>
                      </td>
                      <td>
                        <a target="_blank" rel="noreferrer" href={`${chain.scan}/block/${t.block_number}`}>
                          {t.block_number || '—'}
                        </a>
                      </td>
                      <td>{walletLabel(t.from?.hash)}</td>
                      <td>
                        <div className="to-cell">
                          <ArrowRight size={12} />
                          {walletLabel(t.to?.hash)}
                        </div>
                      </td>
                      <td className="amount">
                        {t.token_amount !== undefined
                          ? fmt(t.token_amount, 6) + ' ' + t.token_symbol
                          : t.value !== undefined
                            ? fmt(Number(t.value) / 10 ** chain.dec, 6) + ' ' + chain.symbol
                            : '—'}
                      </td>
                      <td>
                        <span
                          className={
                            ['ok', 'SUCCESS'].includes(t.status || '')
                              ? 'status success'
                              : ['confirmed', 'pending'].includes(t.status || '')
                                ? 'status neutral'
                                : 'status failed'
                          }
                        >
                          {['ok', 'SUCCESS'].includes(t.status || '') ? <Check size={12} /> : <HelpCircle size={12} />}
                          <span>
                            {['ok', 'SUCCESS'].includes(t.status || '')
                              ? translate('Успешно')
                              : t.status === 'confirmed'
                                ? translate('В блоке')
                                : t.status === 'pending'
                                  ? translate('Ожидает подтверждения')
                                  : t.status || translate('Неизвестно')}
                          </span>
                        </span>
                      </td>
                    </tr>
                  ))}
          </tbody>
        </table>
        {!txs.length && (
          <div className="empty table-empty">
            {loading || searching || dateLoading ? (
              <>
                <RefreshCw size={25} className="spin" />
                <p>{translate('Получаем данные блокчейна…')}</p>
              </>
            ) : (
              <>
                <Layers size={28} />
                <p>
                  {dateError
                    ? dateError
                    : dateRequested
                      ? translate(
                          'В выбранном периоде источник не вернул операций. Измените даты или повторите запрос.',
                        )
                      : result?.history_error
                        ? translate('История не получена. Повторите загрузку.')
                        : network === 'solana'
                          ? translate('Найдите адрес Solana, чтобы увидеть историю операций.')
                          : translate('Нет доступных транзакций в этой выборке.')}
                </p>
                <button
                  onClick={() => {
                    void refreshVisibleTransactions();
                  }}
                >
                  {translate('Повторить запрос')}
                </button>
                {dateRequested && (
                  <button onClick={() => changeTableFilters({ ...tableFilters, from: '', to: '' })}>
                    {translate('Сбросить даты')}
                  </button>
                )}
                <button
                  onClick={() => {
                    setQuery(chain.example);
                    search(chain.example, 'address');
                  }}
                >
                  {translate('Исследовать пример адреса')}
                  <ArrowRight size={15} />
                </button>
              </>
            )}
          </div>
        )}
        {!!txs.length && !visibleTransactions.length && view !== 'Блоки' && (
          <div className="empty">
            {translate('В загруженной выборке нет операций по выбранным фильтрам. Измените или сбросьте фильтры.')}
            <button
              className="export-button"
              onClick={() => changeTableFilters({ ...defaultFilters, hidden: tableFilters.hidden })}
            >
              {translate('Сбросить фильтры')}
            </button>
          </div>
        )}
      </div>
      <div className="table-footer">
        <span>
          {view === 'Блоки'
            ? translate('Блоки из загруженной выборки')
            : tf('Показано {shown} из {total} операций', {
                shown: Math.min(page * TRANSACTIONS_PER_PAGE + TRANSACTIONS_PER_PAGE, visibleTransactions.length),
                total: visibleTransactions.length,
              })}
        </span>
        {tableSource === result && result?.kind === 'address' && result?.next_cursor && view !== 'Блоки' && (
          <button className="load-older" disabled={olderLoading} onClick={loadOlder}>
            {olderLoading ? <RefreshCw size={13} className="spin" /> : null}
            {olderLoading
              ? translate('Загружаем более старые операции…')
              : translate('Загрузить более старые операции')}
          </button>
        )}
        {olderError && (
          <span className="load-older-error" role="alert">
            {translate(olderError)}
          </span>
        )}
        <div>
          <button
            aria-label={translate('Предыдущая страница')}
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          <span>{page + 1}</span>
          <button
            aria-label={translate('Следующая страница')}
            disabled={
              (page + 1) * TRANSACTIONS_PER_PAGE >=
              (view === 'Блоки' ? new Set(txs.map((t) => t.block_number)).size : visibleTransactions.length)
            }
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </section>
  );
}
