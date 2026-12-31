import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { StandaloneWorkoutLauncher } from './StandaloneWorkoutLauncher.jsx';
import { moveWorkoutToDate } from '../lib/scheduledWorkoutControls.js';
import { markScheduledWorkoutCompleted } from '../lib/workoutSessions.js';
import { calendarWorkoutDates } from '../lib/homeCalendar.js';
import { firstWorkoutSlide, programWorkoutOnHome, runningWorkoutOfDay, workoutCarouselAutoplays, workoutsOfDay } from '../lib/homeWorkoutCarousel.js';
import { carouselSwipeIndex } from '../lib/carouselSwipe.js';
import { appPoint } from '../lib/portraitLock.js';
import { completedWorkoutFacts, tonnageFromSetRows } from '../lib/completedWorkoutFacts.js';
import { EXERCISE_KIND_COLUMNS } from '../lib/setResult.js';
import { todayChoices } from '../lib/workoutOrder.js';
import { OtherWorkoutIcon, WorkoutOrderLayer } from './WorkoutOrder.jsx';
import { useWorkoutOrder } from '../lib/useWorkoutOrder.js';
import { useChanged } from '../lib/useChanged.js';
import { HOME_BANNERS, bannerPictureFile } from '../lib/homeBanners.js';
import { useAppTheme } from '../lib/useAppTheme.js';

const MONTHS = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const MONTHS_GENITIVE = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
// The banners of the app's news and of advertising: lib/homeBanners.js (#364).
const HOME_SLIDES = HOME_BANNERS;

function toDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateFromKey(value) {
  const [year, month, day] = String(value).split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0);
}

