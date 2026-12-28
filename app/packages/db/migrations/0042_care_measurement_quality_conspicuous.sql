-- module: care
-- US-WAC-02 (issue 3401): "conspicuous" is the third quality of a measurement next to healthy and etiolated. It marks a
-- concern such as discolouration, suspected rot, lice or leaf necrosis. The check of `measurement.quality` takes the third
-- value; no row changes and every value stored so far stays valid.
-- Expand only (US-DEV-07): the previous app version never writes `conspicuous`, and the widened check accepts every row
-- it wrote. It passes the value through when it reads it and shows no word for it.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- A check cannot be widened in place: the old one goes and the wider one comes back in the same transaction, so no row is
-- ever unchecked and no client loses a value it could store before.
-- squawk-ignore ban-drop-constraint
ALTER TABLE public.measurement DROP CONSTRAINT measurement_quality_check;
ALTER TABLE public.measurement ADD CONSTRAINT measurement_quality_check
    CHECK (quality = ANY (ARRAY['healthy'::text, 'etiolated'::text, 'conspicuous'::text])) NOT VALID;
-- The table holds the measurements typed by hand, so the validation scan under its lock stays short.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.measurement VALIDATE CONSTRAINT measurement_quality_check;
