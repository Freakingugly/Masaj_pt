# Supabase production reconciliation

**Last verified:** 2026-12-28.

This file records the production state checked against Supabase, rather than an earlier planned rollout.

## Production migration history

Supabase currently reports **51 applied migrations**, matching the 51 SQL files in the repository by migration name. Sixteen historical filename timestamp prefixes differ from their production version identifiers; none are missing or extra by descriptive name. The exact mapping is recorded in `docs/database-migrations.md`. The latest migration `20261228122825_persist_salon_on_appointments.sql` matches exactly. The table below is the original 24-migration baseline snapshot, retained for historical reference rather than a complete current listing:

| Version | Recorded name |
|---|---|
| 20261214110757 | massage_booking_schema |
| 20261214110804 | massage_booking_seed |
| 20261214161757 | specialist_flexible_services_and_schedule |
| 20261214162258 | appointment_service_snapshots |
| 20261214173111 | specialist_credentials |
| 20261214180152 | appointment_chat_messages |
| 20261214190458 | tighten_client_grants_and_fk_indexes |
| 20261214192019 | create_specialist_reviews |
| 20261214195526 | add_optional_chat_closure_and_retention |
| 20261214201048 | create_support_tickets_center |
| 20261214210850 | enforce_appointment_no_overlap |
| 20261214212002 | appointment_reminder_schedule |
| 20261214212030 | secure_reminder_cron_verification |
| 20261214213131 | appointment_reschedule_requests |
| 20261214213353 | reset_reminders_after_reschedule |
| 20261214220147 | deduplicate_appointment_overlap_and_index_foreign_keys |
| 20261214220259 | enforce_ten_minute_booking_buffer |
| 20261215114535 | 20261215090000_atomic_schedule_override |
| 20261215114537 | 20261215091000_specialist_self_service_profiles |
| 20261215114538 | 20261215092000_appointment_lifecycle_and_earnings_privacy |
| 20261215114541 | 20261215093000_chat_retention_cleanup_every_minute |
| 20261215114542 | 20261215100000_specialist_service_editor_and_first_visit_equipment_fee |
| 20261215120334 | service_catalog_cleanup |
| 20261216073042 | specialist_service_areas |

The service-area migration is tracked locally as `supabase/migrations/20261216073042_specialist_service_areas.sql`, matching the version actually recorded by production. It adds `public.specialists.location_settings` as non-null JSONB with an empty-object default. The column was independently verified in the live database.

## Deployed application state

- Supabase Edge Function `api` is active at version 58 with JWT verification disabled for the Telegram Mini App request flow.
- The deployed API source was compared with `supabase/functions/api/index.ts`; the contents matched at the time of verification.
- `telegram-bot` is active at version 6.
- The production `specialists.location_settings` column exists with the expected type, nullability, and default.
- GitHub Actions run 322 completed successfully: JavaScript syntax check and project structure checks both passed.

## Security and performance observations

The Supabase advisors currently report 15 tables with RLS enabled and no policies, plus the `pg_net` extension in the `public` schema. The app's API uses the service-role client and direct client grants were previously revoked; verify table grants and API access paths before adding policies. Do not add broad policies merely to silence the advisor.

Performance advisors report two unindexed foreign keys on `patient_service_equipment_charges` (the service and specialist references). They also report unused indexes; with a young or lightly used application, do not remove indexes based only on that observation.

## Safe change procedure

1. Inspect the current GitHub tree and production migration history before changing SQL.
2. Keep each migration filename version aligned with the version actually intended for that environment.
3. Make additive, backward-compatible schema changes first; deploy code that depends on them only after the schema is verified.
4. Run the repository checks and inspect the resulting GitHub Actions run.
5. Compare the deployed Edge Function source with the repository after deployment.
6. Verify critical flows in the actual Mini App; static checks do not replace end-to-end testing.
7. Never reset production, repair migration history, or apply destructive SQL as a shortcut. Back up and explicitly review any destructive operation first.
