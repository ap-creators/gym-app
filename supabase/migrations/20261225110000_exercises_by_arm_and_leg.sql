-- Issue #239: «Количество рук» and «Рабочие ноги» are not a setting of an exercise: how many arms or
-- legs work stands in its name. Each of the 44 cards of the shared base that asked it gets a pair,
-- «… в одну руку» / «… на одной ноге»: a row of its own, a copy of the card as it is now (texts, tags,
-- axes, measurement), under a new id, key, name and catalog number. The app shows the card with both
-- arms or legs and the pair with one (src/lib/exerciseLimbSplit.js); the rows of the cards themselves
-- are not changed, and nothing recorded is moved: programs, planned workouts and done sets keep
-- pointing at the card they were made with.
-- The pair is done on the machines of its card; a pair done at a crossover has none, like its card
-- (20261225090000_cable_station_without_machine.sql).
-- Can be run again: a pair that exists is left as it is.
begin;
create temporary table limb_pairs(source_key text, pair_id uuid, pair_key text, pair_name text, pair_number integer) on commit drop;
insert into limb_pairs values
    ('rebuild_chest_24', '9aa5f4e2-0263-40df-9888-de51a57ff2c5'::uuid, 'rebuild_chest_24_one_arm', 'Жим сидя в рычажном тренажёре вперёд в одну руку', 341),
    ('rebuild_chest_26', 'a5f98d8c-607d-4895-abf9-fd17909fffe5'::uuid, 'rebuild_chest_26_one_arm', 'Жим сидя в кроссовере вперёд в одну руку', 342),
    ('rebuild_chest_28', '040bccc5-504e-4f25-acf5-6de759a3af1f'::uuid, 'rebuild_chest_28_one_arm', 'Жим стоя в кроссовере вниз в одну руку', 343),
    ('rebuild_chest_29', 'bd0dc682-9372-4e88-9e90-7eda9bbfa450'::uuid, 'rebuild_chest_29_one_arm', 'Жим стоя в кроссовере вперёд в одну руку', 344),
    ('rebuild_chest_70', '3de59612-c96f-4e4e-aea0-8a1d88ce1c51'::uuid, 'rebuild_chest_70_one_arm', 'Жим сидя в блочном тренажёре вперёд в одну руку', 345),
    ('rebuild_legs_46', '18b342b8-4117-44c2-b15f-6d508a535b7d'::uuid, 'rebuild_legs_46_one_leg', 'Разгибания одной ноги в блоке', 346),
    ('rebuild_legs_48', '217a1b5a-9d35-4cb6-aa7e-f91b25b9c35c'::uuid, 'rebuild_legs_48_one_leg', 'Сгибания одной ноги сидя в тренажёре', 347),
    ('rebuild_legs_49', '04e150a2-fc77-4a63-b918-35d97ab41901'::uuid, 'rebuild_legs_49_one_leg', 'Сгибания одной ноги лёжа в тренажёре', 348),
    ('rebuild_legs_77', '6b341c30-7468-433a-9620-14f9fe7bd159'::uuid, 'rebuild_legs_77_one_leg', 'Подъёмы на носки на одной ноге', 349),
    ('rebuild_legs_78', 'be4e4cdc-8e61-4817-a3aa-2c572f16a2ff'::uuid, 'rebuild_legs_78_one_leg', 'Подъёмы на носки на одной ноге стоя в тренажёре', 350),
    ('rebuild_legs_79', 'd9b5260b-824f-4331-bf62-3c2c4619c520'::uuid, 'rebuild_legs_79_one_leg', 'Подъёмы на носки на одной ноге стоя в наклоне в тренажёре', 351),
    ('rebuild_legs_80', 'e289a21c-5582-490a-bd4c-62c9df9db684'::uuid, 'rebuild_legs_80_one_leg', 'Подъёмы на носки на одной ноге сидя в тренажёре', 352),
    ('rebuild_legs_81', '591d0d4a-65a2-46c6-8f56-38937082f4f0'::uuid, 'rebuild_legs_81_one_leg', 'Подъёмы на носки на одной ноге в гакк-тренажёре', 353),
    ('rebuild_legs_82', 'b03fd62b-1f59-423c-bd97-92f49e72a8c7'::uuid, 'rebuild_legs_82_one_leg', 'Подъёмы на носки на одной ноге в тренажёре для жима ногами', 354),
    ('rebuild_legs_102', 'cc64f29c-aaff-405a-8456-daf58ac696da'::uuid, 'rebuild_legs_102_one_arm', 'Махи гирей одной рукой (свинг)', 355),
    ('rebuild_legs_115', '1df9b338-5976-4aaf-819d-bf42bc1d7e0a'::uuid, 'rebuild_legs_115_one_leg', 'Разгибания одной ноги в рычажном тренажёре', 356),
    ('rebuild_shoulders_22', '0b1b3482-cdc0-4251-81e3-107926d93f7c'::uuid, 'rebuild_shoulders_22_one_arm', 'Жим в кроссовере сидя в одну руку', 357),
    ('rebuild_shoulders_34', '20c63e01-f648-4313-ae7a-b1b565048bff'::uuid, 'rebuild_shoulders_34_one_arm', 'Тяга к груди стоя в наклоне в одну руку', 358),
    ('rebuild_arms_11', 'f1ae8aad-1424-420a-9fcc-4c7ddb7a9cfa'::uuid, 'rebuild_arms_11_one_arm', 'Сгибания рук с гантелями сидя в одну руку (80–90°)', 359),
    ('rebuild_arms_12', 'd2ccde25-7a12-45d8-87b6-faab7f6b770f'::uuid, 'rebuild_arms_12_one_arm', 'Сгибания рук с гантелями на наклонной скамье в одну руку (45–60°)', 360),
    ('rebuild_arms_17', '00c586a8-0618-434e-b1ac-0dc1f9c12315'::uuid, 'rebuild_arms_17_one_arm', 'Сгибания рук в блочном тренажёре Скотта в одну руку', 361),
    ('rebuild_arms_18', '330202df-f672-4079-815a-e59df0b046e4'::uuid, 'rebuild_arms_18_one_arm', 'Сгибания рук в рычажном тренажёре Скотта в одну руку', 362),
    ('rebuild_arms_23', '50e7f979-1b56-4f83-a040-7fbd00544d5b'::uuid, 'rebuild_arms_23_one_arm', 'Разгибания рук с гантелями из-за головы стоя в одну руку', 363),
    ('rebuild_arms_24', '0f3705ca-2e51-40eb-a61f-ac2198e9fb83'::uuid, 'rebuild_arms_24_one_arm', 'Разгибания рук с гантелями стоя в наклоне в одну руку', 364),
    ('rebuild_arms_25', 'b8f3d5d3-5d76-4c6b-aa3b-4900113eb7c3'::uuid, 'rebuild_arms_25_one_arm', 'Разгибания рук стоя в кроссовере лицом к блоку в одну руку', 365),
    ('rebuild_arms_26', '46599b4b-99ec-4caa-920e-5692a5f11ec9'::uuid, 'rebuild_arms_26_one_arm', 'Разгибания рук стоя в кроссовере спиной к блоку в одну руку', 366),
    ('rebuild_arms_28', '9ee103a0-4bed-4ccd-8d87-181539f4c2b4'::uuid, 'rebuild_arms_28_one_arm', 'Разгибания рук с гантелями сидя из-за головы в одну руку', 367),
    ('rebuild_arms_29', '126c45ba-9d17-448d-8c92-049697206153'::uuid, 'rebuild_arms_29_one_arm', 'Разгибания рук с гантелями сидя в наклоне в одну руку', 368),
    ('rebuild_arms_31', '89278791-0f00-4c18-b883-502418e829ac'::uuid, 'rebuild_arms_31_one_arm', 'Разгибания рук сидя в тренажёре в одну руку (упор перед собой)', 369),
    ('rebuild_arms_42', '07bd5e9c-2064-4fb9-aa71-7b1088c5ac36'::uuid, 'rebuild_arms_42_one_arm', 'Сгибания запястий с гантелями сидя в одну руку', 370),
    ('rebuild_arms_51', 'f3503894-9d65-4234-95ff-19b9ef3fe8d1'::uuid, 'rebuild_arms_51_one_arm', 'Пронация и супинация предплечья с гирей одной рукой', 371),
    ('rebuild_arms_52', '401960a2-fac0-4cfc-919c-6fbc71c291e8'::uuid, 'rebuild_arms_52_one_arm', 'Пронация и супинация предплечья с гантелью одной рукой', 372),
    ('rebuild_arms_53', '08549701-3470-4b8e-8695-5d460d536e9a'::uuid, 'rebuild_arms_53_one_arm', 'Сжатие кисти одной рукой', 373),
    ('rebuild_arms_54', '851426f8-e528-4e5f-9091-988519c14e4c'::uuid, 'rebuild_arms_54_one_arm', 'Вис на перекладине на одной руке', 374),
    ('rebuild_back_21', '4c1aecdb-b73b-4e6c-a353-7a6449e58c64'::uuid, 'rebuild_back_21_one_arm', 'Тяга верхнего блока к груди в одну руку', 375),
    ('rebuild_back_24', 'dfe3c5c6-219c-4031-ac2f-782d1b877b91'::uuid, 'rebuild_back_24_one_arm', 'Тяга сверху в рычажном тренажёре в одну руку', 376),
    ('rebuild_back_25', 'e9ed75c9-369e-4112-ba96-8a64fdab19a1'::uuid, 'rebuild_back_25_one_arm', 'Тяга по диагонали спереди в рычажном тренажёре в одну руку', 377),
    ('rebuild_back_26', '458a6b4e-b8e1-40c1-92ae-05ebd78ffdc2'::uuid, 'rebuild_back_26_one_arm', 'Горизонтальная тяга прямым хватом в одну руку', 378),
    ('rebuild_back_27', 'c133e979-e696-42e2-b9a0-f6730366721b'::uuid, 'rebuild_back_27_one_arm', 'Горизонтальная тяга параллельным хватом в одну руку', 379),
    ('rebuild_back_28', '6374eccb-fe4f-4c54-a1e7-c2599801b767'::uuid, 'rebuild_back_28_one_arm', 'Горизонтальная тяга обратным хватом в одну руку', 380),
    ('rebuild_back_30', '646581d9-7833-49ce-8087-eacdf2ed603e'::uuid, 'rebuild_back_30_one_arm', 'Горизонтальная тяга к груди в рычажном тренажёре в одну руку', 381),
    ('rebuild_back_31', '23c01887-69f3-46c2-998f-1f2f4e5a0c59'::uuid, 'rebuild_back_31_one_arm', 'Горизонтальная тяга к поясу в рычажном тренажёре в одну руку', 382),
    ('rebuild_back_34', 'e3587300-def6-46b2-882d-4b1388eecec4'::uuid, 'rebuild_back_34_one_arm', 'Тяга штанги в лэндмайне в одну руку', 383),
    ('rebuild_back_57', 'a3ee967a-b631-446c-bc01-6a9854157519'::uuid, 'rebuild_back_57_one_leg', 'Гиперэкстензия на одной ноге в наклонном тренажёре (акцент на поясницу)', 384);
