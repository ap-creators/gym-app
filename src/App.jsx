import { useCallback, useEffect, useMemo, useState } from 'react';
import './components/AccountScreen.styles.js';
import { AuthScreen } from './components/AuthScreen.jsx';
import './components/CreateProgramScreen.styles.js';
import { ExercisesScreen } from './components/ExercisesScreen.jsx';
import { HomeScreen } from './components/HomeScreen.jsx';
import './components/MenuScreens.styles.js';
import './components/NutritionScreen.styles.js';
import './components/SettingsScreen.styles.js';
import './components/SportPitScreen.styles.js';
import './components/StatisticsScreen.styles.js';
import { WorkoutSessionScreen } from './components/WorkoutSessionScreen.jsx';
import { BottomNavigation } from './components/BottomNavigation.jsx';
import { PullToRefresh } from './components/PullToRefresh.jsx';
import { AppUpdateNotice } from './components/AppUpdateNotice.jsx';
import { OfflineNotice } from './components/OfflineNotice.jsx';
import { AppErrorBoundary } from './components/AppErrorBoundary.jsx';
import { setErrorScreen } from './lib/errorReports.js';
import { useSwipeBackNavigation } from './lib/swipeBackNavigation.js';
import { restoreSession } from './lib/requestResilience.js';
import { forgetKeptReads, isSupabaseConfigured, isSupabaseReachable, readStoredSession, setOfflinePerson, supabase } from './lib/supabase.js';
import { connection, useOffline, useUnreachable } from './lib/connection.js';
import { loadSubscriptionState } from './lib/subscription.js';
import { incomingProgramShareCode } from './lib/programSharing.js';
import { useChanged } from './lib/useChanged.js';
import { programDraftKey, readProgramDraft, clearProgramDraft, hasProgramDraftProgress } from './lib/programDraft.js';
import { applyTheme } from './lib/appearance.js';
import { onDemand, preloadWhenIdle } from './lib/onDemandSection.jsx';
import './program-create-choice.css';

// Issue #212: the start file holds «Главная», «Тренировки» and the running workout. These sections come
// as their own files when first opened, and in the background once the app has started. Their
// stylesheets stay in the start file (the `.styles.js` imports above), in the order they always had.
const menuScreens = () => import('./components/MenuScreens.jsx');
const AccountScreen = onDemand(() => import('./components/AccountScreen.jsx').then((file) => file.AccountScreen));
const CreateProgramScreen = onDemand(() => import('./components/CreateProgramScreen.jsx').then((file) => file.CreateProgramScreen));
const FaqScreen = onDemand(() => menuScreens().then((file) => file.FaqScreen));
const PlanScreen = onDemand(() => menuScreens().then((file) => file.PlanScreen));
const PrivacyPolicyScreen = onDemand(() => menuScreens().then((file) => file.PrivacyPolicyScreen));
const SupportScreen = onDemand(() => menuScreens().then((file) => file.SupportScreen));
const NutritionScreen = onDemand(() => import('./components/NutritionScreen.jsx').then((file) => file.NutritionScreen));
const SettingsScreen = onDemand(() => import('./components/SettingsScreen.jsx').then((file) => file.SettingsScreen));
const SportPitScreen = onDemand(() => import('./components/SportPitScreen.jsx').then((file) => file.SportPitScreen));
const StatisticsScreen = onDemand(() => import('./components/StatisticsScreen.jsx').then((file) => file.StatisticsScreen));
// The bottom navigation first: these are a tap away from any screen.
const ON_DEMAND_SECTIONS = [StatisticsScreen, NutritionScreen, SportPitScreen, CreateProgramScreen, AccountScreen, SettingsScreen, FaqScreen, PlanScreen, PrivacyPolicyScreen, SupportScreen];

