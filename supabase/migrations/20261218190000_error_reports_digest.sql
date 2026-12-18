-- Issue #213, third part: once a day the new error reports become tasks in GitHub Issues.
--
-- The Edge Function error-reports-digest reads the rows nobody has read yet, makes one task for
-- each distinct error (or a comment in the task that already exists) and marks the rows as
-- read. pg_cron calls it every day at 06:00 UTC (09:00 in Moscow) through pg_net, with the same
-- cron token from the Vault that the push dispatch uses (gym_push_cron_token): no new secret.
-- The function itself needs GITHUB_ISSUES_TOKEN, which the Telegram bot already has.

alter table public.client_error_reports add column if not exists digested_at timestamptz;
create index if not exists client_error_reports_new_idx on public.client_error_reports(id) where digested_at is null;

create schema if not exists private;

create or replace function private.dispatch_error_digest()
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  cron_token text;
begin
  select decrypted_secret into cron_token from vault.decrypted_secrets where name = 'gym_push_cron_token';
  if cron_token is null then raise exception 'Cron secret not configured'; end if;
  perform net.http_post(
    url := 'https://sjggdpyficjkpcmybbfr.supabase.co/functions/v1/error-reports-digest',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-digest-key', cron_token),
    timeout_milliseconds := 60000
  );
end;
$$;

revoke all on function private.dispatch_error_digest() from public, anon, authenticated;

select cron.schedule('gym-error-digest', '0 6 * * *', 'select private.dispatch_error_digest();');
