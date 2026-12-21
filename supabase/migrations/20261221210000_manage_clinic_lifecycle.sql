BEGIN;

ALTER TABLE public.clinic_contacts
    ADD COLUMN state text CHECK (state IN ('NY', 'NJ', 'FL')),
    ADD COLUMN time_zone text CHECK (time_zone IN ('America/New_York', 'America/Chicago')),
    ADD COLUMN archived boolean NOT NULL DEFAULT false;

GRANT SELECT (state, time_zone, archived) ON public.clinic_contacts TO authenticated;

UPDATE public.clinic_contacts
SET state = CASE clinic_id WHEN 'CHELSEA' THEN 'NY' ELSE clinic_id END,
    time_zone = CASE clinic_id WHEN 'FL' THEN 'America/Chicago' ELSE 'America/New_York' END
WHERE clinic_id IN ('NY', 'CHELSEA', 'NJ', 'FL');

ALTER TABLE public.dashboard_shared_messages
    DROP CONSTRAINT dashboard_shared_messages_clinic_id_check,
    ADD FOREIGN KEY (clinic_id) REFERENCES public.clinic_contacts (clinic_id);

ALTER TABLE public.dashboard_shared_voicemails
    DROP CONSTRAINT dashboard_shared_voicemails_clinic_id_check,
    ADD FOREIGN KEY (clinic_id) REFERENCES public.clinic_contacts (clinic_id);

CREATE FUNCTION public.create_dashboard_clinic(clinic_name text, clinic_address text, clinic_phone text, clinic_state text, clinic_time_zone text)
RETURNS public.clinic_contacts
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    clinic public.clinic_contacts;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = auth.uid() AND role IN ('manager', 'owner')) THEN
        RAISE EXCEPTION 'Manager access required' USING ERRCODE = '42501';
    END IF;
    IF clinic_state IS NULL OR clinic_time_zone IS NULL THEN
        RAISE EXCEPTION 'State and time zone are required' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.clinic_contacts (clinic_id, name, address, phone, state, time_zone)
    VALUES ('CLINIC-' || gen_random_uuid()::text, btrim(clinic_name), btrim(clinic_address), btrim(clinic_phone), clinic_state, clinic_time_zone)
    RETURNING * INTO clinic;
    INSERT INTO public.clinic_opening_hours (clinic_id, schedule)
    VALUES (clinic.clinic_id, '[null,null,null,null,null,null,null]');
    INSERT INTO public.clinic_treatment_prices (clinic_id, treatment)
    VALUES (clinic.clinic_id, 'ivk');

    RETURN clinic;
END;
$$;

CREATE FUNCTION public.set_dashboard_clinic_archived(target_id text, archive_clinic boolean)
RETURNS public.clinic_contacts
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    clinic public.clinic_contacts;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = auth.uid() AND role IN ('manager', 'owner')) THEN
        RAISE EXCEPTION 'Manager access required' USING ERRCODE = '42501';
    END IF;

    LOCK TABLE public.clinic_contacts IN SHARE ROW EXCLUSIVE MODE;
    SELECT * INTO STRICT clinic FROM public.clinic_contacts WHERE clinic_id = target_id;
    IF archive_clinic AND NOT clinic.archived
        AND NOT EXISTS (SELECT 1 FROM public.clinic_contacts WHERE NOT archived AND clinic_id <> target_id AND state IS NOT NULL)
    THEN
        RAISE EXCEPTION 'Keep at least one active clinic' USING ERRCODE = 'PT409';
    END IF;
    UPDATE public.clinic_contacts SET archived = archive_clinic
    WHERE clinic_id = target_id RETURNING * INTO clinic;
    RETURN clinic;
END;
$$;

REVOKE ALL ON FUNCTION public.create_dashboard_clinic(text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_dashboard_clinic_archived(text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_dashboard_clinic(text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_dashboard_clinic_archived(text, boolean) TO authenticated;

COMMIT;
