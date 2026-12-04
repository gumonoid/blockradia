import { readBoundedJSON, sharedResponseLimit } from './bounded-json.ts';
export function serviceURL(value: string) {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/')
    throw Error('Invalid BlockRadia service URL');
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  )
    throw Error('BlockRadia service requires HTTPS');
  return url.origin;
}
export async function remoteExplorer(request: Request, origin: string) {
  const url = new URL('/api/explorer', serviceURL(origin));
  url.search = new URL(request.url).search;
  const controller = new AbortController(),
    cancel = () => controller.abort(),
    timer = setTimeout(cancel, 67000);
  request.signal.addEventListener('abort', cancel, { once: true });
  if (request.signal.aborted) cancel();
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          redirect: 'error',
          headers: { accept: 'application/json' },
        });
        if (attempt === 0 && [502, 503, 504].includes(response.status)) {
          await response.body?.cancel();
          continue;
        }
        const data = await readBoundedJSON(response, sharedResponseLimit(url.searchParams.get('action')));
        return Response.json(data, {
          status: response.status,
          headers: {
            'Cache-Control': 'no-store',
            ...(response.headers.has('retry-after') ? { 'Retry-After': response.headers.get('retry-after')! } : {}),
          },
        });
      } catch (error) {
        if (controller.signal.aborted || attempt === 1) throw error;
      }
    }
    throw Error('Service unavailable');
  } catch {
    return Response.json({ error: 'Общий сервер BlockRadia недоступен. Повторите запрос позже.' }, { status: 503 });
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener('abort', cancel);
  }
}
