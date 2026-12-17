BEGIN;

CREATE TABLE public.dashboard_resources (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
    category text NOT NULL CHECK (category IN ('Forms', 'Education', 'IVK testimonials', 'Spravato testimonials', 'TMS testimonials', 'Other')),
    url text NOT NULL CHECK (char_length(url) <= 2048 AND (
        url ~ '^https?://[^[:space:]]+$'
        OR url ~ '^\./resources/forms/[A-Za-z0-9_.-]+\.pdf$'
        OR url IN ('{{org:website}}', '{{org:advancecare}}')
    )),
    stage text NOT NULL DEFAULT '' CHECK (char_length(stage) <= 120),
    note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
    format text NOT NULL DEFAULT '' CHECK (format IN ('', 'pdf')),
    revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

ALTER TABLE public.dashboard_resources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dashboard_resources FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.dashboard_resources TO authenticated;
GRANT UPDATE (title, category, url, stage, note, format, revision) ON public.dashboard_resources TO authenticated;

CREATE POLICY "Staff can read dashboard resources"
    ON public.dashboard_resources FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.staff_profiles WHERE user_id = (SELECT auth.uid())));

CREATE POLICY "Managers can edit dashboard resources"
    ON public.dashboard_resources FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.staff_profiles
        WHERE user_id = (SELECT auth.uid()) AND role IN ('manager', 'owner')
    ));

INSERT INTO public.dashboard_resources (title, category, url, stage, note, format) VALUES
    ('HIPAA Authorization to Release Health Information', 'Forms', './resources/forms/hipaa-authorization.pdf', '', 'Fillable New York State authorization form (OCA Form 960).', 'pdf'),
    ('Getting Started at Renue Wellness | Ketamine & Spravato Treatment Options Explained', 'Education', 'https://www.youtube.com/watch?v=YBdIpGCcvr0', 'Getting started', 'Renue treatment introduction', ''),
    ('Ketamine Therapy FAQs: Safety, What to Expect, and Results Explained - Renue Wellness', 'Education', 'https://www.youtube.com/watch?v=rlDzWtyYzOA', 'Getting started', 'Safety, expectations and results overview', ''),
    ('What to Expect From Your First Ketamine or Spravato Treatment | A Calm, Supportive Guide', 'Education', 'https://www.youtube.com/watch?v=AVfKZsAtvh8', '2 days before treatment', 'Preparation for the first treatment appointment', ''),
    ('How Ketamine Therapy Creates Change — and How You Make It Last', 'Education', 'https://www.youtube.com/watch?v=EePmdpOFoS0', 'After first treatment', 'Follow-up educational video', ''),
    ('Yale Short Video', 'Education', 'https://www.youtube.com/watch?v=nW21-AYY_fs', '', 'Existing educational resource from Yale', ''),
    ('Lara’s Testimonial — IV Ketamine Treatments for Depression', 'IVK testimonials', 'https://www.youtube.com/watch?v=et1zDraHSnE', '', 'Patient testimonial', ''),
    ('Tonya’s Testimonial — IV Ketamine Treatments for Depression', 'IVK testimonials', 'https://www.youtube.com/watch?v=FkIZdSvnY2c', '', 'Patient testimonial', ''),
    ('Esther — IV Ketamine Treatments for Bipolar Disorder', 'IVK testimonials', 'https://www.youtube.com/watch?v=L6rX7euI93k', '', 'Patient testimonial', ''),
    ('IV ketamine patient testimonial · Vimeo', 'IVK testimonials', 'https://vimeo.com/1073373624?fl=pl&fe=sh', '', 'IV ketamine patient experience', ''),
    ('Lisa’s Testimonial — IV Ketamine Treatment for Depression & Anxiety', 'IVK testimonials', 'https://www.youtube.com/watch?v=IGAj9g82dg0&t=20s', '', 'Patient testimonial · Starts at 0:20', ''),
    ('Christina Spravato Testimonial — RIT', 'Spravato testimonials', 'https://vimeo.com/1135187923?fl=pl&fe=sh', '', 'External provider testimonial · RIT', ''),
    ('Fred’s Testimonial — 865 Ketamine + Wellness', 'Spravato testimonials', 'https://vimeo.com/1106989393?fl=pl&fe=sh', '', 'External provider testimonial · 865 Ketamine + Wellness', ''),
    ('Rachel Testimonial — RIT', 'Spravato testimonials', 'https://vimeo.com/1135188701', '', 'External provider testimonial · RIT', ''),
    ('Natasha’s Testimonial — 865 Ketamine + Wellness', 'Spravato testimonials', 'https://vimeo.com/1106989173', '', 'External provider testimonial · 865 Ketamine + Wellness', ''),
    ('Nancy’s Deep TMS Testimonial for Depression', 'TMS testimonials', 'https://www.youtube.com/watch?v=my1p-cnX_2s&t=50s', '', 'Patient testimonial · Starts at 0:50', ''),
    ('Cora’s Deep TMS Testimonial for Depression', 'TMS testimonials', 'https://www.youtube.com/watch?v=ik59jvpU5xw', '', 'Patient testimonial', ''),
    ('Corey’s Testimonial — TMS Treatment for Depression', 'TMS testimonials', 'https://www.youtube.com/watch?v=Ib3Jfn4DVU0', '', 'Patient testimonial', ''),
    ('Renue Wellness website', 'Other', '{{org:website}}', '', 'Company website', ''),
    ('Advance Care financing', 'Other', '{{org:advancecare}}', '', 'Financing information to send to a patient', '');

COMMIT;
