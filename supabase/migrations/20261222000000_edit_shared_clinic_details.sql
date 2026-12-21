BEGIN;

ALTER TABLE public.organization_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_email_contacts ENABLE ROW LEVEL SECURITY;

GRANT SELECT (id) ON public.organization_contacts TO authenticated;
GRANT UPDATE (fax, website_url, carecredit_url, advance_care_url, access_a_ride_url, access_a_ride_phone)
    ON public.organization_contacts TO authenticated;
GRANT UPDATE (label, email) ON public.company_email_contacts TO authenticated;

CREATE POLICY "Managers may edit organization contacts" ON public.organization_contacts
    FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Limit organization contact edits to managers" ON public.organization_contacts
    AS RESTRICTIVE FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')));

CREATE POLICY "Managers may edit company email contacts" ON public.company_email_contacts
    FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Limit company email edits to managers" ON public.company_email_contacts
    AS RESTRICTIVE FOR UPDATE TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')));

ALTER TABLE public.organization_contacts ADD CONSTRAINT organization_contacts_web_links
    CHECK (
        website_url ~* '^https?://[^[:space:]]+$'
        AND carecredit_url ~* '^https?://[^[:space:]]+$'
        AND advance_care_url ~* '^https?://[^[:space:]]+$'
        AND access_a_ride_url ~* '^https?://[^[:space:]]+$'
    ) NOT VALID;

COMMIT;
