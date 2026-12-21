-- module: wishlist
-- FR-WUN-06, US-WUN-03 (issue 3050): only open wishes hold a name. A discarded or bought wish releases its name, so a new
-- open wish may take it. Reopening such a wish while another open wish holds the name is refused with `wish.name_taken`.
-- Contract of the two unique indexes (US-DEV-07): they become partial (status = 'wishlist'). No column changes and no row
-- changes; the index names stay, so the constraint mapping in the application still works.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- The table holds one row per wish of a keeper, a few rows per account. Drop and rebuild run in this one transaction, so
-- no second writer sees the table without the unique guarantee.
-- squawk-ignore require-concurrent-index-deletion
drop index public.wish_name;
-- squawk-ignore require-concurrent-index-deletion
drop index public.wish_name_key;

-- squawk-ignore require-concurrent-index-creation
create unique index wish_name on public.wish using btree (account_id, lower(name)) where status = 'wishlist';
-- squawk-ignore require-concurrent-index-creation
create unique index wish_name_key on public.wish using btree (account_id, name_key) where status = 'wishlist';
