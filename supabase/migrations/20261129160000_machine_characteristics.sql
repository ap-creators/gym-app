-- Issue #149: the characteristics of a machine are «Положение сиденья», «Положение спинки»,
-- «Положение упора для ног», «Рукоять» and «Положение рукояти». The seat already has its column; the
-- other four are added. Grip, stance and bench belong to the exercise, not to the machine, and are kept
-- with each recorded set. The columns of the first list (grip width, bench angle, support, safety
-- stops, range of motion, notes) stay: nothing reads them any more, and nothing is deleted.
begin;
alter table public.exercise_configurations
  add column if not exists back_setting text check (char_length(back_setting) <= 500),
  add column if not exists foot_support_setting text check (char_length(foot_support_setting) <= 500),
  add column if not exists handle_setting text check (char_length(handle_setting) <= 500),
  add column if not exists handle_position_setting text check (char_length(handle_position_setting) <= 500);
commit;
