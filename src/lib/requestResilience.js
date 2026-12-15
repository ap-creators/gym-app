import { countryOfTrace } from './supabaseRoute.js';

// Browsers give fetch no deadline of its own, so on a weak mobile connection a
// request can stay pending indefinitely and leave a spinner or a disabled button
// on screen. Everything the workout flow waits for has to end, one way or another.

const READ_REQUEST_TIMEOUT_MS = 12_000;
const READ_REQUEST_ATTEMPTS = 2;
const WRITE_REQUEST_TIMEOUT_MS = 15_000;

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function shouldRetryResponse(response) {
  return response.status === 408 || response.status === 429 || response.status >= 500;
}

// Uploads and edge functions can legitimately take longer than an API call.
function hasWriteDeadline(input) {
  return /\/(rest|auth)\/v1\//.test(String(input?.url ?? input));
}

// Writes that are safe to send twice: a token request and a signed link only issue
// something new. Anything else may have been applied before its answer was lost.
function isReplayableWrite(input) {
  return /\/auth\/v1\/token\b|\/storage\/v1\/object\/sign\//.test(String(input?.url ?? input));
}

// The size a request body takes, as far as it can be told without reading it.
function bodyBytes(body) {
  if (!body) return 0;
  if (typeof body === 'string') return body.length;
  if (typeof body.size === 'number') return body.size;
  if (typeof body.byteLength === 'number') return body.byteLength;
  if (typeof body.entries !== 'function') return 0;
  let total = 0;
  for (const [, part] of body.entries()) total += bodyBytes(part);
  return total;
}

export function createResilientFetch(baseFetch, {
  readTimeoutMs = READ_REQUEST_TIMEOUT_MS,
  readAttempts = READ_REQUEST_ATTEMPTS,
  writeTimeoutMs = WRITE_REQUEST_TIMEOUT_MS,
  retryDelayMs = 500,
  router = null,
} = {}) {
  async function fetchWithTimeout(input, init, timeoutMs) {
    const controller = new AbortController();
    const sourceSignal = init.signal || input?.signal;
    const forwardAbort = () => controller.abort(sourceSignal?.reason);
    if (sourceSignal?.aborted) forwardAbort();
    else sourceSignal?.addEventListener?.('abort', forwardAbort, { once: true });

    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await baseFetch(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
      sourceSignal?.removeEventListener?.('abort', forwardAbort);
    }
  }

  return async function resilientFetch(input, init = {}) {
    const method = (init.method || input?.method || 'GET').toUpperCase();
    const sourceSignal = init.signal || input?.signal;
    // A router sends Supabase requests through a gateway when the project host is blocked.
    const routed = Boolean(router?.owns(input));
    if (routed) await router.ready();
    const send = (route, timeoutMs) => {
      const target = routed ? router.target(input, route) : input;
      return timeoutMs ? fetchWithTimeout(target, init, timeoutMs) : baseFetch(target, init);
    };

    if (!['GET', 'HEAD'].includes(method)) {
      const timeoutMs = hasWriteDeadline(input) ? writeTimeoutMs : 0;
      if (!routed) return send(null, timeoutMs);
      const route = router.routeFor(bodyBytes(init.body));
      try {
        return await send(route, timeoutMs);
      } catch (error) {
        if (sourceSignal?.aborted || !isNetworkError(error)) throw error;
        router.failed(route);
        // Other writes are never retried here: the server may have applied a write
        // whose response was lost. The next one goes out on the other route.
        if (!isReplayableWrite(input)) throw error;
        return send(router.route, timeoutMs);
      }
    }

    let lastError;
    for (let attempt = 0; attempt < readAttempts; attempt += 1) {
      const route = routed ? router.route : null;
      try {
        const response = await send(route, readTimeoutMs);
        if (!shouldRetryResponse(response) || attempt === readAttempts - 1) return response;
        lastError = new Error(`Supabase temporarily returned ${response.status}`);
      } catch (error) {
        if (sourceSignal?.aborted) throw error;
        // The next attempt goes out on the other route.
        if (routed) router.failed(route);
        lastError = error;
        if (attempt === readAttempts - 1) throw error;
      }
      await wait(retryDelayMs * (attempt + 1));
    }
    throw lastError;
  };
}

export const NETWORK_FAILURE_HINT = 'Нет связи с сервером. Проверьте интернет и повторите.';

// Covers work that never reaches fetch, such as waiting on the auth token lock.
export function withDeadline(work, milliseconds, message = NETWORK_FAILURE_HINT) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(message);
      error.name = 'RequestDeadlineError';
      reject(error);
    }, milliseconds);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

export function isNetworkError(error) {
  if (!error) return false;
  return /abort|deadline|failed to fetch|load failed|networkerror|network request failed|retryablefetch|timed? ?out/i
    .test(`${error.name ?? ''} ${error.message ?? ''}`);
}

export function describeRequestError(error, fallback) {
  console.error(fallback, error);
  return isNetworkError(error) ? `${fallback} ${NETWORK_FAILURE_HINT}` : fallback;
}

// auth-js keeps retrying a token refresh for 30 seconds before it gives up.
const SESSION_RESTORE_DEADLINE_MS = 20_000;
const REACHABILITY_TIMEOUT_MS = 8_000;

// When a token refresh fails on the network, auth-js answers "no session" but keeps
// the session stored. That answer must not reach the login screen as a sign-out.
export async function restoreSession(request, milliseconds = SESSION_RESTORE_DEADLINE_MS) {
  try {
    const { data, error } = await withDeadline(request, milliseconds);
    if (error && isNetworkError(error)) {
      console.warn('Session could not be restored without a connection:', error);
      return { session: null, unreachable: true };
    }
    if (error) console.error('Unable to restore Supabase session:', error);
    return { session: data?.session ?? null, unreachable: false };
  } catch (error) {
    console.warn('Session could not be restored:', error);
    return { session: null, unreachable: true };
  }
}

// Any answer counts, so the opaque response of a no-cors request is enough.
export async function isReachable(url, baseFetch = (...args) => fetch(...args), timeoutMs = REACHABILITY_TIMEOUT_MS) {
  const probe = createResilientFetch(baseFetch, { readTimeoutMs: timeoutMs, readAttempts: 1 });
  try {
    await probe(url, { mode: 'no-cors', cache: 'no-store' });
    return true;
  } catch {
    return false;
  }
}

// The country of the address a request leaves the phone from, as Cloudflare sees it:
// with a VPN it is the VPN's country. Empty when the answer names no country, null
// when there was no answer at all.
export async function readExitCountry(url, timeoutMs = REACHABILITY_TIMEOUT_MS, baseFetch = (...args) => fetch(...args)) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await baseFetch(url, { cache: 'no-store', signal: controller.signal });
    return countryOfTrace(await response.text());
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
