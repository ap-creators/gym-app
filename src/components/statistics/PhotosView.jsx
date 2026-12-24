import { useMemo, useState } from 'react';
import { keepPhotoFile, newPhotoFileId } from '../../lib/progressPhotoFiles.js';
import { formatDate } from '../../lib/statisticsFormat.js';
import { PHOTO_ANGLES } from '../../lib/statisticsOptions.js';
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
  const filtered = useMemo(() => photos.filter((item) => inBounds(item.date, bounds)).sort((a, b) => b.date.localeCompare(a.date)), [photos, bounds]);
  const grouped = useMemo(() => { const groups = new Map(); filtered.forEach((photo) => { const group = groups.get(photo.date) || { date: photo.date, byAngle: {} }; group.byAngle[photo.angle || 'front'] = photo; groups.set(photo.date, group); }); return [...groups.values()].sort((a, b) => b.date.localeCompare(a.date)); }, [filtered]);
  async function addPhoto(angle, file) {
    if (!file || !file.type.startsWith('image/')) return;
    // There is no limit of photos: they are files of the storage (#204, the owner's decision of
    // December 2026). A photo of a day and an angle that has one takes its place, any other is added.
    const withoutPrevious = photos.filter((item) => !(item.date === photoDate && (item.angle || 'front') === angle));
    setBusyAngle(angle); setError('');
    try { const picture = await resizePhoto(file); const nextPhoto = { id: newPhotoFileId(), date: photoDate, angle }; await keepPhotoFile(nextPhoto.id, picture); const next = [nextPhoto, ...withoutPrevious].sort((a, b) => b.date.localeCompare(a.date)); onSave(next); } catch { setError('Не удалось сохранить фото. Попробуйте выбрать файл меньшего размера.'); } finally { setBusyAngle(''); }
  }
  function removePhoto(photo) { setError(''); onSave(photos.filter((item) => item.id !== photo.id)); }
  const currentByAngle = Object.fromEntries(PHOTO_ANGLES.map((angle) => [angle.key, photos.find((photo) => photo.date === photoDate && (photo.angle || 'front') === angle.key)]));
  return <><section className="statistics-photo-uploader"><div><span>Фото прогресса</span><h2>Три одинаковых ракурса</h2><p>Для каждого дня сохраняйте три фотографии: анфас, сзади и сбоку. Так сравнение прогресса будет нагляднее.</p></div><label className="statistics-field"><span>Дата фото</span><input type="date" value={photoDate} onChange={(e) => { setPhotoDate(e.target.value); setError(''); }} /></label><div className="statistics-photo-angle-entry">{PHOTO_ANGLES.map((angle) => { const photo = currentByAngle[angle.key]; const busy = busyAngle === angle.key; return <article key={angle.key} className={photo ? 'filled' : ''}><div className="statistics-photo-angle-preview">{photo ? <ProgressPhoto key={photo.id} photo={photo} alt={`${angle.label} ${formatDate(photoDate, true)}`} /> : <span>{angle.label.slice(0, 1)}</span>}</div><strong>{angle.label}</strong><label className={busy ? 'disabled' : ''}><input type="file" accept="image/*" disabled={Boolean(busyAngle)} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; addPhoto(angle.key, file); }} /><span>{busy ? 'Обработка…' : photo ? 'Заменить' : 'Добавить'}</span></label>{photo && <button type="button" onClick={() => removePhoto(photo)}>Удалить</button>}</article>; })}</div>{error && <p className="statistics-photo-error" role="alert">{error}</p>}</section><section className="statistics-section"><div className="statistics-section-head"><div><span>Сравнение</span><h2>Фото</h2></div><small>{grouped.length} дат</small></div>{grouped.length === 0 ? <div className="statistics-photo-empty"><span>＋</span><strong>Пока нет фотографий</strong><p>Добавьте три фото прогресса.</p></div> : <div className="statistics-photo-date-list">{grouped.map((group) => <article key={group.date}><div className="statistics-photo-date-head"><strong>{formatDate(group.date, true)}</strong><span>{Object.keys(group.byAngle).length}/3 фото</span></div><div className="statistics-photo-triptych">{PHOTO_ANGLES.map((angle) => { const photo = group.byAngle[angle.key]; return <div key={angle.key}>{photo ? <ProgressPhoto key={photo.id} photo={photo} alt={`${angle.label} ${formatDate(group.date, true)}`} /> : <span className="statistics-photo-missing">Нет фото</span>}<small>{angle.label}</small></div>; })}</div></article>)}</div>}</section></>;
}
