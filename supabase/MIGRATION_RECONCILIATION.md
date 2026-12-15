# Supabase migration reconciliation

**Production safety:** no production migration, migration repair, reset, Edge Function deployment, or schema change has been executed during this work. Keep that boundary until the changes have passed isolated testing and a verified backup exists.

## Production migration history

The production project reports 17 applied versions:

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

## Recovered and reconciled history

- The original baseline schema and seed SQL were recovered from `supabase_migrations.schema_migrations.statements` and restored under their original versions.
- The support-ticket migration was also recovered from the same migration-history table and restored exactly.
- The duplicate `20261214190000` prefixes were removed. All 17 production migration versions now have corresponding local files.
- The original chat-retention migration ran hourly. A later repository change switched the live cron job to every minute. The original migration file now reflects the recorded SQL, and a separate pending migration tracks the later schedule change.
- The original reminder migration record contains a literal secret. That literal is intentionally **not** copied into GitHub. The local migration creates a random secret only when one does not already exist. Production Vault metadata shows the reminder secret was subsequently updated/rotated; the current cron job and verifier use Vault dynamically.
- The local overlap migration differs only in formatting/comments from the recorded SQL.
- The reminder migration is intentionally safer than the historical recorded SQL because it does not embed the old literal secret.

## Previously manual production changes now tracked as pending migrations

The following objects already exist in production, but their original SQL was applied outside the recorded 17-version migration history:

- `share_earnings`, the appointment status check, and the `masaj-complete-expired-appointments` cron job.
- `credentials_media` and the `specialist-assets` bucket (now 50 MB).

They are now represented by idempotent pending migrations with new versions so a fresh environment can reproduce the current setup. These new versions are not recorded as applied in production.

## New changes in this review branch

- `20261215090000_atomic_schedule_override.sql` adds the transactional schedule override RPC. Production does not have this function yet.
- `20261215091000_specialist_self_service_profiles.sql` formalizes the previously manual profile-document setup.
- `20261215092000_appointment_lifecycle_and_earnings_privacy.sql` formalizes the previously manual lifecycle/privacy setup.
- `20261215093000_chat_retention_cleanup_every_minute.sql` formalizes the live per-minute cleanup schedule.

The updated API calls `set_schedule_override`, so its SQL migration must be applied before that API version is deployed.

## Safe rollout sequence

1. Review this branch and the exact migration diffs.
2. Create or use an isolated Supabase test database and apply all migrations from an empty database.
3. Test the schedule RPC for valid intervals, invalid intervals, overlaps, day-off updates, and rollback preservation.
4. Test API review privacy and existing appointment flows.
5. Take and verify a production backup.
6. Apply the reviewed pending migrations to production, then deploy the matching Edge Function.
7. Verify cron jobs, bookings, specialist schedule editing, and public reviews.

Do not use `supabase migration repair`, reset, or mark versions applied as a shortcut. The goal is to keep the recorded history and executable SQL reproducible without discarding production data.
