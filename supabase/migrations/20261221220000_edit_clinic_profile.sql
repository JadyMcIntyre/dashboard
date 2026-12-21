BEGIN;

GRANT UPDATE (name, state, time_zone) ON public.clinic_contacts TO authenticated;

COMMIT;
