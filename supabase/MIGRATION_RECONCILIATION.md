# Supabase migration reconciliation

**Do not run `supabase db push`, `supabase migration repair`, reset, or apply migrations to production until this document is resolved and a database backup is available.**

The production project currently reports these 17 applied versions:

- `20261214110757` — `massage_booking_schema`
- `20261214110804` — `massage_booking_seed`
- `20261214161757` — `specialist_flexible_services_and_schedule`
- `20261214162258` — `appointment_service_snapshots`
- `20261214173111` — `specialist_credentials`
- `20261214180152` — `appointment_chat_messages`
- `20261214190458` — `tighten_client_grants_and_fk_indexes`
- `20261214192019` — `create_specialist_reviews`
- `20261214195526` — `add_optional_chat_closure_and_retention`
- `20261214201048` — `create_support_tickets_center`
- `20261214210850` — `enforce_appointment_no_overlap`
- `20261214212002` — `appointment_reminder_schedule`
- `20261214212030` — `secure_reminder_cron_verification`
- `20261214213131` — `appointment_reschedule_requests`
- `20261214213353` — `reset_reminders_after_reschedule`
- `20261214220147` — `deduplicate_appointment_overlap_and_index_foreign_keys`
- `20261214220259` — `enforce_ten_minute_booking_buffer`

Migration filenames in this branch have been aligned to the corresponding production timestamps where the migration names clearly correspond. The three duplicate `20261214190000` prefixes have therefore been removed.

## Remaining discrepancies

Production has three versions for which this repository has no matching migration file:

- `20261214110757_massage_booking_schema`
- `20261214110804_massage_booking_seed`
- `20261214201048_create_support_tickets_center`

This repository also contains migrations whose versions are not in production history:

- `20261214180000_appointment_lifecycle_and_earnings_privacy.sql`
- `20261215090000_atomic_schedule_override.sql` (new in this branch)
- `20261215091000_specialist_self_service_profiles.sql`

The live database already has the `specialists.credentials_media` column, the `specialist-assets` bucket, and the support-ticket table. That confirms those schema objects exist, but does not prove which migration created them or whether the historical SQL is identical.

## Safe completion sequence

1. Take and verify a production backup.
2. Recover the exact original SQL for the three production-only versions from Git history/deployment records, especially the baseline schema and seed migrations. Do not recreate a baseline from guesses.
3. Compare the SQL for every matching timestamp against the actual deployed schema and deployment records. Migration history stores version/name metadata, not the SQL body.
4. Determine whether the lifecycle and specialist self-service migrations were applied manually or folded into another deployed migration. Check the cron job and all affected columns/constraints.
5. Only after that evidence is complete, prepare a reviewed migration-history reconciliation plan. Do not mark a migration applied merely because some of its objects exist.
6. Test the final migration set against a disposable Supabase branch/database before any production operation.

The new atomic schedule RPC migration must be applied before deploying the updated API function that calls it. Until the migration history is reconciled, keep both changes on this review branch and do not deploy the Edge Function.
