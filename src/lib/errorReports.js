// Issue #213: errors of the app reach the developer without a screenshot from the user:
// a screen that failed to render, a script error, a rejected promise, a request the server
// refused and a failure the app handled itself and wrote with console.error.
// A report says what broke and where: the text and the stack of the error, the screen, the build
// and the device. It never says who: no account, no address of the page, and the text is
// cleaned of e-mails, tokens, ids and long numbers before it leaves the phone.
// Nothing here imports the app: main.jsx gives the sender, so the module also runs in the tests.

const MAX_MESSAGE = 500;
const MAX_STACK = 4000;
const MAX_USER_AGENT = 300;
const MAX_QUEUE = 10;
const MAX_PER_LOAD = 10;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const ERROR_QUEUE_KEY = 'gym:error-reports';

// A lost connection is not a fault of the app, and a cross-origin «Script error.» says nothing.
const NOISE = [
  /^Script error\.?$/i,
  /ResizeObserver loop/i,
  /Failed to fetch/i,
  /Load failed/i,
  /NetworkError when attempting to fetch/i,
  /network request failed/i,
  /The (user aborted a request|operation was aborted)/i,
  /RequestDeadlineError|Нет связи с сервером/i,
];

// Requests whose refusal is part of ordinary use: a wrong password or an expired session
// (401, everything of /auth), «no such row» of a single-row read (406), a page past the end
// of a list (416). The report of an error itself is never reported.
const QUIET_REQUESTS = [/^\/auth\/v1\//, /\/rpc\/report_client_error$/];
const QUIET_STATUSES = new Set([401, 406, 416]);

export function scrubPersonalData(value) {
  return String(value ?? '')
    // A sign-in token, before its parts can look like anything else.
    .replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, '[token]')
    // An address keeps its file, line and column, and loses the query and the fragment:
    // a share code or a recovery token travels there.
    .replace(/(https?:\/\/[^\s?#)'"]+)[?#][^\s)'"]*?((?::\d+){1,2})?(?=[\s)'"]|$)/g, '$1$2')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]')
    // A phone number; a line or a column of the stack stands after a colon and stays.
    .replace(/(?<![\w.:])\+?\d(?:[\s()-]*\d){10,14}(?![\w.])/g, '[number]');
}

const clip = (value, length) => {
  const text = scrubPersonalData(value).trim();
  return text ? text.slice(0, length) : null;
};

// What was thrown is not always an Error: a rejected request gives a plain object, some code a string.
function readError(error) {
  if (error instanceof Error) return { name: error.name, message: error.message, stack: error.stack };
  if (error && typeof error === 'object') {
    const message = typeof error.message === 'string' && error.message ? error.message : '';
    // Only the text and the code: `details` of a database error can quote a row.
    return { name: typeof error.name === 'string' ? error.name : '', message: message || (typeof error.code === 'string' ? `code ${error.code}` : 'Unknown error object'), stack: typeof error.stack === 'string' ? error.stack : '' };
  }
  return { name: '', message: String(error ?? 'Unknown error'), stack: '' };
}

export function describeDevice(env = globalThis) {
  const nav = env.navigator ?? {};
  const width = env.innerWidth, height = env.innerHeight;
  let standalone = nav.standalone === true;
  try { standalone = standalone || env.matchMedia?.('(display-mode: standalone)')?.matches === true; } catch {}
  return {
    user_agent: typeof nav.userAgent === 'string' ? nav.userAgent.slice(0, MAX_USER_AGENT) : null,
    viewport: Number.isFinite(width) && Number.isFinite(height) ? `${width}x${height}@${Math.round((Number(env.devicePixelRatio) || 1) * 100) / 100}` : null,
    standalone,
    language: typeof nav.language === 'string' ? nav.language.slice(0, 20) : null,
    online: nav.onLine !== false,
  };
}

export function buildErrorReport(error, { source = 'error', screen = null, build = null, componentStack = null, device = {}, now = Date.now() } = {}) {
  const { name, message, stack } = readError(error);
  const text = name && name !== 'Error' && !message.startsWith(name) ? `${name}: ${message}` : message;
  return {
    occurred_at: new Date(now).toISOString(),
    source,
    screen: screen ? String(screen).slice(0, 60) : null,
    build: build ? String(build).slice(0, 60) : null,
    message: clip(text, MAX_MESSAGE) ?? 'Unknown error',
    stack: clip(stack, MAX_STACK),
    component_stack: clip(componentStack, MAX_STACK),
    ...device,
  };
}

/**
 * A request the server refused, in one line: «POST /rest/v1/rpc/start_workout → 400 P0001: Future
 * workout cannot be started». The method, the path without its query, the status, the code and
 * the text of the answer; never `details`, which can quote a row. Null for what is not reported.
 */
export function describeFailedRequest({ method = 'GET', url = '', status = 0, body = '' } = {}) {
  if (!(status >= 400) || QUIET_STATUSES.has(status)) return null;
  let pathname;
  try { pathname = new URL(String(url), 'http://local').pathname; } catch { return null; }
  if (QUIET_REQUESTS.some((pattern) => pattern.test(pathname))) return null;
  // A file of the storage has its owner's folder and a name given by a person in its path.
  if (pathname.startsWith('/storage/v1/')) pathname = `${pathname.split('/').slice(0, 5).join('/')}/…`;
  let code = '', message = '';
  try {
    const answer = JSON.parse(body);
    if (answer && typeof answer === 'object') {
      code = String(answer.code ?? answer.error_code ?? '');
      message = String(answer.message ?? answer.msg ?? answer.error_description ?? (typeof answer.error === 'string' ? answer.error : ''));
    }
  } catch {}
  return `${String(method).toUpperCase()} ${pathname} → ${status}${code ? ` ${code}` : ''}${message ? `: ${message}` : ''}`;
}

/**
 * What the app wrote with console.error, in one line with the error it wrote about. Null when
 * there is nothing to tell: a refusal of the server is already told by the request itself.
 */
export function describeConsoleError(args) {
  const failure = args.find((arg) => arg instanceof Error || (arg && typeof arg === 'object' && typeof arg.message === 'string'));
  if (failure && 'code' in failure && ('details' in failure || 'hint' in failure)) return null;
  const said = args.filter((arg) => typeof arg === 'string').join(' ').trim();
  if (!failure && !said) return null;
  const { name, message, stack } = failure ? readError(failure) : { name: '', message: '', stack: '' };
  const told = name && name !== 'Error' && message && !message.startsWith(name) ? `${name}: ${message}` : message;
  return { name: '', message: [said, told].filter(Boolean).join(' '), stack };
}

export function isNoise(report) {
  return NOISE.some((pattern) => pattern.test(report.message));
}

/**
 * send(report) resolves to true when the server took the report. Anything else keeps the report
 * in the queue of this phone (ten at most, a week at most) until the next start or the next «online».
 */
export function createErrorReporter({ send, storage: givenStorage = null, build = null, device = () => ({}), now = () => Date.now(), isOnline = () => true } = {}) {
  // A storage that refuses once (private mode, no space) is left alone: the queue lives in memory.
  let storage = givenStorage;
  let screen = null;
  let sentThisLoad = 0;
  let flushing = false;
  let memoryQueue = [];
  const seen = new Set();

  function readQueue() {
    if (!storage) return memoryQueue;
    try {
      const stored = JSON.parse(storage.getItem(ERROR_QUEUE_KEY) || '[]');
      return Array.isArray(stored) ? stored.filter((item) => item && typeof item.message === 'string') : [];
    } catch { storage = null; return memoryQueue; }
  }
  function writeQueue(queue) {
    memoryQueue = queue;
    if (!storage) return;
    try {
      if (queue.length) storage.setItem(ERROR_QUEUE_KEY, JSON.stringify(queue));
      else storage.removeItem(ERROR_QUEUE_KEY);
    } catch { storage = null; }
  }

  async function flush() {
    if (flushing || typeof send !== 'function') return;
    flushing = true;
    try {
      writeQueue(readQueue().filter((item) => now() - Date.parse(item.occurred_at) < MAX_AGE_MS));
      // The head of the queue each time: a report made while another one is on its way is sent too.
      for (let attempt = 0; attempt < MAX_QUEUE * 2 && isOnline(); attempt += 1) {
        const [item] = readQueue();
        if (!item) return;
        let taken = false;
        try { taken = (await send(item)) === true; } catch {}
        if (!taken) return;
        const sent = JSON.stringify(item);
        const queue = [...readQueue()];
        const index = queue.findIndex((queued) => JSON.stringify(queued) === sent);
        if (index !== -1) queue.splice(index, 1);
        writeQueue(queue);
      }
    } finally {
      flushing = false;
    }
  }

  function report(error, context = {}) {
    // The reporter never throws: a failure here must not become one more error of the app.
    try {
      // Without a sender (a local build) nothing is kept either.
      if (typeof send !== 'function') return false;
      const item = buildErrorReport(error, { screen, build, device: device(), now: now(), ...context });
      if (isNoise(item)) return false;
      const key = `${item.message}\n${(item.stack || '').split('\n')[1] || ''}`;
      // One broken screen re-renders and throws again: the same error is told once per start.
      if (seen.has(key) || sentThisLoad >= MAX_PER_LOAD) return false;
      seen.add(key);
      sentThisLoad += 1;
      writeQueue([...readQueue(), item].slice(-MAX_QUEUE));
      void flush();
      return true;
    } catch { return false; }
  }

  return { report, flush, setScreen(name) { screen = name || null; } };
}

let installed = null;

/** Called once before the first render; errors outside React come through the two window events. */
export function installErrorReporting(options = {}) {
  if (installed) return installed;
  const target = options.target ?? (typeof window !== 'undefined' ? window : null);
  installed = createErrorReporter({
    storage: (() => { try { return globalThis.localStorage ?? null; } catch { return null; } })(),
    device: () => describeDevice(target ?? globalThis),
    isOnline: () => globalThis.navigator?.onLine !== false,
    ...options,
  });
  if (target?.addEventListener) {
    // Not in the capture phase: a picture or a script that failed to load is not reported here.
    target.addEventListener('error', (event) => {
      if (event.error != null || event.message) installed.report(event.error ?? event.message, { source: 'error' });
    });
    target.addEventListener('unhandledrejection', (event) => installed.report(event.reason, { source: 'unhandledrejection' }));
    target.addEventListener('online', () => { void installed.flush(); });
  }
  // A failure the app handled itself («Не удалось сохранить») is written with console.error.
  const log = options.console ?? globalThis.console;
  if (log && typeof log.error === 'function') {
    const write = log.error.bind(log);
    log.error = (...args) => {
      write(...args);
      try {
        const described = describeConsoleError(args);
        if (described) installed.report(described, { source: 'console' });
      } catch {}
    };
  }
  void installed.flush();
  return installed;
}

/** Every answer of the server passes here (lib/supabase.js); the answer itself is left untouched. */
export function reportFailedRequest(input, init, response) {
  try {
    if (!installed || !response || response.ok) return;
    const request = { method: init?.method || input?.method || 'GET', url: typeof input === 'string' ? input : input?.url ?? String(input), status: response.status };
    if (!describeFailedRequest(request)) return;
    response.clone().text().then((body) => {
      const message = describeFailedRequest({ ...request, body: body.slice(0, 2000) });
      if (message) installed.report({ message }, { source: 'request' });
    }).catch(() => {});
  } catch {}
}

export function reportError(error, context) {
  return installed ? installed.report(error, context) : false;
}

export function setErrorScreen(name) {
  installed?.setScreen(name);
}
