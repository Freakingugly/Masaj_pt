-- Pending ownership claims for admin-created partner profiles.
create table if not exists public.partner_owner_claims (
  id uuid primary key default gen_random_uuid(),
  partner_profile_id uuid not null references public.partner_profiles(id) on delete cascade,
  created_by_user_id uuid not null references public.users(id) on delete restrict,
  phone_normalized text not null,
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending','claimed','cancelled','expired')),
  expires_at timestamptz not null,
  claimed_by_user_id uuid references public.users(id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists partner_owner_claims_pending_profile_unique
  on public.partner_owner_claims(partner_profile_id) where status='pending';
create index if not exists partner_owner_claims_phone_pending_idx
  on public.partner_owner_claims(phone_normalized, expires_at) where status='pending';
alter table public.partner_owner_claims enable row level security;
revoke all on table public.partner_owner_claims from anon, authenticated;
grant all on table public.partner_owner_claims to service_role;

create or replace function public.claim_partner_owner(
  p_claim_id uuid,
  p_user_id uuid,
  p_phone_normalized text
) returns table(partner_profile_id uuid, display_name text, referral_code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim public.partner_owner_claims%rowtype;
  v_profile public.partner_profiles%rowtype;
  v_code text;
begin
  update public.partner_owner_claims
     set status='claimed', claimed_by_user_id=p_user_id, claimed_at=now()
   where id=p_claim_id and status='pending'
     and expires_at>now() and phone_normalized=p_phone_normalized
   returning * into v_claim;
  if not found then
    raise exception 'CLAIM_INVALID_OR_EXPIRED';
  end if;

  select * into v_profile from public.partner_profiles
   where id=v_claim.partner_profile_id for update;
  if not found then raise exception 'PARTNER_PROFILE_NOT_FOUND'; end if;

  update public.partner_profiles
     set owner_user_id=p_user_id, updated_at=now()
   where id=v_profile.id;

  update public.partner_members
     set status='removed'
   where partner_profile_id=v_profile.id
     and user_id<>p_user_id and member_role='owner' and status='active';

  update public.users set role='partner' where id=p_user_id and role='patient';

  insert into public.partner_members(
    partner_profile_id,user_id,member_role,status,invited_by_user_id,accepted_at
  ) values(v_profile.id,p_user_id,'owner','active',v_claim.created_by_user_id,now())
  on conflict(partner_profile_id,user_id) do update
    set member_role='owner',status='active',invited_by_user_id=excluded.invited_by_user_id,accepted_at=now();

  select code into v_code from public.partner_referral_codes
   where partner_referral_codes.partner_profile_id=v_profile.id and is_active=true
   order by created_at desc limit 1;

  return query select v_profile.id,v_profile.display_name,v_code;
end;
$$;
revoke all on function public.claim_partner_owner(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.claim_partner_owner(uuid,uuid,text) to service_role;
