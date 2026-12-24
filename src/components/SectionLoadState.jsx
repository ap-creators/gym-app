import '../section-on-demand.css';

// What stands in the place of a section loaded on demand (#212) until its file arrives, and when
// it did not arrive. The loading is in src/lib/onDemandSection.jsx.
export function SectionLoading() {
  return <main className="section-loading" role="status" aria-live="polite">
    <div className="section-loading-spinner" aria-hidden="true" />
    <span>Загружаем раздел…</span>
  </main>;
}

export function SectionLoadFailed({ retrying, onRetry }) {
  return <main className="section-load-failed" role="alert">
    <svg className="section-load-failed-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.2M12 16.3h.01" />
    </svg>
    <h1>Раздел не загрузился</h1>
    <p>Проверьте интернет и повторите.</p>
    <button type="button" className="section-load-retry" disabled={retrying} onClick={onRetry}>{retrying ? 'Загружаем…' : 'Повторить'}</button>
  </main>;
}
