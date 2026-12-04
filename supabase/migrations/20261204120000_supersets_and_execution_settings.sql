-- Issue #168: supersets and the execution settings of an exercise in a program.
--   * A superset is two or more exercises of one workout done in rounds: one set of each in turn,
--     then a rest. Its members share `superset_group` and follow each other by position. The number
--     of rounds is the number of sets of each member; `superset_rest_seconds` is the rest after a round.
--   * `configuration` holds the exercise's own execution settings planned in the program (grip,
--     stance, bench angle: the keys of src/lib/exerciseConfiguration.js), never a machine or a weight.
--   * The three columns live on the program template, on the planned (scheduled) workout and on the
--     workout session. A scheduled row and a session row take them from the row they are copied from
--     (trigger below), so every function that copies exercises carries them without being rewritten.
--   * Rows without a group or settings behave exactly as before.

alter table public.program_workout_exercises
  add column if not exists superset_group uuid,
  add column if not exists superset_rest_seconds smallint,
  add column if not exists configuration jsonb;
alter table public.scheduled_workout_exercises
  add column if not exists superset_group uuid,
  add column if not exists superset_rest_seconds smallint,
  add column if not exists configuration jsonb;
alter table public.workout_session_exercises
  add column if not exists superset_group uuid,
  add column if not exists superset_rest_seconds smallint,
  add column if not exists configuration jsonb;

alter table public.program_workout_exercises
  add constraint program_workout_exercises_superset_rest_check check (superset_rest_seconds is null or superset_rest_seconds between 0 and 3600),
  add constraint program_workout_exercises_configuration_check check (configuration is null or jsonb_typeof(configuration) = 'object');
alter table public.scheduled_workout_exercises
  add constraint scheduled_workout_exercises_superset_rest_check check (superset_rest_seconds is null or superset_rest_seconds between 0 and 3600),
  add constraint scheduled_workout_exercises_configuration_check check (configuration is null or jsonb_typeof(configuration) = 'object');
alter table public.workout_session_exercises
  add constraint workout_session_exercises_superset_rest_check check (superset_rest_seconds is null or superset_rest_seconds between 0 and 3600),
  add constraint workout_session_exercises_configuration_check check (configuration is null or jsonb_typeof(configuration) = 'object');

-- A copied row takes the group, the rest and the settings of its source, unless the insert gives them.
-- Security invoker: a direct insert by a user reads the source only through that user's RLS.
create or replace function private.copy_exercise_plan_from_source()
returns trigger language plpgsql set search_path = ''
as $$
declare v_source record;
begin
  if tg_table_name = 'scheduled_workout_exercises' then
    if new.source_program_workout_exercise_id is null then return new; end if;
    select s.superset_group, s.superset_rest_seconds, s.configuration into v_source
      from public.program_workout_exercises s where s.id = new.source_program_workout_exercise_id;
  else
    if new.source_scheduled_workout_exercise_id is null then return new; end if;
    select s.superset_group, s.superset_rest_seconds, s.configuration into v_source
      from public.scheduled_workout_exercises s where s.id = new.source_scheduled_workout_exercise_id;
  end if;
  if found then
    new.superset_group := coalesce(new.superset_group, v_source.superset_group);
    new.superset_rest_seconds := coalesce(new.superset_rest_seconds, v_source.superset_rest_seconds);
    new.configuration := coalesce(new.configuration, v_source.configuration);
  end if;
  return new;
end;
$$;

drop trigger if exists scheduled_workout_exercises_copy_plan on public.scheduled_workout_exercises;
create trigger scheduled_workout_exercises_copy_plan before insert on public.scheduled_workout_exercises
  for each row execute function private.copy_exercise_plan_from_source();
drop trigger if exists workout_session_exercises_copy_plan on public.workout_session_exercises;
create trigger workout_session_exercises_copy_plan before insert on public.workout_session_exercises
  for each row execute function private.copy_exercise_plan_from_source();

