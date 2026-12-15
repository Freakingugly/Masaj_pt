-- Tighten access to tables that are accessed only by the trusted Edge Function.
REVOKE ALL PRIVILEGES ON TABLE public.work_schedule_intervals FROM anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.schedule_override_intervals FROM anon, authenticated;

-- The RLS event-trigger function is invoked by PostgreSQL's event trigger,
-- not by application clients. Remove default PUBLIC/client execution grants.
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM anon, authenticated;

-- Index foreign-key columns used by appointment history and message lookups.
CREATE INDEX IF NOT EXISTS idx_appointments_decided_by
  ON public.appointments (decided_by)
  WHERE decided_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_appointment_messages_sender_user_id
  ON public.appointment_messages (sender_user_id);
