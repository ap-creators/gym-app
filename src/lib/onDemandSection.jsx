import { useEffect, useState } from 'react';
import { SectionLoadFailed, SectionLoading } from '../components/SectionLoadState.jsx';

// Sections loaded on demand (#212). The start file holds the home screen, the trainings and the
// running workout; a section a person opens less often comes as its own file the first time it is
// needed, or ahead of that in the background, when the app has started and is idle.
//
// No React.lazy here on purpose: its failed request is remembered for good and it reports a
// failure as an error of the screen. A section that did not arrive is not «Что-то пошло не так»:
// the person sees why and repeats the request.

const CURRENT_BUILD = import.meta.env.VITE_APP_BUILD_ID || '';

// The network works but the file still does not come: the app was published anew and this
// version's files are gone, or the browser remembers the failed request. A fresh page has them.
async function reloadIfServerAnswers() {
  if (!CURRENT_BUILD || CURRENT_BUILD === 'dev') return;
  try {
    const base = import.meta.env.BASE_URL || '/';
    const result = await fetch(`${base}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (result.ok) window.location.reload();
  } catch {
    // No network: the message on the screen already says so.
  }
}

/**
 * `load` answers the component of the section: `() => import('./X.jsx').then((file) => file.X)`.
 * The answer is a component that shows «Загружаем раздел…» until the file is here. Its `preload`
 * asks for the file ahead of time and never fails aloud.
 */
export function onDemand(load) {
  const section = { Screen: null, request: null };
  // One request at a time; a failed one is forgotten, so the next attempt asks again.
  function request() {
    section.request ??= load().then(
      (Screen) => { section.Screen = Screen; return Screen; },
      (error) => { section.request = null; throw error; },
    );
    return section.request;
  }

  function Section(props) {
    // 'ready' at once when the file is already here: no flash of the loading state.
    const [status, setStatus] = useState(() => (section.Screen ? 'ready' : 'loading'));
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
      if (status === 'ready') return undefined;
      let shown = true;
      request().then(
        () => { if (shown) setStatus('ready'); },
        () => {
          if (!shown) return;
          setStatus('failed');
          // The second failure in a row is not a blink of the network.
          if (attempt > 0) void reloadIfServerAnswers();
        },
      );
      return () => { shown = false; };
      // `status` is left out on purpose: the request belongs to the attempt, and its own answer
      // changes the status.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [attempt]);

    if (status === 'ready') {
      const Screen = section.Screen;
      return <Screen {...props} />;
    }
    if (status === 'loading' && attempt === 0) return <SectionLoading />;
    return <SectionLoadFailed retrying={status === 'loading'} onRetry={() => { setStatus('loading'); setAttempt((value) => value + 1); }} />;
  }
  Section.preload = () => request().catch(() => {});
  return Section;
}

/** Asks for the given sections when the browser has nothing else to do, unless the person saves data. */
export function preloadWhenIdle(sections, page = window) {
  if (page.navigator?.connection?.saveData) return () => {};
  const run = () => sections.forEach((Section) => { void Section.preload(); });
  if (typeof page.requestIdleCallback === 'function') {
    const id = page.requestIdleCallback(run, { timeout: 8000 });
    return () => page.cancelIdleCallback?.(id);
  }
  // Safari has no requestIdleCallback: a pause after the first screen does the same.
  const id = page.setTimeout(run, 3000);
  return () => page.clearTimeout(id);
}
