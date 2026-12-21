BEGIN;

CREATE TABLE public.dashboard_vitamin_menu (
    item_id text PRIMARY KEY CHECK (item_id IN ('immunity', 'beauty', 'myers', 'athletic', 'quench', 'nad', 'migraine', 'alpha', 'glutathione', 'fat-burner', 'triple-immune', 'vitamin-d', 'b12')),
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 160),
    price numeric(8,2) NOT NULL CHECK (price > 0),
    summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 1 AND 1000),
    ingredients text[] NOT NULL CHECK (array_position(ingredients, NULL) IS NULL AND char_length(array_to_string(ingredients, E'\n')) <= 4000),
    benefits text[] NOT NULL CHECK (array_position(benefits, NULL) IS NULL AND char_length(array_to_string(benefits, E'\n')) <= 4000),
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

ALTER TABLE public.dashboard_vitamin_menu ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dashboard_vitamin_menu FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.dashboard_vitamin_menu TO authenticated;
GRANT INSERT (item_id, name, price, summary, ingredients, benefits),
    UPDATE (name, price, summary, ingredients, benefits, revision) ON public.dashboard_vitamin_menu TO authenticated;

CREATE POLICY "Staff can read vitamin menu overrides" ON public.dashboard_vitamin_menu
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid())));

CREATE POLICY "Managers can add vitamin menu overrides" ON public.dashboard_vitamin_menu
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')));

CREATE POLICY "Managers can edit vitamin menu overrides" ON public.dashboard_vitamin_menu
    FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')));

COMMIT;
