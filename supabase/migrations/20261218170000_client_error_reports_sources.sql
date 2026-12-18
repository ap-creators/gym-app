-- Issue #213, second part: the app also reports a request the server refused and a failure it
-- handled itself. The function is the one of 20261218150000 with two more kinds of source:
--   request   «POST /rest/v1/rpc/start_workout → 400 P0001: Future workout cannot be started»;
--   console   what the app wrote with console.error, such as «Unable to load home calendar: …».
-- Everything else is unchanged: every field is cut, 300 reports an hour, 90 days.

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
    case when p_report->>'source' in ('render', 'error', 'unhandledrejection', 'request', 'console') then p_report->>'source' else 'other' end,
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
