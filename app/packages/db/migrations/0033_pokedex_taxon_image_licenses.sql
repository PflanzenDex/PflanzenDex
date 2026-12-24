-- module: pokedex
-- US-POK-03, US-WUN-04, issue 2979: a catalog picture may carry the same free licenses as a wish image (`isFreeLicense`
-- in `core`): public domain, CC0 and every CC BY or CC BY-SA with its version and, for a ported one, its place. Never NC
-- or ND.
-- Expand only (US-DEV-07): the check gets wider, and the previous app version never reads or writes `taxon_image`.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- The check is replaced in the same transaction by a wider one (the four old values stay allowed), so no guarantee is lost.
-- squawk-ignore ban-drop-constraint
alter table public.taxon_image drop constraint taxon_image_license_check;
alter table public.taxon_image add constraint taxon_image_license_check
  check (license ~ '^(PD|CC0-1\.0|CC-BY(-SA)?-[0-9](\.[0-9])?(-[A-Z]{2,3})?)$') not valid;
-- The table is new and small, so the validation scan under the lock is short.
-- squawk-ignore constraint-missing-not-valid
alter table public.taxon_image validate constraint taxon_image_license_check;
