BEGIN;

ALTER TABLE public.dashboard_shared_messages ADD COLUMN deleted boolean NOT NULL DEFAULT false;
ALTER TABLE public.dashboard_shared_voicemails ADD COLUMN deleted boolean NOT NULL DEFAULT false;

GRANT INSERT (deleted), UPDATE (deleted) ON public.dashboard_shared_messages TO authenticated;
GRANT INSERT (deleted), UPDATE (deleted) ON public.dashboard_shared_voicemails TO authenticated;

COMMIT;
