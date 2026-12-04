// A wall-clock deadline covers fetch AND body decoding, even if a transport ignores AbortSignal.
export class ExplorerTimeoutError extends Error {
  constructor() {
    super('Источник не ответил вовремя. Попробуйте повторить загрузку.');
    this.name = 'ExplorerTimeoutError';
  }
}
export async function fetchExplorer(
  url: string,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<any> {
  const controller = new AbortController();
  let rejectAbort: (error: Error) => void = () => {};
  const stopped = new Promise<never>((_, reject) => {
    rejectAbort = reject;
  });
  const cancel = () => {
    const error =
      options.signal?.reason instanceof Error
        ? options.signal.reason
        : new DOMException('Загрузка отменена', 'AbortError');
    controller.abort(error);
    rejectAbort(error);
  };
  options.signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => {
    const error = new ExplorerTimeoutError();
    controller.abort(error);
    rejectAbort(error);
  }, options.timeoutMs ?? 25000);
  if (options.signal?.aborted) cancel();
  try {
    return await Promise.race([
      stopped,
      (async () => {
        if (controller.signal.aborted) throw controller.signal.reason;
        const r = await fetch(url, {
            signal: controller.signal,
            cache: 'no-store',
            headers: { 'X-Blockradia-Client': '1' },
          }),
          data: any = await r.json();
        if (!r.ok) throw Error(data.error || `Ошибка источника: HTTP ${r.status}`);
        return data;
      })(),
    ]);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
}