-- The program payload (create, edit, a shared program) may give each exercise:
--   superset_group         any text key, the same for the members of one superset of a workout;
--   superset_rest_seconds  rest after a round, 0..3600;
--   configuration          an object of execution settings: text values, empty ones are dropped.
-- Members of a superset must follow each other, and a superset has at least two members.
create or replace function public.create_program_with_structure(p_program jsonb)
 returns uuid
 language plpgsql
 set search_path to ''
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_program_id uuid;
  v_week_id uuid; v_workout_id uuid; v_workout_exercise_id uuid;
  v_week jsonb; v_workout jsonb; v_exercise jsonb; v_set jsonb;
  v_workouts jsonb; v_exercises jsonb; v_sets jsonb; v_weeks jsonb := p_program->'weeks';
  v_week_idx bigint; v_workout_idx bigint; v_exercise_idx bigint; v_set_idx bigint;
  v_name text := btrim(coalesce(p_program->>'name','')); v_workout_name text;
  v_week_count integer; v_structure_mode text := coalesce(nullif(btrim(p_program->>'structure_mode'),''),'legacy_weeks');
  v_cycle_repeat_count integer := 1; v_exercise_id uuid; v_exercise_name_snapshot text; v_prescription_snapshot text;
  v_reps integer; v_rest_days_after integer;
  v_group_key text; v_previous_group_key text; v_group_sizes jsonb; v_superset_group uuid; v_superset_rest integer; v_configuration jsonb;
