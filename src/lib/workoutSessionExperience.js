import { supabase } from './supabase.js';
import { signVariationMedia } from './exerciseVariationSelection.js';
import { retiredExerciseSuccessor, successorSelection } from './retiredExerciseSuccessors.js';

const EXERCISE_VIDEOS_BUCKET = 'exercise-videos';

// Issue #189: an exercise of the old catalogue borrows the technique clip of its new card.
// Only the clip depends on this request: if it fails, the page shows the old record as before.
async function getAnimationSource(exercise) {
  const successor = retiredExerciseSuccessor(exercise);
  if (!successor) return null;
  try {
    const { data, error } = await supabase
      .from('exercises')
      .select('id, catalog_number, variation_axes')
      .eq('catalog_number', successor.number)
      .is('owner_id', null)
      .maybeSingle();
    if (error || !data) return null;
    return { ...data, selection: successorSelection(data, successor.options) };
  } catch {
    return null;
  }
}

export async function getExerciseDetails(exerciseId) {
  if (!exerciseId) return null;
  const { data, error } = await supabase
    .from('exercises')
    .select('*')
    .eq('id', exerciseId)
    .maybeSingle();
  if (error) throw new Error('Не удалось загрузить информацию об упражнении.');
  if (!data) return null;
  const animationSourceRequest = getAnimationSource(data);

  const variation_axes = await signVariationMedia(data.variation_axes, async path => {
    const { data: signed, error: signError } = await supabase.storage
      .from(EXERCISE_VIDEOS_BUCKET).createSignedUrl(path, 60 * 60);
    return signError ? null : (signed?.signedUrl ?? null);
  });
  let signedVideoUrl = null;
  if (data.video_path) {
    const { data: signed } = await supabase.storage.from(EXERCISE_VIDEOS_BUCKET).createSignedUrl(data.video_path, 60 * 60);
    signedVideoUrl = signed?.signedUrl ?? null;
  }
  // Photo galleries in own exercises use private storage, just like the library.
  const paths = [...new Set([
    ...(Array.isArray(data.photo_paths) ? data.photo_paths : []),
    data.photo_path,
  ].filter(path => typeof path === 'string' && path))];
  const signedPhotos = await Promise.all(paths.map(async path => {
    const { data: signed } = await supabase.storage.from('exercise-photos').createSignedUrl(path, 60 * 60);
    return signed?.signedUrl ?? null;
  }));
  const resolvedPhotoUrls = signedPhotos.filter(Boolean);
  return {
    ...data,
    variation_axes,
    resolvedVideoUrl: signedVideoUrl || data.video_url || null,
    resolvedPhotoUrls,
    resolvedPhotoUrl: resolvedPhotoUrls[0] || null,
    animationSource: await animationSourceRequest,
  };
}

export async function reorderSessionExercises(sessionId, orderedExerciseIds, scope = 'session') {
  const { data, error } = await supabase.rpc('reorder_workout_session_exercises', {
    p_workout_session_id: sessionId,
    p_ordered_exercise_ids: orderedExerciseIds,
    p_scope: scope,
  });
  if (error || !data) {
    if (error?.message?.includes('not linked to a reusable program workout')) {
      throw new Error('Для этой тренировки нельзя применить порядок ко всем повторам программы.');
    }
    throw new Error('Не удалось сохранить новый порядок упражнений.');
  }
  return data;
}
