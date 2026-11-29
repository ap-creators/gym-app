import {supabase} from './supabase.js';
import {machineCharacteristics,normalizeConfiguration} from './exerciseConfiguration.js';

// Issue #149: the user knows one thing, «Тренажёр», and sets its characteristics (seat, back, foot
// support, handle) in its own form. Grip and stance are not a machine's: they belong to the exercise. The characteristics are kept per machine AND exercise, because one machine serves several
// exercises with different settings: a row of `exercise_configurations` tied to the machine, named after it.
const INSTANCE_COLUMNS='id,custom_name,machine_profile_id';
const LOAD_MESSAGE='Не удалось загрузить тренажёры. Проверьте интернет и повторите.';
const SAVE_MESSAGE='Не удалось сохранить тренажёр. Проверьте интернет и повторите.';
const SETTINGS_MESSAGE='Тренажёр сохранён, но его характеристики записать не удалось. Нажмите «Сохранить» ещё раз.';

export const emptyMachineSettings=()=>Object.fromEntries(machineCharacteristics.map(key=>[key,null]));
const settingsOf=row=>Object.fromEntries(machineCharacteristics.map(key=>[key,row?.[key]??null]));

// One load for the whole workout, however many exercises it has. Resolves to
// `{ [exerciseId]: { profiles, instances } }`; an exercise without machine types is absent.
export async function loadExerciseEquipment(exerciseIds) {
  const ids=[...new Set((exerciseIds??[]).filter(Boolean).map(String))];
  if(!ids.length)return {};
  const {data:links,error}=await supabase.from('exercise_machine_profiles').select('exercise_id,machine_profile_id').in('exercise_id',ids);
  if(error)throw new Error(LOAD_MESSAGE);
  const profileIds=[...new Set((links||[]).map(row=>row.machine_profile_id))];
  if(!profileIds.length)return {};
  const linkedIds=[...new Set(links.map(row=>String(row.exercise_id)))];
  const [profiles,instances,settings]=await Promise.all([
    supabase.from('machine_profiles').select('id,name_ru').in('id',profileIds).order('name_ru'),
    supabase.from('equipment_instances').select(INSTANCE_COLUMNS).in('machine_profile_id',profileIds).is('archived_at',null).order('custom_name'),
    // Oldest first, so the row saved last wins below.
    supabase.from('exercise_configurations').select('*').in('exercise_id',linkedIds).not('equipment_instance_id','is',null).is('archived_at',null).order('updated_at'),
  ]);
  if(profiles.error||instances.error||settings.error)throw new Error(LOAD_MESSAGE);
  return Object.fromEntries(linkedIds.map(exerciseId=>{
    const own=new Set(links.filter(row=>String(row.exercise_id)===exerciseId).map(row=>row.machine_profile_id));
    const saved=new Map((settings.data||[]).filter(row=>String(row.exercise_id)===exerciseId).map(row=>[row.equipment_instance_id,row]));
    return [exerciseId,{
      profiles:(profiles.data||[]).filter(profile=>own.has(profile.id)),
      instances:(instances.data||[]).filter(instance=>own.has(instance.machine_profile_id)).map(instance=>({...instance,settings:settingsOf(saved.get(instance.id))})),
    }];
  }));
}

async function saveMachineSettings({userId,exerciseId,instance,settings}) {
  const {data:rows,error}=await supabase.from('exercise_configurations').select('id').eq('exercise_id',exerciseId)
    .eq('equipment_instance_id',instance.id).is('archived_at',null).order('updated_at',{ascending:false}).limit(1);
  if(error)throw error;
  const existing=rows?.[0];
  if(!existing&&Object.values(settings).every(value=>value==null))return;
  const values={...settings,name:instance.custom_name};
  const result=existing
    ? await supabase.from('exercise_configurations').update(values).eq('id',existing.id)
    : await supabase.from('exercise_configurations').insert({...values,owner_user_id:userId,exercise_id:exerciseId,equipment_instance_id:instance.id});
  if(result.error)throw result.error;
}

// «Удалить тренажёр» archives it. Sets recorded on the machine keep pointing at it, so the row stays
// (the database refuses to delete it); it only leaves every list, which reads `archived_at is null`.
export async function archiveEquipmentInstance(id) {
  const {data,error}=await supabase.from('equipment_instances').update({archived_at:new Date().toISOString()}).eq('id',id).select('id').single();
  if(error||!data)throw new Error('Не удалось удалить тренажёр. Проверьте интернет и повторите.');
}

// Creates the machine (no `id`) or changes it, then stores its characteristics for this exercise.
// Resolves to the machine with `settings`. When only the characteristics fail, the error carries
// `instance`, so the form keeps editing that machine instead of creating it a second time.
export async function saveEquipmentInstance({id=null,exerciseId,profileId,name,settings={}}) {
  const customName=String(name||'').trim();
  if(!customName)throw new Error('Укажите название тренажёра.');
  if(!id&&!profileId)throw new Error('Выберите способ нагрузки.');
  const checked=normalizeConfiguration(settings);
  const normalized=Object.fromEntries(machineCharacteristics.map(key=>[key,checked[key]]));
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError||!user)throw new Error('Войдите в аккаунт ещё раз.');
  // The name is all the user gives a machine.
  const fields={custom_name:customName};
  const write=id
    ? supabase.from('equipment_instances').update(fields).eq('id',id)
    : supabase.from('equipment_instances').insert({...fields,owner_user_id:user.id,machine_profile_id:profileId});
  const {data:instance,error}=await write.select(INSTANCE_COLUMNS).single();
  if(error||!instance)throw new Error(SAVE_MESSAGE);
  try {
    await saveMachineSettings({userId:user.id,exerciseId,instance,settings:normalized});
  } catch {
    const failure=new Error(SETTINGS_MESSAGE);
    failure.instance=instance;
    throw failure;
  }
  return {...instance,settings:normalized};
}
