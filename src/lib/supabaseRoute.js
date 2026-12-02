// Some Russian mobile operators do not let *.supabase.co through while the rest of
// the internet works (issue #67): GitHub Pages opens, every API call fails. A gateway
// on a reachable host forwards the same API from another address. Requests use the
// project directly and move to the gateway when the network fails, and a phone that
// needed the gateway keeps using it for a while instead of waiting on the block again.

export const SUPABASE_ROUTE_STORAGE_KEY = 'gym-app.supabase-route';
const PROXY_MEMORY_MS = 6 * 60 * 60 * 1000;
// The first request waits for this check, so a blocked host costs seconds, not the
// full request timeout of every call on the screen.
const STARTUP_PROBE_TIMEOUT_MS = 4_000;
const RETRY_PROBE_TIMEOUT_MS = 8_000;

const trimSlash = (url) => String(url || '').replace(/\/+$/, '');
const urlOf = (input) => String(input?.url ?? input);

function routeMemory(storage) {
  return {
    read() {
      try { return JSON.parse(storage?.getItem(SUPABASE_ROUTE_STORAGE_KEY) || 'null'); } catch { return null; }
    },
    write(value) {
      try {
        if (value) storage?.setItem(SUPABASE_ROUTE_STORAGE_KEY, JSON.stringify(value));
        else storage?.removeItem(SUPABASE_ROUTE_STORAGE_KEY);
      } catch { /* Private mode: the route is still kept for this page. */ }
    },
  };
}

export function createSupabaseRouter({
  directUrl,
  proxyUrl,
  probe,
  storage,
  now = () => Date.now(),
  proxyMemoryMs = PROXY_MEMORY_MS,
  startupProbeTimeoutMs = STARTUP_PROBE_TIMEOUT_MS,
  retryProbeTimeoutMs = RETRY_PROBE_TIMEOUT_MS,
}) {
  const origins = { direct: trimSlash(directUrl), proxy: trimSlash(proxyUrl) };
  const enabled = Boolean(origins.direct && origins.proxy && origins.direct !== origins.proxy);
  const memory = routeMemory(storage);
  let current = 'direct';
  let decision = null;

  function use(route) {
    current = route;
    memory.write(route === 'proxy' ? { route, until: now() + proxyMemoryMs } : null);
  }

  function rememberedProxy() {
    const saved = memory.read();
    return saved?.route === 'proxy' && Number(saved.until) > now();
  }

  const healthUrl = (route) => `${origins[route]}/auth/v1/health`;

  return {
    enabled,
    get route() { return current; },

    owns(input) {
      return enabled && urlOf(input).startsWith(`${origins.direct}/`);
    },

    // Decided once per page load, before the first request goes out.
    ready() {
      if (!enabled) return Promise.resolve(current);
      decision ??= (async () => {
        if (rememberedProxy()) current = 'proxy';
        else use(await probe(healthUrl('direct'), startupProbeTimeoutMs) ? 'direct' : 'proxy');
        return current;
      })();
      return decision;
    },

    // supabase-js always builds addresses from the project URL.
    target(input, route = current) {
      const url = urlOf(input);
      if (!enabled || route !== 'proxy' || !url.startsWith(`${origins.direct}/`)) return input;
      const next = origins.proxy + url.slice(origins.direct.length);
      return typeof input === 'string' || input instanceof URL ? next : new Request(next, input);
    },

    // Links to photos and videos are opened by <img> and <video>, not by fetch.
    rewrite(url) {
      return url ? this.target(String(url)) : url;
    },

    // Several requests can fail on the same route at once: only the first one switches.
    failed(route) {
      if (!enabled || route !== current) return;
      use(route === 'proxy' ? 'direct' : 'proxy');
    },

    // For the retry button: any route that answers is good enough.
    async reachable() {
      if (await probe(healthUrl('direct'), retryProbeTimeoutMs)) {
        if (enabled) use('direct');
        return true;
      }
      if (enabled && await probe(healthUrl('proxy'), retryProbeTimeoutMs)) {
        use('proxy');
        return true;
      }
      return false;
    },
  };
}
