-- Sets are entered by two fields: the weight and the amount (December 2026, agreed with the owner).
-- A hold takes an extra weight, a carry is counted in steps, and a one-sided exercise names no side:
-- one side is done, then the other, with the same reps. Only wider than before: every result that was
-- accepted still is, and recorded sets are not touched. The rest of the function is unchanged.
begin;
do $$
declare def text := pg_get_functiondef('public.validate_result_snapshot_v2()'::regprocedure);
  step text[];
begin
  foreach step slice 1 in array array[
    ['if coalesce(r->>''side'','''') not in (''left'',''right'') then raise exception ''Choose a side''',
     'if r->>''side'' is not null and r->>''side'' not in (''left'',''right'') then raise exception ''Invalid side'''],
    ['when ''duration'' then allowed:=array[''duration_seconds''];required:=allowed;',
     'when ''duration'' then allowed:=array[''duration_seconds'',''weight''];required:=array[''duration_seconds''];'],
    ['when ''carry'' then allowed:=array[''weight'',''duration_seconds'',''distance_meters''];',
     'when ''carry'' then allowed:=array[''weight'',''reps'',''duration_seconds'',''distance_meters''];'],
    ['r->>''duration_seconds'' is null and r->>''distance_meters'' is null',
     'r->>''reps'' is null and r->>''duration_seconds'' is null and r->>''distance_meters'' is null'],
    ['Carry requires distance or time', 'Carry requires steps, distance or time']
  ] loop
    continue when position(step[2] in def) > 0; -- already applied
    if (length(def) - length(replace(def, step[1], ''))) / length(step[1]) <> 1 then
      raise exception 'validate_result_snapshot_v2 differs from the expected one near: %', left(step[1], 60);
    end if;
    def := replace(def, step[1], step[2]);
  end loop;
  execute def;
end $$;
revoke all on function public.validate_result_snapshot_v2() from public, anon, authenticated;
commit;
