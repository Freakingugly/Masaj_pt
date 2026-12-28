# Database migration history

Audit date: 2026-12-28.

## Reconciliation result

- SQL migration files in `supabase/migrations/`: 51.
- Rows returned by the production Supabase migration history: 51.
- All 51 applied migration names have a corresponding repository SQL file; there are no missing or extra migrations by descriptive name.
- 35 repository filename version prefixes match the production version identifiers exactly.
- 16 historical migration files have a different timestamp prefix from the version recorded in Supabase. The SQL names match; the mapping is documented below.
- The latest migration, `20261228122825_persist_salon_on_appointments.sql`, matches exactly and adds `appointments.partner_profile_id` plus the salon-aware atomic booking RPC.

The 16 timestamp differences are historical reconciliation issues, not unapplied migrations. They are intentionally not repaired by renaming files or rewriting Supabase migration history.

Historical version-prefix differences (database version → repository filename):

| Database version | Recorded migration name | Repository SQL file |
|---|---|---|
| `20261216114829` | `admin_permanent_specialist_purge` | `20261216134700_admin_permanent_specialist_purge.sql` |
| `20261217095355` | `browser_auth_foundation` | `20261217100000_browser_auth_foundation.sql` |
| `20261217123127` | `create_patient_reviews` | `20261217130000_create_patient_reviews.sql` |
| `20261217124339` | `partner_program_foundation` | `20261217140000_partner_program_foundation.sql` |
| `20261218082212` | `partner_referrals` | `20261218100000_partner_referrals.sql` |
| `20261218083547` | `admin_partner_invitations` | `20261218120000_admin_partner_invitations.sql` |
| `20261218115654` | `partner_role` | `20261218160000_partner_role.sql` |
| `20261218121623` | `partner_owner_phone_claims` | `20261218150000_partner_owner_phone_claims.sql` |
| `20261218122433` | `fix_partner_owner_claim_ambiguity` | `20261218133000_fix_partner_owner_claim_ambiguity.sql` |
| `20261218122447` | `qualify_partner_owner_claim_columns` | `20261218133500_qualify_partner_owner_claim_columns.sql` |
| `20261218123018` | `promote_owner_role_after_claim` | `20261218140000_promote_owner_role_after_claim.sql` |
| `20261218124600` | `partner_specialist_team_consent` | `20261218170000_partner_specialist_team_consent.sql` |
| `20261218125757` | `partner_team_specialist_delete_cascade` | `20261218171000_partner_team_specialist_delete_cascade.sql` |
| `20261218125842` | `partner_public_profile_logo` | `20261218172000_partner_public_profile_logo.sql` |
| `20261221100245` | `partner_location_settings` | `20261221130000_partner_location_settings.sql` |
| `20261223064335` | `isolate_salon_service_catalog_fields` | `20261223100000_isolate_salon_service_catalog_fields.sql` |

Four historical rows have a different descriptive `name` value in Supabase than the current filename suffix:

| Version | Repository filename suffix | Name recorded in Supabase |
|---|---|---|
| `20261215114535` | `atomic_schedule_override` | `20261215090000_atomic_schedule_override` |
| `20261215114537` | `specialist_self_service_profiles` | `20261215091000_specialist_self_service_profiles` |
| `20261215114538` | `appointment_lifecycle_and_earnings_privacy` | `20261215092000_appointment_lifecycle_and_earnings_privacy` |
| `20261215114541` | `chat_retention_cleanup_every_minute` | `20261215093000_chat_retention_cleanup_every_minute` |

These are descriptive-name differences only: the migration version identifiers match exactly. They were left unchanged to avoid rewriting Supabase's migration history or risking reapplication of already-applied SQL.

## Safe migration workflow

1. Create a new, timestamped SQL file in `supabase/migrations/`.
2. Review the SQL for idempotency, locking, data loss, RLS, and grants before applying it.
3. Apply the migration to the intended Supabase project.
4. Confirm that Supabase records the same version as the new file.
5. Verify the resulting schema and permissions, then commit the matching migration file to GitHub.
6. Never edit or rename an already-applied migration to make its history appear different. Use a new forward-only migration for corrections.
