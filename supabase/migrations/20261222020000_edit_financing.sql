BEGIN;

CREATE TABLE public.dashboard_financing (
    card text PRIMARY KEY CHECK (card IN ('carecredit', 'advancecare', 'hsa', 'fsa')),
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
    paragraphs text[] NOT NULL CHECK (
        cardinality(paragraphs) = 3 AND array_ndims(paragraphs) = 1 AND array_lower(paragraphs, 1) = 1 AND
        paragraphs[1] IS NOT NULL AND paragraphs[1] ~ '[^[:space:]]' AND length(paragraphs[1]) <= 1000 AND
        paragraphs[2] IS NOT NULL AND paragraphs[2] ~ '[^[:space:]]' AND length(paragraphs[2]) <= 1000 AND
        paragraphs[3] IS NOT NULL AND paragraphs[3] ~ '[^[:space:]]' AND length(paragraphs[3]) <= 1000
    )
);

ALTER TABLE public.dashboard_financing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dashboard_financing FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.dashboard_financing TO authenticated;
GRANT INSERT (card, paragraphs), UPDATE (paragraphs, revision) ON public.dashboard_financing TO authenticated;

CREATE POLICY "Staff can read financing guidance" ON public.dashboard_financing
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid())));

CREATE POLICY "Managers can add financing guidance overrides" ON public.dashboard_financing
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')));

CREATE POLICY "Managers can edit financing guidance overrides" ON public.dashboard_financing
    FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')));

COMMIT;
