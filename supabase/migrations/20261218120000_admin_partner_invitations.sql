-- Admin-created partner invitations may be addressed to an email even if it is not verified or registered yet.
alter table public.partner_invitations
  add column if not exists admin_target_email text;

create index if not exists partner_invitations_admin_target_email_pending_idx
  on public.partner_invitations (lower(admin_target_email), expires_at)
  where status = 'pending' and admin_target_email is not null;
