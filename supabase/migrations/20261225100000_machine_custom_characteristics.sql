-- Issue #184: a machine can have a characteristic the app does not list (the pads of a hip machine,
-- the height of a roller). The person names it and gives its value in the machine's form. The rows
-- are kept with the other characteristics of that machine in that exercise, as a list of
-- {"label": "...", "value": "..."}: at most ten, a name of up to 40 characters, a value of up to 60.
-- Nothing is rewritten: the rows that exist get an empty list.
begin;
alter table public.exercise_configurations
  add column if not exists custom_settings jsonb not null default '[]'::jsonb;
alter table public.exercise_configurations
  drop constraint if exists exercise_configurations_custom_settings_check;
alter table public.exercise_configurations
  add constraint exercise_configurations_custom_settings_check check (
    jsonb_typeof(custom_settings) = 'array'
    and jsonb_array_length(custom_settings) <= 10
    and pg_column_size(custom_settings) <= 4096
  );
commit;
