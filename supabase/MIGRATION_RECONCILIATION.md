# Supabase migration reconciliation

**Production safety:** do not run `supabase db push`, `supabase migration repair`, reset, or apply SQL to production until the baseline and seed history are recovered or a formally reviewed replacement plan is approved, and a verified backup exists.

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

## Recovered / reconciled files

- The three duplicate `20261214190000` prefixes have been removed.
- Migration filenames with clear one-to-one matches have been aligned to production versions.
- `20261214201048_create_support_tickets_center.sql` was reconstructed from the live production catalog: table columns/defaults, checks, foreign keys, indexes, RLS state and grants. Production currently has zero support-ticket rows. This is a catalog-based reconstruction, **not the original source SQL**, and must be reviewed before using it to bootstrap a new database.
- The chat-retention migration filename now matches the exact recorded production migration name.

## Still unresolved

1. `20261214110757_massage_booking_schema` — original baseline SQL is not present in the repository's reachable migration history.
2. `20261214110804_massage_booking_seed` — original seed SQL is not present. Current production rows cannot be assumed to equal the original seed data.
3. `20261214180000_appointment_lifecycle_and_earnings_privacy.sql` — local migration has no matching production history version, although its `share_earnings` column, appointment status constraint and cron job exist in production. Establish whether it was applied manually or its version history was lost.
4. `20261215091000_specialist_self_service_profiles.sql` — local migration has no matching production history version, although `credentials_media` and the `specialist-assets` bucket exist. Establish whether it was applied manually or folded into another deployment.
5. `20261215090000_atomic_schedule_override.sql` is a new pending migration created by this fix. It has **not** been applied to production.

## Safe next steps

1. Recover original baseline and seed SQL from the original operator/deployment machine, Supabase SQL editor history, backups, or another trusted copy. Do not synthesize them from current data.
2. Compare each recovered migration body with production schema and data.
3. Determine the true origin of lifecycle and specialist self-service changes; do not mark them applied solely because objects exist.
4. Review the catalog-reconstructed support migration against a fresh disposable database.
5. Run all migrations in order on an isolated test database and run API/Edge Function tests.
6. Only after all checks and a verified backup, prepare a separate, explicitly approved production rollout.

The API branch calls `set_schedule_override`; its SQL migration must be applied before that API version is deployed. Production Edge Functions and database remain unchanged.
