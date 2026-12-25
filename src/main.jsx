import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { AppErrorBoundary } from './components/AppErrorBoundary.jsx';
import { installErrorReporting } from './lib/errorReports.js';
import { supabase } from './lib/supabase.js';
import { installPortraitLock } from './lib/portraitLock.js';
import { registerAppShell } from './lib/appShell.js';
import './styles.css';
import './auth.css';
import './training-icon-tabs.css';
import './training-icon-tabs-adjustments.css';
import './create-program-schedule-scroll-fix.css';
import './workout-session-figma.css';
import './catalog-programs-polish.css';
import './nutrition-catalog-controls.css';
import './design-system.css';
import './design-system-audit.css';
import './bottom-navigation.css';
import './ui-layout-audit.css';
import './nutrition-standard.css';
import './training-program-polish.css';
import './program-ui-refresh.css';
import './november-card-navigation-refinements.css';
import './nutrition-card-alignment.css';
import './training-catalog-standards.css';
import './home-summary.css';
import './home-workout-done.css';
import './home-workout-carousel.css';
import './home-calendar-dark.css';
import './home-banner-swipe.css';
import './navigation-dark-highlight.css';
import './program-footer-dark.css';
import './join-program-dark.css';
import './create-program-dark.css';
import './portrait-lock.css';
import './type-scale.css';
import './control-sizes.css';

// Before the first render, so a phone already on its side opens the app upright (#102).
installPortraitLock();

// Errors reach the developer by themselves (#213). A local build reports nothing.
const build = import.meta.env.VITE_APP_BUILD_ID || '';
installErrorReporting({
  build,
  send: build && build !== 'dev' && supabase
    ? async (report) => !(await supabase.rpc('report_client_error', { p_report: report })).error
    : null,
});

// The app's files are kept on the phone, so it opens without a connection (#207). A local build keeps nothing.
if (build && build !== 'dev') registerAppShell();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
