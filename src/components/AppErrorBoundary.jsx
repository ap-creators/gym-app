import { Component } from 'react';
import { reportError } from '../lib/errorReports.js';
import '../app-error.css';

/** What the user sees instead of a white screen (issue #213). */
export function AppErrorScreen() {
  return <main className="app-error-screen" role="alert">
    <svg className="app-error-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.2M12 16.3h.01" />
    </svg>
    <h1>Что-то пошло не так</h1>
    <p>Сообщение об ошибке уйдёт разработчику само. Перезагрузите приложение, чтобы продолжить.</p>
    <button type="button" className="app-error-reload" onClick={() => window.location.reload()}>Перезагрузить</button>
  </main>;
}

/**
 * An error while a screen renders used to unmount the whole app. The boundary keeps the rest
 * (around a screen: the bottom navigation) and reports the error. `resetKey` is the open screen:
 * going to another one shows it instead of the message.
 */
export class AppErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    reportError(error, { source: 'render', componentStack: info?.componentStack });
  }

  componentDidUpdate(previous) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    return this.state.failed ? <AppErrorScreen /> : this.props.children;
  }
}
