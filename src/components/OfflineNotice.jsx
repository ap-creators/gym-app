import { useOffline } from '../lib/connection.js';
import '../offline-notice.css';

function NoConnectionIcon() {
  return <svg className="offline-notice-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7.2 18.5h9.3a4 4 0 0 0 2.3-7.3" />
    <path d="M16.2 9.1A5.5 5.5 0 0 0 8 7.4" />
    <path d="M6 9.6a4.5 4.5 0 0 0 1.2 8.9" />
    <path d="M4 4l16 16" />
  </svg>;
}

/** Issue #207: says plainly that the screen shows what the phone kept, not what the server says now. */
export function OfflineNotice() {
  const offline = useOffline();
  if (!offline) return null;
  return <div className="offline-notice" role="status"><NoConnectionIcon /><span>Нет сети</span></div>;
}
