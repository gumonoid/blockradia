import { Check, X } from 'lucide-react';
import { privateInvestigation } from '../../lib/investigation-storage';
import { t as translate, useI18n } from '../../lib/i18n';
import { DEFAULT_HEX_COLOR, normalizeHex, themes, type useTheme } from './useTheme';
export default function SettingsModal({
  onClose,
  auto,
  setAuto,
  themeState,
}: {
  onClose: () => void;
  auto: boolean;
  setAuto: (value: boolean) => void;
  themeState: ReturnType<typeof useTheme>;
}) {
  const { language, setLanguage } = useI18n();
  const { theme, hexColor, hexInput, setHexInput, hexError, setHexError, chooseTheme, applyHexTheme } = themeState;
  return (
    <div className="modal-backdrop" onClick={() => onClose()}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={translate('Настройки и источники')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="section-heading">
          <h2>{translate('Настройки и источники')}</h2>
          <button className="icon-button" aria-label={translate('Закрыть')} onClick={() => onClose()}>
            <X size={20} />
          </button>
        </div>
        <p>{translate('BlockRadia читает публичные сети. Подпись и подключение кошелька не требуются.')}</p>
        <a className="setting-row" href={privateInvestigation ? './' : './?private=1'}>
          {privateInvestigation
            ? language === 'ru'
              ? 'Завершить приватное расследование'
              : language === 'zh'
                ? '结束隐私调查'
                : 'End private investigation'
            : language === 'ru'
              ? 'Начать приватное расследование'
              : language === 'zh'
                ? '开始隐私调查'
                : 'Start private investigation'}
        </a>
        <label className="setting-row language-setting">
          <strong>{translate('Язык интерфейса')}</strong>
          <select
            aria-label={translate('Язык интерфейса')}
            value={language}
            onChange={(e) => setLanguage(e.target.value as 'ru' | 'en' | 'zh')}
          >
            <option value="ru">Русский</option>
            <option value="en">English</option>
            <option value="zh">简体中文</option>
          </select>
        </label>
        <fieldset className="theme-picker">
          <legend>{translate('Тема оформления')}</legend>
          <div>
            {themes.map(([id, label]) => (
              <button type="button" key={id} aria-pressed={theme === id} onClick={() => chooseTheme(id)}>
                <span className={`theme-swatch swatch-${id}`} />
                {translate(label)}
                {theme === id && <Check size={14} />}
              </button>
            ))}
          </div>
        </fieldset>
        <form
          className="hex-theme"
          onSubmit={(event) => {
            event.preventDefault();
            applyHexTheme();
          }}
        >
          <fieldset>
            <legend>{translate('Оформление по HEX')}</legend>
            <p>{translate('Цвет задаёт оттенок фона, панелей и акцентов.')}</p>
            <label htmlFor="theme-hex">{translate('Цвет HEX')}</label>
            <div className="hex-theme-controls">
              <input
                id="theme-hex"
                value={hexInput}
                placeholder={DEFAULT_HEX_COLOR}
                spellCheck={false}
                aria-invalid={hexError}
                aria-describedby={hexError ? 'theme-hex-error' : undefined}
                onChange={(event) => {
                  setHexInput(event.target.value);
                  setHexError(false);
                }}
              />
              <input
                type="color"
                aria-label={translate('Выбрать цвет')}
                value={normalizeHex(hexInput) ?? hexColor}
                onChange={(event) => {
                  setHexInput(event.target.value);
                  setHexError(false);
                }}
              />
              <button type="submit" className="primary-button">
                {translate('Применить HEX')}
                {theme === 'hex' && normalizeHex(hexInput) === hexColor && <Check size={14} aria-hidden="true" />}
              </button>
            </div>
            {hexError && (
              <p id="theme-hex-error" role="alert">
                {translate('Введите HEX из 3 или 6 символов, например #8159cc.')}
              </p>
            )}
          </fieldset>
        </form>
        <label className="setting-row">
          <div>
            <strong>{translate('Автообновление')}</strong>
            <small>{translate('Раз в 60 секунд, пока страница открыта')}</small>
          </div>
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
        </label>
        <div className="source-info">
          <h3>{translate('Интернет-источники')}</h3>
          <p>
            {translate(
              'Цены и история цены — Kraken / DefiLlama. EVM — Blockscout / Alchemy / публичные RPC; TRON — TronGrid; Solana — Mainnet RPC; GRAM(TON) — TON Center.',
            )}
          </p>
          <p>
            {translate(
              'История и граф используют реальные переводы, возвращённые источниками. Объём выборки указан под графом. Никнеймы — ваши локальные подписи, а не установленные владельцы. Граф не доказывает связь между владельцами кошельков.',
            )}
          </p>
          <p>
            {translate(
              'При сбое одного источника другие данные продолжают загружаться. Демонстрационные данные отключены. Публичные API могут ограничивать частоту запросов.',
            )}
          </p>
        </div>
        <button className="primary-button" onClick={() => onClose()}>
          {translate('Готово')}
          <Check size={16} />
        </button>
      </section>
    </div>
  );
}
