BEGIN;

ALTER TABLE public.clinic_treatment_prices
    ADD COLUMN advisor_note text
    CHECK (advisor_note IS NULL OR char_length(btrim(advisor_note)) BETWEEN 1 AND 500);

GRANT UPDATE (advisor_note) ON public.clinic_treatment_prices TO authenticated;

COMMIT;
