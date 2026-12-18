-- Ensure an accepted one-time owner claim also promotes the account's global role.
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
  update public.partner_owner_claims as poc
     set status='claimed', claimed_by_user_id=p_user_id, claimed_at=now()
   where poc.id=p_claim_id and poc.status='pending'
     and poc.expires_at>now() and poc.phone_normalized=p_phone_normalized
   returning poc.* into v_claim;
  if not found then raise exception 'CLAIM_INVALID_OR_EXPIRED'; end if;

  select pp.* into v_profile from public.partner_profiles as pp
   where pp.id=v_claim.partner_profile_id for update;
  if not found then raise exception 'PARTNER_PROFILE_NOT_FOUND'; end if;

  update public.partner_profiles as pp
     set owner_user_id=p_user_id, updated_at=now()
   where pp.id=v_profile.id;

  update public.partner_members as pm
     set status='removed'
   where pm.partner_profile_id=v_profile.id
     and pm.user_id<>p_user_id and pm.member_role='owner' and pm.status='active';

  insert into public.partner_members(
    partner_profile_id,user_id,member_role,status,invited_by_user_id,accepted_at
  ) values(v_profile.id,p_user_id,'owner','active',v_claim.created_by_user_id,now())
  on conflict on constraint partner_members_partner_profile_id_user_id_key do update
    set member_role='owner',status='active',invited_by_user_id=excluded.invited_by_user_id,accepted_at=now();

  update public.users as u
     set role='partner'
   where u.id=p_user_id and u.role='patient';

  select prc.code into v_code from public.partner_referral_codes as prc
   where prc.partner_profile_id=v_profile.id and prc.is_active=true
   order by prc.created_at desc limit 1;

  return query select v_profile.id,v_profile.display_name,v_code;
end;
$$;

revoke all on function public.claim_partner_owner(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.claim_partner_owner(uuid,uuid,text) to service_role;

-- Repair the account that has already accepted this invitation.
update public.users
   set role='partner'
 where id='e9b682fd-ce32-442d-b2cd-a0025ad40c7b'::uuid
   and role='patient';
