import { createClient } from '@supabase/supabase-js';
import { createResilientFetch, isReachable, readExitCountry } from './requestResilience.js';
import { createSupabaseRouter } from './supabaseRoute.js';
import { reportFailedRequest } from './errorReports.js';
import { connection } from './connection.js';
import { createBrowserReadStore, createOfflineReadFetch } from './offlineReads.js';
import { answerSessionWithoutWaiting, readStoredSessionFrom } from './offlineSession.js';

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

// Issue #207: what the server answered is kept on the phone and stands in for it while there is no
// connection. `offlinePerson` is the person the app was opened for from the stored session.
const keptReads = createBrowserReadStore();
let offlinePerson = null;
const offlineReadFetch = createOfflineReadFetch(reportingFetch, { store: keptReads, connection, knownPerson: () => offlinePerson });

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
  ? answerSessionWithoutWaiting(routeSignedLinks(createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      global: {
        fetch: offlineReadFetch,
      },
    })), { connection, storage: browserStorage() })
  : null;

export const isSupabaseReachable = () => supabaseRouter.reachable();
connection.setProbe(isSupabaseReachable);

// The session the phone holds, whether or not its token can be renewed right now. Without a
// connection the app opens for this person and shows the answers kept for them (#207).
export const readStoredSession = () => (supabase ? readStoredSessionFrom(browserStorage(), supabase.auth.storageKey) : null);
// `userId` while the app is open on the stored session, null once the server confirmed it.
export function setOfflinePerson(userId) { offlinePerson = userId ?? null; }
// Signing out leaves nothing of the person on the phone.
export const forgetKeptReads = () => keptReads.clear();
