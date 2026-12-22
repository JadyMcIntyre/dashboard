BEGIN;

ALTER TABLE public.dashboard_transport_entries
    ADD COLUMN eligibility text NOT NULL DEFAULT '' CHECK (length(eligibility) <= 1000),
    ADD COLUMN website text NOT NULL DEFAULT '' CHECK (website = '' OR (length(website) <= 1000 AND website ~* '^https?://[^[:space:]]+$')),
    ADD COLUMN email text NOT NULL DEFAULT '' CHECK (email = '' OR (length(email) <= 254 AND email ~ '^[^[:space:]@]+@[^[:space:]@]+$')),
    ADD COLUMN phone text NOT NULL DEFAULT '' CHECK (phone = '' OR phone ~ '^\+?[0-9(). -]{5,40}$'),
    ADD COLUMN archived boolean NOT NULL DEFAULT false;

GRANT INSERT (eligibility, website, email, phone), UPDATE (eligibility, website, email, phone)
    ON public.dashboard_transport_entries TO authenticated;
CREATE POLICY "Hide archived transport entries" ON public.dashboard_transport_entries
    AS RESTRICTIVE FOR SELECT TO authenticated USING (NOT archived);

CREATE FUNCTION public.archive_transport_entry(entry_id uuid, expected_revision integer) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.staff_profiles WHERE user_id = auth.uid() AND role IN ('manager', 'owner')
    ) THEN
        RAISE EXCEPTION 'Only managers can archive transport entries' USING ERRCODE = '42501';
    END IF;
    UPDATE public.dashboard_transport_entries
       SET archived = true, revision = revision + 1
     WHERE id = entry_id AND revision = expected_revision AND NOT archived;
    RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.archive_transport_entry(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_transport_entry(uuid, integer) TO authenticated;

CREATE TABLE public.dashboard_financing_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
    coverage text NOT NULL CHECK (char_length(btrim(coverage)) BETWEEN 1 AND 1000),
    eligibility text NOT NULL DEFAULT '' CHECK (length(eligibility) <= 1000),
    booking text NOT NULL CHECK (char_length(btrim(booking)) BETWEEN 1 AND 1000),
    website text NOT NULL DEFAULT '' CHECK (website = '' OR (length(website) <= 1000 AND website ~* '^https?://[^[:space:]]+$')),
    archived boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

CREATE TABLE public.dashboard_custom_vitamins (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    category text NOT NULL CHECK (category IN ('iv', 'shot', 'addon')),
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 160),
    price numeric(8,2) NOT NULL CHECK (price > 0),
    summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 1 AND 1000),
    ingredients text[] NOT NULL CHECK (array_position(ingredients, NULL) IS NULL AND coalesce(length(array_to_string(ingredients, E'\n')), 0) <= 4000),
    benefits text[] NOT NULL CHECK (array_position(benefits, NULL) IS NULL AND coalesce(length(array_to_string(benefits, E'\n')), 0) <= 4000),
    archived boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

REVOKE ALL ON public.dashboard_financing_entries, public.dashboard_custom_vitamins FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.dashboard_financing_entries, public.dashboard_custom_vitamins TO authenticated;
GRANT INSERT (title, coverage, eligibility, booking, website),
    UPDATE (title, coverage, eligibility, booking, website, archived, revision)
    ON public.dashboard_financing_entries TO authenticated;
GRANT INSERT (category, name, price, summary, ingredients, benefits),
    UPDATE (category, name, price, summary, ingredients, benefits, archived, revision)
    ON public.dashboard_custom_vitamins TO authenticated;

DO $$
DECLARE relation regclass;
BEGIN
    FOREACH relation IN ARRAY ARRAY['public.dashboard_financing_entries'::regclass, 'public.dashboard_custom_vitamins'::regclass]
    LOOP
        EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', relation);
        EXECUTE format('CREATE POLICY staff_read ON %s FOR SELECT TO authenticated USING (EXISTS (
            SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid())
                AND (NOT archived OR role IN (''manager'', ''owner''))))', relation);
        EXECUTE format('CREATE POLICY manager_insert ON %s FOR INSERT TO authenticated WITH CHECK (EXISTS (
            SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN (''manager'', ''owner'')))', relation);
        EXECUTE format('CREATE POLICY manager_update ON %s FOR UPDATE TO authenticated USING (EXISTS (
            SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN (''manager'', ''owner'')))', relation);
    END LOOP;
END;
$$;

COMMIT;
