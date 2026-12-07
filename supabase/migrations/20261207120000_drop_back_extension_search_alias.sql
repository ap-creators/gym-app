-- Hyperextensions are no longer found by the query «разгибания» (#172).
--
-- Before: the eight hyperextension exercises of the base carried the hidden search name
-- «разгибания спины». The exercise search matches a query word against the words of the hidden names,
-- so «разгибания» listed every hyperextension next to the arm and leg extensions. The owner asked for
-- the extensions only.
--
-- Now the hidden name is removed. The exercises keep their other hidden name «гиперэкстензии» and are
-- found by «гиперэкстензия» as before. The query «разгибания спины» no longer finds them.
--
-- Nothing else reads this name: resolve_catalog_exercise_id links a program exercise by an alias only
-- when one exercise has it, and eight had this one. The eight exercises have the status «legacy», so
-- catalog_links_guard, which checks published exercises, lets the rows go.

delete from public.exercise_aliases
where lower(btrim(alias)) = 'разгибания спины';
