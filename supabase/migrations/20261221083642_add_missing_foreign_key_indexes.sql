-- Add indexes for foreign-key columns identified by Supabase Performance Advisor.
-- These improve joins and parent-row updates/deletes without changing access rules.
create index if not exists partner_applications_partner_profile_id_idx on public.partner_applications (partner_profile_id);
create index if not exists partner_applications_reviewed_by_user_id_idx on public.partner_applications (reviewed_by_user_id);
create index if not exists partner_invitations_accepted_by_user_id_idx on public.partner_invitations (accepted_by_user_id);
create index if not exists partner_invitations_invited_by_user_id_idx on public.partner_invitations (invited_by_user_id);
create index if not exists partner_members_invited_by_user_id_idx on public.partner_members (invited_by_user_id);
create index if not exists partner_owner_claims_claimed_by_user_id_idx on public.partner_owner_claims (claimed_by_user_id);
create index if not exists partner_owner_claims_created_by_user_id_idx on public.partner_owner_claims (created_by_user_id);
create index if not exists partner_profiles_approved_by_user_id_idx on public.partner_profiles (approved_by_user_id);
create index if not exists partner_referral_codes_created_by_user_id_idx on public.partner_referral_codes (created_by_user_id);
create index if not exists partner_team_specialists_invited_by_user_id_idx on public.partner_team_specialists (invited_by_user_id);
create index if not exists patient_service_equipment_charges_service_id_idx on public.patient_service_equipment_charges (service_id);
create index if not exists patient_service_equipment_charges_specialist_id_idx on public.patient_service_equipment_charges (specialist_id);
