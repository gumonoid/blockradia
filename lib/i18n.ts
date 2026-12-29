'use client';
import { useSyncExternalStore } from 'react';
export type Language = 'ru' | 'en' | 'zh';
const messages: Record<string, { en: string; zh: string }> = {
  '4 часа': { en: '4 hours', zh: '4小时' },
  'Биржевая история временно недоступна. Показаны котировки резервного источника.': {
    en: 'Exchange history is temporarily unavailable. Showing prices from the fallback source.',
    zh: '交易所历史数据暂时不可用，显示备用来源价格。',
  },
  'Биржевые OHLC · Kraken': { en: 'Exchange OHLC · Kraken', zh: '交易所OHLC · Kraken' },
  'Исторические котировки': { en: 'Historical prices', zh: '历史价格' },
  'Реальные котировки': { en: 'Live source prices', zh: '真实来源价格' },
  сделок: { en: 'trades', zh: '笔交易' },
  'Текущая свеча': { en: 'Current candle', zh: '当前蜡烛' },
  'Биржевые свечи временно недоступны. Показана линия.': {
    en: 'Exchange candles are temporarily unavailable. Showing the line chart.',
    zh: '交易所蜡烛暂时不可用，显示折线图。',
  },
  'По доступным котировкам источника': { en: 'Based on available source prices', zh: '根据来源可用的价格数据' },
  '1Ч': { en: '1H', zh: '1小时' },
  '4Ч': { en: '4H', zh: '4小时' },
  '24Ч': { en: '24H', zh: '24小时' },
  '90Д': { en: '90D', zh: '90天' },
  '1Г': { en: '1Y', zh: '1年' },
  'Изменение за период': { en: 'Change over period', zh: '期间涨跌幅' },
  'Баланс в USD': { en: 'Balance in USD', zh: '美元余额' },
  'Оценка по текущей цене основной монеты сети': {
    en: 'Estimate using the current native-coin price',
    zh: '根据当前网络原生币价格估算',
  },
  'Загружаем курс USD…': { en: 'Loading USD rate…', zh: '正在加载美元汇率…' },
  'Оценка USD недоступна': { en: 'USD estimate unavailable', zh: '美元估值不可用' },
  Свеча: { en: 'Candle', zh: '蜡烛周期' },
  Котировки: { en: 'Price samples', zh: '价格采样' },
  '1 мин': { en: '1 min', zh: '1分钟' },
  '5 мин': { en: '5 min', zh: '5分钟' },
  '15 мин': { en: '15 min', zh: '15分钟' },
  '30 мин': { en: '30 min', zh: '30分钟' },
  '1 час': { en: '1 hour', zh: '1小时' },
  '2 часа': { en: '2 hours', zh: '2小时' },
  '6 часов': { en: '6 hours', zh: '6小时' },
  '12 часов': { en: '12 hours', zh: '12小时' },
  '1 день': { en: '1 day', zh: '1天' },
  '3 дня': { en: '3 days', zh: '3天' },
  '1 неделя': { en: '1 week', zh: '1周' },
  'Комиссия сети': { en: 'Network fee', zh: '网络费用' },
  'Комиссия, средняя': { en: 'Average transaction fee', zh: '平均交易费用' },
  'Цена газа (оценка)': { en: 'Estimated gas price', zh: '预估Gas价格' },
  'Комиссия, ~30 минут': { en: 'Fee, ~30 minutes', zh: '费用，约30分钟' },
  'Комиссия, ~8 минут': { en: 'Fee, ~8 minutes', zh: '费用，约8分钟' },
  'Цена Energy': { en: 'Energy price', zh: '能量价格' },
  'Цена Bandwidth': { en: 'Bandwidth price', zh: '带宽价格' },
  'Среднее по последнему блоку. Дополнительная L1-комиссия не включена.': {
    en: 'Last-block average. Additional L1 fee is excluded.',
    zh: '最新区块平均值，不包括额外L1费用。',
  },
  'Среднее по операциям последнего блока.': {
    en: 'Average across transactions in the latest block.',
    zh: '最新区块交易的平均值。',
  },
  'Оценка цены газа от RPC.': { en: 'Gas price estimate from RPC.', zh: '来自RPC的Gas价格估算。' },
  'Оценка ставки для подтверждения примерно за 3 блока.': {
    en: 'Estimated fee rate for confirmation within about 3 blocks.',
    zh: '约3个区块内确认的预估费率。',
  },
  'Тариф сжигания TRX при недостатке ресурсов.': {
    en: 'TRX burn rate when account resources are insufficient.',
    zh: '账户资源不足时燃烧TRX的费率。',
  },
  'Среднее по последним операциям источника.': {
    en: "Average across the source's latest transactions.",
    zh: '来源最新交易的平均值。',
  },
  'Среднее по последнему блоку, без голосований валидаторов.': {
    en: 'Last-block average, excluding validator votes.',
    zh: '最新区块平均值，不包括验证者投票。',
  },
  'Данные комиссий временно недоступны.': { en: 'Fee data is temporarily unavailable.', zh: '费用数据暂时不可用。' },
  'До 100 транзакций с переводами SOL и SPL. Данные появляются по мере загрузки. Анализ может занять несколько минут.':
    {
      en: 'Up to 100 transactions with SOL and SPL transfers. Results appear as they load. Analysis may take several minutes.',
      zh: '最多分析100笔包含SOL和SPL转账的交易。数据会逐步显示，分析可能需要几分钟。',
    },
  Линия: { en: 'Line', zh: '折线' },
  'Японские свечи': { en: 'Candlesticks', zh: '日本蜡烛图' },
  'Линейный график': { en: 'Line chart', zh: '折线图' },
  точек: { en: 'samples', zh: '个数据点' },
  'Дневные OHLC по котировкам источника с шагом 2 часа.': {
    en: 'Daily OHLC from source prices sampled every 2 hours.',
    zh: '根据来源每2小时的价格样本计算的每日OHLC。',
  },
  'OHLC по точкам активности источника.': {
    en: 'OHLC calculated from source activity samples.',
    zh: '根据来源活动数据点计算的OHLC。',
  },
  'Нет переводов выше выбранного порога.': {
    en: 'No transfers above the selected threshold.',
    zh: '没有超过所选阈值的转账。',
  },
  'Ожидает подтверждения': { en: 'Pending confirmation', zh: '等待确认' },
  'Дата и время': { en: 'Date and time', zh: '日期和时间' },
  Обновлено: { en: 'Updated', zh: '更新时间' },
  Светлая: {
    en: 'Light',
    zh: '浅色',
  },
  Тёмная: {
    en: 'Dark',
    zh: '深色',
  },
  Чёрная: {
    en: 'Black',
    zh: '纯黑',
  },
  'Тёмно-зелёная': {
    en: 'Dark green',
    zh: '深绿色',
  },
  'Тёмно-рубиновая': {
    en: 'Dark ruby',
    zh: '深红色',
  },
  Кремовая: {
    en: 'Cream',
    zh: '奶油色',
  },
  'Оформление по HEX': { en: 'HEX theme', zh: 'HEX 主题' },
  'Цвет задаёт оттенок фона, панелей и акцентов.': {
    en: 'The color tints the background, panels, and accents.',
    zh: '该颜色用于背景、面板和强调色。',
  },
  'Цвет HEX': { en: 'HEX color', zh: 'HEX 颜色' },
  'Выбрать цвет': { en: 'Choose color', zh: '选择颜色' },
  'Применить HEX': { en: 'Apply HEX theme', zh: '应用 HEX 主题' },
  'Введите HEX из 3 или 6 символов, например #8159cc.': {
    en: 'Enter a 3- or 6-digit HEX color, such as #8159cc.',
    zh: '输入 3 位或 6 位 HEX 颜色，例如 #8159cc。',
  },
  Обзор: {
    en: 'Overview',
    zh: '概览',
  },
  Транзакции: {
    en: 'Transactions',
    zh: '交易',
  },
  'Все операции': {
    en: 'All operations',
    zh: '所有操作',
  },
  Блоки: {
    en: 'Blocks',
    zh: '区块',
  },
  Избранное: {
    en: 'Bookmarks',
    zh: '收藏',
  },
  История: {
    en: 'History',
    zh: '历史记录',
  },
  Успешные: {
    en: 'Successful',
    zh: '成功',
  },
  '7Д': {
    en: '7D',
    zh: '7天',
  },
  '14Д': {
    en: '14D',
    zh: '14天',
  },
  '30Д': {
    en: '30D',
    zh: '30天',
  },
  'Не удалось сохранить данные на диск': {
    en: 'Could not save data locally',
    zh: '无法在本地保存数据',
  },
  'Никнейм сохранён': {
    en: 'Nickname saved',
    zh: '昵称已保存',
  },
  'Загрузка истории отменена. Можно повторить.': {
    en: 'History loading cancelled. You can retry.',
    zh: '历史记录加载已取消，可重试。',
  },
  'Загрузка истории отменена. Баланс сохранён; связи ещё не получены.': {
    en: 'History cancelled. Balance retained; connections not loaded.',
    zh: '历史记录已取消。余额已保留，关联尚未加载。',
  },
  'История загружена не полностью.': {
    en: 'History is incomplete.',
    zh: '历史记录不完整。',
  },
  'Получаем баланс кошелька': {
    en: 'Fetching wallet balance',
    zh: '正在获取钱包余额',
  },
  'Получаем транзакцию': {
    en: 'Fetching transaction',
    zh: '正在获取交易',
  },
  'Баланс временно недоступен. Загружаем историю независимо от баланса.': {
    en: 'Balance unavailable. Loading history independently.',
    zh: '余额暂不可用，正在单独加载历史记录。',
  },
  'Загружаем историю переводов из сети…': {
    en: 'Loading on-chain transfer history…',
    zh: '正在加载链上转账历史…',
  },
  'Баланс получен. Загружаем историю и связи': {
    en: 'Balance loaded. Fetching history and connections',
    zh: '余额已加载，正在获取历史记录和关联',
  },
  'Баланс получен. История временно недоступна; отсутствие связей не означает отсутствие переводов.': {
    en: 'Balance loaded. History unavailable; missing connections do not mean no transfers.',
    zh: '余额已加载。历史记录暂不可用；没有显示关联并不代表没有转账。',
  },
  'Избранное обновлено': {
    en: 'Bookmarks updated',
    zh: '收藏已更新',
  },
  Скопировано: {
    en: 'Copied',
    zh: '已复制',
  },
  'Копирование недоступно в этом браузере': {
    en: 'Copying is unavailable in this browser',
    zh: '此浏览器不支持复制',
  },
  'Нет транзакций для экспорта': {
    en: 'No transactions to export',
    zh: '没有可导出的交易',
  },
  'Все сети. Один взгляд.': {
    en: 'All networks. One view.',
    zh: '所有网络，一览无余。',
  },
  'РАБОЧЕЕ ПРОСТРАНСТВО': {
    en: 'WORKSPACE',
    zh: '工作空间',
  },
  СЕТИ: {
    en: 'NETWORKS',
    zh: '网络',
  },
  'Исследуйте уверенно': {
    en: 'Explore with confidence',
    zh: '安心探索',
  },
  'Данные из публичных источников. Без подключения кошелька.': {
    en: 'Public data. No wallet connection required.',
    zh: '使用公开数据，无需连接钱包。',
  },
  'Об источниках': {
    en: 'About data sources',
    zh: '关于数据源',
  },
  'Настройки и данные': {
    en: 'Settings & data',
    zh: '设置与数据',
  },
  'Открыть меню': {
    en: 'Open menu',
    zh: '打开菜单',
  },
  'Основная сеть': {
    en: 'Mainnet',
    zh: '主网',
  },
  Информация: {
    en: 'Information',
    zh: '信息',
  },
  'Открыть избранное': {
    en: 'Open bookmarks',
    zh: '打开收藏',
  },
  'Блокчейн без границ': {
    en: 'Blockchain without borders',
    zh: '无界区块链',
  },
  'Исследуйте сети, отслеживайте транзакции и находите ответы.': {
    en: 'Explore networks, trace transactions, and find answers.',
    zh: '探索网络、追踪交易、寻找答案。',
  },
  'Подключение…': {
    en: 'Connecting…',
    zh: '连接中…',
  },
  'Есть ошибки API': {
    en: 'API errors',
    zh: 'API 错误',
  },
  'Данные из интернета': {
    en: 'Live internet data',
    zh: '实时网络数据',
  },
  'Адрес или хеш транзакции': {
    en: 'Address or transaction hash',
    zh: '地址或交易哈希',
  },
  'Поиск по адресу или хешу транзакции': {
    en: 'Search by address or transaction hash',
    zh: '按地址或交易哈希搜索',
  },
  'Сеть поиска': {
    en: 'Search network',
    zh: '搜索网络',
  },
  'Найти адрес или транзакцию': {
    en: 'Find address or transaction',
    zh: '查找地址或交易',
  },
  'Попробуйте:': {
    en: 'Try:',
    zh: '试一试：',
  },
  'Только чтение. Кошелёк не нужен.': {
    en: 'Read-only. No wallet needed.',
    zh: '只读，无需钱包。',
  },
  'Расширенный анализ Solana': {
    en: 'Extended Solana analysis',
    zh: 'Solana 深度分析',
  },
  'До 60 транзакций с переводами SOL и SPL. Данные появляются по мере загрузки. Анализ может занять несколько минут.': {
    en: 'Up to 60 transactions with SOL and SPL transfers. Results appear as they load. Analysis may take several minutes.',
    zh: '分析最多 60 笔包含 SOL 和 SPL 转账的交易。结果随加载逐步显示，可能需要几分钟。',
  },
  'Расширенный поиск занимает больше времени: расшифровываем транзакции Solana. Уже полученные связи остаются на графе.':
    {
      en: 'Extended search takes longer while decoding Solana transactions. Loaded connections remain on the graph.',
      zh: '解析 Solana 交易需要更长时间，已加载的关联会保留在图中。',
    },
  'сек. · ожидание ограничено; при сбое можно повторить запрос': {
    en: 'sec · requests have a time limit; retry if needed',
    zh: '秒 · 请求有时间限制，失败后可重试',
  },
  Отменить: {
    en: 'Cancel',
    zh: '取消',
  },
  'Повторить загрузку истории': {
    en: 'Retry history',
    zh: '重新加载历史记录',
  },
  'Не удалось получить данные': {
    en: 'Could not fetch data',
    zh: '无法获取数据',
  },
  '. Попробуйте ещё раз или выберите другую сеть.': {
    en: '. Try again or choose another network.',
    zh: '。请重试或选择其他网络。',
  },
  'Повторить поиск': {
    en: 'Retry search',
    zh: '重新搜索',
  },
  'Скрыть ошибку': {
    en: 'Dismiss error',
    zh: '关闭错误提示',
  },
  'Обзор адреса': {
    en: 'Address overview',
    zh: '地址概览',
  },
  'Детали транзакции': {
    en: 'Transaction details',
    zh: '交易详情',
  },
  'Закрыть результат': {
    en: 'Close result',
    zh: '关闭结果',
  },
  Скопировать: {
    en: 'Copy',
    zh: '复制',
  },
  'В избранное': {
    en: 'Bookmark',
    zh: '收藏',
  },
  Баланс: {
    en: 'Balance',
    zh: '余额',
  },
  Статус: {
    en: 'Status',
    zh: '状态',
  },
  'Тип адреса': {
    en: 'Address type',
    zh: '地址类型',
  },
  Блок: {
    en: 'Block',
    zh: '区块',
  },
  Уточняется: {
    en: 'Unknown',
    zh: '待确认',
  },
  'Смарт-контракт': {
    en: 'Smart contract',
    zh: '智能合约',
  },
  Аккаунт: {
    en: 'Account',
    zh: '账户',
  },
  'Транзакции в ответе': {
    en: 'Transactions returned',
    zh: '返回的交易',
  },
  Сумма: {
    en: 'Amount',
    zh: '金额',
  },
  'Blockscout отклоняет запросы с этого подключения. Для полной истории добавьте BLOCKSCOUT_API_KEY в файл .env.': {
    en: 'Blockscout refuses requests from this connection. For full history add BLOCKSCOUT_API_KEY to the .env file.',
    zh: 'Blockscout 拒绝来自此连接的请求。如需完整历史，请在 .env 文件中添加 BLOCKSCOUT_API_KEY。',
  },
  'Перейти к поиску': {
    en: 'Skip to search',
    zh: '跳到搜索',
  },
  'BNB Chain без ключа Alchemy: только переводы 10 основных токенов примерно за последний час. Для полной истории добавьте ALCHEMY_API_KEY в файл .env.':
    {
      en: 'BNB Chain without an Alchemy key: only transfers of 10 major tokens from about the last hour. For full history add ALCHEMY_API_KEY to the .env file.',
      zh: '未配置 Alchemy 密钥的 BNB Chain：仅显示最近约一小时内 10 种主要代币的转账。如需完整历史，请在 .env 文件中添加 ALCHEMY_API_KEY。',
    },
  Недоступно: {
    en: 'Unavailable',
    zh: '不可用',
  },
  'Загружаем…': {
    en: 'Loading…',
    zh: '加载中…',
  },
  'Открыть в обозревателе': {
    en: 'Open in explorer',
    zh: '在浏览器中查看',
  },
  'Сохранённые адреса и транзакции': {
    en: 'Saved addresses and transactions',
    zh: '已保存的地址和交易',
  },
  'Важное всегда под рукой': {
    en: 'Keep important addresses close',
    zh: '重要地址随时可查',
  },
  'Найдите адрес или транзакцию и нажмите ☆, чтобы сохранить.': {
    en: 'Find an address or transaction and press ☆ to save it.',
    zh: '查找地址或交易，点击 ☆ 保存。',
  },
  'Избранное хранится только в этом браузере.': {
    en: 'Bookmarks are stored locally in this browser.',
    zh: '收藏仅保存在此浏览器中。',
  },
  Открыть: {
    en: 'Open',
    zh: '打开',
  },
  Удалить: {
    en: 'Delete',
    zh: '删除',
  },
  Недоступна: {
    en: 'Unavailable',
    zh: '不可用',
  },
  'Рыночные данные из интернета': {
    en: 'Live market data',
    zh: '实时市场数据',
  },
  'Всего транзакций': {
    en: 'Total transactions',
    zh: '交易总数',
  },
  'Операции в выборке': {
    en: 'Sample operations',
    zh: '样本操作',
  },
  'За всё время': {
    en: 'All time',
    zh: '全部时间',
  },
  'Реальные операции источника': {
    en: 'Actual source operations',
    zh: '数据源的真实操作',
  },
  'Текущий слот': {
    en: 'Current slot',
    zh: '当前时隙',
  },
  'Последний блок': {
    en: 'Latest block',
    zh: '最新区块',
  },
  'Адресов в сети': {
    en: 'Network addresses',
    zh: '网络地址数',
  },
  'Участники выборки': {
    en: 'Sample participants',
    zh: '样本参与者',
  },
  'Проиндексированные адреса': {
    en: 'Indexed addresses',
    zh: '已索引地址',
  },
  'Уникальные отправители и получатели': {
    en: 'Unique senders and recipients',
    zh: '唯一发送方和接收方',
  },
  Цена: {
    en: 'Price',
    zh: '价格',
  },
  'Активность сети': {
    en: 'Network activity',
    zh: '网络活动',
  },
  'Исторические котировки · DefiLlama': {
    en: 'Historical prices · DefiLlama',
    zh: '历史价格 · DefiLlama',
  },
  'Операции из API сети': {
    en: 'Operations from network API',
    zh: '网络 API 操作',
  },
  Активность: {
    en: 'Activity',
    zh: '活动',
  },
  'График цены из интернета': {
    en: 'Live price chart',
    zh: '实时价格图表',
  },
  'График реальной активности': {
    en: 'On-chain activity chart',
    zh: '链上活动图表',
  },
  'Загружаем данные из интернета…': {
    en: 'Fetching live data…',
    zh: '正在获取实时数据…',
  },
  'В источнике пока нет данных для графика': {
    en: 'No chart data available from this source',
    zh: '此数据源暂无图表数据',
  },
  'Цена в USD': {
    en: 'Price in USD',
    zh: '美元价格',
  },
  'DefiLlama · реальные котировки': {
    en: 'DefiLlama · actual prices',
    zh: 'DefiLlama · 真实价格',
  },
  'Публичный API': {
    en: 'Public API',
    zh: '公开 API',
  },
  'ВЫ ИССЛЕДУЕТЕ': {
    en: 'EXPLORING',
    zh: '正在探索',
  },
  'Газ, средняя цена': {
    en: 'Average gas price',
    zh: '平均 Gas 价格',
  },
  'Источник данных': {
    en: 'Data source',
    zh: '数据源',
  },
  'Официальный обозреватель': {
    en: 'Official explorer',
    zh: '官方区块浏览器',
  },
  'Крупные переводы': {
    en: 'Large transfers',
    zh: '大额转账',
  },
  'Обновить данные': {
    en: 'Refresh data',
    zh: '刷新数据',
  },
  'Фильтр транзакций': {
    en: 'Transaction filter',
    zh: '交易筛选',
  },
  Ошибки: {
    en: 'Failed',
    zh: '失败',
  },
  'Транзакций в выборке': {
    en: 'Sample transactions',
    zh: '样本交易数',
  },
  Сеть: {
    en: 'Network',
    zh: '网络',
  },
  Источник: {
    en: 'Source',
    zh: '来源',
  },
  'Хеш транзакции': {
    en: 'Transaction hash',
    zh: '交易哈希',
  },
  Метод: {
    en: 'Method',
    zh: '方法',
  },
  Отправитель: {
    en: 'Sender',
    zh: '发送方',
  },
  Получатель: {
    en: 'Recipient',
    zh: '接收方',
  },
  'Скопировать хеш': {
    en: 'Copy hash',
    zh: '复制哈希',
  },
  Успешно: {
    en: 'Success',
    zh: '成功',
  },
  'В блоке': {
    en: 'Confirmed',
    zh: '已确认',
  },
  Неизвестно: {
    en: 'Unknown',
    zh: '未知',
  },
  'Получаем данные блокчейна…': {
    en: 'Fetching blockchain data…',
    zh: '正在获取区块链数据…',
  },
  'История не получена. Повторите загрузку.': {
    en: 'History unavailable. Please retry.',
    zh: '未获取历史记录，请重试。',
  },
  'Найдите адрес Solana, чтобы увидеть историю операций.': {
    en: 'Search a Solana address to view its history.',
    zh: '搜索 Solana 地址以查看历史记录。',
  },
  'Нет доступных транзакций в этой выборке.': {
    en: 'No transactions available in this sample.',
    zh: '此样本中暂无交易。',
  },
  'Исследовать пример адреса': {
    en: 'Explore sample address',
    zh: '探索示例地址',
  },
  'Нет операций с выбранным статусом.': {
    en: 'No operations match the selected status.',
    zh: '没有符合所选状态的操作。',
  },
  'Блоки из загруженной выборки': {
    en: 'Blocks in loaded sample',
    zh: '已加载样本中的区块',
  },
  'Предыдущая страница': {
    en: 'Previous page',
    zh: '上一页',
  },
  'Следующая страница': {
    en: 'Next page',
    zh: '下一页',
  },
  'Блокчейн становится понятнее.': {
    en: 'Making blockchain easier to understand.',
    zh: '让区块链更易理解。',
  },
  'Источники и ограничения': {
    en: 'Sources & limitations',
    zh: '来源与限制',
  },
  'Настройки и источники': {
    en: 'Settings & sources',
    zh: '设置与数据源',
  },
  Закрыть: {
    en: 'Close',
    zh: '关闭',
  },
  'BlockRadia читает публичные сети. Подпись и подключение кошелька не требуются.': {
    en: 'BlockRadia reads public networks. No signature or wallet connection required.',
    zh: 'BlockRadia 读取公开网络，无需签名或连接钱包。',
  },
  'Тема оформления': {
    en: 'Appearance',
    zh: '外观主题',
  },
  Автообновление: {
    en: 'Auto-refresh',
    zh: '自动刷新',
  },
  'Раз в 60 секунд, пока страница открыта': {
    en: 'Every 60 seconds while the page is open',
    zh: '页面打开时每 60 秒刷新一次',
  },
  'Интернет-источники': {
    en: 'Online sources',
    zh: '在线数据源',
  },
  'Цены и история цены — Kraken / DefiLlama. EVM — Blockscout / Alchemy / публичные RPC; TRON — TronGrid; Solana — Mainnet RPC; GRAM(TON) — TON Center.':
    {
      en: 'Prices and price history: Kraken / DefiLlama. EVM: Blockscout / Alchemy / public RPC; TRON: TronGrid; Solana: Mainnet RPC / PublicNode; GRAM(TON): TON Center.',
      zh: '价格及历史价格：Kraken / DefiLlama。EVM：Blockscout / Alchemy / 公开 RPC；TRON：TronGrid；Solana：Mainnet RPC / PublicNode；GRAM(TON)：TON Center。',
    },
  'История и граф используют реальные переводы, возвращённые источниками. Объём выборки указан под графом. Никнеймы — ваши локальные подписи, а не установленные владельцы. Граф не доказывает связь между владельцами кошельков.':
    {
      en: 'History and graphs use actual transfers returned by sources. Sample size appears below the graph. Nicknames are your local labels, not verified identities. The graph does not prove links between wallet owners.',
      zh: '历史记录和关系图使用数据源返回的真实转账。样本范围显示在图下方。昵称是本地标签，不代表已验证身份。关系图不能证明钱包所有者之间的关联。',
    },
  'При сбое одного источника другие данные продолжают загружаться. Демонстрационные данные отключены. Публичные API могут ограничивать частоту запросов.':
    {
      en: 'If one source fails, other data continues loading. No demo data is used. Public APIs may enforce rate limits.',
      zh: '单个数据源出错时，其他数据仍继续加载。不使用演示数据。公开 API 可能限制请求频率。',
    },
  Готово: {
    en: 'Done',
    zh: '完成',
  },
  'Источник не вернул переводов для этого узла. Отсутствие связей в выборке не означает отсутствие истории.': {
    en: 'No transfers returned for this node. Missing sample connections do not mean no history.',
    zh: '数据源未返回此节点的转账。样本中没有关联并不意味着没有历史记录。',
  },
  'Граф связей кошелька': {
    en: 'Wallet relationship graph',
    zh: '钱包关系图',
  },
  'узлов ·': {
    en: 'nodes ·',
    zh: '个节点 ·',
  },
  связей: {
    en: 'connections',
    zh: '条关联',
  },
  'Тип переводов графа': {
    en: 'Graph transfer type',
    zh: '图中转账类型',
  },
  'Все переводы': {
    en: 'All transfers',
    zh: '所有转账',
  },
  'Нативная монета': {
    en: 'Native coin',
    zh: '原生代币',
  },
  Токены: {
    en: 'Tokens',
    zh: '代币',
  },
  'Экспорт графа JSON': {
    en: 'Export graph as JSON',
    zh: '导出关系图 JSON',
  },
  'Полный экран': {
    en: 'Fullscreen',
    zh: '全屏',
  },
  'Реальные переводы ·': {
    en: 'Actual transfers ·',
    zh: '真实转账 ·',
  },
  'Выборка, не полная история': {
    en: 'Sample, not full history',
    zh: '样本，非完整历史记录',
  },
  'Интерактивный граф переводов кошелька': {
    en: 'Interactive wallet transfer graph',
    zh: '交互式钱包转账关系图',
  },
  'Исходный кошелёк': {
    en: 'Root wallet',
    zh: '起始钱包',
  },
  'Загружаем реальные связи…': {
    en: 'Loading actual connections…',
    zh: '正在加载真实关联…',
  },
  'Не удалось расшифровать историю': {
    en: 'Could not decode history',
    zh: '无法解析历史记录',
  },
  'В этой выборке нет распознанных переводов': {
    en: 'No recognized transfers in this sample',
    zh: '此样本中没有可识别的转账',
  },
  'Источник не вернул историю': {
    en: 'Source returned no history',
    zh: '数据源未返回历史记录',
  },
  'Баланс уже получен. Загрузка истории ограничена по времени.': {
    en: 'Balance loaded. History requests have a time limit.',
    zh: '余额已加载，历史记录请求有时间限制。',
  },
  'Используйте кнопку повторной загрузки истории.': {
    en: 'Use the retry history button.',
    zh: '请点击重新加载历史记录。',
  },
  'Это не означает, что у кошелька нет транзакций. Попробуйте повторную загрузку истории.': {
    en: 'This does not mean the wallet has no transactions. Retry loading history.',
    zh: '这不代表钱包没有交易，请重新加载历史记录。',
  },
  'Уменьшить граф': {
    en: 'Zoom out',
    zh: '缩小',
  },
  'Увеличить граф': {
    en: 'Zoom in',
    zh: '放大',
  },
  Вписать: {
    en: 'Fit',
    zh: '适应画面',
  },
  Исходный: {
    en: 'Root',
    zh: '起始',
  },
  'СВЯЗЬ / ПЕРЕВОДЫ': {
    en: 'CONNECTION / TRANSFERS',
    zh: '关联 / 转账',
  },
  'переводов в загруженной выборке. Нажмите на хеш для просмотра в обозревателе.': {
    en: 'transfers in the loaded sample. Click a hash to open the explorer.',
    zh: '笔转账位于已加载样本中，点击哈希可在浏览器查看。',
  },
  'Время не получено от RPC': {
    en: 'Time unavailable from RPC',
    zh: 'RPC 未返回时间',
  },
  'Вернуться к узлу': {
    en: 'Back to node',
    zh: '返回节点',
  },
  'ВЫБРАННЫЙ КОШЕЛЁК': {
    en: 'SELECTED WALLET',
    zh: '所选钱包',
  },
  'Копирование недоступно': {
    en: 'Copying unavailable',
    zh: '无法复制',
  },
  'Скопировать адрес': {
    en: 'Copy address',
    zh: '复制地址',
  },
  'Мой никнейм': {
    en: 'My nickname',
    zh: '我的昵称',
  },
  'Никнейм выбранного кошелька': {
    en: 'Selected wallet nickname',
    zh: '所选钱包昵称',
  },
  'Например, Биржа / Основной': {
    en: 'e.g. Exchange / Main',
    zh: '例如：交易所 / 主钱包',
  },
  'Сохранить никнейм': {
    en: 'Save nickname',
    zh: '保存昵称',
  },
  'Входящие связи': {
    en: 'Incoming connections',
    zh: '转入关联',
  },
  'Исходящие связи': {
    en: 'Outgoing connections',
    zh: '转出关联',
  },
  'Загрузка из сети…': {
    en: 'Loading from network…',
    zh: '正在从网络加载…',
  },
  'Связи загружены': {
    en: 'Connections loaded',
    zh: '关联已加载',
  },
  'Раскрыть связи кошелька': {
    en: 'Expand wallet connections',
    zh: '展开钱包关联',
  },
  'Раскрытие узла отменено.': {
    en: 'Node expansion cancelled.',
    zh: '节点展开已取消。',
  },
  'Отменить загрузку узла': {
    en: 'Cancel node loading',
    zh: '取消节点加载',
  },
  'Перетаскивайте узлы и фон. Выберите узел и раскройте его связи. Нажмите на линию, чтобы увидеть переводы.': {
    en: 'Drag nodes and the background. Select a node to expand its connections. Click a line to inspect transfers.',
    zh: '拖动节点和背景。选择节点以展开关联，点击连线查看转账。',
  },
  'Только переводы, возвращённые публичным API.': {
    en: 'Only transfers returned by the public API.',
    zh: '仅显示公开 API 返回的转账。',
  },
  'Достигнут лимит 180 узлов.': {
    en: '180-node limit reached.',
    zh: '已达到 180 个节点上限。',
  },
  'Скрыть сообщение графа': {
    en: 'Dismiss graph message',
    zh: '关闭图表提示',
  },
  'История исследований': {
    en: 'Research history',
    zh: '研究历史',
  },
  'Адреса и транзакции, которые вы открывали. Никнеймы видны в графе и таблицах.': {
    en: 'Addresses and transactions you opened. Nicknames appear in graphs and tables.',
    zh: '您查看过的地址和交易。昵称会显示在关系图和表格中。',
  },
  'Экспорт JSON': {
    en: 'Export JSON',
    zh: '导出 JSON',
  },
  'Поиск в истории': {
    en: 'Search history',
    zh: '搜索历史记录',
  },
  'Адрес, никнейм или сеть': {
    en: 'Address, nickname, or network',
    zh: '地址、昵称或网络',
  },
  'Ничего не найдено': {
    en: 'Nothing found',
    zh: '未找到结果',
  },
  'История пока пуста': {
    en: 'No history yet',
    zh: '暂无历史记录',
  },
  'Выполните поиск кошелька или раскройте узел графа — запись появится здесь.': {
    en: 'Search a wallet or expand a graph node to add a history entry.',
    zh: '搜索钱包或展开图节点后，记录将显示在此处。',
  },
  Кошелёк: {
    en: 'Wallet',
    zh: '钱包',
  },
  Транзакция: {
    en: 'Transaction',
    zh: '交易',
  },
  '· Открытий:': {
    en: '· Visits:',
    zh: '· 查看次数：',
  },
  'Добавить никнейм': {
    en: 'Add nickname',
    zh: '添加昵称',
  },
  'История и ваши никнеймы сохраняются локально на этом компьютере. Это ваши метки, не подтверждённая идентификация владельцев.':
    {
      en: 'History and nicknames are stored locally on this computer. They are your labels, not verified owner identities.',
      zh: '历史记录和昵称保存在本机。这些是您的标签，并非已验证的所有者身份。',
    },
  'Язык интерфейса': {
    en: 'Interface language',
    zh: '界面语言',
  },
  Исследуйте: {
    en: 'Explore',
    zh: '探索',
  },
  'с BlockRadia.': {
    en: 'with BlockRadia.',
    zh: '使用 BlockRadia。',
  },
  'Расширенный анализ: получено': {
    en: 'Extended analysis: loaded',
    zh: '深度分析：已加载',
  },
  'транзакций, загружаем следующую страницу': {
    en: 'transactions, loading next page',
    zh: '笔交易，正在加载下一页',
  },
};
Object.assign(messages, {
  'Blockchain Explorer': { en: 'Blockchain Explorer', zh: '区块链浏览器' },
  'MULTICHAIN EXPLORER': { en: 'MULTICHAIN EXPLORER', zh: '多链浏览器' },
  'ON-CHAIN INVESTIGATION': { en: 'ON-CHAIN INVESTIGATION', zh: '链上调查' },
  Mainnet: { en: 'Mainnet', zh: '主网' },
  'Не удалось расшифровать': { en: 'Could not decode', zh: '无法解析' },
  'транзакций из-за ограничений RPC. Граф неполный.': {
    en: 'transactions due to RPC limits. The graph is incomplete.',
    zh: '笔交易因 RPC 限制无法解析。关系图不完整。',
  },
  'транзакций в выборке.': { en: 'transactions in the sample.', zh: '笔交易位于样本中。' },
  Проверено: { en: 'Checked', zh: '已检查' },
  'подписей на этой странице. SOL и SPL, включая внутренние инструкции.': {
    en: 'signatures on this page. SOL and SPL, including inner instructions.',
    zh: '个本页签名。包含 SOL、SPL 及内部指令。',
  },
  'Расширенный анализ всех переводов в транзакциях.': {
    en: 'Extended analysis of all transfers within transactions.',
    zh: '深度分析交易内的所有转账。',
  },
});
Object.assign(messages, {
  'Лента индексатора временно недоступна. Показаны операции последнего блока из резервного RPC.': {
    en: 'The indexer transaction feed is temporarily unavailable. Showing latest-block operations from the fallback RPC.',
    zh: '索引器交易列表暂不可用，显示备用 RPC 返回的最新区块操作。',
  },
  'Общая статистика источника временно недоступна.': {
    en: 'Network-wide source statistics are temporarily unavailable.',
    zh: '数据源的全网统计暂不可用。',
  },
  'Показана последняя успешная статистика сети (не старше 5 минут).': {
    en: 'Showing the last successful network statistics (up to 5 minutes old).',
    zh: '显示最近成功获取的全网统计（不超过5分钟）。',
  },
  'Показан последний успешный график сети (не старше 5 минут).': {
    en: 'Showing the last successful network chart (up to 5 minutes old).',
    zh: '显示最近成功获取的网络图表（不超过5分钟）。',
  },
  'График построен по загруженной выборке, а не по всей сети.': {
    en: 'This chart covers the loaded sample rather than the whole network.',
    zh: '此图表仅反映已加载的样本，并非整个网络。',
  },
});
Object.assign(messages, {
  'Лента транзакций временно недоступна. Другие доступные данные сохранены.': {
    en: 'The transaction feed is temporarily unavailable. Other available data has been preserved.',
    zh: '交易列表暂不可用，其他可用数据已保留。',
  },
  'ERC-20: переводы с неизвестной точностью токена пропущены.': {
    en: 'ERC-20 transfers with unknown token precision were omitted.',
    zh: '已跳过精度未知的 ERC-20 转账。',
  },
  'Текущая цена недоступна; показана последняя точка исторического ряда.': {
    en: 'The current price is unavailable; showing the last historical price point.',
    zh: '当前价格不可用，显示最近的历史价格。',
  },
});
Object.assign(messages, {
  'Источник метки': { en: 'Label source', zh: '标签来源' },
  'Публичная метка': { en: 'Public label', zh: '公开标签' },
});
Object.assign(messages, {
  'История TRON временно недоступна. Баланс сохранён; повторите загрузку истории.': {
    en: 'TRON history is temporarily unavailable. Balance retained; retry loading history.',
    zh: 'TRON 历史记录暂不可用。余额已保留，请重试。',
  },
  'Баланс TRON временно недоступен; показана доступная история.': {
    en: 'TRON balance is temporarily unavailable; showing available history.',
    zh: 'TRON 余额暂不可用，显示可用历史记录。',
  },
  'Баланс TRON получен из резервного RPC.': {
    en: 'TRON balance was obtained from the fallback RPC.',
    zh: 'TRON 余额来自备用 RPC。',
  },
  'Источники TRON временно недоступны. Повторите загрузку.': {
    en: 'TRON sources are temporarily unavailable. Please retry.',
    zh: 'TRON 数据源暂不可用，请重试。',
  },
  'TRX история недоступна': { en: 'TRX history unavailable', zh: 'TRX 历史记录不可用' },
  'TRC-20 история недоступна': { en: 'TRC-20 history unavailable', zh: 'TRC-20 历史记录不可用' },
});
Object.assign(messages, {
  'Сумма и дата переводов': { en: 'Transfer amounts & dates', zh: '转账金额与日期' },
  Входящий: { en: 'Incoming', zh: '转入' },
  Исходящий: { en: 'Outgoing', zh: '转出' },
  Себе: { en: 'Self-transfer', zh: '自转账' },
  'Дата не получена от источника': { en: 'Date unavailable from source', zh: '数据源未提供日期' },
  'Показать ещё': { en: 'Show more', zh: '显示更多' },
  'Нет переводов в загруженной выборке.': { en: 'No transfers in the loaded sample.', zh: '已加载样本中没有转账。' },
});
Object.assign(messages, {
  'Часть истории временно недоступна. Повторите загрузку.': {
    en: 'Part of the history is temporarily unavailable. Please retry.',
    zh: '部分历史记录暂不可用，请重试。',
  },
  'TRC-20 история недоступна. Повторите загрузку истории.': {
    en: 'TRC-20 history is unavailable. Retry loading history.',
    zh: 'TRC-20 历史记录不可用，请重新加载。',
  },
  'TRC-20: после сбоя загружена сокращённая страница (до 20 переводов).': {
    en: 'TRC-20: after a source error, a smaller page was loaded (up to 20 transfers).',
    zh: 'TRC-20：数据源出错后已加载较小页面（最多20笔转账）。',
  },
  'TRX: после сбоя загружена сокращённая страница (до 20 операций).': {
    en: 'TRX: after a source error, a smaller page was loaded (up to 20 operations).',
    zh: 'TRX：数据源出错后已加载较小页面（最多20笔操作）。',
  },
});
Object.assign(messages, {
  'Повторно загружаем пропущенные транзакции': { en: 'Retrying missing transactions', zh: '正在重试缺失的交易' },
});
let language: Language = 'en';
try {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('blockradia-language') : null;
  if (saved === 'ru' || saved === 'en' || saved === 'zh') language = saved;
} catch {}
const listeners = new Set<() => void>();
export function setLanguage(value: Language) {
  language = value;
  try {
    localStorage.setItem('blockradia-language', value);
  } catch {}
  if (typeof document !== 'undefined') document.documentElement.lang = value === 'zh' ? 'zh-CN' : value;
  listeners.forEach((fn) => fn());
}
export function getLocale() {
  return language === 'zh' ? 'zh-CN' : language === 'en' ? 'en-US' : 'ru-RU';
}
Object.assign(messages, {
  'Индексатор ограничил API-доступ. Для полной статистики нужен ключ Blockscout с доступом к этой сети.': {
    en: 'The indexer restricted API access. Full statistics require a Blockscout key with access to this network.',
    zh: '索引器限制了 API 访问。完整统计需要具有该网络访问权限的 Blockscout 密钥。',
  },
  'Показана выборка последних блоков из RPC.': {
    en: 'Showing a sample of recent blocks from RPC.',
    zh: '显示通过 RPC 加载的最近区块样本。',
  },
});
messages['Ключ Blockscout подключён. Для этой сети требуется тариф Builder, Business или Pro.'] = {
  en: 'Blockscout key connected. This network requires a Builder, Business or Pro plan.',
  zh: '已连接 Blockscout 密钥。此网络需要 Builder、Business 或 Pro 套餐。',
};
messages['Эта сеть временно отключена. Сохранённые данные доступны в истории.'] = {
  en: 'This network is temporarily disabled. Saved records remain available in history.',
  zh: '此网络暂时停用。已保存的记录仍可在历史记录中查看。',
};
Object.assign(messages, {
  'Общий сервер BlockRadia недоступен. Повторите запрос позже.': {
    en: 'The shared BlockRadia server is unavailable. Please try again later.',
    zh: 'BlockRadia 共享服务器不可用，请稍后重试。',
  },
  'Сервер занят. Повторите запрос через минуту.': {
    en: 'The server is busy. Please try again in a minute.',
    zh: '服务器繁忙，请一分钟后重试。',
  },
  'Источник данных временно недоступен.': {
    en: 'The data source is temporarily unavailable.',
    zh: '数据源暂时不可用。',
  },
});
Object.assign(messages, {
  'Обзор показывает последние блоки. Общая статистика сети недоступна; история кошельков загружается через Alchemy.': {
    en: 'The overview shows recent blocks. Network-wide statistics are unavailable; wallet history is loaded through Alchemy.',
    zh: '概览显示最近的区块。全网统计不可用；钱包历史通过 Alchemy 加载。',
  },
  'История Alchemy временно недоступна. Повторите загрузку.': {
    en: 'Alchemy history is temporarily unavailable. Please retry.',
    zh: 'Alchemy 历史记录暂时不可用，请重试。',
  },
  'Часть истории Alchemy не загружена. Повторите запрос.': {
    en: 'Part of the Alchemy history could not be loaded. Please retry.',
    zh: '部分 Alchemy 历史记录未能加载，请重试。',
  },
  'Переводы с неизвестной точностью или структурой пропущены.': {
    en: 'Transfers with unknown precision or structure were skipped.',
    zh: '已跳过精度或结构未知的转账。',
  },
  'Alchemy: до 50 входящих и 50 исходящих переводов, включая внутренние операции и ERC-20. Не полная история.': {
    en: 'Alchemy: up to 50 incoming and 50 outgoing transfers, including internal transfers and ERC-20. Not the full history.',
    zh: 'Alchemy：最多50笔转入和50笔转出，含内部转账及ERC-20。并非完整历史。',
  },
});
Object.assign(messages, {
  'Транзакции за сутки': { en: 'Daily transactions', zh: '每日交易数' },
  'Дневная статистика транзакций временно недоступна.': {
    en: 'Daily transaction statistics are temporarily unavailable.',
    zh: '每日交易统计暂不可用。',
  },
  'Статистика адресов временно недоступна.': {
    en: 'Address statistics are temporarily unavailable.',
    zh: '地址统计暂不可用。',
  },
  'Сетевая статистика временно недоступна. Показана выборка RPC.': {
    en: 'Network statistics are temporarily unavailable. Showing an RPC sample.',
    zh: '全网统计暂不可用，显示RPC样本。',
  },
  'Лента последних блоков временно недоступна.': {
    en: 'The recent block feed is temporarily unavailable.',
    zh: '最近区块列表暂不可用。',
  },
});
messages['Транзакции сети по дням'] = { en: 'Daily network transactions', zh: '每日全网交易数' };
messages['Активные адреса за сутки'] = { en: 'Daily active addresses', zh: '每日活跃地址数' };
// Strings moved from inline en/ru/zh helpers in components.
Object.assign(messages, {
  mainnet: {
    en: 'mainnet',
    zh: '主网',
  },
  Пример: {
    en: 'Example',
    zh: '示例',
  },
  'Только чтение, кошелёк не подключается': {
    en: 'Read-only, no wallet connection',
    zh: '只读，无需连接钱包',
  },
  'Последняя в выборке': {
    en: 'Latest in sample',
    zh: '样本中最新交易',
  },
  'Загрузка истории': {
    en: 'Loading history',
    zh: '正在加载历史记录',
  },
  'Данные неполные. Часть операций могла не загрузиться.': {
    en: 'Partial data. Some operations may be missing.',
    zh: '数据不完整，部分交易可能缺失。',
  },
  'Выборка до 100 транзакций': {
    en: 'Sample of up to 100 transactions',
    zh: '最多 100 笔交易的样本',
  },
  'Проверьте диапазон дат.': {
    en: 'Check the date range.',
    zh: '请检查日期范围。',
  },
  Приватно: {
    en: 'Private',
    zh: '隐私',
  },
  Назад: {
    en: 'Back',
    zh: '返回',
  },
  'Загружаем до 100 транзакций за выбранные даты из блокчейна…': {
    en: 'Loading up to 100 transactions for the selected dates from the blockchain…',
    zh: '正在从区块链加载所选日期最多100笔交易…',
  },
  'Архив за выбранный период · ': {
    en: 'Selected date history · ',
    zh: '所选时段历史 · ',
  },
  'Отменить загрузку': {
    en: 'Cancel loading',
    zh: '取消加载',
  },
  'Источник ограничил архивную выборку. Часть операций или деталей могла не загрузиться.': {
    en: 'The source limited this archive sample. Some operations or details may be missing.',
    zh: '已达到历史扫描限制，样本可能不完整。',
  },
  'В выбранном периоде источник не вернул операций. Измените даты или повторите запрос.': {
    en: 'No operations were returned for this period. Change the dates or retry.',
    zh: '所选时段没有返回交易，请更改日期或重试。',
  },
  'Повторить запрос': {
    en: 'Retry request',
    zh: '重试',
  },
  'Сбросить даты': {
    en: 'Reset dates',
    zh: '重置日期',
  },
  'В загруженной выборке нет операций по выбранным фильтрам. Измените или сбросьте фильтры.': {
    en: 'No loaded transactions match these filters. Change or reset the filters.',
    zh: '已加载样本中没有符合筛选条件的交易，请更改或重置筛选。',
  },
  'Сбросить фильтры': {
    en: 'Clear filters',
    zh: '清除筛选',
  },
  'Не проверено': {
    en: 'Not checked',
    zh: '未检查',
  },
  'Не удалось создать PDF. Повторите попытку.': {
    en: 'Could not create PDF. Please retry.',
    zh: '无法创建 PDF，请重试。',
  },
  Критический: {
    en: 'Critical',
    zh: '严重',
  },
  Высокий: {
    en: 'High',
    zh: '高',
  },
  Средний: {
    en: 'Medium',
    zh: '中',
  },
  Низкий: {
    en: 'Low',
    zh: '低',
  },
  'Этот адрес': {
    en: 'This address',
    zh: '此地址',
  },
  Контрагент: {
    en: 'Counterparty',
    zh: '交易对手',
  },
  'Второй шаг': {
    en: 'Second hop',
    zh: '二跳',
  },
  Экспозиция: {
    en: 'Exposure',
    zh: '敞口',
  },
  'Онлайн-сканеры · этот адрес': {
    en: 'Live scanners · this address',
    zh: '在线扫描 · 此地址',
  },
  'Проверяем…': {
    en: 'Checking…',
    zh: '检查中…',
  },
  Недоступны: {
    en: 'Unavailable',
    zh: '不可用',
  },
  'История переводов': {
    en: 'Transfer history',
    zh: '转账历史',
  },
  переводов: {
    en: 'transfers',
    zh: '笔转账',
  },
  загружается: {
    en: 'loading',
    zh: '加载中',
  },
  'Контрагенты по спискам': {
    en: 'Counterparties vs. lists',
    zh: '交易对手对照名单',
  },
  'Сканеры контрагентов': {
    en: 'Counterparty scanners',
    zh: '交易对手扫描',
  },
  'Ждём историю': {
    en: 'Waiting for history',
    zh: '等待历史',
  },
  историй: {
    en: 'histories',
    zh: '历史',
  },
  адресов: {
    en: 'addresses',
    zh: '地址',
  },
  'Списки адресов': {
    en: 'Address lists',
    zh: '地址名单',
  },
  'AML-проверка': {
    en: 'AML screening',
    zh: 'AML 筛查',
  },
  'Санкции, онлайн-сканеры, контрагенты, второй шаг и экспозиция по суммам': {
    en: 'Sanctions, live scanners, counterparties, second hop and value exposure',
    zh: '制裁、在线扫描、交易对手、二跳和价值敞口',
  },
  Перепроверить: {
    en: 'Re-run checks',
    zh: '重新检查',
  },
  'Создаём PDF…': {
    en: 'Creating PDF…',
    zh: '正在生成 PDF…',
  },
  'Отчёт PDF': {
    en: 'PDF report',
    zh: 'PDF 报告',
  },
  'идёт углублённая проверка': {
    en: 'deep check in progress',
    zh: '深度检查进行中',
  },
  'Найденные признаки': {
    en: 'Findings',
    zh: '发现',
  },
  через: {
    en: 'via',
    zh: '经由',
  },
  'Экспозиция по суммам в загруженной выборке': {
    en: 'Value exposure in the loaded sample',
    zh: '已加载样本中的价值敞口',
  },
  Актив: {
    en: 'Asset',
    zh: '资产',
  },
  Получено: {
    en: 'Received',
    zh: '收到',
  },
  'От рискованных': {
    en: 'From high-risk',
    zh: '来自高风险',
  },
  'От санкционных': {
    en: 'From sanctioned',
    zh: '来自受制裁',
  },
  Отправлено: {
    en: 'Sent',
    zh: '发送',
  },
  Рискованным: {
    en: 'To high-risk',
    zh: '发往高风险',
  },
  'Доли считаются по сумме отдельно для каждого актива, только прямые контрагенты. Разные активы не суммируются.': {
    en: 'Shares are by value per asset, direct counterparties only. Different assets are never added together.',
    zh: '按每种资产的价值计算比例，仅限直接交易对手。不同资产不会相加。',
  },
  'Покрытие проверки': {
    en: 'Coverage',
    zh: '覆盖范围',
  },
  'Ограничения этого результата': {
    en: 'Limitations of this result',
    zh: '此结果的限制',
  },
  'Не удалось загрузить результаты сканеров. Проверка неполная.': {
    en: 'Scanner results could not be loaded. This check is incomplete.',
    zh: '无法加载扫描结果。检查不完整。',
  },
  'Данные онлайн-сканеров · этот адрес': {
    en: 'Live scanner evidence · this address',
    zh: '在线扫描证据 · 此地址',
  },
  'Метка риска': {
    en: 'Risk flag',
    zh: '风险标记',
  },
  Контрагенты: {
    en: 'Counterparties',
    zh: '交易对手',
  },
  'Проверен · меток нет': {
    en: 'Scanned · no flags',
    zh: '已扫描 · 无标记',
  },
  'Методика и источники': {
    en: 'Methodology and sources',
    zh: '方法与来源',
  },
  записей: {
    en: 'records',
    zh: '条记录',
  },
  'Источник метки адреса': {
    en: 'Address attribution source',
    zh: '地址标签来源',
  },
  'ru-RU': {
    en: 'en-GB',
    zh: 'zh-CN',
  },
  'Выйти из полноэкранного режима': {
    en: 'Exit fullscreen',
    zh: '退出全屏',
  },
  'С даты': {
    en: 'From',
    zh: '开始日期',
  },
  'По дату': {
    en: 'Until',
    zh: '结束日期',
  },
  'Тип записи': {
    en: 'Record type',
    zh: '记录类型',
  },
  Никнейм: {
    en: 'Nickname',
    zh: '昵称',
  },
  'Удалить запись': {
    en: 'Delete record',
    zh: '删除记录',
  },
  'Хранилище заполнено. Экспортируйте или удалите старые проекты.': {
    en: 'Storage is full. Export or delete old projects.',
    zh: '存储已满，请导出或删除旧项目。',
  },
  'Некорректный JSON расследования (до 4 МБ).': {
    en: 'Invalid investigation JSON (maximum 4 MB).',
    zh: '调查 JSON 无效（最大 4 MB）。',
  },
  'Сохранённые расследования': {
    en: 'Saved investigations',
    zh: '已保存调查',
  },
  'Импортировать JSON расследования': {
    en: 'Import investigation JSON',
    zh: '导入调查 JSON',
  },
  'Название проекта': {
    en: 'Project name',
    zh: '项目名称',
  },
  Заметки: {
    en: 'Notes',
    zh: '笔记',
  },
  'Сохранить граф и заметки': {
    en: 'Save graph and notes',
    zh: '保存图谱及笔记',
  },
  'Сохраняется локально: позиции узлов, переводы и никнеймы. Проект открывается как сохранённый снимок.': {
    en: 'Saved locally, including node positions, transfers and nicknames. Opening a project restores its saved snapshot.',
    zh: '本地保存节点位置、转账和昵称，打开时恢复保存快照。',
  },
  Хеш: {
    en: 'Hash',
    zh: '哈希',
  },
  Направление: {
    en: 'Direction',
    zh: '方向',
  },
  Монета: {
    en: 'Asset',
    zh: '币种',
  },
  От: {
    en: 'Min.',
    zh: '最低',
  },
  Поиск: {
    en: 'Search',
    zh: '搜索',
  },
  'Статус транзакций': {
    en: 'Transaction status',
    zh: '交易状态',
  },
  Все: {
    en: 'All',
    zh: '全部',
  },
  Подтверждённые: {
    en: 'Confirmed',
    zh: '已确认',
  },
  Ожидающие: {
    en: 'Pending',
    zh: '待确认',
  },
  'Поиск в таблице': {
    en: 'Search table',
    zh: '搜索表格',
  },
  'Адрес, хеш или метка': {
    en: 'Address, hash or label',
    zh: '地址、哈希或标签',
  },
  Фильтры: {
    en: 'Filters',
    zh: '筛选',
  },
  Столбцы: {
    en: 'Columns',
    zh: '列',
  },
  Сегодня: {
    en: 'Today',
    zh: '今天',
  },
  Вчера: {
    en: 'Yesterday',
    zh: '昨天',
  },
  'Последние 7 дней': {
    en: 'Last 7 days',
    zh: '最近7天',
  },
  'Свой период': {
    en: 'Custom period',
    zh: '自定义时间',
  },
  'До 100 последних операций за выбранный период': {
    en: 'Up to 100 latest transactions for the selected period',
    zh: '所选时段最新最多100笔交易',
  },
  'Направление (кошелёк)': {
    en: 'Direction (wallet)',
    zh: '方向（钱包）',
  },
  Входящие: {
    en: 'Incoming',
    zh: '转入',
  },
  Исходящие: {
    en: 'Outgoing',
    zh: '转出',
  },
  'Минимальная сумма': {
    en: 'Minimum amount',
    zh: '最低金额',
  },
  'Подходящие операции': {
    en: 'Matching transactions',
    zh: '匹配的交易',
  },
  'Даты выборки': {
    en: 'Loaded dates',
    zh: '已加载日期',
  },
  Архив: {
    en: 'Archive',
    zh: '历史',
  },
  'Не удалось сохранить уведомления': {
    en: 'Could not save notifications',
    zh: '无法保存通知',
  },
  'Не удалось сохранить адреса': {
    en: 'Unable to save watches',
    zh: '无法保存监控地址',
  },
  'Изменились метки': {
    en: 'Attribution changed',
    zh: '标签变化',
  },
  'новых транзакций': {
    en: 'new transactions',
    zh: '笔新交易',
  },
  'Часть проверок не завершена; повторим в следующем цикле.': {
    en: 'Some checks were incomplete; retrying next cycle.',
    zh: '部分检查未完成，将在下一周期重试。',
  },
  Уведомления: {
    en: 'Notifications',
    zh: '通知',
  },
  'Центр уведомлений': {
    en: 'Notification center',
    zh: '通知中心',
  },
  'Проверяем, пока BlockRadia запущена. Первая проверка запоминает исходные операции.': {
    en: 'Checks run while BlockRadia is running. The first check establishes a baseline.',
    zh: '应用打开时检查。首次检查建立基线。',
  },

  'Не отслеживать кошелёк': {
    en: 'Stop watching this wallet',
    zh: '停止监控钱包',
  },
  'Отслеживать кошелёк': {
    en: 'Watch this wallet',
    zh: '监控钱包',
  },
  'Открой кошелёк, чтобы включить отслеживание.': {
    en: 'Open a wallet to watch it.',
    zh: '打开钱包以启用监控。',
  },
  'Отслеживаемые кошельки': {
    en: 'Watched wallets',
    zh: '监控的钱包',
  },
  'Актив (пусто = основная монета)': {
    en: 'Asset (empty = native)',
    zh: '资产（空白=原生币）',
  },
  Отключить: {
    en: 'Stop watching',
    zh: '停止监控',
  },
  'Прочитать все': {
    en: 'Mark all read',
    zh: '全部已读',
  },
  'Новых событий пока нет': {
    en: 'No new events yet',
    zh: '暂无新事件',
  },
  'Изменились метки AML': {
    en: 'AML labels changed',
    zh: 'AML 标签变化',
  },
  'Новая транзакция': {
    en: 'New transaction',
    zh: '新交易',
  },
  'Не удалось сохранить исходную проверку.': {
    en: 'Could not save the comparison baseline.',
    zh: '无法保存基线。',
  },
  'Источники проверены': {
    en: 'Sources checked',
    zh: '已检查来源',
  },
  'Обновление не удалось; проверьте даты источников в AML.': {
    en: 'Update failed; source dates remain visible in AML.',
    zh: '更新失败，请查看来源日期。',
  },
  'Хранилище недоступно': {
    en: 'Storage unavailable',
    zh: '存储不可用',
  },
  'Баланс недоступен': {
    en: 'Balance unavailable',
    zh: '余额不可用',
  },
  'Сравнение недоступно. Проверьте адрес и повторите.': {
    en: 'Comparison unavailable. Check the address and retry.',
    zh: '比较不可用，请检查地址后重试。',
  },
  'Рабочее пространство исследования': {
    en: 'Research workspace',
    zh: '研究工作区',
  },
  Покрытие: {
    en: 'Coverage',
    zh: '覆盖范围',
  },
  операций: {
    en: 'transactions',
    zh: '交易',
  },
  Неполное: {
    en: 'Partial',
    zh: '不完整',
  },
  'Загруженная выборка': {
    en: 'Loaded sample',
    zh: '已加载样本',
  },
  'Первая проверка создаёт исходный снимок.': {
    en: 'First check establishes a baseline.',
    zh: '首次检查建立基线。',
  },
  'С прошлой проверки': {
    en: 'Since previous check',
    zh: '与上次检查相比',
  },
  'новых операций': {
    en: 'new transactions',
    zh: '新交易',
  },
  'Хеши новых операций': {
    en: 'New transaction hashes',
    zh: '新交易哈希',
  },
  'Обновить AML-источники': {
    en: 'Refresh AML sources',
    zh: '更新 AML 来源',
  },
  'Сравнить кошельки': {
    en: 'Compare wallets',
    zh: '比较钱包',
  },
  'Второй адрес в этой сети': {
    en: 'Second address in this network',
    zh: '此网络中的第二个地址',
  },
  Сравнить: {
    en: 'Compare',
    zh: '比较',
  },
  'Прямые переводы': {
    en: 'Direct transfers',
    zh: '直接转账',
  },
  'Общие контрагенты': {
    en: 'Common counterparties',
    zh: '共同交易对手',
  },
  'Сравнение использует неполную историю.': {
    en: 'Comparison uses incomplete history.',
    zh: '比较基于不完整历史。',
  },
  'Портфель по сетям': {
    en: 'Multichain portfolio',
    zh: '多链投资组合',
  },
  'Добавить кошелёк': {
    en: 'Add this wallet',
    zh: '添加此钱包',
  },
  'Загрузка…': {
    en: 'Loading…',
    zh: '加载中…',
  },
  'Обновить балансы': {
    en: 'Refresh balances',
    zh: '更新余额',
  },
  'Известная сумма USD': {
    en: 'Known USD total',
    zh: '已知 USD 总值',
  },
  'Активы без оценки': {
    en: 'Unpriced assets',
    zh: '未定价资产',
  },
  'Завершить приватное расследование': {
    en: 'End private investigation',
    zh: '结束隐私调查',
  },
  'Начать приватное расследование': {
    en: 'Start private investigation',
    zh: '开始隐私调查',
  },
  'Источник не вернул транзакцию': {
    en: 'No transaction data returned',
    zh: '数据源未返回交易',
  },
  'Закрыть детали': {
    en: 'Close details',
    zh: '关闭详情',
  },
  Повторить: {
    en: 'Retry',
    zh: '重试',
  },
  'Загружаем транзакцию из сети…': {
    en: 'Loading transaction from the network…',
    zh: '正在从网络加载交易…',
  },
  'текущий курс': {
    en: 'current price',
    zh: '当前价格',
  },
  Ожидает: {
    en: 'Pending',
    zh: '待确认',
  },
  Ошибка: {
    en: 'Failed',
    zh: '失败',
  },
  Подтверждена: {
    en: 'Confirmed',
    zh: '已确认',
  },
  Подтверждения: {
    en: 'Confirmations',
    zh: '确认数',
  },
  'Источник не передал количество': {
    en: 'Count not provided by source',
    zh: '数据源未提供数量',
  },
  'Комиссия исполнения': {
    en: 'Execution fee',
    zh: '执行费用',
  },
  'Источник не передал комиссию': {
    en: 'Not provided by source',
    zh: '数据源未提供费用',
  },
  'Обновить транзакцию': {
    en: 'Refresh transaction',
    zh: '刷新交易',
  },
  Токен: {
    en: 'Token',
    zh: '代币',
  },
  'Полный адрес': {
    en: 'Full address',
    zh: '完整地址',
  },
  'Узел не найден в этом графе': {
    en: 'Node not found in this graph',
    zh: '此图谱中未找到节点',
  },
  'Найти узел графа': {
    en: 'Find graph node',
    zh: '查找图谱节点',
  },
  'Адрес или метка': {
    en: 'Find address or label',
    zh: '地址或标签',
  },
  'Найти узел': {
    en: 'Find node',
    zh: '查找节点',
  },
  'Отменить раскрытие': {
    en: 'Undo expansion',
    zh: '撤销展开',
  },
  'Открепить узел': {
    en: 'Unpin node',
    zh: '取消固定',
  },
  'Закрепить узел': {
    en: 'Pin node',
    zh: '固定节点',
  },
  'Экспорт графа PDF': {
    en: 'Export graph PDF',
    zh: '导出图谱 PDF',
  },
  'Связь и переводы': {
    en: 'Link and transfers',
    zh: '关联与转账',
  },
  'Выбранный кошелёк': {
    en: 'Selected wallet',
    zh: '已选钱包',
  },
  'Направление переводов': {
    en: 'Transfer direction',
    zh: '转账方向',
  },
  'Открытые кошельки': {
    en: 'Open wallets',
    zh: '已打开的钱包',
  },
  'Закрыть вкладку ': {
    en: 'Close tab ',
    zh: '关闭标签 ',
  },
  'Последние транзакции, блоки и цена {symbol} из публичных источников': {
    en: 'Latest transactions, blocks and {symbol} price from public sources',
    zh: '来自公开来源的最新交易、区块和 {symbol} 价格',
  },
  '{name}, основная сеть': {
    en: '{name} mainnet',
    zh: '{name} 主网',
  },
  'Актуален · {count} адресов для этой сети': {
    en: 'Fresh · {count} addresses for this network',
    zh: '最新 · 此网络 {count} 个地址',
  },
  'Списку {hours} ч — новые записи могут отсутствовать': {
    en: 'Snapshot {hours} h old — new designations may be missing',
    zh: '快照已 {hours} 小时 — 可能缺少新指定',
  },
});
// Strings added with investigation tools.
Object.assign(messages, {
  'У этого кошелька нет исходящих переводов в загруженной выборке.': {
    en: 'This wallet has no outgoing transfers in the loaded sample.',
    zh: '此钱包在已加载样本中没有转出记录。',
  },
  'Ни один исходящий перевод не подошёл под настройки трассировки.': {
    en: 'No outgoing transfers matched the trace settings.',
    zh: '没有符合追踪设置的转出记录。',
  },
  'Возможно, тот же владелец': {
    en: 'Possible same owner',
    zh: '可能为同一所有者',
  },
  Мост: {
    en: 'Bridge',
    zh: '跨链桥',
  },
  'Контракт моста': {
    en: 'Bridge contract',
    zh: '跨链桥合约',
  },
  'Средства, отправленные сюда, обычно продолжают путь в сети': {
    en: 'Funds sent here usually continue on',
    zh: '发送到此处的资金通常会在以下网络继续',
  },
  'Чтобы продолжить, найдите получателя в той сети.': {
    en: 'Search the recipient on that network to keep tracing.',
    zh: '请在该网络搜索接收方以继续追踪。',
  },
  'Тратились вместе в одной транзакции': {
    en: 'Spent together in one transaction',
    zh: '在同一交易中共同支出',
  },
  'Общий первый отправитель средств': {
    en: 'Same first funder',
    zh: '相同的首个资金来源',
  },
  'Эвристика общих входов: адреса могут принадлежать одному кошельку. CoinJoin нарушает это правило.': {
    en: 'Common-input heuristic: these addresses may belong to one wallet. CoinJoin breaks this rule.',
    zh: '共同输入启发式：这些地址可能属于同一钱包。CoinJoin 会打破此规则。',
  },
  'Проследить исходящие средства': {
    en: 'Trace outgoing funds',
    zh: '追踪转出资金',
  },
  Шагов: {
    en: 'Steps',
    zh: '步数',
  },
  'Мин. сумма': {
    en: 'Min. amount',
    zh: '最低金额',
  },
  Проследить: {
    en: 'Trace',
    zh: '追踪',
  },
  'Фильтр по времени': {
    en: 'Time filter',
    zh: '时间筛选',
  },
  'Показывать переводы с': {
    en: 'Show transfers from',
    zh: '显示起始时间',
  },
  'Показывать переводы до': {
    en: 'Show transfers until',
    zh: '显示截止时间',
  },
  'Всё время': {
    en: 'All time',
    zh: '全部时间',
  },
  'Ждём ответа сервера данных': {
    en: 'Waiting for the data server',
    zh: '正在等待数据服务器',
  },
  'Запрос продолжает выполняться. После простоя общему серверу нужно до минуты, чтобы проснуться.': {
    en: 'The request is still running. After a period of inactivity the shared server can take up to a minute to wake up.',
    zh: '请求仍在进行中。闲置后，共享服务器最多需要一分钟才能唤醒。',
  },
  'Шаг {v0}: загружаем {v1}': {
    en: 'Step {v0}: loading {v1}',
    zh: '第 {v0} 步：正在加载 {v1}',
  },
  'Трассировка остановлена после {v0} кошельков. Продолжите с более дальнего узла.': {
    en: 'Trace stopped after {v0} wallets. Continue from a later node.',
    zh: '已在 {v0} 个钱包后停止追踪。请从后续节点继续。',
  },
  'Первый загруженный входящий перевод этих кошельков пришёл от {v0}. Это подсказка, а не доказательство одного владельца.':
    {
      en: 'The first loaded incoming transfer of these wallets came from {v0}. This is a hint, not proof of one owner.',
      zh: '这些钱包首次加载的转入均来自 {v0}。这只是线索，并非同一所有者的证据。',
    },
  'На каждом шаге идёт к {v0} крупнейшим получателям. Останавливается на биржах и мостах.': {
    en: 'Follows the {v0} largest recipients per step. Stops at exchanges and bridges.',
    zh: '每一步追踪最大的 {v0} 个接收方，在交易所和跨链桥处停止。',
  },
  'Загружаем более старые операции…': {
    en: 'Loading older operations…',
    zh: '正在加载更早的操作…',
  },
  'Загрузить более старые операции': {
    en: 'Load older operations',
    zh: '加载更早的操作',
  },
  'Неверный курсор истории': {
    en: 'Invalid history cursor',
    zh: '历史游标无效',
  },
  'Курсор истории поддерживается только для адресов': {
    en: 'The history cursor is only supported for addresses',
    zh: '历史游标仅支持地址',
  },
  'Показано {shown} из {total} операций': {
    en: 'Showing {shown} of {total} operations',
    zh: '显示 {shown} / {total} 笔操作',
  },
  'Загрузить до 1000 операций и пересчитать экспозицию и контрагентов': {
    en: 'Load up to 1,000 operations and recalculate exposure and counterparties',
    zh: '加载最多 1000 笔操作并重新计算风险敞口和交易对手',
  },
  'Загружаем историю…': {
    en: 'Loading history…',
    zh: '正在加载历史…',
  },
  'Проверить по расширенной истории': {
    en: 'Check extended history',
    zh: '按扩展历史检查',
  },
  'Все сети': {
    en: 'All networks',
    zh: '所有网络',
  },
});
const messageKeys = Object.keys(messages).sort((a, b) => b.length - a.length);
export function t(value: string): string {
  if (language === 'ru' || !value) return value;
  const coverage = value.match(/^Расшифровано (\d+) из (\d+) транзакций\. Не загружено: (\d+)\. Граф неполный\.$/);
  if (coverage)
    return language === 'en'
      ? 'Decoded ' +
          coverage[1] +
          ' of ' +
          coverage[2] +
          ' transactions. Not loaded: ' +
          coverage[3] +
          '. The graph is incomplete.'
      : '已解析 ' + coverage[2] + ' 笔交易中的 ' + coverage[1] + ' 笔，未加载 ' + coverage[3] + ' 笔。关系图不完整。';
  const clean = value.trim(),
    entry = messages[clean];
  if (entry) return value.replace(clean, entry[language]);
  let result = value;
  for (const key of messageKeys) {
    if (key.length > 8 && result.includes(key)) result = result.split(key).join(messages[key][language]);
  }
  return result;
}
/** Translates a dictionary key and fills `{name}` placeholders. */
export function tf(key: string, values: Record<string, string | number>): string {
  return t(key).replace(/\{(\w+)\}/g, (match, name) => (name in values ? String(values[name]) : match));
}
/** Every dictionary entry, keyed by the Russian source string. */
export function dictionary(): Readonly<Record<string, { en: string; zh: string }>> {
  return messages;
}
export function useI18n() {
  const current = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => language,
    () => 'en' as Language,
  );
  return { language: current, setLanguage, t, locale: getLocale() };
}