begin
  if v_owner_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_program is null or jsonb_typeof(p_program)<>'object' then raise exception 'Program payload must be an object' using errcode='22023'; end if;
  if v_name='' or char_length(v_name)>80 then raise exception 'Program name must contain 1 to 80 characters' using errcode='22023'; end if;
  if v_structure_mode not in ('legacy_weeks','cycle') then raise exception 'Invalid structure mode' using errcode='22023'; end if;
  begin v_week_count := (p_program->>'week_count')::integer; exception when others then raise exception 'Week count must be an integer' using errcode='22023'; end;
  begin v_cycle_repeat_count := coalesce(nullif(p_program->>'cycle_repeat_count',''),'1')::integer; exception when others then raise exception 'Cycle repeat count must be an integer' using errcode='22023'; end;
  if v_week_count<1 or v_week_count>52 then raise exception 'Week count must be between 1 and 52' using errcode='22023'; end if;
  if v_cycle_repeat_count<1 or v_cycle_repeat_count>52 then raise exception 'Cycle repeat count must be between 1 and 52' using errcode='22023'; end if;
  if jsonb_typeof(v_weeks)<>'array' then raise exception 'Weeks must be an array' using errcode='22023'; end if;
  if v_structure_mode='cycle' and jsonb_array_length(v_weeks)<>1 then raise exception 'Cycle programs must contain exactly one template cycle' using errcode='22023'; end if;
  if v_structure_mode='legacy_weeks' and jsonb_array_length(v_weeks)<>v_week_count then raise exception 'Weeks array must match week_count' using errcode='22023'; end if;

  insert into public.programs (
    owner_id,name,description,week_count,categories,training_place,equipment,level,status,
    structure_mode,cycle_repeat_count
  ) values (
    v_owner_id,v_name,nullif(btrim(coalesce(p_program->>'description','')),''),
    case when v_structure_mode='cycle' then 1 else v_week_count end,
    case when jsonb_typeof(p_program->'categories')='array' then array(select jsonb_array_elements_text(p_program->'categories')) else '{}'::text[] end,
    nullif(btrim(coalesce(p_program->>'training_place','')),''),
    nullif(btrim(coalesce(p_program->>'equipment','')),''),
    nullif(btrim(coalesce(p_program->>'level','')),''),
    'active',v_structure_mode,v_cycle_repeat_count
  ) returning id into v_program_id;

  for v_week,v_week_idx in select value,ordinality from jsonb_array_elements(v_weeks) with ordinality loop
    v_workouts:=v_week->'workouts';
    if jsonb_typeof(v_workouts)<>'array' or jsonb_array_length(v_workouts)=0 then raise exception 'Every cycle/week must contain at least one workout' using errcode='22023'; end if;
    insert into public.program_weeks(program_id,week_number,position) values(v_program_id,v_week_idx::smallint,v_week_idx::smallint) returning id into v_week_id;
    for v_workout,v_workout_idx in select value,ordinality from jsonb_array_elements(v_workouts) with ordinality loop
      v_workout_name:=btrim(coalesce(v_workout->>'name','')); v_exercises:=v_workout->'exercises';
      begin v_rest_days_after:=coalesce(nullif(v_workout->>'rest_days_after',''),'1')::integer; exception when others then raise exception 'Rest days after workout must be an integer' using errcode='22023'; end;
      if v_workout_name='' or char_length(v_workout_name)>80 then raise exception 'Workout name must contain 1 to 80 characters' using errcode='22023'; end if;
      if v_rest_days_after<0 or v_rest_days_after>30 then raise exception 'Rest days after workout must be between 0 and 30' using errcode='22023'; end if;
      if jsonb_typeof(v_exercises)<>'array' or jsonb_array_length(v_exercises)=0 then raise exception 'Every workout must contain at least one exercise' using errcode='22023'; end if;
      insert into public.program_workouts(week_id,name,position,rest_days_after) values(v_week_id,v_workout_name,v_workout_idx::smallint,v_rest_days_after::smallint) returning id into v_workout_id;
      v_group_sizes:='{}'::jsonb; v_previous_group_key:=null;
      for v_exercise,v_exercise_idx in select value,ordinality from jsonb_array_elements(v_exercises) with ordinality loop
        v_exercise_id:=null;
        if nullif(btrim(coalesce(v_exercise->>'exercise_id','')),'') is not null then begin v_exercise_id:=(v_exercise->>'exercise_id')::uuid; exception when others then raise exception 'Invalid exercise id' using errcode='22023'; end; end if;
        v_exercise_name_snapshot:=nullif(btrim(coalesce(v_exercise->>'exercise_name_snapshot',v_exercise->>'name','')),'');
        v_prescription_snapshot:=nullif(btrim(coalesce(v_exercise->>'prescription_snapshot',v_exercise->>'prescription','')),'');
        if v_exercise_id is null and v_exercise_name_snapshot is null then raise exception 'Exercise id or snapshot name is required' using errcode='22023'; end if;
        v_group_key:=nullif(btrim(coalesce(v_exercise->>'superset_group','')),''); v_superset_group:=null; v_superset_rest:=null;
        if v_group_key is not null then
          if v_group_sizes ? v_group_key and v_previous_group_key is distinct from v_group_key then raise exception 'Superset exercises must follow each other' using errcode='22023'; end if;
          v_group_sizes:=jsonb_set(v_group_sizes,array[v_group_key],to_jsonb(coalesce((v_group_sizes->>v_group_key)::integer,0)+1));
          v_superset_group:=md5(v_workout_id::text||':'||v_group_key)::uuid;
          begin v_superset_rest:=nullif(btrim(coalesce(v_exercise->>'superset_rest_seconds','')),'')::integer; exception when others then raise exception 'Superset rest must be an integer' using errcode='22023'; end;
          if v_superset_rest<0 or v_superset_rest>3600 then raise exception 'Superset rest must be between 0 and 3600 seconds' using errcode='22023'; end if;
        end if;
        v_previous_group_key:=v_group_key;
        v_configuration:=case when jsonb_typeof(v_exercise->'configuration')='object' then (
          select jsonb_object_agg(c.key,btrim(c.value#>>'{}')) from jsonb_each(v_exercise->'configuration') c
          where jsonb_typeof(c.value)='string' and btrim(c.value#>>'{}')<>'' and c.key ~ '^[a-z_]{1,40}$' and char_length(c.value#>>'{}')<=500) end;
        insert into public.program_workout_exercises(workout_id,exercise_id,exercise_name_snapshot,prescription_snapshot,position,superset_group,superset_rest_seconds,configuration)
        values(v_workout_id,v_exercise_id,v_exercise_name_snapshot,v_prescription_snapshot,v_exercise_idx::smallint,v_superset_group,v_superset_rest::smallint,v_configuration) returning id into v_workout_exercise_id;
        v_sets:=coalesce(v_exercise->'sets','[]'::jsonb);
        if jsonb_typeof(v_sets)<>'array' then raise exception 'Exercise sets must be an array' using errcode='22023'; end if;
        for v_set,v_set_idx in select value,ordinality from jsonb_array_elements(v_sets) with ordinality loop
          if v_set->>'reps' is null or btrim(v_set->>'reps')='' then v_reps:=null; else begin v_reps:=(v_set->>'reps')::integer; exception when others then raise exception 'Reps must be an integer' using errcode='22023'; end; if v_reps<1 or v_reps>999 then raise exception 'Reps must be between 1 and 999' using errcode='22023'; end if; end if;
          insert into public.program_exercise_sets(workout_exercise_id,set_number,reps) values(v_workout_exercise_id,v_set_idx::smallint,v_reps);
        end loop;
      end loop;
      if exists (select 1 from jsonb_each_text(v_group_sizes) g where g.value::integer<2) then raise exception 'A superset needs at least two exercises' using errcode='22023'; end if;
    end loop;
  end loop;
  return v_program_id;
end;
$function$;

create or replace function public.update_program_with_structure(p_program_id uuid, p_program jsonb)
 returns uuid
 language plpgsql
 set search_path to ''
as $function$
declare
  v_owner_id uuid := auth.uid();
  v_week_id uuid; v_workout_id uuid; v_workout_exercise_id uuid;
  v_week jsonb; v_workout jsonb; v_exercise jsonb; v_set jsonb;
  v_workouts jsonb; v_exercises jsonb; v_sets jsonb; v_weeks jsonb := p_program->'weeks';
  v_week_idx bigint; v_workout_idx bigint; v_exercise_idx bigint; v_set_idx bigint;
  v_name text := btrim(coalesce(p_program->>'name','')); v_workout_name text;
  v_week_count integer; v_structure_mode text := coalesce(nullif(btrim(p_program->>'structure_mode'),''),'legacy_weeks');
  v_cycle_repeat_count integer := 1; v_exercise_id uuid; v_exercise_name_snapshot text; v_prescription_snapshot text;
  v_reps integer; v_rest_days_after integer;
  v_group_key text; v_previous_group_key text; v_group_sizes jsonb; v_superset_group uuid; v_superset_rest integer; v_configuration jsonb;
begin
  if v_owner_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_program is null or jsonb_typeof(p_program)<>'object' then raise exception 'Program payload must be an object' using errcode='22023'; end if;
  if v_name='' or char_length(v_name)>80 then raise exception 'Program name must contain 1 to 80 characters' using errcode='22023'; end if;
  if v_structure_mode not in ('legacy_weeks','cycle') then raise exception 'Invalid structure mode' using errcode='22023'; end if;
  begin v_week_count := (p_program->>'week_count')::integer; exception when others then raise exception 'Week count must be an integer' using errcode='22023'; end;
  begin v_cycle_repeat_count := coalesce(nullif(p_program->>'cycle_repeat_count',''),'1')::integer; exception when others then raise exception 'Cycle repeat count must be an integer' using errcode='22023'; end;
  if v_week_count<1 or v_week_count>52 then raise exception 'Week count must be between 1 and 52' using errcode='22023'; end if;
  if v_cycle_repeat_count<1 or v_cycle_repeat_count>52 then raise exception 'Cycle repeat count must be between 1 and 52' using errcode='22023'; end if;
  if jsonb_typeof(v_weeks)<>'array' then raise exception 'Weeks must be an array' using errcode='22023'; end if;
  if v_structure_mode='cycle' and jsonb_array_length(v_weeks)<>1 then raise exception 'Cycle programs must contain exactly one template cycle' using errcode='22023'; end if;
  if v_structure_mode='legacy_weeks' and jsonb_array_length(v_weeks)<>v_week_count then raise exception 'Weeks array must match week_count' using errcode='22023'; end if;

  update public.programs set
    name=v_name,
    description=nullif(btrim(coalesce(p_program->>'description','')),''),
    week_count=case when v_structure_mode='cycle' then 1 else v_week_count end,
    categories=case when jsonb_typeof(p_program->'categories')='array' then array(select jsonb_array_elements_text(p_program->'categories')) else '{}'::text[] end,
    training_place=nullif(btrim(coalesce(p_program->>'training_place','')),''),
    equipment=nullif(btrim(coalesce(p_program->>'equipment','')),''),
    level=nullif(btrim(coalesce(p_program->>'level','')),''),
    structure_mode=v_structure_mode,
    cycle_repeat_count=v_cycle_repeat_count,
    updated_at=now()
  where id=p_program_id and owner_id=v_owner_id;
  if not found then raise exception 'Program not found or access denied' using errcode='42501'; end if;

  delete from public.program_weeks where program_id=p_program_id;
  for v_week,v_week_idx in select value,ordinality from jsonb_array_elements(v_weeks) with ordinality loop
    v_workouts:=v_week->'workouts';
    if jsonb_typeof(v_workouts)<>'array' or jsonb_array_length(v_workouts)=0 then raise exception 'Every cycle/week must contain at least one workout' using errcode='22023'; end if;
    insert into public.program_weeks(program_id,week_number,position) values(p_program_id,v_week_idx::smallint,v_week_idx::smallint) returning id into v_week_id;
    for v_workout,v_workout_idx in select value,ordinality from jsonb_array_elements(v_workouts) with ordinality loop
      v_workout_name:=btrim(coalesce(v_workout->>'name','')); v_exercises:=v_workout->'exercises';
      begin v_rest_days_after:=coalesce(nullif(v_workout->>'rest_days_after',''),'1')::integer; exception when others then raise exception 'Rest days after workout must be an integer' using errcode='22023'; end;
      if v_workout_name='' or char_length(v_workout_name)>80 then raise exception 'Workout name must contain 1 to 80 characters' using errcode='22023'; end if;
      if v_rest_days_after<0 or v_rest_days_after>30 then raise exception 'Rest days after workout must be between 0 and 30' using errcode='22023'; end if;
      if jsonb_typeof(v_exercises)<>'array' or jsonb_array_length(v_exercises)=0 then raise exception 'Every workout must contain at least one exercise' using errcode='22023'; end if;
      insert into public.program_workouts(week_id,name,position,rest_days_after) values(v_week_id,v_workout_name,v_workout_idx::smallint,v_rest_days_after::smallint) returning id into v_workout_id;
      v_group_sizes:='{}'::jsonb; v_previous_group_key:=null;
      for v_exercise,v_exercise_idx in select value,ordinality from jsonb_array_elements(v_exercises) with ordinality loop
        v_exercise_id:=null;
        if nullif(btrim(coalesce(v_exercise->>'exercise_id','')),'') is not null then begin v_exercise_id:=(v_exercise->>'exercise_id')::uuid; exception when others then raise exception 'Invalid exercise id' using errcode='22023'; end; end if;
        v_exercise_name_snapshot:=nullif(btrim(coalesce(v_exercise->>'exercise_name_snapshot',v_exercise->>'name','')),'');
        v_prescription_snapshot:=nullif(btrim(coalesce(v_exercise->>'prescription_snapshot',v_exercise->>'prescription','')),'');
        if v_exercise_id is null and v_exercise_name_snapshot is null then raise exception 'Exercise id or snapshot name is required' using errcode='22023'; end if;
        v_group_key:=nullif(btrim(coalesce(v_exercise->>'superset_group','')),''); v_superset_group:=null; v_superset_rest:=null;
        if v_group_key is not null then
          if v_group_sizes ? v_group_key and v_previous_group_key is distinct from v_group_key then raise exception 'Superset exercises must follow each other' using errcode='22023'; end if;
          v_group_sizes:=jsonb_set(v_group_sizes,array[v_group_key],to_jsonb(coalesce((v_group_sizes->>v_group_key)::integer,0)+1));
          v_superset_group:=md5(v_workout_id::text||':'||v_group_key)::uuid;
          begin v_superset_rest:=nullif(btrim(coalesce(v_exercise->>'superset_rest_seconds','')),'')::integer; exception when others then raise exception 'Superset rest must be an integer' using errcode='22023'; end;
          if v_superset_rest<0 or v_superset_rest>3600 then raise exception 'Superset rest must be between 0 and 3600 seconds' using errcode='22023'; end if;
        end if;
        v_previous_group_key:=v_group_key;
        v_configuration:=case when jsonb_typeof(v_exercise->'configuration')='object' then (
          select jsonb_object_agg(c.key,btrim(c.value#>>'{}')) from jsonb_each(v_exercise->'configuration') c
          where jsonb_typeof(c.value)='string' and btrim(c.value#>>'{}')<>'' and c.key ~ '^[a-z_]{1,40}$' and char_length(c.value#>>'{}')<=500) end;
        insert into public.program_workout_exercises(workout_id,exercise_id,exercise_name_snapshot,prescription_snapshot,position,superset_group,superset_rest_seconds,configuration)
        values(v_workout_id,v_exercise_id,v_exercise_name_snapshot,v_prescription_snapshot,v_exercise_idx::smallint,v_superset_group,v_superset_rest::smallint,v_configuration) returning id into v_workout_exercise_id;
        v_sets:=coalesce(v_exercise->'sets','[]'::jsonb);
        if jsonb_typeof(v_sets)<>'array' then raise exception 'Exercise sets must be an array' using errcode='22023'; end if;
        for v_set,v_set_idx in select value,ordinality from jsonb_array_elements(v_sets) with ordinality loop
          if v_set->>'reps' is null or btrim(v_set->>'reps')='' then v_reps:=null; else begin v_reps:=(v_set->>'reps')::integer; exception when others then raise exception 'Reps must be an integer' using errcode='22023'; end; if v_reps<1 or v_reps>999 then raise exception 'Reps must be between 1 and 999' using errcode='22023'; end if; end if;
          insert into public.program_exercise_sets(workout_exercise_id,set_number,reps) values(v_workout_exercise_id,v_set_idx::smallint,v_reps);
        end loop;
      end loop;
      if exists (select 1 from jsonb_each_text(v_group_sizes) g where g.value::integer<2) then raise exception 'A superset needs at least two exercises' using errcode='22023'; end if;
    end loop;
  end loop;
  return p_program_id;
end;
$function$;

-- A shared program carries its supersets and settings: the recipient's copy is made by
-- create_program_with_schedule from this payload.
create or replace function public.create_program_share(p_program_id uuid)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  v_program public.programs%rowtype;
  v_payload jsonb;
  v_code uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_program from public.programs
    where id=p_program_id and owner_id=auth.uid() and status <> 'archived';
  if not found then raise exception 'Only the program owner can share it' using errcode='42501'; end if;

  select pg_catalog.jsonb_build_object(
    'name',v_program.name,
    'description',v_program.description,
    'week_count',v_program.week_count,
    'structure_mode',v_program.structure_mode,
    'cycle_repeat_count',v_program.cycle_repeat_count,
    'categories',pg_catalog.to_jsonb(v_program.categories),
    'training_place',v_program.training_place,
    'equipment',v_program.equipment,
    'level',v_program.level,
    'details',v_program.details,
    'schedule_mode',v_program.schedule_mode,
    'weeks',coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'workouts',coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'name',w.name,
                'rest_days_after',w.rest_days_after,
                'exercises',coalesce((
                  select jsonb_agg(
                    jsonb_build_object(
                      -- ex.id is null when the sharer cannot read the exercise themself.
                      'exercise_id',ex.id,
                      'exercise_name_snapshot',coalesce(nullif(pwe.exercise_name_snapshot,''),ex.name),
                      'prescription_snapshot',pwe.prescription_snapshot,
                      'superset_group',pwe.superset_group,
                      'superset_rest_seconds',pwe.superset_rest_seconds,
                      'configuration',pwe.configuration,
                      'sets',coalesce((
                        select jsonb_agg(jsonb_build_object('reps',s.reps) order by s.set_number)
                        from public.program_exercise_sets s where s.workout_exercise_id=pwe.id
                      ),'[]'::jsonb)
                    ) order by pwe.position
                  )
                  from public.program_workout_exercises pwe
                  left join public.exercises ex on ex.id=pwe.exercise_id
                  where pwe.workout_id=w.id
                ),'[]'::jsonb)
              ) order by w.position
            ) from public.program_workouts w where w.week_id=pw.id
          ),'[]'::jsonb)
        ) order by pw.position
      ) from public.program_weeks pw where pw.program_id=v_program.id
    ),'[]'::jsonb)
  ) into v_payload;
  if pg_catalog.jsonb_array_length(v_payload->'weeks')=0 then
    raise exception 'Cannot share an empty program' using errcode='22023';
  end if;
  insert into public.program_shares(owner_id,source_program_id,program_payload)
  values(auth.uid(),p_program_id,v_payload) returning code into v_code;
  return v_code;
