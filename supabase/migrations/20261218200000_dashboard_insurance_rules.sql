BEGIN;

CREATE TABLE public.dashboard_insurance_rules (
    state text PRIMARY KEY CHECK (state IN ('NY', 'NJ', 'FL')),
    rules jsonb NOT NULL CHECK (
        jsonb_typeof(rules) = 'object'
        AND rules ?& ARRAY['inNetwork', 'outOfNetwork', 'outOfNetworkWithBenefits', 'consultOnly', 'doNotSchedule']
        AND rules - ARRAY['inNetwork', 'outOfNetwork', 'outOfNetworkWithBenefits', 'consultOnly', 'doNotSchedule'] = '{}'::jsonb
        AND jsonb_typeof(rules->'inNetwork') = 'array'
        AND jsonb_typeof(rules->'outOfNetwork') = 'array'
        AND jsonb_typeof(rules->'outOfNetworkWithBenefits') = 'array'
        AND jsonb_typeof(rules->'consultOnly') = 'array'
        AND jsonb_typeof(rules->'doNotSchedule') = 'array'
        AND NOT jsonb_path_exists(rules, '$.*[*] ? (@.type() != "string")')
        AND (state = 'NY' OR rules->'outOfNetworkWithBenefits' = '[]'::jsonb)
    ),
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

ALTER TABLE public.dashboard_insurance_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dashboard_insurance_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.dashboard_insurance_rules TO authenticated;
GRANT UPDATE (rules, revision) ON public.dashboard_insurance_rules TO authenticated;

CREATE POLICY "Staff can read dashboard insurance rules"
    ON public.dashboard_insurance_rules FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid())));

CREATE POLICY "Managers can edit dashboard insurance rules"
    ON public.dashboard_insurance_rules FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.staff_profiles
        WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')
    ));

INSERT INTO public.dashboard_insurance_rules (state, rules) VALUES
    ('NY', '{"inNetwork":["Emblem","Fidelis","Medicare","Aetna","Humana","1199","Fidelis Medicaid / UHC Medicaid","Tricare","Molina","MagnaCare","Clover Health","Cigna"],"outOfNetwork":["Wellcare","NYSHIP"],"outOfNetworkWithBenefits":["UHC","Anthem","Empire BCBS"],"consultOnly":["Healthfirst","Metroplus","MVP","NY Medicaid (no other insurance)","VA Community"],"doNotSchedule":[]}'::jsonb),
    ('NJ', '{"inNetwork":["Fidelis","Medicare","Aetna","Aetna Better Health","Horizon","NJ Medicaid","Tricare","Jefferson Health","WellCare Fidelis","AmeriHealth","Cigna","Ambetter","Clover Health","Braven"],"outOfNetwork":["Emblem","UHC","BCBS — out of state"],"outOfNetworkWithBenefits":[],"consultOnly":["Amerigroup / Wellpoint — sometimes Medicaid plan"],"doNotSchedule":[]}'::jsonb),
    ('FL', '{"inNetwork":["Medicare","Aetna","Cigna","Tricare","Champ VA"],"outOfNetwork":[],"outOfNetworkWithBenefits":[],"consultOnly":[],"doNotSchedule":["Medicaid","VA Community Care","BCBS","Florida Blue"]}'::jsonb);

COMMIT;
