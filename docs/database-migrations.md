# Database migration history

Audit date: 2026-12-28.

## Reconciliation result

- SQL migration files in `supabase/migrations/`: 51 (including the salon appointment migration in the current release branch).
- Rows returned by the Supabase migration history: 51.
- Missing migration versions in the database: none after PR #120 is merged.
- Database versions without a matching repository file: none.
- Version/timestamp mismatches: none after PR #120 is merged.
- The migration `20261228122825_persist_salon_on_appointments` is applied in production and is included in the current release branch; it adds `appointments.partner_profile_id` and updates the atomic booking RPC.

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
