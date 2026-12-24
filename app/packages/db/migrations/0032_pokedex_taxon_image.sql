-- module: pokedex
-- US-POK-03, FR-POK-07, issue 2979: the catalog picture of a species with its Wikimedia Commons file page, license and author,
-- so that a card can credit it (SG-PHOTO-03, P-08). It lives apart from `taxon` on purpose: the taxonomy build replaces
-- `taxon` as a whole (`delete from taxon`), and a picture that a separate backfill found must survive that. There is no
-- foreign key to `taxon` for the same reason. The card read prefers this row and falls back to `taxon.image_url`.
-- Shared by all accounts, no user data (P-05): the application role may only read; the backfill writes with the owner role,
-- as the taxonomy build does for `taxon` and the research load for `taxon_attribute`.
-- Expand only (US-DEV-07): one new table that the previous app version never reads or writes.
set lock_timeout = '5s';
set statement_timeout = '1min';

create table public.taxon_image (
    latin_name text not null,
    image_url text not null,
    file_page_url text not null,
    license text not null,
    author text,
    retrieved_at timestamp with time zone not null,
    constraint taxon_image_pkey primary key (latin_name),
    constraint taxon_image_latin_name_check check (char_length(latin_name) >= 2 and char_length(latin_name) <= 160),
    -- The original of a Commons file; never a foreign host (no hotlink to anything else, P-05).
    constraint taxon_image_image_url_check check (image_url ~ '^https://upload\.wikimedia\.org/[^[:space:]]+$' and char_length(image_url) <= 2000),
    -- The page a keeper can read, not the raw interface answer (SG-PHOTO-04).
    constraint taxon_image_file_page_url_check check (file_page_url ~ '^https://commons\.wikimedia\.org/wiki/File:[^[:space:]]+$' and char_length(file_page_url) <= 2000),
    -- The same four licenses as the researched attributes (`ATTRIBUTE_LICENSES`): free licenses that allow showing the picture with a credit.
    constraint taxon_image_license_check check (license = any (array['CC0-1.0'::text, 'CC-BY-4.0'::text, 'CC-BY-SA-4.0'::text, 'CC-BY-SA-3.0'::text])),
    -- Unknown stays null (P-08); a name is never cut to fit.
    constraint taxon_image_author_check check (author is null or (char_length(author) >= 1 and char_length(author) <= 100))
);
alter table public.taxon_image enable row level security;
grant select on table public.taxon_image to pflanzendex_app;
create policy shared_read on public.taxon_image for select to pflanzendex_app using (true);
