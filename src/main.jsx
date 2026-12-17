import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { installPortraitLock } from './lib/portraitLock.js';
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

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
