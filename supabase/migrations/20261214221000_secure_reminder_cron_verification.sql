create or replace function public.verify_reminder_cron_secret(candidate text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select candidate is not null
    and candidate = (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'masaj_reminder_cron_secret'
      limit 1
    );
$$;

revoke all on function public.verify_reminder_cron_secret(text) from public, anon, authenticated;
grant execute on function public.verify_reminder_cron_secret(text) to service_role;