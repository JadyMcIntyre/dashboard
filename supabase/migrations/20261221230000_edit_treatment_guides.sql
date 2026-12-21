BEGIN;

CREATE TABLE public.dashboard_treatment_guides (
    guide_id text PRIMARY KEY CHECK (guide_id IN ('ivk', 'spravato', 'tms')),
    content jsonb NOT NULL CHECK (
        jsonb_typeof(content) = 'object'
        AND content ?& ARRAY['summary', 'note', 'facts', 'sections']
        AND content - ARRAY['summary', 'note', 'facts', 'sections'] = '{}'::jsonb
        AND jsonb_typeof(content->'summary') = 'string'
        AND jsonb_typeof(content->'note') = 'string'
        AND jsonb_typeof(content->'facts') = 'array'
        AND jsonb_typeof(content->'sections') = 'array'
        AND NOT jsonb_path_exists(content, 'strict $.facts[*] ? (@.type() != "array" || @.size() != 2 || @[0].type() != "string" || @[1].type() != "string")')
        AND NOT jsonb_path_exists(content, 'strict $.sections[*] ? (@.type() != "array" || @.size() != 2 || @[0].type() != "string" || @[1].type() != "string")')
    ),
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

ALTER TABLE public.dashboard_treatment_guides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dashboard_treatment_guides FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.dashboard_treatment_guides TO authenticated;
GRANT INSERT (guide_id, content), UPDATE (content, revision) ON public.dashboard_treatment_guides TO authenticated;

CREATE POLICY "Staff can read treatment guides" ON public.dashboard_treatment_guides
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid())));

CREATE POLICY "Managers can add treatment guide overrides" ON public.dashboard_treatment_guides
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')));

CREATE POLICY "Managers can edit treatment guide overrides" ON public.dashboard_treatment_guides
    FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')));

COMMIT;
