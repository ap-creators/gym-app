-- Issue #213: errors of the app on a phone were known only from the users' screenshots.
--
-- The app now sends a report when a screen fails to render or a script throws:
--   what broke  the text of the error and its stack (cleaned on the phone of e-mails, tokens,
--               ids and long numbers), the React component stack;
--   where       the name of the screen, the build (the commit of the deploy);
--   on what     the browser's user agent, the size of the window, whether the app is opened
--               from the Home Screen, the language, whether the phone was online.
-- No account, no address of the page: a report cannot be tied to a person.
--
-- Reports are written only through report_client_error, also before sign-in, and read only with
-- the service role (the dashboard). The function cuts every field to its length, takes at most
-- 300 reports an hour from everybody together, so the open door cannot fill the database, and
-- drops reports older than 90 days.

create table if not exists public.client_error_reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- The clock of the phone: a report made without a connection arrives later.
  occurred_at timestamptz,
  source text not null,
  screen text,
  build text,
  message text not null,
  stack text,
  component_stack text,
  user_agent text,
  viewport text,
  standalone boolean,
  language text,
  online boolean
);
create index if not exists client_error_reports_created_idx on public.client_error_reports(created_at desc);

alter table public.client_error_reports enable row level security;
revoke all on public.client_error_reports from public, anon, authenticated;
grant all on public.client_error_reports to service_role;
-- No policy on purpose: neither a visitor nor a signed-in user reads or writes the table itself.

create or replace function public.report_client_error(p_report jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message text := nullif(btrim(left(p_report->>'message', 500)), '');
  v_occurred timestamptz;
begin
  if v_message is null then return; end if;
  if (select count(*) from public.client_error_reports where created_at > now() - interval '1 hour') >= 300 then return; end if;

  begin
    v_occurred := (p_report->>'occurred_at')::timestamptz;
  exception when others then
    v_occurred := null;
  end;

  delete from public.client_error_reports where created_at < now() - interval '90 days';

  insert into public.client_error_reports(occurred_at, source, screen, build, message, stack, component_stack, user_agent, viewport, standalone, language, online)
  values (
    v_occurred,
    case when p_report->>'source' in ('render', 'error', 'unhandledrejection') then p_report->>'source' else 'other' end,
    nullif(left(p_report->>'screen', 60), ''),
    nullif(left(p_report->>'build', 60), ''),
    v_message,
    nullif(left(p_report->>'stack', 4000), ''),
    nullif(left(p_report->>'component_stack', 4000), ''),
    nullif(left(p_report->>'user_agent', 300), ''),
    nullif(left(p_report->>'viewport', 30), ''),
    case p_report->>'standalone' when 'true' then true when 'false' then false end,
    nullif(left(p_report->>'language', 20), ''),
    case p_report->>'online' when 'true' then true when 'false' then false end
  );
end;
$$;

revoke all on function public.report_client_error(jsonb) from public;
grant execute on function public.report_client_error(jsonb) to anon, authenticated, service_role;
