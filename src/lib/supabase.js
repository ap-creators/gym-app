import { createClient } from '@supabase/supabase-js';
import { createResilientFetch, isReachable, readExitCountry } from './requestResilience.js';
import { createSupabaseRouter } from './supabaseRoute.js';
import { reportFailedRequest } from './errorReports.js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
// A gateway in Yandex Cloud that forwards the same API. Requests take it from Russia,
// where mobile operators block the project, and go to the project directly from
// anywhere else. Without it every request goes to the project directly.
const supabaseProxyUrl = import.meta.env.VITE_SUPABASE_PROXY_URL;

function browserStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

const supabaseRouter = createSupabaseRouter({
  directUrl: supabaseUrl,
  proxyUrl: supabaseProxyUrl,
  storage: browserStorage(),
  probe: (url, timeoutMs) => isReachable(url, undefined, timeoutMs),
  locate: (url, timeoutMs) => readExitCountry(url, timeoutMs),
});

// A VPN is turned on or off in another app, and the phone changes networks on the way
// to the gym: the route is looked at again when the page is back on the screen.
if (supabaseRouter.enabled && typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') supabaseRouter.recheck();
  });
  window.addEventListener('online', () => supabaseRouter.recheck());
}

const resilientFetch = createResilientFetch((...args) => fetch(...args), { router: supabaseRouter });
// A request the server refused is reported to the developer (#213): «Не удалось сохранить» on
// a phone no longer needs a screenshot. The answer goes on to the app as it came.
const reportingFetch = async (input, init) => {
  const response = await resilientFetch(input, init);
  if (!response.ok) reportFailedRequest(input, init, response);
  return response;
};

export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabasePublishableKey,
);

// storage-js builds signed links from the project address, and <img> or <video>
// opens them without fetch, so they follow the chosen route here.
function routeSignedLinks(client) {
  const from = client.storage.from.bind(client.storage);
  client.storage.from = (bucket) => {
    const files = from(bucket);
    const createSignedUrl = files.createSignedUrl.bind(files);
    files.createSignedUrl = async (...args) => {
      const result = await createSignedUrl(...args);
      if (result?.data?.signedUrl) result.data.signedUrl = supabaseRouter.rewrite(result.data.signedUrl);
      return result;
    };
    return files;
  };
  return client;
}

export const supabase = isSupabaseConfigured
  ? routeSignedLinks(createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      global: {
        fetch: reportingFetch,
      },
    }))
  : null;

export const isSupabaseReachable = () => supabaseRouter.reachable();
