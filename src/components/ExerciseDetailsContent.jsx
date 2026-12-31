import { useEffect, useRef, useState } from 'react';
import { ExercisePhotoGallery } from './ExercisePhotoGallery.jsx';
import ExerciseTechnique from './ExerciseTechnique.jsx';
import { exerciseMuscleTags } from '../lib/exerciseLibrary.js';
import { defaultVariationSelection, exerciseEquipmentTags, exerciseTechniqueText, isRebuiltTechniqueExercise, normalizedVariationAxes, variationPresentation } from '../lib/exerciseVariationSelection.js';
import { exerciseAnimationUrl } from '../lib/exerciseAnimations.js';
import { catalogVariationFields, catalogSettingValues } from '../lib/executionSettingFields.js';
import { implementChoices, implementFamilyOf, implementStartSettings, IMPLEMENT_TITLE } from '../lib/exerciseImplements.js';
import { getExerciseDetails } from '../lib/workoutSessionExperience.js';
import { useAppTheme } from '../lib/useAppTheme.js';
import { useChanged } from '../lib/useChanged.js';

function isDirectVideo(url) {
  return /\.(mp4|webm|mov)(?:$|[?#])/i.test(String(url || ''))
    || String(url || '').includes('/storage/v1/object/sign/exercise-videos/');
}


const EXTRA_TECHNIQUE_KEYS = ['setup_instructions', 'execution_steps', 'technique_cues', 'common_mistakes', 'safety_notes'];

function ExerciseDescription({ exercise, variation, activeAxisIndex }) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const textRef = useRef(null);
  const description = exerciseTechniqueText(exercise, variation, activeAxisIndex);
  const hasExtra = !isRebuiltTechniqueExercise(exercise) && Boolean(
    exercise.family_name_ru || exercise.measurement_note
    || EXTRA_TECHNIQUE_KEYS.some(key => Array.isArray(exercise[key]) && exercise[key].length > 0)
  );

  useEffect(() => {
    if (expanded) return undefined;
    const element = textRef.current;
    if (!element) return undefined;
    const measure = () => setOverflows(element.scrollHeight > element.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [description, expanded]);

  return <section className="training-exercise-detail-description">
    <h2>Техника выполнения</h2>
    <p ref={textRef} className={expanded ? 'training-exercise-description-text' : 'training-exercise-description-text is-clamped'}>{description}</p>
    {expanded && hasExtra && <div className="training-exercise-extra-technique">
      <ExerciseTechnique exercise={exercise} />
    </div>}
    {(overflows || hasExtra) && <button className="training-exercise-description-toggle" type="button"
      aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Скрыть' : 'Подробнее'}</button>}
  </section>;
}

// The info screen opened during a workout starts at the variation actually selected
// in the workout; switching tabs here is a preview and does not change recorded results.
function initialSelection(exercise) {
  const defaults=defaultVariationSelection(exercise);
  if(!exercise.executionConfiguration)return defaults;
  // The axes the screen shows: a card of the shared base can be shown without some of the sheet (#283).
  const fields=catalogVariationFields(normalizedVariationAxes(exercise));
  const values=catalogSettingValues(exercise.executionConfiguration,fields);
  return fields.map(({field},i)=>values[field] ?? defaults[i]);
}

export function ExerciseDetailsContent({ exercise: opened }) {
  // Issue #178: «Снаряд» shows the card of the same movement done with another implement: its clip, its
  // technique and its own variations. A preview, as every switch of this screen: nothing is changed in a
  // workout or a program from here.
  const [other, setOther] = useState(null);
  const [implementFailed, setImplementFailed] = useState(false);
  const implementRequest = useRef(0);
  const openedChanged = useChanged(opened.id);
  if (openedChanged && (other || implementFailed)) { setOther(null); setImplementFailed(false); }
  const exercise = other && !openedChanged ? other : opened;
  const [selection, setSelection] = useState(() => initialSelection(exercise));
  // `null` until a switch is tapped: the technique the card opens with (see exerciseTechniqueText).
  const [activeTechniqueAxisIndex, setActiveTechniqueAxisIndex] = useState(null);
  // Another exercise, or its variations arrived: the screen starts from the variation of the workout again.
  const exerciseChanged = useChanged(exercise.id, exercise.variation_axes, exercise.executionConfiguration);
  if (exerciseChanged) {
    setSelection(initialSelection(exercise));
    setActiveTechniqueAxisIndex(null);
  }
  const variation = variationPresentation(exercise, selection);
  const family = implementFamilyOf(exercise);
  // A card that asked its implement by an axis of its own («Отягощение») shows it once, as «Снаряд».
  const ownImplementAxis = family?.member.axis ? variation.axes.findIndex(axis => axis.label === family.member.axis) : -1;
  const implement = family ? (family.member.label ?? variation.selection[ownImplementAxis] ?? null) : null;
  function chooseImplement(choice) {
    setImplementFailed(false);
    if (choice.key === family.member.key) {
      implementRequest.current += 1;
      if (ownImplementAxis < 0) return;
      setActiveTechniqueAxisIndex(ownImplementAxis);
      setSelection(current => {
        const next = [...current];
        next[ownImplementAxis] = choice.label;
        return variationPresentation(exercise, next).selection;
      });
      return;
    }
    const request = ++implementRequest.current;
    getExerciseDetails(choice.id).then(card => {
      if (request !== implementRequest.current) return;
      if (!card) throw new Error('no card');
      setOther({ ...card, executionConfiguration: implementStartSettings(choice) });
    }).catch(() => { if (request === implementRequest.current) setImplementFailed(true); });
  }
  const photos = exercise.resolvedPhotoUrls?.length ? exercise.resolvedPhotoUrls
    : exercise.resolvedPhotoUrl ? [exercise.resolvedPhotoUrl] : [];
  const theme = useAppTheme();
  // An uploaded video comes first; without one, the generated animation of the chosen variation (#116).
  // An exercise of the old catalogue has no animation of its own: it shows the one of its new card (#189).
  const source = exercise.animationSource;
  const animation = variation.video ? null
    : source ? exerciseAnimationUrl(source, source.selection, theme)
    : exerciseAnimationUrl(exercise, variation.selection, theme);
  const requestedVideo = variation.video || animation;
  const [failedVideo,setFailedVideo]=useState(null);
  // Another video gets its own try: a failure belongs to the one that failed.
  const videoChanged=useChanged(requestedVideo);
  if(videoChanged)setFailedVideo(null);
  const video = failedVideo===requestedVideo ? null : requestedVideo;
  const animatedImage = /\.(gif|webp)(?:$|[?#])/i.test(String(video || ''));

  return <>
    <div className="training-exercise-detail-heading">
      <h1>{exercise.name}</h1>
    </div>
    {photos.length > 0 && <ExercisePhotoGallery photos={photos} alt={exercise.name} />}
    <div className="training-exercise-detail-tags">
      {exerciseMuscleTags(exercise).map((tag, index) => <span key={tag}
        className={index === 0 ? 'is-primary' : 'is-secondary'}>{tag}</span>)}
      {exerciseEquipmentTags(exercise, variation.selection).map((equipment, index) => <span className={index ? 'is-equipment-extra' : 'is-equipment'} key={equipment}>{equipment}</span>)}
    </div>
    {(variation.hasVariation || family) && <section className="training-exercise-variation-axes" aria-label="Вариации упражнения">
      <h2>Вариации</h2>
      {family && <div className="training-exercise-variation-axis">
        <strong>{IMPLEMENT_TITLE}</strong>
        <div className="training-exercise-variation-options" role="group" aria-label={IMPLEMENT_TITLE}>
          {implementChoices(family.family).map(choice => <button key={choice.label} type="button"
            className={implement === choice.label ? 'active' : ''} aria-pressed={implement === choice.label}
            onClick={() => chooseImplement(choice)}>{choice.label}</button>)}
        </div>
        {implementFailed && <p className="training-exercise-variation-error" role="alert">Не удалось загрузить. Проверьте интернет и выберите ещё раз.</p>}
      </div>}
      {variation.axes.map((axis, axisIndex) => axisIndex === ownImplementAxis ? null : <div className="training-exercise-variation-axis" key={axis.label}>
        <strong>{axis.title ?? axis.label}</strong>
        <div className="training-exercise-variation-options" role="group" aria-label={axis.title ?? axis.label}>
          {axis.options.map(option => <button key={option.label} type="button"
            className={variation.selection[axisIndex] === option.label ? 'active' : ''}
            aria-pressed={variation.selection[axisIndex] === option.label}
            onClick={() => {
              setActiveTechniqueAxisIndex(axisIndex);
              setSelection(current => {
                const next = [...current];
                next[axisIndex] = option.label;
                return variationPresentation(exercise, next).selection;
              });
            }}>{option.title ?? option.label}</button>)}
        </div>
      </div>)}
    </section>}
    <div className={'training-exercise-detail-video' + (video ? '' : ' is-empty')}
      aria-label={variation.hasVariation ? 'Видео: ' + variation.summary : 'Видео упражнения'}>
      {!video
        ? <div className="training-exercise-video-empty">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="5" width="13" height="14" rx="2" /><path d="m16 10 5-3v10l5-3" /></svg>
            <span>{failedVideo ? 'Не удалось загрузить видео' : variation.hasVariation || variation.missingVideo ? 'Видео выбранной вариации пока не добавлено' : 'Видео пока нет'}</span>
          </div>
        : animatedImage ? <img key={video} src={video} className={animation ? 'is-generated' : undefined}
            alt={'Демонстрация упражнения ' + exercise.name} loading="lazy" onError={()=>setFailedVideo(video)} />
        : isDirectVideo(video) ? <video key={video} controls playsInline preload="metadata" src={video} />
        : <a key={video} href={video} target="_blank" rel="noreferrer">Открыть видео упражнения</a>}
    </div>
    <ExerciseDescription key={exercise.id} exercise={exercise} variation={variation}
      activeAxisIndex={activeTechniqueAxisIndex} />
  </>;
}
