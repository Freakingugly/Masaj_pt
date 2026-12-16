# Database migration history

Audit date: 2026-12-16.

## Reconciliation result

- SQL migration files in `supabase/migrations/`: 25.
- Rows returned by the Supabase migration history: 25.
- Missing migration versions in the database: none.
- Database versions without a matching repository file: none.
- Version/timestamp mismatches: none.
- All 25 versions are aligned between GitHub and Supabase, including `20261216102946_api_rate_limits_and_antispam`.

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
