BEGIN;

ALTER TABLE public.dashboard_travel
    ADD COLUMN website text NOT NULL DEFAULT '' CHECK (website = '' OR website ~* '^https?://[^[:space:]]+$'),
    ADD COLUMN email text NOT NULL DEFAULT '' CHECK (email = '' OR email ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
    ADD COLUMN phone text NOT NULL DEFAULT '' CHECK (phone = '' OR phone ~ '^\+?[0-9(). -]{5,40}$');
ALTER TABLE public.dashboard_financing
    ADD COLUMN website text NOT NULL DEFAULT '' CHECK (website = '' OR website ~* '^https?://[^[:space:]]+$');

GRANT INSERT (website, email, phone), UPDATE (website, email, phone) ON public.dashboard_travel TO authenticated;
GRANT INSERT (website), UPDATE (website) ON public.dashboard_financing TO authenticated;

ALTER TABLE public.organization_contacts DROP CONSTRAINT organization_contacts_web_links;
ALTER TABLE public.organization_contacts ADD CONSTRAINT organization_contacts_web_links CHECK (
    website_url ~* '^https?://[^[:space:]]+$'
    AND (carecredit_url = '' OR carecredit_url ~* '^https?://[^[:space:]]+$')
    AND (advance_care_url = '' OR advance_care_url ~* '^https?://[^[:space:]]+$')
    AND (access_a_ride_url = '' OR access_a_ride_url ~* '^https?://[^[:space:]]+$')
) NOT VALID;

CREATE FUNCTION public.save_guidance_and_contacts(
    guide_table text, guide_card text, expected_revision integer, guide_paragraphs text[],
    details jsonb, previous jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE saved jsonb;
DECLARE contact_field text;
DECLARE updated integer;
BEGIN
    IF (guide_table, guide_card) NOT IN (
        ('dashboard_financing', 'carecredit'), ('dashboard_financing', 'advancecare'),
        ('dashboard_travel', 'access')
    ) THEN RAISE EXCEPTION 'Invalid guidance card'; END IF;
    FOR contact_field IN SELECT jsonb_object_keys(details) LOOP
        IF NOT (
            (guide_card = 'carecredit' AND contact_field = 'carecredit_url') OR
            (guide_card = 'advancecare' AND contact_field = 'advance_care_url') OR
            (guide_card = 'access' AND contact_field IN ('access_a_ride_url', 'access_a_ride_phone'))
        ) THEN RAISE EXCEPTION 'Invalid shared contact field'; END IF;
        EXECUTE format('UPDATE public.organization_contacts SET %1$I = $1 WHERE id = true AND %1$I IS NOT DISTINCT FROM $2', contact_field)
            USING details ->> contact_field, previous ->> contact_field;
        GET DIAGNOSTICS updated = ROW_COUNT;
        IF updated <> 1 THEN RAISE EXCEPTION 'Shared contact changed' USING ERRCODE = '40001'; END IF;
    END LOOP;
    IF expected_revision IS NULL THEN
        EXECUTE format('INSERT INTO public.%I AS g (card, paragraphs) VALUES ($1, $2) RETURNING to_jsonb(g)', guide_table)
            INTO saved USING guide_card, guide_paragraphs;
    ELSE
        EXECUTE format('UPDATE public.%I AS g SET paragraphs = $2, revision = revision + 1 WHERE card = $1 AND revision = $3 RETURNING to_jsonb(g)', guide_table)
            INTO saved USING guide_card, guide_paragraphs, expected_revision;
    END IF;
    IF saved IS NULL THEN RAISE EXCEPTION 'Guidance changed' USING ERRCODE = '40001'; END IF;
    RETURN saved;
END;
$$;
REVOKE ALL ON FUNCTION public.save_guidance_and_contacts(text,text,integer,text[],jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_guidance_and_contacts(text,text,integer,text[],jsonb,jsonb) TO authenticated;

COMMIT;
