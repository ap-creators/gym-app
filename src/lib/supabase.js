import { createClient } from '@supabase/supabase-js';
import { createResilientFetch, isReachable } from './requestResilience.js';
import { createSupabaseRouter } from './supabaseRoute.js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
// A gateway that forwards the same API from a host mobile operators let through.
// Without it every request goes to the project directly, as before.
const supabaseProxyUrl = import.meta.env.VITE_SUPABASE_PROXY_URL;

function browserStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

const supabaseRouter = createSupabaseRouter({
  directUrl: supabaseUrl,
  proxyUrl: supabaseProxyUrl,
  storage: browserStorage(),
  probe: (url, timeoutMs) => isReachable(url, undefined, timeoutMs),
});

const resilientFetch = createResilientFetch((...args) => fetch(...args), { router: supabaseRouter });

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
        fetch: resilientFetch,
      },
    }))
  : null;

export const isSupabaseReachable = () => supabaseRouter.reachable();
