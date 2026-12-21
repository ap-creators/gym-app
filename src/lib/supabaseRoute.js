// Some Russian mobile operators do not let *.supabase.co through while the rest of
// the internet works (issue #67): GitHub Pages opens, every API call fails. A gateway
// in Yandex Cloud forwards the same API from an address those networks let through.
//
// The route follows the place the phone reaches the internet from (issue #182):
// from Russia requests go through the gateway, from anywhere else, including a VPN
// with a foreign exit, they go to the project directly. A gateway kept after the VPN
// was turned on only added a detour through Russia and made loading worse.

export const SUPABASE_ROUTE_STORAGE_KEY = 'gym-app.supabase-route';
// The memory is only a head start: every page load looks at the network again.
const PROXY_MEMORY_MS = 7 * 24 * 60 * 60 * 1000;
// The first request waits for this check, so a blocked host costs seconds, not the
// full request timeout of every call on the screen.
const STARTUP_PROBE_TIMEOUT_MS = 4_000;
const RETRY_PROBE_TIMEOUT_MS = 8_000;
// A phone that used the gateway last time waits this long for the check, enough for
// a VPN to answer, and then starts through the gateway while the check goes on.
const REMEMBERED_HEAD_START_MS = 1_000;
const RECHECK_GAP_MS = 10_000;
// Cloudflare answers on every host it serves, the project's included, with the
// country of the address the request came from.
const COUNTRY_PATH = '/cdn-cgi/trace';
const PROXY_COUNTRIES = ['RU'];
// The gateway takes 2.5 MB at most; the margin covers the multipart wrapping.
const PROXY_BODY_LIMIT_BYTES = 2 * 1024 * 1024;

const trimSlash = (url) => String(url || '').replace(/\/+$/, '');
const urlOf = (input) => String(input?.url ?? input);

export function countryOfTrace(text) {
  return String(text ?? '').match(/^loc=([A-Z0-9]{2})\s*$/m)?.[1] ?? '';
}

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
  // Resolves to a country code, or to nothing when the country could not be read.
  locate = null,
  storage,
  now = () => Date.now(),
  wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  proxyCountries = PROXY_COUNTRIES,
  proxyMemoryMs = PROXY_MEMORY_MS,
  startupProbeTimeoutMs = STARTUP_PROBE_TIMEOUT_MS,
  retryProbeTimeoutMs = RETRY_PROBE_TIMEOUT_MS,
  rememberedHeadStartMs = REMEMBERED_HEAD_START_MS,
  recheckGapMs = RECHECK_GAP_MS,
  proxyBodyLimitBytes = PROXY_BODY_LIMIT_BYTES,
}) {
  const origins = { direct: trimSlash(directUrl), proxy: trimSlash(proxyUrl) };
  const enabled = Boolean(origins.direct && origins.proxy && origins.direct !== origins.proxy);
  const memory = routeMemory(storage);
  let current = 'direct';
  let decision = null;
  let checking = null;
  let lastCheckAt = -Infinity;
  // Whether the project itself answered from this network the last time it was asked.
  let directAnswers = false;

  function switchTo(route) {
    current = route;
    memory.write(route === 'proxy' ? { route, until: now() + proxyMemoryMs } : null);
  }

  function rememberedProxy() {
    const saved = memory.read();
    return saved?.route === 'proxy' && Number(saved.until) > now();
  }

  const healthUrl = (route) => `${origins[route]}/auth/v1/health`;
  const quiet = (work) => Promise.resolve(work).catch(() => null);

  // Both questions go to the project at once. A country decides on its own. Without
  // one (a content blocker can stop that request) the project is used whenever it
  // answers, as it was before the route followed the country.
  async function look(timeoutMs) {
    lastCheckAt = now();
    const healthy = quiet(probe(healthUrl('direct'), timeoutMs));
    const country = enabled && locate ? await quiet(locate(origins.direct + COUNTRY_PATH, timeoutMs)) : null;
    if (country) return { answered: true, route: proxyCountries.includes(country) ? 'proxy' : 'direct' };
    return await healthy ? { answered: true, route: 'direct' } : { answered: false, route: 'proxy' };
  }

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
        const verdict = look(startupProbeTimeoutMs).then((seen) => {
          directAnswers = seen.answered;
          switchTo(seen.route);
        });
        if (rememberedProxy()) {
          current = 'proxy';
          await Promise.race([verdict, wait(rememberedHeadStartMs)]);
        } else {
          await verdict;
        }
        return current;
      })();
      return decision;
    },

    // A VPN is turned on and off outside the app, so the page looks again when it
    // comes back to the screen. Silence changes nothing here: it may be a network
    // that is still waking up, and a real block shows itself on the next request.
    recheck() {
      if (!enabled || !decision) return Promise.resolve(current);
      if (checking) return checking;
      if (now() - lastCheckAt < recheckGapMs) return Promise.resolve(current);
      checking = look(startupProbeTimeoutMs).then((seen) => {
        if (seen.answered) {
          directAnswers = true;
          if (seen.route !== current) switchTo(seen.route);
        }
        return current;
      }).finally(() => { checking = null; });
      return checking;
    },

    // A file too big for the gateway goes straight to the project when it answers
    // from this network (Wi-Fi in Russia): through the gateway it would only fail.
    routeFor(bodyBytes = 0) {
      return current === 'proxy' && directAnswers && bodyBytes > proxyBodyLimitBytes ? 'direct' : current;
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
      if (!enabled) return;
      if (route === 'direct') directAnswers = false;
      if (route !== current) return;
      switchTo(route === 'proxy' ? 'direct' : 'proxy');
    },

    // For the retry button: any route that answers is good enough.
    async reachable() {
      const seen = await look(retryProbeTimeoutMs);
      if (seen.answered) {
        directAnswers = true;
        if (enabled) switchTo(seen.route);
        return true;
      }
      if (enabled && await probe(healthUrl('proxy'), retryProbeTimeoutMs)) {
        switchTo('proxy');
        return true;
      }
      return false;
    },
  };
}
