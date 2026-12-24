import { useEffect, useState } from 'react';
import { knownPhotoUrl, loadPhotoUrl } from '../../lib/progressPhotoFiles.js';
import { supabase } from '../../lib/supabase.js';

// A progress photo on the screen (#204). Its picture is a file: the phone keeps the ones it has
// shown, the rest come from the storage of the server, one request a picture. Until the file is
// here its place pulses softly; a file that did not come says so and is asked for again when the
// network returns or the person comes back to the app.
// The caller gives `key={photo.id}`: another picture is another component.
export function ProgressPhoto({ photo, alt }) {
  const [src, setSrc] = useState(() => knownPhotoUrl(photo.id));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (src) return undefined;
    let closed = false;
    const load = () => loadPhotoUrl(photo, { client: supabase }).then((url) => {
      if (closed) return;
      setSrc(url);
      setFailed(false);
    }).catch(() => { if (!closed) setFailed(true); });
    const again = () => { if (document.visibilityState !== 'hidden') load(); };
    load();
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      closed = true;
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [photo, src]);
  if (src) return <img src={src} alt={alt} />;
  if (failed) return <span className="statistics-photo-failed">Не загрузилось</span>;
  return <span className="statistics-photo-loading" role="status" aria-label={`Загружаем фото: ${alt}`} />;
}
