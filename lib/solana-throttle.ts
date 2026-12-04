export function createSolanaThrottle(intervalMs = 2600, cooldownMs = 12000) {
  let next = 0,
    blockedUntil = 0;
  function sleep(ms: number, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      const cancel = () => {
          clearTimeout(timer);
          signal.removeEventListener('abort', cancel);
          reject(signal.reason);
        },
        timer = setTimeout(() => {
          signal.removeEventListener('abort', cancel);
          resolve();
        }, ms);
      signal.addEventListener('abort', cancel, { once: true });
    });
  }
  return {
    async wait(signal: AbortSignal) {
      for (;;) {
        if (signal.aborted) throw signal.reason;
        const now = Date.now(),
          ready = Math.max(next, blockedUntil);
        if (ready <= now) {
          next = now + intervalMs;
          return;
        }
        await sleep(ready - now, signal);
      }
    },
    backoff(retryAfterMs = 0) {
      blockedUntil = Math.max(
        blockedUntil,
        Date.now() + Math.max(cooldownMs, Number.isFinite(retryAfterMs) ? retryAfterMs : 0),
      );
    },
    remaining() {
      return Math.max(0, blockedUntil - Date.now());
    },
  };
}
