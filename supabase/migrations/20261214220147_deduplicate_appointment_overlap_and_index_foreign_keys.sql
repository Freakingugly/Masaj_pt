-- Keep the migration-managed exclusion constraint; remove the older duplicate.
ALTER TABLE public.appointments
  DROP CONSTRAINT IF EXISTS appointments_no_overlap;

-- Cover foreign keys that were missing indexes in the database advisor.
CREATE INDEX IF NOT EXISTS idx_appointments_chat_closed_by
  ON public.appointments (chat_closed_by)
  WHERE chat_closed_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_appointments_reschedule_requested_by_user_id
  ON public.appointments (reschedule_requested_by_user_id)
  WHERE reschedule_requested_by_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_support_tickets_replied_by
  ON public.support_tickets (replied_by)
  WHERE replied_by IS NOT NULL;