do $$
declare copied text; numbered boolean;
begin
  -- Every column of the card but its identity and the row of the sheet it came from.
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into copied
  from information_schema.columns
  where table_schema = 'public' and table_name = 'exercises'
    and column_name not in ('id', 'canonical_key', 'name', 'catalog_number', 'source_row', 'created_at', 'updated_at');
  -- The catalog number the clips are bound by; a copy of the database made before it has none.
  select exists(select 1 from information_schema.columns where table_schema = 'public' and table_name = 'exercises' and column_name = 'catalog_number') into numbered;
  execute format(
    'insert into public.exercises (id, canonical_key, name, %3$s%1$s)
     select p.pair_id, p.pair_key, p.pair_name, %4$s%2$s
     from limb_pairs p join public.exercises e on e.canonical_key = p.source_key and e.owner_id is null
     on conflict (id) do nothing',
    copied, (select string_agg('e.' || c, ', ') from unnest(string_to_array(copied, ', ')) c),
    case when numbered then 'catalog_number, ' else '' end, case when numbered then 'p.pair_number, ' else '' end);
end $$;
insert into public.exercise_machine_profiles (exercise_id, machine_profile_id)
select p.pair_id, link.machine_profile_id
from limb_pairs p
join public.exercises e on e.canonical_key = p.source_key and e.owner_id is null
join public.exercises pair on pair.id = p.pair_id
join public.exercise_machine_profiles link on link.exercise_id = e.id
on conflict do nothing;
-- At a crossover there is no machine to choose (#285), whatever links the card still had.
delete from public.exercise_machine_profiles link using public.exercises e
where e.id = link.exercise_id and e.owner_id is null and e.canonical_key = any(array['rebuild_chest_26_one_arm', 'rebuild_chest_28_one_arm', 'rebuild_chest_29_one_arm', 'rebuild_shoulders_22_one_arm', 'rebuild_arms_25_one_arm', 'rebuild_arms_26_one_arm']);
commit;