const BOTTOM_NAV_SCREENS = ['training', 'statistics', 'home', 'nutrition', 'sportpit'];
// Issue #207. With a session stored on the phone the app does not wait long for the server to
// confirm it: it opens for that person with what was kept from before, and asks again by itself.
const STORED_SESSION_PATIENCE_MS = 5000;
const CONFIRM_SESSION_AGAIN_MS = 15000;
const waitFor = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const UTILITY_SCREENS = ['settings', 'plan', 'privacy', 'support', 'faq'];

function isPasswordRecoveryUrl() {
  if (typeof window === 'undefined') return false;
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const searchParams = new URLSearchParams(window.location.search);
  return hashParams.get('type') === 'recovery' || searchParams.get('type') === 'recovery';
}

function applyCachedAppearance() {
  try {
    const cached = JSON.parse(localStorage.getItem('gym:user-settings') || '{}');
    if (cached.theme) applyTheme(cached.theme);
    if (cached.language) document.documentElement.lang = cached.language;
  } catch {}
}

function toNutritionPlan(row) {
  if (!row?.is_active) return null;
  return { calories: row.calories, protein: row.protein_g, fat: row.fat_g, carbs: row.carbs_g };
}

function LoadingScreen() {
  return <main className="auth-loading" aria-live="polite"><div className="auth-spinner" aria-hidden="true" /><span>Проверяем сессию…</span></main>;
}

function ConnectionErrorScreen({ retrying, onRetry }) {
  return <main className="auth-shell"><section className="auth-card" role="alert"><div className="auth-brand">GYM</div><h1>Нет связи с сервером</h1><p className="auth-subtitle">Проверьте интернет и повторите.</p><div className="auth-form"><button className="auth-submit" type="button" disabled={retrying} onClick={onRetry}>{retrying ? 'Проверяем…' : 'Повторить'}</button></div></section></main>;
}

