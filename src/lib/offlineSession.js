// The session the phone holds, for the time the server cannot be asked about it (#207).
//
// A token lives an hour. Opened later than that, the app has to renew it first, and without a
// connection auth-js keeps trying for half a minute, then answers «no session» for a minute, and
// every request of the app waits behind it. Here the answer «it cannot be renewed now» is given
// at once, and the stored session tells the app who it is opened for.

// As auth-js counts: a token this close to its end is renewed before it is used.
const EXPIRY_MARGIN_MS = 90_000;

export function readStoredSessionFrom(storage, key) {
  try {
    const stored = JSON.parse(storage?.getItem(key) ?? 'null');
    return stored?.user?.id && stored.refresh_token ? stored : null;
  } catch {
    return null;
  }
}

export const needsRenewal = (session, now = Date.now()) => Boolean(session?.expires_at) && session.expires_at * 1000 - now < EXPIRY_MARGIN_MS;

// The answer auth-js itself gives when a renewal is lost to the network: the session stays stored.
const cannotRenewNow = () => ({ data: { session: null }, error: Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 }) });

function untilLost(connection) {
  let stop = () => {};
  const lost = new Promise((resolve) => {
    if (!connection.reachable) { resolve(); return; }
    stop = connection.subscribe(() => { if (!connection.reachable) { stop(); resolve(); } });
  });
  return { lost, stop: () => stop() };
}

export function answerSessionWithoutWaiting(client, { connection, storage }) {
  const { auth } = client;
  const getSession = auth.getSession.bind(auth);
  auth.getSession = () => {
    // A token still good, or no session at all, is answered from the phone without a request.
    if (!needsRenewal(readStoredSessionFrom(storage, auth.storageKey))) return getSession();
    // Known to be without a connection: a try would only start the half minute of waiting.
    if (!connection.reachable) return Promise.resolve(cannotRenewNow());
    const watch = untilLost(connection);
    const renewed = getSession();
    renewed.then(watch.stop, watch.stop);
    // The first request lost to the network ends the wait for everyone behind it.
    return Promise.race([renewed, watch.lost.then(cannotRenewNow)]);
  };
  // The timer that renews the token ahead of time would do the same half minute of tries every
  // minute and keep the answer «no» fresh. It rests until the server answers again.
  let answering = connection.reachable;
  connection.subscribe(() => {
    if (answering === connection.reachable) return;
    answering = connection.reachable;
    Promise.resolve(answering ? auth.startAutoRefresh() : auth.stopAutoRefresh()).catch(() => {});
  });
  return client;
}
