import { useEffect, useState } from 'react';
import { Minimize, Maximize } from 'lucide-react';
import { useI18n, t as translate } from '../../lib/i18n';
type WindowControls = {
  toggleFullscreen: () => void;
  exitFullscreen: () => void;
  watchFullscreen: (callback: (active: boolean) => void) => () => void;
};
export default function FullscreenExit() {
  const [active, setActive] = useState(false);
  const [available, setAvailable] = useState(false);
  useI18n();
  const controls = () => (window as Window & { blockradiaWindow?: WindowControls }).blockradiaWindow;
  useEffect(() => {
    setAvailable(!!controls());
    return controls()?.watchFullscreen(setActive);
  }, []);
  useEffect(() => {
    if (!active) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      controls()?.exitFullscreen();
    };
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, [active]);
  const label = active ? translate('Выйти из полноэкранного режима') : translate('Полный экран');
  const Icon = active ? Minimize : Maximize;
  return available ? (
    <button
      className="export-button"
      title={label + ' (F11)'}
      aria-label={label}
      aria-pressed={active}
      onClick={() => controls()?.toggleFullscreen()}
    >
      <Icon size={16} />
      {label}
    </button>
  ) : null;
}