export default function App() {
  useSwipeBackNavigation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeScreen, setActiveScreen] = useState(() => incomingProgramShareCode() ? 'training' : 'home');
  const [accountReturnScreen, setAccountReturnScreen] = useState('home');
  const [utilityReturnScreen, setUtilityReturnScreen] = useState('home');
  const [reopenMenuOnUtilityBack, setReopenMenuOnUtilityBack] = useState(false);
  const [settingsReturnScreen, setSettingsReturnScreen] = useState('account');
  const [reopenMenuOnSettingsBack, setReopenMenuOnSettingsBack] = useState(false);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [nutritionPlan, setNutritionPlan] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [sessionUnreachable, setSessionUnreachable] = useState(false);
  // The app is open on the session stored on the phone; the server has not confirmed it yet (#207).
  const [sessionUnconfirmed, setSessionUnconfirmed] = useState(false);
  const [sessionRetrying, setSessionRetrying] = useState(false);
  const [signOutLoading, setSignOutLoading] = useState(false);
  const [passwordRecoveryActive, setPasswordRecoveryActive] = useState(isPasswordRecoveryUrl);
  const [editingProgramId, setEditingProgramId] = useState(null);
  const [launchingProgramId, setLaunchingProgramId] = useState(null);
  const [workoutScheduledId, setWorkoutScheduledId] = useState(null);
  const [trainingInitialTab, setTrainingInitialTab] = useState(() => incomingProgramShareCode() ? 'received' : 'recommendations');
  const [trainingRefreshKey, setTrainingRefreshKey] = useState(0);
  const [pullRefreshKey, setPullRefreshKey] = useState(0);
  // Grows when the connection is back: what was read from the phone is read from the server again (#207).
  const [reconnectKey, setReconnectKey] = useState(0);
  const [draftChoiceOpen, setDraftChoiceOpen] = useState(false);
  const [draftChoiceError, setDraftChoiceError] = useState('');
  const [draftChoiceValid, setDraftChoiceValid] = useState(false);

  const user = session?.user ?? null;
  // An error report names the screen it happened on (#213). Set while rendering, not in an effect:
  // a screen that fails to render never reaches its effects.
  setErrorScreen(session ? activeScreen : 'auth');
  const userId = user?.id ?? null;

  useEffect(() => { applyCachedAppearance(); }, []);
  // Once a person is signed in and the first screen stands, the other sections are fetched in the
  // background: a tap opens them at once, and a weak network later has nothing left to break (#212).
  const signedIn = Boolean(userId);
  useEffect(() => (signedIn ? preloadWhenIdle(ON_DEMAND_SECTIONS) : undefined), [signedIn]);

  // Signed in through an invitation link: the app opens on «Получить».
  const userChanged = useChanged(userId);
  if (userChanged && userId && incomingProgramShareCode()) {
    setTrainingInitialTab('received');
    setActiveScreen('training');
  }
  // Signed out: nothing of the person before stays on screen.
  if (userChanged && !userId) { setProfile(null); setSubscription(null); setNutritionPlan(null); }

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;
    let active = true;
    let serverHasSpoken = false;
    const stored = readStoredSession();
    const restoring = restoreSession(supabase.auth.getSession());
    // A connection that neither answers nor fails must not hold a known person on «Проверяем сессию…».
    const answer = stored ? Promise.race([restoring, waitFor(STORED_SESSION_PATIENCE_MS).then(() => ({ session: null, unreachable: true }))]) : restoring;
    answer.then(({ session: restored, unreachable }) => {
      if (!active || serverHasSpoken) return;
      if (unreachable && stored) {
        // Without a connection the person is not sent to «Нет связи с сервером»: the app opens with
        // what the phone kept. The server's word, when it comes, arrives through the listener below.
        setOfflinePerson(stored.user.id);
        connection.setStale(true);
        setSessionUnconfirmed(true);
        setSession(stored);
        setAuthReady(true);
        return;
      }
      if (unreachable) { setSessionUnreachable(true); return; }
      setSession(restored);
      setAuthReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      // A refresh that failed on the network arrives here as an empty initial
      // session. restoreSession above decides what that means, this is no sign-out.
      if (event === 'INITIAL_SESSION' && !nextSession) return;
      if (event === 'PASSWORD_RECOVERY') setPasswordRecoveryActive(true);
      if (event === 'SIGNED_OUT') setPasswordRecoveryActive(false);
      setSessionUnreachable(false);
      // The server has spoken: its session replaces the stored one.
      serverHasSpoken = true;
      setOfflinePerson(null);
      connection.setStale(false);
      setSessionUnconfirmed(false);
      setSession(nextSession ?? null);
      setAuthReady(true);
      if (!nextSession) {
        // Nothing of the person stays on the phone.
        void forgetKeptReads();
        setProfile(null);
        setNutritionPlan(null);
        setSubscription(null);
        setMenuOpen(false);
        setEditingProgramId(null);
        setLaunchingProgramId(null);
        setWorkoutScheduledId(null);
        setTrainingInitialTab('recommendations');
        setActiveScreen('home');
        setAccountReturnScreen('home');
        setUtilityReturnScreen('home');
        setReopenMenuOnUtilityBack(false);
        setSettingsReturnScreen('account');
        setReopenMenuOnSettingsBack(false);
      }
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  async function retrySessionRestore() {
    setSessionRetrying(true);
    // auth-js answers with the failed token refresh for a minute without sending a
    // request, so only a new page really retries. On a dead network that page would
    // be the browser's own error screen, which is why the server is checked first.
    if (await isSupabaseReachable()) { window.location.reload(); return; }
    setSessionRetrying(false);
  }

  useEffect(() => {
    if (!sessionUnreachable) return undefined;
    window.addEventListener('online', retrySessionRestore);
    return () => window.removeEventListener('online', retrySessionRestore);
  }, [sessionUnreachable]);

  // The server answers again while the app is open on the stored session: ask it to confirm.
  // A confirmed or ended session comes through the listener above; here only the asking is repeated.
  const unreachable = useUnreachable();
  useEffect(() => {
    if (!sessionUnconfirmed || unreachable) return undefined;
    let active = true;
    let timer;
    async function confirm() {
      const { session: confirmed, unreachable: stillUnconfirmed } = await restoreSession(supabase.auth.getSession());
      if (!active) return;
      if (stillUnconfirmed) { timer = window.setTimeout(confirm, CONFIRM_SESSION_AGAIN_MS); return; }
      setOfflinePerson(null);
      connection.setStale(false);
      setSessionUnconfirmed(false);
      setSession(confirmed);
      if (!confirmed) void forgetKeptReads();
    }
    confirm();
    return () => { active = false; window.clearTimeout(timer); };
  }, [sessionUnconfirmed, unreachable]);

  // When the connection is back, the kept data gives way to the server's: the person's profile,
  // plan and numbers of the day, and the screens of the bottom navigation. A form that is being
  // filled in on another screen is left alone.
  const offline = useOffline();
  const offlineChanged = useChanged(offline);
  if (offlineChanged && !offline) {
    setReconnectKey((value) => value + 1);
    if (BOTTOM_NAV_SCREENS.includes(activeScreen)) setPullRefreshKey((value) => value + 1);
  }

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    async function loadProfile() {
      const { data, error } = await supabase.from('profiles').select('id, display_name, phone, birth_date, height_cm, weight_kg, sex, activity_level, avatar_url, plan_code, created_at').eq('id', userId).single();
      if (!active) return;
      if (error) { console.error('Unable to load profile:', error); setProfile(null); return; }
      setProfile(data);
    }
    loadProfile();
    return () => { active = false; };
  }, [userId, reconnectKey]);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    loadSubscriptionState(profile?.plan_code || 'free').then((value) => {
      if (active) setSubscription(value);
    });
    return () => { active = false; };
  }, [userId, profile?.plan_code, reconnectKey]);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    async function loadNutrition() {
      const { data, error } = await supabase.from('nutrition_targets').select('calories, protein_g, fat_g, carbs_g, is_active').eq('user_id', userId).maybeSingle();
      if (!active) return;
      if (error) { console.error('Unable to load nutrition target:', error); return; }
      setNutritionPlan(toNutritionPlan(data));
    }
    function handleNutrition(event) { if (active) setNutritionPlan(toNutritionPlan({ ...event.detail, is_active: true })); }
    loadNutrition();
    window.addEventListener('gym-nutrition-updated', handleNutrition);
    return () => { active = false; window.removeEventListener('gym-nutrition-updated', handleNutrition); };
  }, [userId, reconnectKey]);

  const closeUtilityScreen = useCallback(() => {
    const target = utilityReturnScreen || 'home';
    setActiveScreen(target);
    if (reopenMenuOnUtilityBack && target === 'home') window.setTimeout(() => setMenuOpen(true), 0);
    setReopenMenuOnUtilityBack(false);
  }, [utilityReturnScreen, reopenMenuOnUtilityBack]);

  const closeSettingsScreen = useCallback(() => {
    const target = settingsReturnScreen || 'account';
    setActiveScreen(target);
    if (reopenMenuOnSettingsBack && target === 'home') window.setTimeout(() => setMenuOpen(true), 0);
    setReopenMenuOnSettingsBack(false);
  }, [settingsReturnScreen, reopenMenuOnSettingsBack]);

  function openUtilityFromMenu(screen) {
    setMenuOpen(false);
    if (screen === 'settings') {
      setSettingsReturnScreen('home');
      setReopenMenuOnSettingsBack(true);
    } else {
      setUtilityReturnScreen('home');
      setReopenMenuOnUtilityBack(true);
    }
    setActiveScreen(screen);
  }

  function openSettingsFromAccount() {
    setSettingsReturnScreen('account');
    setReopenMenuOnSettingsBack(false);
    setActiveScreen('settings');
  }

  function openPlanFromSettings() {
    setUtilityReturnScreen('settings');
    setReopenMenuOnUtilityBack(false);
    setActiveScreen('plan');
  }

  async function shareApp() {
    setMenuOpen(false);
    const shareData = {
      title: 'GYM',
      text: 'Попробуй приложение GYM для тренировок и отслеживания прогресса.',
      url: window.location.origin + (import.meta.env.BASE_URL || '/'),
    };
    try {
      if (navigator.share) await navigator.share(shareData);
      else {
        await navigator.clipboard.writeText(shareData.url);
        window.alert('Ссылка на приложение скопирована.');
      }
    } catch (error) {
      if (error?.name !== 'AbortError') console.error('Unable to share app:', error);
    }
  }

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key !== 'Escape') return;
      if (draftChoiceOpen) { setDraftChoiceOpen(false); return; }
      setMenuOpen(false);
      if (activeScreen === 'settings') { closeSettingsScreen(); return; }
      if (UTILITY_SCREENS.includes(activeScreen)) { closeUtilityScreen(); return; }
      setActiveScreen((current) => {
        if (current === 'account') return accountReturnScreen || 'home';
        if (current === 'create-program') {
          setEditingProgramId(null);
          setLaunchingProgramId(null);
          return 'training';
        }
        if (current === 'workout-session') return current;
        return current;
      });
    }

    function handleDocumentClick(event) {
      const drawerLink = event.target.closest('.drawer-link');
      if (drawerLink) {
        const label = drawerLink.textContent.trim();
        const actions = {
          'Подписка': 'plan',
          'Настройки': 'settings',
          'Политика конфиденциальности': 'privacy',
          'Поддержка': 'support',
          'Частые вопросы': 'faq',
        };
        if (label === 'Рассказать о приложении') { shareApp(); return; }
        if (actions[label]) { openUtilityFromMenu(actions[label]); return; }
      }

      if (userId && event.target.closest('.profile-btn')) {
        setMenuOpen(false);
        setAccountReturnScreen(['account', ...UTILITY_SCREENS].includes(activeScreen) ? accountReturnScreen : activeScreen);
        setActiveScreen('account');
        return;
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('click', handleDocumentClick);
    return () => { document.removeEventListener('keydown', handleKeyDown); document.removeEventListener('click', handleDocumentClick); };
  }, [userId, activeScreen, accountReturnScreen, closeUtilityScreen, closeSettingsScreen, draftChoiceOpen]);

  const authConfigError = useMemo(() => {
    if (isSupabaseConfigured) return null;
    return 'Supabase не настроен: отсутствуют VITE_SUPABASE_URL или VITE_SUPABASE_PUBLISHABLE_KEY.';
  }, []);

  async function handleSignOut() {
    setSignOutLoading(true);
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) { console.error('Unable to sign out:', error); setSignOutLoading(false); return; }
    setSignOutLoading(false);
    setEditingProgramId(null);
    setLaunchingProgramId(null);
    setWorkoutScheduledId(null);
    setActiveScreen('home');
  }

  function handleBottomNavigate(nextScreen) {
    if (!BOTTOM_NAV_SCREENS.includes(nextScreen)) return;
    setMenuOpen(false);
    setEditingProgramId(null);
    setLaunchingProgramId(null);
    setWorkoutScheduledId(null);
    setActiveScreen(nextScreen);
  }

  function enterCreateProgram() {
    setDraftChoiceOpen(false);
    setDraftChoiceError('');
    setMenuOpen(false);
    setEditingProgramId(null);
    setLaunchingProgramId(null);
    setWorkoutScheduledId(null);
    setActiveScreen('create-program');
  }

  function openCreateProgram() {
    const key = programDraftKey(userId);
    if (!key) { enterCreateProgram(); return; }
    try {
      if (!localStorage.getItem(key)) { enterCreateProgram(); return; }
      // Read and validate before offering restoration. Existing data remains
      // untouched until the user explicitly chooses "Начать заново".
      const existing = readProgramDraft(localStorage, key);
      const hasProgress = hasProgramDraftProgress(existing);
      setDraftChoiceValid(hasProgress);
      setDraftChoiceError('');
      setDraftChoiceOpen(hasProgress);
      if (!hasProgress) enterCreateProgram();
    } catch {
      setDraftChoiceValid(false);
      setDraftChoiceError('Черновик не удалось прочитать. Можно удалить его и начать новую программу.');
      setDraftChoiceOpen(true);
    }
  }

  function startFreshProgram() {
    try {
      clearProgramDraft(localStorage, programDraftKey(userId));
    } catch {
      setDraftChoiceError('Не удалось удалить черновик. Проверьте доступ к хранилищу устройства.');
      return;
    }
    enterCreateProgram();
  }
  function openProgramEditor(programId) {
    setMenuOpen(false); setTrainingInitialTab('your-programs'); setLaunchingProgramId(null); setWorkoutScheduledId(null); setEditingProgramId(programId); setActiveScreen('create-program');
  }
  function openProgramLauncher(programId) {
    setMenuOpen(false); setTrainingInitialTab('your-programs'); setEditingProgramId(null); setWorkoutScheduledId(null); setLaunchingProgramId(programId); setActiveScreen('create-program');
  }
  function openWorkout(scheduledWorkoutId) {
    setMenuOpen(false); setWorkoutScheduledId(scheduledWorkoutId); setActiveScreen('workout-session');
  }
  function finishProgramSave() {
    setEditingProgramId(null); setLaunchingProgramId(null); setTrainingInitialTab('your-programs'); setTrainingRefreshKey((value) => value + 1); setActiveScreen('training');
  }
  function closeWorkoutToHome() {
    setWorkoutScheduledId(null);
    setActiveScreen('home');
  }

  function refreshActiveScreen() {
    // A real data-completion event keeps SportPit held until Supabase responds;
    // other screens use a short minimum hold while their views reload.
    if (activeScreen !== 'sportpit' && activeScreen !== 'nutrition') {
      setPullRefreshKey(value => value + 1);
      return new Promise(resolve => window.setTimeout(resolve, 800));
    }
    const expectedKey = pullRefreshKey + 1;
    const completionEvent = activeScreen === 'sportpit'
      ? 'gym-sportpit-refresh-complete'
      : 'gym-nutrition-refresh-complete';
    return new Promise(resolve => {
      let finished = false;
      const earliest = new Promise(done => window.setTimeout(done, 650));
      const finish = () => {
        if (finished) return;
        finished = true;
        window.removeEventListener(completionEvent, handleComplete);
        window.clearTimeout(timeout);
        earliest.then(resolve);
      };
      const handleComplete = event => {
        if (event.detail?.refreshKey === expectedKey) finish();
      };
      window.addEventListener(completionEvent, handleComplete);
      const timeout = window.setTimeout(finish, 12000);
      setPullRefreshKey(value => value + 1);
    });
  }

  function renderActiveScreen() {
    if (activeScreen === 'settings') {
      return <SettingsScreen refreshKey={pullRefreshKey} user={user} planCode={subscription?.planCode || profile?.plan_code || 'free'} onBack={closeSettingsScreen} onOpenPlan={openPlanFromSettings} />;
    }
    if (activeScreen === 'plan') return <PlanScreen subscription={subscription} planCode={subscription?.planCode || profile?.plan_code || 'free'} onBack={closeUtilityScreen} />;
    if (activeScreen === 'privacy') return <PrivacyPolicyScreen onBack={closeUtilityScreen} />;
    if (activeScreen === 'support') return <SupportScreen user={user} onBack={closeUtilityScreen} />;
    if (activeScreen === 'faq') return <FaqScreen onBack={closeUtilityScreen} />;
    if (activeScreen === 'account') {
      return <AccountScreen refreshKey={pullRefreshKey} user={user} profile={profile} loading={signOutLoading} onBack={() => setActiveScreen(accountReturnScreen || 'home')} onSignOut={handleSignOut} onAccountDeleted={() => setActiveScreen('home')} onProfileUpdated={setProfile} onOpenSettings={openSettingsFromAccount} />;
    }
    if (activeScreen === 'workout-session' && workoutScheduledId) {
      return <WorkoutSessionScreen scheduledWorkoutId={workoutScheduledId} onBack={closeWorkoutToHome} onCompleted={closeWorkoutToHome} onOpenWorkout={openWorkout} />;
    }
    if (activeScreen === 'create-program') {
      return <CreateProgramScreen key={`${userId}:${launchingProgramId ?? editingProgramId ?? 'new'}`} userId={userId} programId={launchingProgramId ?? editingProgramId} launchOnly={Boolean(launchingProgramId)} onBack={() => { setEditingProgramId(null); setLaunchingProgramId(null); setActiveScreen('training'); }} onCreated={finishProgramSave} />;
    }
    if (activeScreen === 'training') {
      return <ExercisesScreen initialTab={trainingInitialTab} refreshKey={trainingRefreshKey + pullRefreshKey} onCreateProgram={openCreateProgram} onEditProgram={openProgramEditor} onStartProgram={openProgramLauncher} onOpenWorkout={openWorkout} />;
    }
    if (activeScreen === 'statistics') return <StatisticsScreen refreshKey={pullRefreshKey} />;
    if (activeScreen === 'nutrition') return <NutritionScreen refreshKey={pullRefreshKey} user={user} profile={profile} />;
    if (activeScreen === 'sportpit') return <SportPitScreen refreshKey={pullRefreshKey} />;
    return <HomeScreen refreshKey={pullRefreshKey} menuOpen={menuOpen} onOpenMenu={() => setMenuOpen(true)} onCloseMenu={() => setMenuOpen(false)} onOpenWorkout={openWorkout} nutritionPlan={nutritionPlan} />;
  }

  if (authConfigError) return <main className="auth-shell"><section className="auth-card"><div className="auth-brand">GYM</div><h1>Ошибка конфигурации</h1><p className="auth-subtitle">{authConfigError}</p></section></main>;
  if (sessionUnreachable) return <ConnectionErrorScreen retrying={sessionRetrying} onRetry={retrySessionRestore} />;
  if (!authReady) return <LoadingScreen />;
  if (passwordRecoveryActive && session) return <AuthScreen recoveryMode onRecoveryComplete={() => setPasswordRecoveryActive(false)} />;
  if (!session) return <AuthScreen />;

  const showBottomNavigation = BOTTOM_NAV_SCREENS.includes(activeScreen);
  return <>
    <AppErrorBoundary resetKey={activeScreen}>{renderActiveScreen()}</AppErrorBoundary>
    {showBottomNavigation && !menuOpen && <BottomNavigation activeScreen={activeScreen} onNavigate={handleBottomNavigate} />}
    <PullToRefresh onRefresh={refreshActiveScreen} disabled={activeScreen === 'workout-session' || menuOpen || draftChoiceOpen} />
    <AppUpdateNotice />
    <OfflineNotice />
    {draftChoiceOpen && <div className="program-draft-choice-overlay" role="presentation">
      <button type="button" className="program-draft-choice-scrim" aria-label="Закрыть выбор черновика" onClick={() => setDraftChoiceOpen(false)} />
      <section className="program-draft-choice-dialog" role="dialog" aria-modal="true" aria-labelledby="program-draft-choice-title" aria-describedby="program-draft-choice-desc">
        <h2 id="program-draft-choice-title">Продолжить создание программы?</h2>
        <p id="program-draft-choice-desc">На этом устройстве есть сохранённый черновик. Продолжить с места остановки или начать заново?</p>
        {draftChoiceError && <p className="program-draft-choice-error" role="alert">{draftChoiceError}</p>}
        <div className="program-draft-choice-actions">
          {draftChoiceValid && <button type="button" className="primary" onClick={enterCreateProgram} autoFocus>Продолжить создание</button>}
          <button type="button" className={draftChoiceValid ? 'secondary' : 'primary'} onClick={startFreshProgram}>Начать заново</button>
          <button type="button" className="cancel" onClick={() => setDraftChoiceOpen(false)}>Отмена</button>
        </div>
      </section>
    </div>}
  </>;
}
