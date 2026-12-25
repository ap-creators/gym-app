import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { AppErrorBoundary } from './components/AppErrorBoundary.jsx';
import { installErrorReporting } from './lib/errorReports.js';
import { supabase } from './lib/supabase.js';
import { installPortraitLock } from './lib/portraitLock.js';
import { registerAppShell } from './lib/appShell.js';
import './styles/index.js';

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
