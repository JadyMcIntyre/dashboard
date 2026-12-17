BEGIN;

ALTER TABLE public.dashboard_resources
    ADD COLUMN archived boolean NOT NULL DEFAULT false;

GRANT INSERT (title, category, url, stage, note, format) ON public.dashboard_resources TO authenticated;
GRANT UPDATE (archived) ON public.dashboard_resources TO authenticated;
GRANT USAGE ON SEQUENCE public.dashboard_resources_id_seq TO authenticated;

ALTER POLICY "Staff can read dashboard resources" ON public.dashboard_resources
    USING (EXISTS (
        SELECT 1 FROM public.staff_profiles
        WHERE user_id = (SELECT auth.uid())
          AND (NOT archived OR role IN ('manager', 'owner'))
    ));

CREATE POLICY "Managers can add dashboard resources"
    ON public.dashboard_resources FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.staff_profiles
        WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')
    ));

COMMIT;
