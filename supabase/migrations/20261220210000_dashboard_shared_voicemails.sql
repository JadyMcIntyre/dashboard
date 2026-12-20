BEGIN;

CREATE TABLE public.dashboard_shared_voicemails (
    message_key text PRIMARY KEY CHECK (message_key ~ '^[a-zA-Z0-9_-]{1,120}$'),
    title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
    body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 10000),
    clinic_id text CHECK (clinic_id IN ('NY', 'CHELSEA', 'NJ', 'FL')),
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

ALTER TABLE public.dashboard_shared_voicemails ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dashboard_shared_voicemails FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.dashboard_shared_voicemails TO authenticated;
GRANT INSERT (message_key, title, body, clinic_id) ON public.dashboard_shared_voicemails TO authenticated;
GRANT UPDATE (title, body, clinic_id, revision) ON public.dashboard_shared_voicemails TO authenticated;

CREATE POLICY "Staff can read default voicemail overrides"
    ON public.dashboard_shared_voicemails FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid())));

CREATE POLICY "Managers can add default voicemail overrides"
    ON public.dashboard_shared_voicemails FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.staff_profiles
        WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')
    ));

CREATE POLICY "Managers can edit default voicemail overrides"
    ON public.dashboard_shared_voicemails FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.staff_profiles
        WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')
    ));

COMMIT;
