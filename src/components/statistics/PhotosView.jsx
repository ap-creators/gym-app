import { useMemo, useRef, useState } from 'react';
import { keepPhotoFile, newPhotoFileId } from '../../lib/progressPhotoFiles.js';
import { formatDate } from '../../lib/statisticsFormat.js';
import { oldestPhoto, PHOTO_ANGLES, PHOTO_LIMIT } from '../../lib/statisticsOptions.js';
import { dateKey, inBounds } from '../../lib/statisticsPeriods.js';
import { ProgressPhoto } from './ProgressPhoto.jsx';

// The picture a photo is kept as (#204): a JPEG file of at most 900 px on its long side.
async function resizePhoto(file) {
  const source = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const image = await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = source;
  });
  const maxSide = 900;
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The browser made no picture'))), 'image/jpeg', .72);
  });
}

export function PhotosView({ photos, bounds, onSave }) {
  const [photoDate, setPhotoDate] = useState(dateKey(new Date()));
  const [busyAngle, setBusyAngle] = useState('');
  const [error, setError] = useState('');
  // The angle a new photo was asked for when no more fit: the person is offered to replace the oldest one.
  const [offer, setOffer] = useState('');
  const fileInputs = useRef({});
  // «Заменить старое» opens the choice of a file itself; that one tap is let through.
  const agreed = useRef(false);
  const filtered = useMemo(() => photos.filter((item) => inBounds(item.date, bounds)).sort((a, b) => b.date.localeCompare(a.date)), [photos, bounds]);
  const grouped = useMemo(() => { const groups = new Map(); filtered.forEach((photo) => { const group = groups.get(photo.date) || { date: photo.date, byAngle: {} }; group.byAngle[photo.angle || 'front'] = photo; groups.set(photo.date, group); }); return [...groups.values()].sort((a, b) => b.date.localeCompare(a.date)); }, [filtered]);
  // A new photo takes a place; one that replaces the photo of its day and angle does not.
  const full = photos.length >= PHOTO_LIMIT;
  async function addPhoto(angle, file) {
    if (!file || !file.type.startsWith('image/')) return;
    let withoutPrevious = photos.filter((item) => !(item.date === photoDate && (item.angle || 'front') === angle));
    if (withoutPrevious.length >= PHOTO_LIMIT) {
      // Nothing is dropped without the person's word: a file that came without «Заменить старое» only asks.
      const replaced = offer === angle ? oldestPhoto(photos, photoDate, angle) : null;
      if (!replaced) { setError(''); setOffer(angle); return; }
      withoutPrevious = withoutPrevious.filter((item) => item.id !== replaced.id);
    }
    setBusyAngle(angle); setError('');
    try { const picture = await resizePhoto(file); const nextPhoto = { id: newPhotoFileId(), date: photoDate, angle }; await keepPhotoFile(nextPhoto.id, picture); const next = [nextPhoto, ...withoutPrevious].sort((a, b) => b.date.localeCompare(a.date)); onSave(next); setOffer(''); } catch { setError('Не удалось сохранить фото. Попробуйте выбрать файл меньшего размера.'); } finally { setBusyAngle(''); }
  }
  function removePhoto(photo) { setError(''); setOffer(''); onSave(photos.filter((item) => item.id !== photo.id)); }
  // «Добавить» of an empty place when no more photos fit: the offer first, the file after «Заменить старое».
  function askBeforeFile(event, angle) {
    if (agreed.current) { agreed.current = false; return; }
    event.preventDefault(); setError(''); setOffer(angle);
  }
  function replaceOldest() { agreed.current = true; fileInputs.current[offer]?.click(); agreed.current = false; }
  const oldest = offer ? oldestPhoto(photos, photoDate, offer) : null;
  const currentByAngle = Object.fromEntries(PHOTO_ANGLES.map((angle) => [angle.key, photos.find((photo) => photo.date === photoDate && (photo.angle || 'front') === angle.key)]));
  return <><section className="statistics-photo-uploader"><div><span>Фото прогресса</span><h2>Три одинаковых ракурса</h2><p>Для каждого дня сохраняйте три фотографии: анфас, сзади и сбоку. Так сравнение прогресса будет нагляднее.</p></div><label className="statistics-field"><span>Дата фото</span><input type="date" value={photoDate} onChange={(e) => { setPhotoDate(e.target.value); setError(''); setOffer(''); }} /></label><div className="statistics-photo-angle-entry">{PHOTO_ANGLES.map((angle) => { const photo = currentByAngle[angle.key]; const busy = busyAngle === angle.key; return <article key={angle.key} className={photo ? 'filled' : ''}><div className="statistics-photo-angle-preview">{photo ? <ProgressPhoto key={photo.id} photo={photo} alt={`${angle.label} ${formatDate(photoDate, true)}`} /> : <span>{angle.label.slice(0, 1)}</span>}</div><strong>{angle.label}</strong><label className={busy ? 'disabled' : ''}><input type="file" accept="image/*" disabled={Boolean(busyAngle)} ref={(element) => { fileInputs.current[angle.key] = element; }} onClick={(event) => { if (full && !photo) askBeforeFile(event, angle.key); }} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; addPhoto(angle.key, file); }} /><span>{busy ? 'Обработка…' : photo ? 'Заменить' : 'Добавить'}</span></label>{photo && <button type="button" onClick={() => removePhoto(photo)}>Удалить</button>}</article>; })}</div>{offer && oldest && <div className="statistics-photo-offer" role="alert"><p>Можно хранить не больше {PHOTO_LIMIT} фото. Заменить самое старое — «{PHOTO_ANGLES.find((angle) => angle.key === (oldest.angle || 'front'))?.label}» от {formatDate(oldest.date, true)}?</p><div><button type="button" disabled={Boolean(busyAngle)} onClick={replaceOldest}>Заменить старое</button><button type="button" onClick={() => setOffer('')}>Отмена</button></div></div>}{error && <p className="statistics-photo-error" role="alert">{error}</p>}</section><section className="statistics-section"><div className="statistics-section-head"><div><span>Сравнение</span><h2>Фото</h2></div><small>{grouped.length} дат</small></div>{grouped.length === 0 ? <div className="statistics-photo-empty"><span>＋</span><strong>Пока нет фотографий</strong><p>Добавьте три фото прогресса.</p></div> : <div className="statistics-photo-date-list">{grouped.map((group) => <article key={group.date}><div className="statistics-photo-date-head"><strong>{formatDate(group.date, true)}</strong><span>{Object.keys(group.byAngle).length}/3 фото</span></div><div className="statistics-photo-triptych">{PHOTO_ANGLES.map((angle) => { const photo = group.byAngle[angle.key]; return <div key={angle.key}>{photo ? <ProgressPhoto key={photo.id} photo={photo} alt={`${angle.label} ${formatDate(group.date, true)}`} /> : <span className="statistics-photo-missing">Нет фото</span>}<small>{angle.label}</small></div>; })}</div></article>)}</div>}</section></>;
}
