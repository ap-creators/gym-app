import { useEffect, useRef } from 'react';
import { canShortenRest, isRestEnding, restRemainingSeconds, shouldAlertRestEnd, shouldAlertRestEnding } from '../../lib/workoutTimers.js';
import { playRestSignal } from '../../lib/restTimerSounds.js';
import { CheckIcon, CloseIcon, PlayIcon, StopwatchIcon } from './WorkoutIcons.jsx';
import { useSecondTick } from './useSecondTick.js';

const REST_STEP_SECONDS = 30;

function formatRest(seconds) {
  const safe = Math.max(0, Math.ceil(seconds || 0));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function RestCountdown({ timer, onStop, onAdd, onShorten }) {
  const now = useSecondTick(timer.endsAt);
  const notifiedEndsAt = useRef(null);
  useEffect(() => {
    // Two sound signals (#148): a short one when the display reaches 0:15, a longer one at the end.
    if (shouldAlertRestEnding(timer, now)) playRestSignal('ending', timer.endsAt);
    if (now < timer.endsAt || notifiedEndsAt.current === timer.endsAt) return;
    notifiedEndsAt.current = timer.endsAt;
    if (!shouldAlertRestEnd(timer, now)) return;
    playRestSignal('finished', timer.endsAt);
    if (navigator.vibrate) navigator.vibrate([160, 80, 160]);
  }, [now, timer]);
  const remaining = restRemainingSeconds(timer, now);
  const progress = timer.duration > 0 ? Math.max(0, Math.min(1, remaining / timer.duration)) : 0;
  const title = remaining === 0 ? 'Отдых закончен' : `Отдых${timer.exerciseName ? ` · ${timer.exerciseName}` : ''}`;
  return <section className={`rest-countdown${remaining === 0 ? ' finished' : isRestEnding(remaining) ? ' ending' : ''}`} aria-label="Таймер отдыха"><div className="rest-countdown-copy"><span aria-live="polite">{title}</span><strong role="timer">{formatRest(remaining)}</strong></div><div className="rest-countdown-track"><span style={{ transform: `scaleX(${progress})` }} /></div><div className="rest-countdown-actions"><button type="button" onClick={() => onShorten(REST_STEP_SECONDS)} disabled={!canShortenRest(remaining, REST_STEP_SECONDS)}>−30 сек</button><button type="button" onClick={() => onAdd(REST_STEP_SECONDS)}>+30 сек</button><button className="rest-countdown-stop" type="button" aria-label={remaining === 0 ? 'Закрыть таймер' : 'Остановить отдых'} onClick={onStop}><CloseIcon /></button></div></section>;
}

// Lives in the footer: visible wherever the list is scrolled, and its appearing does not move the cards under the finger.
export function RestTimerDock({ timer, autostart, idleSeconds, onStart, onStop, onAdd, onShorten, onAutostartChange }) {
  if (timer) return <RestCountdown key={timer.id} timer={timer} onStop={onStop} onAdd={onAdd} onShorten={onShorten} />;
  // Idle row (#106): the mode under «Таймер», the «Авто» mark for starting after every set, and the start button showing the rest time.
  return <section className="rest-timer-idle" aria-label="Таймер отдыха"><StopwatchIcon /><div className="rest-timer-idle-copy"><strong>Таймер</strong><span>{autostart ? 'Запуск после подхода' : 'Ручной запуск'}</span></div><div className="rest-timer-idle-actions"><button className={`rest-timer-auto${autostart ? ' active' : ''}`} type="button" aria-pressed={autostart} aria-label="Автозапуск таймера после подхода" onClick={() => onAutostartChange(!autostart)}>{autostart && <CheckIcon />}Авто</button><button className="rest-timer-start" type="button" aria-label={`Запустить таймер отдыха, ${formatRest(idleSeconds)}`} onClick={onStart}><PlayIcon />{formatRest(idleSeconds)}</button></div></section>;
}
