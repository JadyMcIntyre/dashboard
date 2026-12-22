BEGIN;

CREATE TABLE public.dashboard_transport_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
    coverage text NOT NULL CHECK (char_length(btrim(coverage)) BETWEEN 1 AND 1000),
    booking text NOT NULL CHECK (char_length(btrim(booking)) BETWEEN 1 AND 1000),
    created_at timestamptz NOT NULL DEFAULT now(),
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

ALTER TABLE public.dashboard_transport_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dashboard_transport_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.dashboard_transport_entries TO authenticated;
GRANT INSERT (title, coverage, booking), UPDATE (title, coverage, booking, revision)
    ON public.dashboard_transport_entries TO authenticated;

CREATE POLICY "Staff can read transport entries" ON public.dashboard_transport_entries
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid())));

CREATE POLICY "Managers can add transport entries" ON public.dashboard_transport_entries
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')));

CREATE POLICY "Managers can edit transport entries" ON public.dashboard_transport_entries
    FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')));

COMMIT;
