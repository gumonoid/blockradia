'use client';
import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { SLOW_EVENT } from '../../lib/explorer-client';
import { useWords } from './ResearchTools';

// Explains long waits: the free shared server sleeps when idle and needs up to a minute to wake.
export default function ServerWakeNotice() {
  const w = useWords();
  const [slow, setSlow] = useState(0);
  useEffect(() => {
    const update = (event: Event) => setSlow((event as CustomEvent<number>).detail || 0);
    window.addEventListener(SLOW_EVENT, update);
    return () => window.removeEventListener(SLOW_EVENT, update);
  }, []);
  if (!slow) return null;
  return (
    <div className="server-wake" role="status" aria-live="polite">
      <LoaderCircle size={15} className="spin" />
      <span>
        <b>{w('Ждём ответа сервера данных')}</b>{' '}
        {w('Запрос продолжает выполняться. После простоя общему серверу нужно до минуты, чтобы проснуться.')}
      </span>
    </div>
  );
}