end;
$$;
revoke all on function public.create_program_share(uuid) from public,anon,authenticated;
grant execute on function public.create_program_share(uuid) to authenticated;

-- A catalog program's exercise may carry, besides name and prescription (both as before):
--   superset_group / superset_rest_seconds  as in the program payload above;
--   sets                                    explicit planned reps [{reps}], used instead of parsing the prescription;
--   configuration                           execution settings.
-- Catalog payloads without these keys are adopted exactly as before.
create or replace function public.adopt_catalog_program(p_catalog_program_id uuid)
 returns uuid
 language plpgsql
 set search_path to ''
as $function$
declare
  v_user_id uuid:=auth.uid(); v_catalog public.catalog_programs%rowtype; v_program_id uuid; v_week_id uuid; v_workout_id uuid; v_workout_exercise_id uuid;
  v_workout jsonb; v_exercise jsonb; v_workout_pos bigint; v_exercise_pos bigint; v_exercise_id uuid; v_name text; v_prescription text;
  v_set_count integer; v_reps integer; v_match text[]; v_set_number integer; v_cycle_workouts jsonb; v_repeat_count integer:=1; v_explicit_count text; v_duration text; v_source_weeks integer:=1; v_source_weeks_text text;
  v_group_key text; v_superset_group uuid; v_superset_rest integer; v_configuration jsonb; v_set jsonb; v_position integer;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_catalog from public.catalog_programs where id=p_catalog_program_id and published=true;
  if v_catalog.id is null then raise exception 'Catalog program not found or unavailable' using errcode='P0002'; end if;
  select p.id into v_program_id from public.programs p where p.owner_id=v_user_id and p.source_catalog_program_id=p_catalog_program_id and p.status<>'archived' limit 1;
  if v_program_id is not null then return v_program_id; end if;

  v_cycle_workouts:=coalesce(v_catalog.source_payload->'cycle'->'workouts','[]'::jsonb);
  if jsonb_typeof(v_cycle_workouts)<>'array' or jsonb_array_length(v_cycle_workouts)=0 then raise exception 'Catalog program has no cycle workouts' using errcode='22023'; end if;
  -- Preserve the training plan's repeat count when adopting catalog templates.
  v_explicit_count:=coalesce(v_catalog.source_payload->>'cycle_repeat_count',
    v_catalog.source_payload->>'cycleRepeatCount',
    v_catalog.source_payload->'cycle'->>'repeat_count',
    v_catalog.source_payload->'cycle'->>'repeatCount');
  if v_explicit_count ~ '^[0-9]{1,3}$' then
    v_repeat_count:=greatest(1,least(52,v_explicit_count::integer));
  else
    v_duration:=coalesce(v_catalog.source_payload#>>'{details,duration}',v_catalog.source_payload->>'duration','');
    v_match:=regexp_match(v_duration,'([0-9]+)[[:space:]]*(нед|weeks?)','i');
    if v_match is not null then
      v_source_weeks_text:=v_catalog.source_payload->>'source_week_count';
      if v_source_weeks_text ~ '^[0-9]{1,3}$' then
        v_source_weeks:=greatest(1,v_source_weeks_text::integer);
      end if;
      v_repeat_count:=greatest(1,least(52,ceil(v_match[1]::numeric/v_source_weeks)::integer));
    end if;
  end if;
  insert into public.programs(owner_id,name,description,week_count,categories,training_place,equipment,level,status,schedule_mode,source_catalog_program_id,structure_mode,cycle_repeat_count)
  values(v_user_id,left(v_catalog.name,80),v_catalog.description,1,v_catalog.categories,v_catalog.training_place,v_catalog.equipment,v_catalog.level,'active','custom',v_catalog.id,'cycle',v_repeat_count)
  returning id into v_program_id;
  insert into public.program_weeks(program_id,week_number,position) values(v_program_id,1,1) returning id into v_week_id;

  for v_workout,v_workout_pos in select value,ordinality from jsonb_array_elements(v_cycle_workouts) with ordinality loop
    insert into public.program_workouts(week_id,name,position,rest_days_after)
    values(v_week_id,left(coalesce(nullif(btrim(v_workout->>'name'),''),'Тренировка '||v_workout_pos),80),v_workout_pos::smallint,1) returning id into v_workout_id;
    for v_exercise,v_exercise_pos in select value,ordinality from jsonb_array_elements(coalesce(v_workout->'exercises','[]'::jsonb)) with ordinality loop
      v_name:=nullif(btrim(v_exercise->>'name'),''); v_prescription:=nullif(btrim(v_exercise->>'prescription'),''); if v_name is null then continue; end if;
      v_exercise_id := public.resolve_catalog_exercise(v_name);
      v_group_key:=nullif(btrim(coalesce(v_exercise->>'superset_group','')),'');
      v_superset_group:=case when v_group_key is null then null else md5(v_workout_id::text||':'||v_group_key)::uuid end;
      v_superset_rest:=case when v_group_key is not null and coalesce(v_exercise->>'superset_rest_seconds','') ~ '^[0-9]{1,4}$' then least(3600,(v_exercise->>'superset_rest_seconds')::integer) end;
      v_configuration:=case when jsonb_typeof(v_exercise->'configuration')='object' then (
        select jsonb_object_agg(c.key,btrim(c.value#>>'{}')) from jsonb_each(v_exercise->'configuration') c
        where jsonb_typeof(c.value)='string' and btrim(c.value#>>'{}')<>'' and c.key ~ '^[a-z_]{1,40}$' and char_length(c.value#>>'{}')<=500) end;
      insert into public.program_workout_exercises(workout_id,exercise_id,exercise_name_snapshot,prescription_snapshot,position,superset_group,superset_rest_seconds,configuration)
      values(v_workout_id,v_exercise_id,v_name,v_prescription,v_exercise_pos::smallint,v_superset_group,v_superset_rest::smallint,v_configuration) returning id into v_workout_exercise_id;
      if jsonb_typeof(v_exercise->'sets')='array' and jsonb_array_length(v_exercise->'sets')>0 then
        v_position:=0;
        for v_set in select value from jsonb_array_elements(v_exercise->'sets') limit 20 loop
          v_position:=v_position+1;
          v_reps:=case when coalesce(v_set->>'reps','') ~ '^[0-9]{1,3}$' and (v_set->>'reps')::integer>0 then (v_set->>'reps')::integer end;
          insert into public.program_exercise_sets(workout_exercise_id,set_number,reps) values(v_workout_exercise_id,v_position::smallint,v_reps);
        end loop;
        v_exercise_id:=null;
        continue;
      end if;
      v_set_count:=1; v_reps:=null;
      if v_prescription is not null then
        v_match:=regexp_match(v_prescription,'(\d+)\s*[\*xх×]\s*(\d+)','i');
        if v_match is not null then v_set_count:=greatest(1,least(20,v_match[1]::integer)); v_reps:=greatest(1,least(999,v_match[2]::integer));
        else
          v_match:=regexp_match(v_prescription,'(\d+)\s*(?:подход(?:а|ов)?|круг(?:а|ов)?)','i'); if v_match is not null then v_set_count:=greatest(1,least(20,v_match[1]::integer)); end if;
          v_match:=regexp_match(v_prescription,'по\s*(\d+)','i');
          if v_match is not null then v_reps:=greatest(1,least(999,v_match[1]::integer));
          elsif v_prescription~'^\s*\d+\s*-\s*\d+' then v_match:=regexp_match(v_prescription,'^\s*(\d+)'); v_reps:=greatest(1,least(999,v_match[1]::integer));
          elsif v_prescription~*'^\s*\d+\s*(?:$|раз|повтор|повт|шаг)' then v_match:=regexp_match(v_prescription,'^\s*(\d+)'); v_reps:=greatest(1,least(999,v_match[1]::integer)); end if;
        end if;
      end if;
      for v_set_number in 1..v_set_count loop insert into public.program_exercise_sets(workout_exercise_id,set_number,reps) values(v_workout_exercise_id,v_set_number::smallint,v_reps); end loop;
      v_exercise_id:=null;
    end loop;
  end loop;
  return v_program_id;
end; $function$;