function addDaysKey(value, days) {
  const date = dateFromKey(value);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

function startOfMonth(date) { return new Date(date.getFullYear(), date.getMonth(), 1); }
function formatMonth(date) { return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`; }
function formatDayMonth(date) { return `${date.getDate()} ${MONTHS_GENITIVE[date.getMonth()]}`; }
function formatFullDate(date) { return `${date.getDate()} ${MONTHS_GENITIVE[date.getMonth()]} ${date.getFullYear()}`; }

function buildCalendarDays(monthDate, today, selectedDateKey, workoutDateSet) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const mondayOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;
  const todayKey = toDateKey(today);
  return Array.from({ length: totalCells }, (_, index) => {
    const date = new Date(year, month, index - mondayOffset + 1, 12, 0, 0);
    const key = toDateKey(date);
    return { key, date, label: String(date.getDate()), out: date.getMonth() !== month, workout: workoutDateSet.has(key), today: key === todayKey, selected: key === selectedDateKey };
  });
}

function useDeviceDate() {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const sync = () => setToday(new Date());
    const timer = window.setInterval(sync, 60_000);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', sync); document.removeEventListener('visibilitychange', sync); };
  }, []);
  return today;
}

function Header({ menuOpen, onOpenMenu }) {
  return <header className="appbar"><button className="icon-btn" type="button" aria-label="Открыть меню" aria-expanded={menuOpen} onClick={onOpenMenu}><span className="burger" aria-hidden="true"><span /><span /><span /></span></button><button className="profile-btn" type="button" aria-label="Профиль"><svg className="profile-icon" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="16" cy="11" r="5" /><path d="M7 27c1.2-5.7 4.2-8.4 9-8.4s7.8 2.7 9 8.4" /></svg></button></header>;
}

const BANNER_AUTOPLAY_MS = 6000;
const BANNER_SLIDE_COUNT = HOME_SLIDES.length;
const BANNER_TRACK_SLIDES = [HOME_SLIDES[BANNER_SLIDE_COUNT - 1], ...HOME_SLIDES, HOME_SLIDES[0]];

// The picture of a banner of news: the athlete of the exercise animations in a circle. «one» is one
// exercise, «pair» two members of a superset with their marks, «swap» an exercise and the one that
// takes its place. The circle is the colour of the text, so the light theme takes the dark render.
function BannerPicture({ picture }) {
  const tone = useAppTheme() === 'dark' ? 'light' : 'dark';
  return <span className={'banner-news-art is-' + picture.layout} aria-hidden="true">
    {picture.clips.map((clip, index) => <span className="banner-news-ring" key={clip}>
      <img src={import.meta.env.BASE_URL + bannerPictureFile(picture, clip, tone)} alt="" decoding="async" draggable="false" />
      {picture.layout === 'pair' && <b>{'A' + (index + 1)}</b>}
    </span>)}
    {picture.layout === 'swap' && <span className="banner-news-swap"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg></span>}
  </span>;
}

// A place of the carousel: an advertising picture, or a banner of the app's news (#364) — the tag,
// the title, a line of text and the picture of what it tells about.
function BannerSlide({ slide, number, hidden }) {
  if (slide.image) return <img className="banner banner-slide" data-banner={number}
    src={import.meta.env.BASE_URL + slide.image} alt={slide.alt}
    loading="eager" decoding="async" draggable="false" aria-hidden={hidden ? 'true' : undefined} />;
  return <article className="banner-slide banner-news" data-banner={number} aria-hidden={hidden ? 'true' : undefined}>
    <span className="banner-news-tag">{slide.tag}</span>
    <strong className="banner-news-title">{slide.title}</strong>
    <span className="banner-news-text">{slide.text}</span>
    <BannerPicture picture={slide.picture} />
  </article>;
}

// Slides scroll horizontally; the endpoint clones make looping continuous.
export function PromoBanner() {
  const [activeSlide, setActiveSlide] = useState(0);
  const [trackIndex, setTrackIndex] = useState(1);
  const [snapping, setSnapping] = useState(false);
  const [held, setHeld] = useState(false);
  const touchStart = useRef(null);
  const transitionBusy = useRef(false);

  function changeSlide(next, direction = 0) {
    if (next === activeSlide || transitionBusy.current || snapping) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setActiveSlide(next);
      setTrackIndex(next + 1);
      return;
    }
    const forward = (next - activeSlide + BANNER_SLIDE_COUNT) % BANNER_SLIDE_COUNT;
    const backward = BANNER_SLIDE_COUNT - forward;
    const step = direction || (forward <= backward ? forward : -backward);
    transitionBusy.current = true;
    setActiveSlide(next);
    setTrackIndex(index => index + step);
  }

  // Autoplay remains six seconds and pauses while the banner is touched.
  const showNextSlide = useEffectEvent(() => changeSlide((activeSlide + 1) % BANNER_SLIDE_COUNT, 1));
  useEffect(() => {
    if (held) return undefined;
    const timer = window.setTimeout(() => showNextSlide(), BANNER_AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [activeSlide, held, snapping]);

  // Move from a visually identical end clone to its real slide without animation.
  useEffect(() => {
    if (!snapping) return undefined;
    const timer = window.setTimeout(() => {
      setSnapping(false);
      transitionBusy.current = false;
    }, 40);
    return () => window.clearTimeout(timer);
  }, [snapping]);

  function finishSlide(event) {
    if (event.target !== event.currentTarget || event.propertyName !== 'transform') return;
    if (trackIndex === 0 || trackIndex === BANNER_SLIDE_COUNT + 1) {
      setSnapping(true);
      setTrackIndex(trackIndex === 0 ? BANNER_SLIDE_COUNT : 1);
    } else {
      transitionBusy.current = false;
    }
  }

  const beginTouch = event => {
    const touch = event.touches.length === 1 ? event.touches[0] : null;
    touchStart.current = touch ? appPoint(touch) : null;
    setHeld(Boolean(touch));
  };
  const endTouch = event => {
    const origin = touchStart.current;
    touchStart.current = null;
    setHeld(false);
    if (!origin || event.changedTouches.length !== 1) return;
    const touch = appPoint(event.changedTouches[0]);
    const dx = touch.x - origin.x;
    const next = carouselSwipeIndex(activeSlide, BANNER_SLIDE_COUNT, dx, touch.y - origin.y);
    if (next !== activeSlide) changeSlide(next, dx < 0 ? 1 : -1);
  };
  const cancelTouch = () => { touchStart.current = null; setHeld(false); };

  // The dots and the shade over a picture are drawn for dark artwork; a banner of news is a card of the theme.
  const news = !HOME_SLIDES[activeSlide].image;
  return <section className={'banner-wrap' + (news ? ' is-news' : '') + (HOME_SLIDES.some(slide => !slide.image) ? ' has-news' : '')} aria-roledescription="carousel" aria-label="Баннеры"
    onTouchStart={beginTouch} onTouchEnd={endTouch} onTouchCancel={cancelTouch}>
    <div className="banner-slides">
      <div className={'banner-slide-track' + (snapping ? ' is-snapping' : '')}
        style={{ transform: 'translate3d(-' + trackIndex * 100 + '%,0,0)' }}
        onTransitionEnd={finishSlide}>
        {BANNER_TRACK_SLIDES.map((slide, index) => <BannerSlide slide={slide}
          number={(index - 1 + BANNER_SLIDE_COUNT) % BANNER_SLIDE_COUNT + 1}
          hidden={index !== trackIndex} key={slide.id + '-' + index} />)}
      </div>
    </div>
    <div className="dots" aria-label="Выбор баннера">
      {HOME_SLIDES.map((slide, index) => <button className={'dot' + (index === activeSlide ? ' active' : '')}
        type="button" key={slide.id} aria-label={'Баннер ' + (index + 1)}
        aria-current={index === activeSlide ? 'true' : undefined}
        onClick={() => changeSlide(index)} />)}
      <span className="banner-dot-indicator" aria-hidden="true"
        style={{ transform: 'translate3d(' + activeSlide * 16 + 'px,0,0)' }} />
    </div>
  </section>;
}

function CalendarCard({ today, selectedDateKey, workoutDates, onSelectDate }) {
  const selectedDate = useMemo(() => dateFromKey(selectedDateKey), [selectedDateKey]);
  const [displayMonth, setDisplayMonth] = useState(() => startOfMonth(selectedDate));
  // Another day chosen: the calendar turns to its month.
  const selectedDayChanged = useChanged(selectedDateKey);
  if (selectedDayChanged && (selectedDate.getFullYear() !== displayMonth.getFullYear() || selectedDate.getMonth() !== displayMonth.getMonth())) setDisplayMonth(startOfMonth(selectedDate));
  const workoutDateSet = useMemo(() => new Set(workoutDates), [workoutDates]);
  const days = useMemo(() => buildCalendarDays(displayMonth, today, selectedDateKey, workoutDateSet), [displayMonth, today, selectedDateKey, workoutDateSet]);
  const changeMonth = (delta) => setDisplayMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  return <section className="calendar-card"><div className="month-row"><button type="button" aria-label="Предыдущий месяц" onClick={() => changeMonth(-1)}>←</button><div className="month">{formatMonth(displayMonth)}</div><button type="button" aria-label="Следующий месяц" onClick={() => changeMonth(1)}>→</button></div><div className="weekdays"><div>Пн</div><div>Вт</div><div>Ср</div><div>Чт</div><div>Пт</div><div>Сб</div><div>Вс</div></div><div className="days">{days.map((day) => { const className = ['day', day.out ? 'out' : '', day.workout ? 'workout' : '', day.today ? 'today' : '', day.selected ? 'selected' : ''].filter(Boolean).join(' '); return <button className={className} type="button" key={day.key} aria-label={`${formatFullDate(day.date)}${day.workout ? ', запланирована тренировка' : ''}`} aria-pressed={day.selected} aria-current={day.today ? 'date' : undefined} onClick={() => { if (day.out) setDisplayMonth(startOfMonth(day.date)); onSelectDate?.(day.key); }}><span>{day.label}</span></button>; })}</div></section>;
}

// #74: the title keeps its words whole. A word wider than the card shrinks the whole title
// 1px at a time, from 16px down to 14px; only a word too wide even then gets hyphenated.
const WORKOUT_TITLE_MIN_PX = 14;

function fitWorkoutTitle(node) {
  node.style.removeProperty('--workout-title-size');
  delete node.dataset.titleFit;
  let size = parseFloat(getComputedStyle(node).fontSize) || 20;
  while (node.scrollWidth > node.clientWidth && size > WORKOUT_TITLE_MIN_PX) {
    size -= 1;
    node.style.setProperty('--workout-title-size', `${size}px`);
  }
  if (node.scrollWidth > node.clientWidth) node.dataset.titleFit = 'hyphenate';
}

function WorkoutTitle({ title }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    let width = node.clientWidth;
    fitWorkoutTitle(node);
    // The font arrives after the first paint, and the card narrows or widens with the phone.
    const refitOnFont = () => fitWorkoutTitle(node);
    const refitOnWidth = () => { if (node.clientWidth !== width) { width = node.clientWidth; fitWorkoutTitle(node); } };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(refitOnWidth) : null;
    observer?.observe(node);
    document.fonts?.addEventListener?.('loadingdone', refitOnFont);
    return () => { observer?.disconnect(); document.fonts?.removeEventListener?.('loadingdone', refitOnFont); };
  }, [title]);
  return <h3 ref={ref}>{title}</h3>;
}

function DoneCheckIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5.5 12.5 4.2 4.2L18.5 8" /></svg>; }

// #107: a finished workout gets a card of its own — light, with «Выполнена» and its totals.
function CompletedWorkoutSummary({ workout, onOpenWorkout }) {
  const facts = completedWorkoutFacts(workout.summary);
  return <section className="summary-col workout workout-done"><div className="summary-label"><span className="workout-done-check"><DoneCheckIcon /></span>Выполнена</div><WorkoutTitle title={workout.title} />{facts.length > 0 && <dl className="workout-done-facts">{facts.map((fact) => <div key={fact.key}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>}<button className="workout-btn" type="button" aria-label="Посмотреть результат" onClick={() => onOpenWorkout?.(workout.id)}>Результат</button></section>;
}

function WorkoutSummary({ workout, status, isToday, todayKey, onOpenWorkout, onRetry, onEditWorkout, onChooseOther, onDoToday, orderBusy }) {
  if (status === 'loading') return <section className="summary-col workout home-empty-card" aria-live="polite"><div className="summary-label">Тренировка</div><div className="home-empty-copy"><h3>Загружаем…</h3><p>Проверяем расписание на выбранную дату</p></div></section>;
  if (status === 'error' && !workout) return <section className="summary-col workout home-error-card" role="alert"><div className="summary-label">Тренировка</div><div className="home-error-copy"><h3>Не удалось загрузить тренировку</h3><p>Это не означает, что на выбранную дату ничего не запланировано.</p><button className="home-error-retry" type="button" onClick={onRetry}>Повторить</button></div></section>;
  if (!workout) return <section className="summary-col workout home-empty-card"><div className="summary-label">Тренировка</div><div className="home-empty-copy"><h3>Нет тренировки</h3><p>{isToday ? 'На сегодня ничего не запланировано' : 'На эту дату ничего не запланировано'}</p></div></section>;
  if (workout.completed && !workout.active) return <CompletedWorkoutSummary workout={workout} onOpenWorkout={onOpenWorkout} />;
  const skipped = workout.status === 'skipped';
  const recovery = Boolean(workout.recovery);
  // #223: today's card opens the choice of another workout, a later one is taken for today.
  const planned = !workout.active && workout.status === 'scheduled' && Boolean(workout.plan);
  const ahead = planned && workout.scheduledDate > todayKey;
  const choice = planned && isToday && todayChoices(workout.plan, workout.planned, todayKey).length > 0;
  if (ahead) return <section className="summary-col workout ahead"><div className="summary-label">Тренировка</div><WorkoutTitle title={workout.title} /><button className="workout-btn" type="button" disabled={orderBusy} onClick={() => onDoToday?.(workout)}>Сделать сегодня</button></section>;
  const buttonLabel = workout.active ? 'Продолжить' : (recovery ? 'Перенести на сегодня' : (skipped ? 'Пропущена' : 'Начать'));
  return <section className={`summary-col workout${recovery ? ' recovery' : ''}${choice ? ' has-order' : ''}`}>{choice && <button className="workout-order-open" type="button" aria-label="Сделать другую тренировку" title="Сделать другую тренировку" onClick={() => onChooseOther?.(workout)}><OtherWorkoutIcon /></button>}<div className="summary-label">{workout.active ? (workout.paused ? 'На паузе' : 'Активная тренировка') : (recovery ? 'Пропущенная тренировка' : (skipped ? 'Пропущенная тренировка' : 'Тренировка'))}</div><WorkoutTitle title={workout.title} />{recovery && <p>Плановая дата: {formatFullDate(dateFromKey(workout.scheduledDate))}</p>}<button className="workout-btn" type="button" disabled={skipped && !recovery} onClick={() => recovery ? onEditWorkout?.() : (!skipped && onOpenWorkout?.(workout.id))}>{buttonLabel}</button></section>;
}

function NutritionSummary({ nutritionPlan }) {
  if (!nutritionPlan) return <section className="summary-col food home-empty-card"><div className="summary-label">Питание</div><div className="home-empty-copy"><h3>План не выбран</h3><p>Питание пока не настроено</p></div></section>;
  return <section className="summary-col food"><div className="summary-label">Питание</div><h3>{nutritionPlan.calories}</h3><p className="food-caption">ккал на день</p><div className="food-grid"><div className="food-stat protein"><span>Белки</span><strong>{nutritionPlan.protein} г</strong></div><div className="food-stat fat"><span>Жиры</span><strong>{nutritionPlan.fat} г</strong></div><div className="food-stat carbs"><span>Углеводы</span><strong>{nutritionPlan.carbs} г</strong></div></div></section>;
}

function CalendarIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16" /></svg>; }
function EditIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 20h4l11-11-4-4L4 16v4Z" /><path d="m13.7 6.3 4 4" /></svg>; }

// The time the page transition of home-workout-carousel.css takes. If «transitionend» never
// comes (a hidden page, a browser that drops it), the carousel settles by itself after it.
const WORKOUT_CAROUSEL_SLIDE_MS = 750;

// #142: a day with several workouts turns the «Тренировка» card into pages. They change by
// swipe and by the dots, and by themselves once nothing on the day is left to do.
// The mechanics are those of the advertising banner: a track with a clone at each end.
function WorkoutCarousel({ workouts, slide, onSlideChange, renderWorkout }) {
  const count = workouts.length;
  const [trackIndex, setTrackIndex] = useState(slide + 1);
  const [snapping, setSnapping] = useState(false);
  const [held, setHeld] = useState(false);
  const touchStart = useRef(null);
  const transitionBusy = useRef(false);
  const autoplay = workoutCarouselAutoplays(workouts);

  function changeSlide(next, direction = 0) {
    if (next === slide || transitionBusy.current || snapping) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      onSlideChange(next);
      setTrackIndex(next + 1);
      return;
    }
    const forward = (next - slide + count) % count;
    const backward = count - forward;
    const step = direction || (forward <= backward ? forward : -backward);
    transitionBusy.current = true;
    onSlideChange(next);
    setTrackIndex(index => index + step);
  }

  // The banner's six seconds. The countdown waits while a finger is on the card.
  const showNextSlide = useEffectEvent(() => changeSlide((slide + 1) % count, 1));
  useEffect(() => {
    if (!autoplay || held) return undefined;
    const timer = window.setTimeout(() => showNextSlide(), BANNER_AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [autoplay, slide, held, snapping, count]);

  // Move from an end clone to the page it repeats without animation.
  useEffect(() => {
    if (!snapping) return undefined;
    const timer = window.setTimeout(() => {
      setSnapping(false);
      transitionBusy.current = false;
    }, 40);
    return () => window.clearTimeout(timer);
  }, [snapping]);

  function settleSlide() {
    if (trackIndex === 0 || trackIndex === count + 1) {
      setSnapping(true);
      setTrackIndex(trackIndex === 0 ? count : 1);
    } else {
      transitionBusy.current = false;
    }
  }
  function finishSlide(event) {
    if (event.target !== event.currentTarget || event.propertyName !== 'transform') return;
    settleSlide();
  }
  const settleStuckSlide = useEffectEvent(() => settleSlide());
  useEffect(() => {
    if (!transitionBusy.current) return undefined;
    const timer = window.setTimeout(() => settleStuckSlide(), WORKOUT_CAROUSEL_SLIDE_MS + 150);
    return () => window.clearTimeout(timer);
  }, [trackIndex]);

  const beginTouch = event => {
    const touch = event.touches.length === 1 ? event.touches[0] : null;
    touchStart.current = touch ? appPoint(touch) : null;
    setHeld(Boolean(touch));
  };
  const endTouch = event => {
    const origin = touchStart.current;
    touchStart.current = null;
    setHeld(false);
    if (!origin || event.changedTouches.length !== 1) return;
    const touch = appPoint(event.changedTouches[0]);
    const dx = touch.x - origin.x;
    const next = carouselSwipeIndex(slide, count, dx, touch.y - origin.y);
    if (next !== slide) changeSlide(next, dx < 0 ? 1 : -1);
  };
  const cancelTouch = () => { touchStart.current = null; setHeld(false); };

  const track = [workouts[count - 1], ...workouts, workouts[0]];
  return <div className="workout-carousel" role="group" aria-roledescription="carousel" aria-label="Тренировки дня"
    onTouchStart={beginTouch} onTouchEnd={endTouch} onTouchCancel={cancelTouch}>
    <div className="workout-carousel-viewport">
      <div className={'workout-carousel-track' + (snapping ? ' is-snapping' : '')}
        style={{ '--workout-carousel-page': trackIndex }}
        onTransitionEnd={finishSlide}>
        {track.map((workout, index) => <div className="workout-carousel-slide"
          aria-hidden={index !== trackIndex ? 'true' : undefined} inert={index !== trackIndex}
          key={workout.id + '-' + index}>{renderWorkout(workout)}</div>)}
      </div>
    </div>
    <div className="workout-carousel-dots" aria-label="Выбор тренировки">
      {workouts.map((workout, index) => <button className={'workout-carousel-dot' + (index === slide ? ' active' : '')}
        type="button" key={workout.id} aria-label={'Тренировка ' + (index + 1) + ' из ' + count}
        aria-current={index === slide ? 'true' : undefined}
        onClick={() => changeSlide(index)} />)}
      <span className="workout-carousel-dot-indicator" aria-hidden="true"
        style={{ transform: 'translate3d(' + slide * 16 + 'px,0,0)' }} />
    </div>
  </div>;
}

function DailySummary({ date, isToday, todayKey, workouts, workoutStatus, nutritionPlan, onOpenWorkout, onRetry, onEditWorkout, onChooseOther, onDoToday, orderBusy }) {
  // HomeScreen gives this component a key of the date and its workouts, so the page starts over with either.
  const [slide, setSlide] = useState(() => firstWorkoutSlide(workouts));
  // The pencil belongs to the workout on the page in view.
  const workout = workouts[slide] ?? workouts[0] ?? null;
  const editable = workoutStatus === 'success' && Boolean(workout?.editable);
  const renderWorkout = (item) => <WorkoutSummary workout={item} status={workoutStatus} isToday={isToday} onOpenWorkout={onOpenWorkout} onRetry={onRetry} onEditWorkout={() => onEditWorkout?.(item)} todayKey={todayKey} onChooseOther={onChooseOther} onDoToday={onDoToday} orderBusy={orderBusy} />;
  return <section className="date-card"><div className="date-row"><div className="date-title">{formatFullDate(date)}</div><button className="home-edit-day" type="button" aria-label={editable ? 'Редактировать тренировку' : 'Редактирование тренировки недоступно'} title={editable ? 'Редактировать тренировку' : 'Редактирование недоступно'} disabled={!editable} onClick={() => onEditWorkout?.(workout)}><EditIcon /></button></div><div className="summary">{workouts.length > 1 ? <WorkoutCarousel workouts={workouts} slide={slide} onSlideChange={setSlide} renderWorkout={renderWorkout} /> : renderWorkout(workout)}<NutritionSummary nutritionPlan={nutritionPlan} /></div></section>;
}

// #293: the new date is one of three choices («Сегодня», «Завтра», «Другое»), then «Продолжить»;
// marking a workout done stays below for a day that has come. No helper text in either step.
function ScheduleEditModal({ workout, currentDateKey, todayKey, newDate, completionDate, step, saving, error, onDateChange, onCompletionDateChange, onBeginCompletion, onConfirmCompletion, onNext, onChooseScope, onBack, onClose }) {
  const tailAvailable = workout.canShiftTail !== false;
  const tomorrowKey = addDaysKey(todayKey, 1);
  const moved = Boolean(newDate) && newDate >= todayKey && newDate !== currentDateKey;
  const otherDay = moved && newDate !== todayKey && newDate !== tomorrowKey;
  if (step === 'complete') {
    return <div className="home-schedule-modal" role="dialog" aria-modal="true" aria-label="Отметить тренировку выполненной">
      <button className="home-schedule-scrim" type="button" aria-label="Закрыть" onClick={onClose} disabled={saving} />
      <section className="home-schedule-card">
        <div className="home-schedule-handle" />
        <div className="home-schedule-head">
          <h2>Отметить выполненной?</h2>
          <button className="home-schedule-close" type="button" aria-label="Закрыть" disabled={saving} onClick={onClose}>×</button>
        </div>
        <div className="home-schedule-workout">
          <span>Запланирована на {formatFullDate(dateFromKey(currentDateKey))}</span>
          <strong>{workout.title}</strong>
        </div>
        <p className="home-schedule-scope-intro">Веса и повторы будут взяты из предыдущей тренировки, если они есть. После сохранения результаты можно отредактировать.</p>
        <label className="home-schedule-date-field">
          <span>Дата выполнения</span>
          <input type="date" value={completionDate} max={todayKey} disabled={saving} onChange={event => onCompletionDateChange(event.target.value)} />
        </label>
        {error && <div className="home-schedule-error" role="alert">{error}</div>}
        <button className="home-schedule-primary" type="button" disabled={saving || !completionDate || completionDate > todayKey} onClick={onConfirmCompletion}>{saving ? 'Сохраняем…' : 'Отметить выполненной'}</button>
        <button className="home-schedule-back" type="button" disabled={saving} onClick={onBack}>← Назад к редактированию</button>
      </section>
    </div>;
  }
  return <div className="home-schedule-modal" role="dialog" aria-modal="true" aria-label="Редактирование тренировки"><button className="home-schedule-scrim" type="button" aria-label="Закрыть" onClick={onClose} disabled={saving} /><section className="home-schedule-card"><div className="home-schedule-handle" /><div className="home-schedule-head"><h2>{step === 'date' ? 'Редактирование тренировки' : 'Что именно подвинуть?'}</h2><button className="home-schedule-close" type="button" aria-label="Закрыть" onClick={onClose} disabled={saving}>×</button></div><div className="home-schedule-workout"><span>{formatFullDate(dateFromKey(currentDateKey))}{step === 'scope' && ` → ${formatFullDate(dateFromKey(newDate))}`}</span><strong>{workout.title}</strong></div>{step === 'date' ? <><div className="home-schedule-label" id="home-schedule-new-date">Новая дата</div><div className="home-schedule-dates" role="group" aria-labelledby="home-schedule-new-date"><button type="button" aria-pressed={moved && newDate === todayKey} disabled={todayKey === currentDateKey} onClick={() => onDateChange(todayKey)}>Сегодня</button><button type="button" aria-pressed={moved && newDate === tomorrowKey} disabled={tomorrowKey === currentDateKey} onClick={() => onDateChange(tomorrowKey)}>Завтра</button><label className={`home-schedule-other${otherDay ? ' chosen' : ''}`}>{!otherDay && <CalendarIcon />}<span>{otherDay ? formatDayMonth(dateFromKey(newDate)) : 'Другое'}</span><input type="date" aria-label="Другая дата" min={todayKey} value={newDate} onClick={(event) => { try { event.currentTarget.showPicker?.(); } catch { /* the phone opens its own picker */ } }} onChange={(event) => onDateChange(event.target.value)} /></label></div>{error && <div className="home-schedule-error" role="alert">{error}</div>}<button className="home-schedule-primary" type="button" disabled={!moved} onClick={onNext}>Продолжить</button>{['scheduled', 'skipped'].includes(workout.status) && currentDateKey <= todayKey && <button className="home-schedule-complete-action" type="button" disabled={saving} onClick={onBeginCompletion}>✓ Отметить выполненной</button>}</> : <>{error && <div className="home-schedule-error" role="alert">{error}</div>}<div className="home-schedule-options"><button className="home-schedule-option" type="button" disabled={saving} onClick={() => onChooseScope('single')}><strong>Только эту тренировку</strong><b>›</b></button>{tailAvailable && <button className="home-schedule-option primary" type="button" disabled={saving} onClick={() => onChooseScope('tail')}><strong>Эту и все оставшиеся</strong><b>›</b></button>}</div><button className="home-schedule-back" type="button" disabled={saving} onClick={onBack}>{saving ? 'Сохраняем…' : '← Изменить дату'}</button></>}</section></div>;
}

function Drawer({ onCloseMenu }) {
  return <><button className="scrim" type="button" aria-label="Закрыть меню" onClick={onCloseMenu} /><aside className="drawer" aria-label="Боковое меню"><div className="drawer-head"><div className="drawer-title">Меню</div><button className="close-button" type="button" aria-label="Закрыть меню" onClick={onCloseMenu}>×</button></div><nav><button className="drawer-link" type="button">Подписка</button><button className="drawer-link" type="button">Настройки</button><button className="drawer-link" type="button">Политика конфиденциальности</button><button className="drawer-link" type="button">Поддержка</button><button className="drawer-link" type="button">Частые вопросы</button><button className="drawer-link" type="button">Рассказать о приложении</button><button className="drawer-link" type="button">Оценить приложение</button></nav><div className="version">Prototype v0.3.3 · React migration</div></aside></>;
}

// #107: the time and tonnage of a finished workout, for the rows of its home card.
// The card is worth showing without them, so a failure here is logged and gives no rows
// instead of turning the whole card into an error.
async function loadCompletedSummary(scheduledWorkoutId) {
  try {
    const { data: sessions, error: sessionError } = await supabase.from('workout_sessions').select('id, active_duration_seconds').eq('scheduled_workout_id', scheduledWorkoutId).eq('status', 'completed').order('ended_at', { ascending: false }).limit(1);
    if (sessionError) throw sessionError;
    const session = sessions?.[0];
    if (!session) return null;
    const { data: exercises, error: exerciseError } = await supabase.from('workout_session_exercises').select(`id, exercises(${EXERCISE_KIND_COLUMNS})`).eq('workout_session_id', session.id);
    if (exerciseError) throw exerciseError;
    const exerciseIds = (exercises ?? []).map((row) => row.id);
    let setRows = [];
    if (exerciseIds.length > 0) {
      const response = await supabase.from('performed_sets').select('workout_session_exercise_id, set_type, weight, reps, completed').in('workout_session_exercise_id', exerciseIds).eq('completed', true);
      if (response.error) throw response.error;
      setRows = response.data ?? [];
    }
    return { durationSeconds: Number(session.active_duration_seconds || 0), tonnage: tonnageFromSetRows(setRows, exercises) };
  } catch (error) {
    console.error(`Unable to load the summary of completed workout ${scheduledWorkoutId}:`, error);
    return null;
  }
}

async function loadWorkoutCard(workoutRow, { active = false, paused = false, recovery = false } = {}) {
  const completed = !active && workoutRow.status === 'completed';
  // Started here and awaited at the end: it runs alongside the requests below and never rejects.
  const summaryRequest = completed ? loadCompletedSummary(workoutRow.id) : null;

  let hasLaterCompleted = false;
  if (!active && workoutRow.user_program_id && Number.isFinite(Number(workoutRow.sequence_number))) {
    const { count: laterCompletedCount, error: laterCompletedError } = await supabase
      .from('scheduled_workouts')
      .select('id', { count: 'exact', head: true })
      .eq('user_program_id', workoutRow.user_program_id)
      .gt('sequence_number', workoutRow.sequence_number)
      .eq('status', 'completed');
    if (laterCompletedError) throw laterCompletedError;
    hasLaterCompleted = Number(laterCompletedCount || 0) > 0;
  }

  // #223: what is left of the program: another workout can be chosen from it for today.
  let plan = null;
  if (!active && workoutRow.user_program_id && workoutRow.status === 'scheduled') {
    const response = await supabase.from('scheduled_workouts').select('id, workout_name, scheduled_date, status, sequence_number').eq('user_program_id', workoutRow.user_program_id).eq('status', 'scheduled').order('sequence_number', { ascending: true });
    if (response.error) throw response.error;
    plan = (response.data ?? []).map((row) => ({ id: row.id, workoutName: row.workout_name, scheduledDate: row.scheduled_date, status: row.status, sequenceNumber: row.sequence_number }));
  }

  const { count, error } = await supabase.from('scheduled_workout_exercises').select('id', { count: 'exact', head: true }).eq('scheduled_workout_id', workoutRow.id);
  if (error) throw error;
  const skipped = workoutRow.status === 'skipped';
  const scheduled = workoutRow.status === 'scheduled';
  const editable = !active && (skipped || scheduled);
  return {
    id: workoutRow.id,
    title: workoutRow.workout_name,
    exerciseCount: count ?? 0,
    scheduledDate: workoutRow.scheduled_date,
    status: workoutRow.status,
    active,
    paused,
    completed: workoutRow.status === 'completed',
    summary: summaryRequest ? await summaryRequest : null,
    hasLaterCompleted,
    canShiftTail: !hasLaterCompleted,
    editable,
    recovery,
    plan,
    planned: plan?.find((item) => item.id === workoutRow.id) ?? null,
  };
}

// #142: the one-off workouts finished on the day. They belong to no program, so the reading
// of the day below does not see them. Their day is the day they ended, as in the calendar.
// A failure is logged and gives none: the workouts of the programs are worth showing without them.
async function loadStandaloneWorkoutsDone(dateKey) {
  try {
    const dayStart = dateFromKey(dateKey);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const { data, error } = await supabase.from('workout_sessions').select('ended_at, scheduled_workouts!inner(id, user_program_id, workout_name, scheduled_date, status, sequence_number, standalone_owner_id)').eq('status', 'completed').not('scheduled_workouts.standalone_owner_id', 'is', null).gte('ended_at', dayStart.toISOString()).lt('ended_at', dayEnd.toISOString()).order('ended_at', { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => row.scheduled_workouts).filter(Boolean);
  } catch (error) {
    console.error(`Unable to load the one-off workouts of ${dateKey}:`, error);
    return [];
  }
}

// #142: every workout of the day, one card each, in the order of the pages of the home card.
async function loadDayWorkoutCards(dateKey) {
  // Started here and awaited at the end: it runs alongside the requests below and never rejects.
  const standaloneRequest = loadStandaloneWorkoutsDone(dateKey);
  const { data: activeRows, error: activeError } = await supabase.from('workout_sessions').select('id, scheduled_workout_id, paused_at').eq('status', 'active').limit(1);
  if (activeError) throw activeError;
  // #221: a one-off workout belongs to no program, so the program is read beside the workout, not required.
  let activeRow = null;
  if (activeRows?.[0]?.scheduled_workout_id) {
    const response = await supabase.from('scheduled_workouts').select('id, user_program_id, workout_name, scheduled_date, status, sequence_number, standalone_owner_id, user_programs(status)').eq('id', activeRows[0].scheduled_workout_id).maybeSingle();
    if (response.error) throw response.error;
    activeRow = runningWorkoutOfDay(response.data, dateKey, toDateKey(new Date()));
  }
  // #140: every workout of the day is read, so a finished one does not hide the next.
  // #299: of every program, not only the going ones: a workout that was done keeps its day after its program has ended.
  const response = await supabase.from('scheduled_workouts').select('id, user_program_id, workout_name, scheduled_date, status, sequence_number, user_programs!inner(status)').eq('scheduled_date', dateKey).neq('status', 'cancelled').order('sequence_number', { ascending: true });
  if (response.error) throw response.error;
  let programRows = (response.data ?? []).filter(programWorkoutOnHome);
  const activeStandalone = activeRow?.standalone_owner_id ? activeRow : null;
  // A running workout planned for another date is still the first page of today.
  if (activeRow && !activeStandalone && !programRows.some((row) => row.id === activeRow.id)) programRows = [activeRow, ...programRows];
  // #223: the next workout moves up to the day of a skipped one, and the day then belongs to it.
  if (programRows.some((row) => row.status !== 'skipped')) programRows = programRows.filter((row) => row.status !== 'skipped');
  let recoveryRow = null;
  if (programRows.length === 0 && dateKey === toDateKey(new Date())) {
    // #117: only a workout the user simply did not do comes back as «Пропущенная тренировка».
    // One they skipped on purpose («Пропустить» in the program schedule) is settled and stays in history.
    const recoveryResponse = await supabase
      .from('scheduled_workouts')
      .select('id, user_program_id, workout_name, scheduled_date, status, sequence_number, user_programs!inner(status)')
      .lt('scheduled_date', dateKey)
      .eq('status', 'scheduled')
      .eq('user_programs.status', 'active')
      .order('scheduled_date', { ascending: true })
      .order('sequence_number', { ascending: true })
      .limit(1);
    if (recoveryResponse.error) throw recoveryResponse.error;
    recoveryRow = recoveryResponse.data?.[0] ?? null;
  }
  const rows = workoutsOfDay(recoveryRow ? [recoveryRow] : programRows, [activeStandalone, ...await standaloneRequest]);
  return Promise.all(rows.map((row) => loadWorkoutCard(row, { active: row.id === activeRow?.id, paused: row.id === activeRow?.id && Boolean(activeRows[0].paused_at), recovery: row === recoveryRow })));
}

// A day without workouts. One shared list, so «nothing loaded» does not look like a new list on every render.
const NO_WORKOUTS = [];

export function HomeScreen({ menuOpen, onOpenMenu, onCloseMenu, onOpenWorkout, workoutDates = [], todaysWorkout = null, nutritionPlan = null, refreshKey = 0 }) {
  const today = useDeviceDate();
  const todayKey = toDateKey(today);
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [selectionPinned, setSelectionPinned] = useState(false);
  const [calendarRows, setCalendarRows] = useState([]);
  const [standaloneWorkoutDates, setStandaloneWorkoutDates] = useState([]);
  const [calendarStatus, setCalendarStatus] = useState('loading');
  const [loadedWorkouts, setLoadedWorkouts] = useState(NO_WORKOUTS);
  const [loadedWorkoutDateKey, setLoadedWorkoutDateKey] = useState(null);
  const [workoutStatus, setWorkoutStatus] = useState('loading');
  const [workoutStatusDateKey, setWorkoutStatusDateKey] = useState(todayKey);
  const [reloadKey, setReloadKey] = useState(0);
  const [scheduleEditor, setScheduleEditor] = useState(null);
  const [scheduleStep, setScheduleStep] = useState('date');
  const [scheduleDate, setScheduleDate] = useState(todayKey);
  const [completionDate, setCompletionDate] = useState(todayKey);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleError, setScheduleError] = useState('');
  // The cards of the days read so far, by date. In state, not in a ref: the day in view is shown
  // from it while rendering. Never changed in place: every change is a new Map.
  const [workoutCache, setWorkoutCache] = useState(() => new Map());

  // #223: after a change of the order the home screen shows today, read again from the plan.
  const order = useWorkoutOrder(async () => {
    setWorkoutCache(new Map());
    const cards = await loadDayWorkoutCards(todayKey).catch(() => null);
    if (cards) setWorkoutCache((cache) => new Map(cache).set(todayKey, cards));
    setSelectionPinned(false); setSelectedDateKey(todayKey); setReloadKey((value) => value + 1);
  }, { onOpenWorkout });

  // Midnight has passed, or the chosen day was let go: the day in view is today again.
  const todayOrPinChanged = useChanged(todayKey, selectionPinned);
  if (todayOrPinChanged && !selectionPinned) setSelectedDateKey(todayKey);
  useEffect(() => { document.body.style.overflow = scheduleEditor || order.sheet ? 'hidden' : ''; return () => { document.body.style.overflow = ''; }; }, [scheduleEditor, order.sheet]);
  useEffect(() => {
    const refresh = () => { setWorkoutCache(new Map()); setReloadKey((value) => value + 1); };
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', refresh); window.addEventListener('online', refresh); document.addEventListener('visibilitychange', visible);
    return () => { window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', visible); };
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.from('scheduled_workouts').select('scheduled_date, status, user_programs!inner(status)').in('status', ['scheduled', 'completed']).order('scheduled_date', { ascending: true }),
      supabase.from('workout_sessions').select('ended_at, scheduled_workouts!inner(standalone_owner_id)').eq('status', 'completed').not('scheduled_workouts.standalone_owner_id', 'is', null).not('ended_at', 'is', null),
    ]).then(([programResponse, standaloneResponse]) => {
      if (!alive) return;
      if (programResponse.error || standaloneResponse.error) {
        console.error('Unable to load home calendar:', programResponse.error || standaloneResponse.error);
        setCalendarStatus('error');
        return;
      }
      setCalendarRows((programResponse.data ?? []).filter(programWorkoutOnHome));
      setStandaloneWorkoutDates((standaloneResponse.data ?? []).map((row) => toDateKey(new Date(row.ended_at))).filter(Boolean));
      setCalendarStatus('success');
    });
    return () => { alive = false; };
  }, [reloadKey, refreshKey]);

  // What the «Тренировка» card shows of a day: the cards read earlier, or nothing yet.
  function showKnownWorkouts(dateKey) {
    if (workoutCache.has(dateKey)) { setLoadedWorkouts(workoutCache.get(dateKey) ?? NO_WORKOUTS); setLoadedWorkoutDateKey(dateKey); return true; }
    setLoadedWorkouts(NO_WORKOUTS); setLoadedWorkoutDateKey(null);
    return false;
  }
  // Another day, or the same one asked again: a day read earlier shows at once and is read anew behind it.
  const dayRequestChanged = useChanged(selectedDateKey, reloadKey, refreshKey);
  if (dayRequestChanged) {
    setWorkoutStatusDateKey(selectedDateKey);
    setWorkoutStatus(showKnownWorkouts(selectedDateKey) ? 'success' : 'loading');
  }
  const showFailedDay = useEffectEvent((dateKey) => { showKnownWorkouts(dateKey); setWorkoutStatus('error'); });

  useEffect(() => {
    let alive = true;
    loadDayWorkoutCards(selectedDateKey).then((cards) => {
      if (!alive) return;
      setWorkoutCache((cache) => new Map(cache).set(selectedDateKey, cards)); setLoadedWorkouts(cards); setLoadedWorkoutDateKey(selectedDateKey); setWorkoutStatus('success');
    }).catch((error) => {
      console.error(`Unable to load home workout for ${selectedDateKey}:`, error);
      if (alive) showFailedDay(selectedDateKey);
    });
    return () => { alive = false; };
  }, [selectedDateKey, reloadKey, refreshKey]);

  const selectedDate = useMemo(() => dateFromKey(selectedDateKey), [selectedDateKey]);
  const isTodaySelected = selectedDateKey === todayKey;
  // #237: counted from todayKey, so a workout nobody did loses its dot when its day is over.
  const effectiveWorkoutDates = useMemo(() => [...new Set([...workoutDates, ...calendarWorkoutDates(calendarRows, todayKey), ...standaloneWorkoutDates])], [workoutDates, calendarRows, todayKey, standaloneWorkoutDates]);
  const loadedForSelectedDate = loadedWorkoutDateKey === selectedDateKey ? loadedWorkouts : NO_WORKOUTS;
  const propTodayWorkout = isTodaySelected ? todaysWorkout : null;
  const effectiveWorkouts = useMemo(() => (propTodayWorkout ? [propTodayWorkout] : loadedForSelectedDate), [propTodayWorkout, loadedForSelectedDate]);
  // #142: the page of the card starts over when the date or the list of its workouts changes.
  const summaryKey = `${selectedDateKey}:${effectiveWorkouts.map((item) => item.id).join(',')}`;
  const effectiveWorkoutStatus = propTodayWorkout ? 'success' : (workoutStatusDateKey === selectedDateKey ? workoutStatus : 'loading');
  const hasRefreshError = calendarStatus === 'error' || (effectiveWorkoutStatus === 'error' && effectiveWorkouts.length > 0);

  function selectDate(value) { setSelectedDateKey(value); setSelectionPinned(value !== todayKey); }
  function retryHomeData() { setWorkoutCache((cache) => { const rest = new Map(cache); rest.delete(selectedDateKey); return rest; }); setReloadKey((value) => value + 1); }
  // `workout` is the one on the page of the card in view (#142).
  function openScheduleEditor(workout) {
    if (!workout?.editable) return;
    const originalDate = workout.scheduledDate || selectedDateKey;
    setScheduleEditor({ workout, originalDate });
    setScheduleStep('date');
    setScheduleDate(originalDate < todayKey ? todayKey : originalDate);
    setCompletionDate(originalDate <= todayKey ? originalDate : todayKey);
    setScheduleError('');
  }
  function closeScheduleEditor() { if (scheduleSaving) return; setScheduleEditor(null); setScheduleError(''); setScheduleStep('date'); }
  async function applyScheduleScope(scope) {
    if (!scheduleEditor || scheduleSaving) return;
    setScheduleSaving(true); setScheduleError('');
    try {
      await moveWorkoutToDate(scheduleEditor.workout.id, scheduleDate, scope, todayKey);
      setWorkoutCache(new Map());
      setScheduleEditor(null); setScheduleStep('date'); setSelectionPinned(scheduleDate !== todayKey); setSelectedDateKey(scheduleDate); setReloadKey((value) => value + 1);
    } catch (error) {
      setScheduleError(error?.message || 'Не удалось изменить расписание.');
    } finally { setScheduleSaving(false); }
  }

  async function completeFromHome() {
    if (!scheduleEditor || scheduleSaving || !['scheduled', 'skipped'].includes(scheduleEditor.workout.status)) return;
    if (!completionDate || completionDate > todayKey) {
      setScheduleError('Выберите дату выполнения не позднее сегодняшнего дня.');
      return;
    }
    setScheduleSaving(true);
    setScheduleError('');
    try {
      const finished = await markScheduledWorkoutCompleted(scheduleEditor.workout.id, completionDate);
      setWorkoutCache(new Map());
      setScheduleEditor(null);
      setScheduleStep('date');
      setSelectionPinned(completionDate !== todayKey);
      setSelectedDateKey(completionDate);
      setReloadKey(value => value + 1);
      if (finished?.workout?.id) onOpenWorkout?.(finished.workout.id);
    } catch (error) {
      setScheduleError(error?.message || 'Не удалось отметить тренировку выполненной.');
    } finally {
      setScheduleSaving(false);
    }
  }

  return <div className={`phone${menuOpen ? ' menu-open' : ''}`}><Header menuOpen={menuOpen} onOpenMenu={onOpenMenu} /><main className="content"><PromoBanner />{hasRefreshError && <section className="home-data-alert" role="alert"><div><strong>Не удалось обновить данные</strong><span>Проверьте соединение. Ниже показана последняя успешная версия данных для выбранной даты.</span></div><button type="button" onClick={retryHomeData}>Повторить</button></section>}<CalendarCard today={today} selectedDateKey={selectedDateKey} workoutDates={effectiveWorkoutDates} onSelectDate={selectDate} /><StandaloneWorkoutLauncher onOpenWorkout={onOpenWorkout} /><DailySummary key={summaryKey} date={selectedDate} isToday={isTodaySelected} workouts={effectiveWorkouts} workoutStatus={effectiveWorkoutStatus} nutritionPlan={nutritionPlan} onOpenWorkout={onOpenWorkout} onRetry={retryHomeData} onEditWorkout={openScheduleEditor} todayKey={todayKey} onChooseOther={(workout) => order.openToday(workout.planned, workout.plan)} onDoToday={(workout) => order.doToday(workout.planned, workout.plan)} orderBusy={order.busy} /></main><Drawer onCloseMenu={onCloseMenu} /><WorkoutOrderLayer order={order} noticeAtTop />{scheduleEditor && <ScheduleEditModal workout={scheduleEditor.workout} currentDateKey={scheduleEditor.originalDate} todayKey={todayKey} newDate={scheduleDate} completionDate={completionDate} step={scheduleStep} saving={scheduleSaving} error={scheduleError} onDateChange={(value) => { setScheduleDate(value); setScheduleError(''); }} onCompletionDateChange={(value) => { setCompletionDate(value); setScheduleError(''); }} onBeginCompletion={() => { setScheduleStep('complete'); setScheduleError(''); }} onConfirmCompletion={completeFromHome} onNext={() => { setScheduleError(''); setScheduleStep('scope'); }} onChooseScope={applyScheduleScope} onBack={() => { setScheduleError(''); setScheduleStep('date'); }} onClose={closeScheduleEditor} />}</div>;
}
