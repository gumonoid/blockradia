import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { t as translate, useI18n } from '../../lib/i18n';
import { chains } from './chains';
export default function NetworkSwitcher({
  network,
  setNetwork,
}: {
  network: string;
  setNetwork: (id: string) => void;
}) {
  const { language } = useI18n();
  const words = (en: string, ru: string, zh: string) => (language === 'ru' ? ru : language === 'zh' ? zh : en);
  const chain = chains.find((c) => c.id === network)!;
  const [networkOpen, setNetworkOpen] = useState(false);
  const networkMenu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!networkOpen) return;
    const outside = (e: PointerEvent) => {
        if (!networkMenu.current?.contains(e.target as Node)) setNetworkOpen(false);
      },
      key = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          setNetworkOpen(false);
        }
      };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key, true);
    };
  }, [networkOpen]);
  return (
    <div className="network-switcher" ref={networkMenu}>
      <button
        type="button"
        className="network-trigger"
        aria-haspopup="listbox"
        aria-expanded={networkOpen}
        aria-label={translate('Сеть поиска') + ': ' + chain.name}
        onClick={() => setNetworkOpen((v) => !v)}
      >
        <span className="coin" style={{ color: chain.color, background: chain.color + '1c' }}>
          {chain.icon}
        </span>
        <span className="network-trigger-text">
          <small>{words('Network', 'Сеть', '网络')}</small>
          <b>{chain.name}</b>
        </span>
        <ChevronDown size={15} />
      </button>
      {networkOpen && (
        <div className="network-menu" role="listbox" aria-label={translate('Сеть поиска')}>
          {chains.map((c) => (
            <button
              key={c.id}
              role="option"
              aria-selected={network === c.id}
              className={network === c.id ? 'side-chain selected' : 'side-chain'}
              onClick={() => {
                setNetwork(c.id);
                setNetworkOpen(false);
              }}
            >
              <span className="coin tiny" style={{ color: c.color, background: c.color + '1c' }}>
                {c.icon}
              </span>
              <span className="side-chain-name">
                {c.name}
                <small>{c.symbol}</small>
              </span>
              {network === c.id && <Check size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
