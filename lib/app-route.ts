// The app's location in the URL, so Back, reload, bookmarks and shared links work in the browser.
export type AppRoute = { network: string; q?: string; kind?: 'address' | 'transaction'; view?: string };

/** URL slugs for the sidebar views; the keys are the views' internal (Russian) ids. */
export const viewSlugs: Record<string, string> = {
  Обзор: 'overview',
  Транзакции: 'transactions',
  Блоки: 'blocks',
  Избранное: 'bookmarks',
  История: 'history',
};

/** Reads a route from a query string. Unknown networks, kinds and views are ignored rather than trusted. */
export function parseRoute(search: string, networks: string[], fallback: string): AppRoute {
  const params = new URLSearchParams(search);
  const network = networks.includes(params.get('network') || '') ? params.get('network')! : fallback;
  const q = (params.get('q') || '').trim().slice(0, 200);
  const kind = params.get('kind') === 'transaction' ? 'transaction' : 'address';
  if (q) return { network, q, kind };
  const slug = params.get('view') || '';
  const view = Object.keys(viewSlugs).find((key) => viewSlugs[key] === slug);
  return view && view !== 'Обзор' ? { network, view } : { network };
}

/** Builds the query string for a route; the overview of a network is just `?network=…`. */
export function routeSearch(route: AppRoute): string {
  const params = new URLSearchParams({ network: route.network });
  if (route.q) {
    params.set('kind', route.kind || 'address');
    params.set('q', route.q);
  } else if (route.view && route.view !== 'Обзор' && viewSlugs[route.view]) params.set('view', viewSlugs[route.view]);
  return '?' + params.toString();
}
