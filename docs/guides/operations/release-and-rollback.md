# Release, deploy and rollback

Covers US-DEV-06 (release process), E-13 (branch model) and E-14 (a production deploy is a deliberate, manual step, only from `main` with a stable release tag; the test environment also deploys by itself after a marked merge, TE-23; see "Deploying with GitHub Actions (TE-19)" in `staging-deploy-and-backup.md`). Host setup, backups and restore: `staging-deploy-and-backup.md`.

## Release chain

1. A release is the pull request `dev` -> `main` with the full suite.
2. On `main`, after a green CI, semantic-release derives the next SemVer from the Conventional Commits and creates the tag `vX.Y.Z` and the GitHub release. It does not commit back (PR #195), so there is no version commit to merge back.
3. Nothing deploys automatically. The release only produces the tag.

**A tag without a GitHub release** (issue 3294): semantic-release pushes the tag first. A failure after that leaves a tag that no later run completes and nobody can delete. Fix the cause on `dev`. Then the owner starts the workflow "Release" on `dev` by hand with the tag. It runs `make missing-release`, which builds the notes from the commits since the previous tag and creates only the release. It refuses a tag that is not on `main` or has a release already. `make missing-release RELEASE_TAG=<tag> DRY_RUN=1` prints the notes first.

GitHub refuses a release text above 125,000 characters. So the notes name commits and issues as plain text, and a text above 120,000 characters is cut with a line that says so (`tools/release/release-notes.mjs`).

## Accessibility before a release (US-QG-02, issue 2666)

A release needs a green `nightly-a11y` on the `dev` head that it merges. The blocking nightly runs every screen of the register at the six fit and cap sizes, plus the component conformance run. The release workflow (`release.yml`) and `make release` run `make nightly-a11y-check` first; it reads the last commit status `nightly-a11y` of the dev head (the second parent of the release merge commit) and refuses when that status is red, pending or missing.

1. Dispatch the nightly on `dev` and wait for it: `gh workflow run nightly.yml --ref dev`. The job `nightly-a11y` sets the status on the head it tested, so a run on any other head does not count.
2. Check the head before the release pull request merges: `node app/tools/workflow/a11y-nightly/release-check.mjs <dev head sha>` (the sha is checked for its form; the output names the state). Red: fix the finding on `dev`, then dispatch again. Missing or pending: dispatch again and wait.
3. The warning run `nightly-a11y-report` never blocks a release. Its count (reduced motion) goes to the rolling issue labelled `a11y-nightly`; read them, and record new findings in the baseline work of their own issue.

Hotfix: a hotfix merge into `main` has one parent, so `release-check` prints that it has no release merge to compare and passes without a status. The pull request of the hotfix names this in its description; the owner decides whether the fix needs a nightly run on the `dev` head it came from first.

## Where the version comes from

There is one source: the git tag. No version is written into versioned files.

- The Deploy workflow computes `APP_VERSION="$(git describe --tags --always)"`, for example `v0.1.0` (exactly on the tag) or `v0.1.0-3-gabc1234` (3 commits after it), and `GIT_SHA` (the full commit SHA). CI passes them as build args (TE-21): the api image takes both, the web and proxy images `APP_VERSION`.
- The api image sets them as env vars, the web image as `VITE_APP_VERSION` at build time.
- `GET /health/details` returns `{"status":"ok","product":"PflanzenDex","version":"<describe>","commit":"<sha>","checks":{…}}` (checks of database and job queue, see `staging-deploy-and-backup.md`). The proxy does not serve it on the public name; the public `GET /health` answers only `{"status":"ok"}` (#759). Both show `unknown` if the build did not get a value (P-08).
- The web app shows `Version <describe>` as the last line of "Was die App kann" (Konto, `/account/functions`).
- Local dev (`make dev`) has no build arg, so both show `unknown`.

## Deploy

A deploy starts from the Deploy workflow (Actions, "Deploy"): environment `test` or `prod`, a ref, a task. A test run by hand starts from the branch `dev` (the GitHub environment `test` allows only `dev`): `gh workflow run deploy.yml --ref dev -f environment=test -f ref=<branch>`. A change to `deploy.yml` is tried on the test host only after it is on `dev`. The workflow runs the scripts of the ref it deploys, so a ref from before TE-23 (also an older release tag, or a branch that has not merged `dev` since) stops in check-host or in step 0a and changes nothing on the host. The test environment also deploys by itself after a marked merge into `dev` (TE-23, ADR 0022; section "Automatic deploy of dev to test (TE-23)" in `staging-deploy-and-backup.md`); a prod release never does. A prod release is a stable tag `vX.Y.Z` on `main` (section "Deploying with GitHub Actions (TE-19)" in `staging-deploy-and-backup.md`). No command runs on the host.

Steps (TE-23, #3219): the target job resolves the ref to a full SHA and checks the rules of the environment; the plan job asks GHCR for the seven images under their content tags; the build job builds the images GHCR lacks, for arm64, pushes them and adds the release tag where the commit has one; for the images GHCR has, the plan job copies the release tag (where the commit has one) and writes their records, without a pull, so a reused image has no size or history block in the run summary. The check-host job runs beside the build and reads the engine version, the free disk space and the database volume of the host before anything changes. The deploy job needs the target, plan, check-host and build jobs: the plan and check-host jobs must succeed, the build job succeeds or is skipped (no image to build); it writes the settings of the run and runs the phases of `app/config/deploy/scripts/remote-deploy.sh <sha>` on the runner, one workflow step per phase, each with its own log group: `preflight` (the version the host runs now; the host checks are in check-host), `pull` (the database volume check, then the images), `up` (the stack starts; the one-shot `migrate` runs inside the start), `wait` (the api and keycloak healthchecks, and the realm `pflanzendex` answers 200), `jobs` (the master realm job, the MCP realm job and the realm settings job of `pflanzendex-realm.json`, US-QS-32, #2881), `smoke` (the smoke test through the public names, then the realm settings read back in check mode after a real change; not again when the jobs phase found the realm unchanged), then the line `Deploy ok: <version> (<sha>)`, and `prune` (after `Deploy ok`: the images that neither this deploy nor the previous one uses, and the interim images of the first host). A failed phase fails its step and stops the run; the rollback step then runs (see below). A failing `prune` turns the run red, but the new version stays live and no rollback follows. Only the deploy job waits in the queue of the environment, so runs reach it in the order their builds finish, not the order they were started. An automatic run whose commit is older than the deployed one is skipped; a run by hand is not, so start the next run by hand only when the previous one has finished (#3219).

**The keycloak theme (#2161, TE-21).** Keycloak keeps gzip copies of the theme files in the container (`data/tmp/kc-gzip-cache`, one folder per resources version in the URL), and a restart keeps them: clients that accept gzip kept getting the old stylesheet after a deploy that changed only the theme (measured on a probe container with Keycloak 26.8.1: a plain request had the new file, a gzip request the old one, and `docker restart` changed neither). Since TE-21 the theme is baked into the keycloak image (`app/config/deploy/docker/keycloak/Dockerfile`), not mounted. The theme is an input of the keycloak image tag (TE-22), so a theme change gives a new tag and a new keycloak container, and the gzip copies go with the old one. The step that recreated keycloak on a theme change (`refresh_keycloak_theme`) is gone.

**The browser half (#2161).** Keycloak serves a theme file with `cache-control: max-age=2592000` (30 days) under a URL that carries the resources version of the container. A browser that loaded the old stylesheet keeps it until the URL changes, and a restart does not change the URL. The stylesheet link therefore carries a content version: `styles` in `app/config/dev/keycloak-theme/pflanzendex/login/theme.properties` names `css/pflanzendex.css?v=<first 12 hex digits of the sha256 of login/resources/css/pflanzendex.css>`. `app/tools/keycloak/theme.test.mjs` fails when the value does not match the file, and its message names the value to put in `theme.properties`, so a stylesheet change comes with a new URL. The recreate changes the resources version too (measured), but the content version does not depend on the container.

**The realm wait (TE-03, #1002).** Keycloak reports healthy about 20 s before the realm import of a first start has ended, and until then every realm URL answers 503. The deploy therefore waits until the realm's discovery URL (`/realms/pflanzendex/.well-known/openid-configuration`) answers 200 inside the keycloak container, with a probe from bash's `/dev/tcp` (the image has no curl; the host does not need to reach Keycloak). It is one wait before everything that needs the realm: `master-realm.sh`, `keycloak-mcp`, the realm settings job and the smoke sign-in. Starting value, assumption: 60 tries every 2 s. A realm that does not answer in time fails the deploy with `realm pflanzendex did not answer 200 at http://127.0.0.1:8080/realms/pflanzendex/.well-known/openid-configuration inside keycloak after 60 tries`, followed by the command for the keycloak log (a failed import of a first start shows there), and the deploy rolls back like any other failed step.

## Smoke test

`app/config/deploy/scripts/smoke.sh <base-url> <expected-version>` passes only if

- `GET <base-url>/health` answers 200 with the status only (no `version`, `commit` or `checks`),
- `/health/details` reports the version just deployed as its `version`; the deploy reads it inside the api container (`docker exec` on the host), and
- `GET <base-url>/` (web root, through the proxy) answers 200.

When the tester's credentials are set (below), the core flow of US-DEV-06 must work as well (#1404):

- the tester signs in at the sign-in service the way a browser does: authorization code flow with PKCE (S256) for the public client `pflanzendex-web`, with curl only (direct grants stay off); the login form is read from the page, the password is posted on stdin, and the code is taken from the redirect to `<APP_URL>/` without following it; the code is exchanged at the token endpoint with the verifier, and
- `GET <base-url>/api/today?timeZone=Europe/Berlin` ("Heute") with the bearer token answers 200 with a `date` and an `items` list (it may be empty for a new tester).

**Output.** Without the credentials the check is skipped, and the output says so in one line, then the usual result:

```
smoke: sign-in check skipped: SMOKE_USER/SMOKE_PASSWORD not set (#1404)
smoke ok: v0.1.0 at https://localhost:8443
```

With one of the two missing, the line names it. With both set and a passing check: `smoke: sign-in ok and Heute answered for the smoke user (#1404)`. A failing sign-in or Heute check fails the smoke test (exit 1), and `remote-deploy.sh` rolls back as for any failed smoke test (see "Automatic rollback"). A refused sign-in (wrong password, or an action pending for the tester) is not retried, because every refused sign-in counts against the tester's brute-force protection; the reason is printed without the password.

**Variables** (the GitHub environment `test`: `SMOKE_USER` is a variable, `SMOKE_PASSWORD` a secret; `.github/deploy-env-allowlist.txt` lists both, so the Deploy workflow sends them to the run's settings file. The smoke test runs on the runner, so the host needs no mapping for it):

| Variable               | Meaning                                                                                                                                |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `SMOKE_USER`           | The tester's sign-in name: its e-mail address (`smoke-tester@example.com` by default; the script accepts the part before the `@` too). |
| `SMOKE_PASSWORD`       | The tester's password (48 hex characters, generated by the script below).                                                              |
| `SMOKE_AUTH_URL`       | Optional. Default `AUTH_URL`: the public sign-in address of the environment.                                                           |
| `SMOKE_AUTH_CURL_OPTS` | Optional curl options for the sign-in service (for example `-k` for a local test with the internal Caddy CA). Not set by default.      |
| `SMOKE_APP_URL`        | The app address the sign-in service has as redirect target. Default `APP_URL`.                                                         |

**One-time setup** (from a machine with a checkout, with `DOCKER_HOST` set to the host, so the script reaches the keycloak and db containers):

1. `app/config/deploy/keycloak/smoke-user.sh` creates the user in the realm `pflanzendex` (verified email, enabled, no required actions, a generated password) and the app's account row for its subject (`insert into account … on conflict do nothing`, through the cluster user `POSTGRES_USER`, as the backup and restore scripts do). It needs the bootstrap admin of the master realm, as `master-realm.sh` does. Registration by invitation (`invitation-phase.md`) would refuse a new tester at its first sign-in (`invitation.required`); the account row written here avoids that. Without invitation-only registration the first smoke sign-in would create the row anyway.
2. The script prints two lines, `SMOKE_USER=…` and `SMOKE_PASSWORD=…`. Set them in the GitHub environment: `gh variable set SMOKE_USER --env test --body <user>` and `gh secret set SMOKE_PASSWORD --env test` (paste the password when asked). The password is printed only when the user is created or rotated; it is not stored anywhere else.
3. Run the script again: it reports that the tester exists and changes nothing. `smoke-user.sh --rotate-password` sets a new password and prints new lines (then update the GitHub secret).
4. The next deploy shows the sign-in line above. The tester holds no real data and must stay that way: nobody signs in as the tester by hand.

The sign-in service after the admin handover: the bootstrap admin is gone, so the script stops with "FAILED (ERROR login)". Create the user as the named admin instead, with the same attributes: `kcadm.sh create users -r pflanzendex -s username=smoke-tester@example.com -s email=smoke-tester@example.com -s emailVerified=true -s enabled=true -s firstName=Smoke -s lastName=Tester -i` (the e-mail address is the user name, because the realm uses registrationEmailAsUsername), then `kcadm.sh set-password -r pflanzendex --userid <id of the new user> --new-password <generated>`, then the account row as in step 1, and the two GitHub values.

It retries (`SMOKE_RETRIES`, default 15, every `SMOKE_DELAY`, default 2 s) because the proxy needs a moment. The deploy passes `APP_URL` (the public address of the environment) as the base URL; the sign-in service is reached at `AUTH_URL`. For `localhost` it uses `curl -k` (internal Caddy CA).

## Automatic rollback

If a phase after `preflight` fails (`pull`, `upgrade`, `up`, `wait`, `jobs` or `smoke`; for example the api does not become healthy, the realm `pflanzendex` does not answer 200 in time, or the smoke test fails), the rollback step runs `remote-deploy.sh rollback <sha> <previous>`. `previous` is the version the host ran before the deploy, read by the `preflight` step. The rollback starts that version again with the phases `pull`, `up`, `wait`, `jobs` and `smoke`, and prunes down to it. The run stays red, because the failed step is red, so the failed deploy is not mistaken for a success. The rollback step is green only when the previous version is live again, and it prints:

- `ROLLBACK ok ...`: the previous version is live again, the new one is not.
- `ROLLBACK FAILED ...`: the previous version did not come up; intervene manually (below).

A failed `check-host` job or `preflight` step changes nothing, so the rollback step does not run. On the first deploy the host has no previous GHCR version: the rollback step is red with `ERROR: no previous GHCR version`, and the interim local images are not restored.

Limits: database migrations are not reverted. Migrations must be expand/contract so the previous version still works (US-DEV-07). If data was damaged, restore the backup from before the release (release checklist, step 6) with `app/config/deploy/scripts/restore/restore.sh`.

## Manual rollback

Run the Deploy workflow with the last good tag (`v0.1.0`, environment `prod` or `test`). It deploys that tag's images as a new deploy: the same steps, the same smoke test. The deploy of `prod` takes no database backup: the release checklist takes it first (see "Backup" in `staging-deploy-and-backup.md`). The test deploy backs up the app and the sign-in database before a migration (TE-23, section "Automatic deploy of dev to test (TE-23)"). The host checks (engine version, free space, database volume) run in the `check-host` job, before any change, and a failed check stops the run with an `ERROR: check-host:` line. Check afterwards with `curl -s https://<host>/health` (status) and `docker exec pflanzendex-api-1 wget -qO- http://127.0.0.1:3000/health/details` (version), run on a machine that reaches the host's daemon.

## Filling the catalog (first release, #991)

A fresh installation has an empty species catalog, so the first plant fails at the species search (US-ONB-01). Four steps, always in this order. The commands run from a machine that reaches the host's daemon (`DOCKER_HOST=ssh://deploy@<host>`); the host has no checkout. `docker exec -i pflanzendex-<service>-1` runs a command in a container of the stack (the containers of the project `pflanzendex`, see `staging-deploy-and-backup.md`). A deploy (the Deploy workflow, task `deploy`) recreates the api with the settings of the environment; the steps below name it "a deploy".

```bash
DB=$(gh variable get POSTGRES_DB --env test)
```

1. **Migrate and deploy** (the Deploy workflow, environment `test`, task `deploy`; it runs `migrate`). Check: `docker logs pflanzendex-migrate-1 2>&1` ends without error.
2. **Load the curated start catalog and the researched attributes** (`catalog:load`, 137 houseplants). Always in this order: `catalog:check-data`, then the dry run, then the load.

   ```bash
   docker exec -i pflanzendex-api-1 pnpm run catalog:check-data                       # checks the research data, needs no database
   docker exec -i pflanzendex-api-1 pnpm run catalog:load --dry-run                 # summary only, writes nothing
   docker exec -i pflanzendex-api-1 pnpm run catalog:load --confirm "$DB" | tee "catalog-load-$(date +%F).log"
   ```

   **Research data.** One JSON file per part under `app/packages/api/src/catalog/load/research/data/batch-NN/part-N.json` (at most 5 parts per batch folder, layout rule), each a list of records, one per species of the start list:

   ```json
   [
     {
       "species": "Monstera deliciosa",
       "attributes": {
         "toxicToPets": {
           "value": true,
           "sourceUrl": "https://en.wikipedia.org/w/index.php?title=Monstera_deliciosa&oldid=1374208594",
           "sourceName": "wikipedia",
           "license": "CC-BY-SA-4.0",
           "retrievedOn": "2026-10-30",
           "note": "Section Toxicity"
         }
       }
     }
   ]
   ```

   Attributes are those of DM-ENT-01: `humidity` (`low`/`medium`/`high`), `minTemperature` (°C, -30 to 30), `growthSize` (`small`/`medium`/`large`), `toxicToPets` (true/false). An attribute that is not sourced is left out and stays unknown (P-08). `catalog:check-data` refuses a value without an https link on an allowed host (`gbif.org`, `api.gbif.org`, `wikidata.org`, `www.wikidata.org`, `de.wikipedia.org`, `en.wikipedia.org`, `commons.wikimedia.org`, matching `sourceName` `gbif`/`wikidata`/`wikipedia`), without a license from `CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-SA-3.0`, with a retrieval date after today, an unknown attribute or key, a value outside its range, a note over 300 characters, a species listed twice or a species not on the start list; it prints one line per problem (`<file>: <species> / <attribute>: <code>`) and exits 1. How to research: `catalog-research-howto.md`.

   **Load.** It runs inside the api container, as the owner role, which is neither superuser nor BYPASSRLS (`DB_ROLE_CHECK`). It runs the data check first and refuses with the same lines on any problem (nothing is written). Species are written as the operator account `catalog-load` under the application role and the row rules, provenance and the attribute values with owner rights, all in one transaction. It writes names, family and synonyms only; difficulty, default level and lux need (#1003) and growth measure, etiolation signs and success criteria (#1005) stay unknown until a value with a source is entered (P-08). Attribute values go to `taxon_attribute` with source, link, license and retrieval date; they show as "ungeprüft" until a reviewer confirms them (US-ENT-09).

   The summary names host and database (never the password), the number of new and present species and the attribute values (`new`, `changed`, `unchanged`). Without `--confirm <database name>` (or `CATALOG_LOAD_CONFIRM`) nothing is written. Running it again adds nothing; a changed value in the data replaces the stored one (one row per species and field). What it stores per species: Latin name, family, German and English name and synonyms of renamed species; provenance `origin = operator`, license `CC0-1.0` (assumption, E-25) per field; no source links are invented. An unverified German name stays empty (P-08).

3. **Switch the fill from open sources on:** set the GitHub variable `CATALOG_FILL` to `on` (`gh variable set CATALOG_FILL --env test --body on`), then run a deploy. The job (US-BES-12) asks GBIF, Wikipedia and Wikidata for the family, the German name and the botanical story of every approved species with a gap, one request at a time through the source client, and only fills empty fields (the start catalog is never overwritten); it records source, link, license and date per field. Progress: `docker logs -f pflanzendex-api-1`, or the counts below.
4. **Then `ATTRIBUTE_FILL=on`** (same way). It sends nothing itself; it turns the answers the catalog fill stored into species attributes for Discover (US-ENT-09), so it is useful only after step 3 has run. Both values accept only `on` or `off`; any other value stops the api at start (P-10).

The taxonomy build (US-POK-03) needs no step: it checks hourly whether the approved catalog differs from the stored tree and builds it from OpenTree, Wikidata and Wikipedia, so it picks up the start catalog on its own. The GitHub variable `TAXONOMY_BUILD=off` stops the check; the default is on.

5. **Catalog pictures with source and license (US-POK-03, FR-POK-07, issue 2979).** The species of a database that was filled before this change have no stored picture, or only the picture of the taxonomy build, which names no license. The backfill finds a picture per approved species (Wikipedia summary in German, else English, then the Wikidata check for rank species, then the file data of Wikimedia Commons) and stores the Commons file page, the license and the author in `taxon_image`. It keeps public domain, CC0 and every CC BY and CC BY-SA version, never NC or ND (the rule of the wish image, US-WUN-04; a picture under another license is skipped and counted); it asks for one species at a time, only for species without a stored picture, and a second run adds nothing. The cards and the species profile show a stored picture first and credit it under the picture; a species without one (no article, no picture or a refused license) keeps the picture of the build (credit: the Wikipedia article) or the family icon. A species whose request fails is logged and skipped, and the run exits 1 so you see it.

   - **Test host:** set the GitHub variable `TAXON_IMAGES` to `on` (`gh variable set TAXON_IMAGES --env test --body on`) and run a deploy. The api orders the job `pokedex.backfill_images` and checks daily for species without a picture. A run takes 25 species and orders a run for the rest, so about 900 species need about 36 runs, one after the other; progress is in `docker logs -f pflanzendex-api-1`. `off` stops it. Any other value stops the api at start (P-10).
   - **Production, an owner step (an agent never runs it).** Take the fresh backup of the release checklist first; the backfill only adds rows to `taxon_image` and never changes `taxon` or `species`, so the rollback is deleting its rows (`delete from taxon_image;`) or restoring that backup. The dry run **also sends requests** to Wikipedia, Wikidata and Wikimedia Commons (one at a time, with the user agent of the api); it only writes nothing. Look at the per-species lines and the tally of refused licenses before you write:

     ```bash
     DB=<database name from DATABASE_URL, for example pflanzendex>
     docker exec -i pflanzendex-api-1 pnpm run taxon-images:backfill                        # dry run: one line per species, writes nothing
     docker exec -i pflanzendex-api-1 pnpm run taxon-images:backfill --confirm "$DB" | tee "taxon-images-$(date +%F).log"
     ```

     `--confirm` must equal the database name, otherwise the command refuses before it sends a request; `--dry-run` wins over `--confirm`. Run it again after an interruption: species that have a picture are skipped. Coverage can be lower than the number of species: some species have no article or no picture on Commons, and a picture without a free license is skipped. The run prints that tally, so a gap is a reason code, not a silent miss. The change shows at the next request of a card list, without a new taxonomy build.

**Check queries** (`species_status` hides nothing from the cluster user; "approved" means review status `curated` or `reviewed`):

```bash
docker exec -i pflanzendex-db-1 sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atf -' <<'SQL'
select count(*) as approved_species from species s join review_case v on v.object_kind = 'species' and v.object_id = s.id where v.status in ('curated', 'reviewed');
select count(*) as with_source_snapshot from (select distinct species_id from catalog_source_snapshot) x;
select count(*) as taxa from taxon;
SQL
```

Expected after step 2: `approved_species` 137 or more. After step 3 (minutes to hours, depending on source limits): `with_source_snapshot` rises towards `approved_species`. Then open the app and search "Monstera" in the species search of the first-plant flow: it must list a hit. If the catalog is empty, the species search says so in German and names the next step (operator: run step 2).

**Rollback.** Before step 2 take `make backup`; the data rollback is the restore of that dump (`staging-deploy-and-backup.md`). A targeted removal is only safe while no specimen points at the loaded species; the foreign keys then stop a wrong delete, so never use `session_replication_role` for it:

```bash
docker exec -i pflanzendex-db-1 sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -Atf -' <<'SQL'
begin;
with gone as (delete from species where created_by = 'operator' and source like 'Curated start catalog%' returning id)
delete from review_case where object_kind = 'species' and object_id in (select id from gone);
commit;
SQL
```

If it fails on a foreign key, species are in use: restore instead, or leave them. A wrong attribute value is corrected in the data file and loaded again (the newer value replaces it); to drop one, delete its row (`delete from taxon_attribute where latin_name = '<Latin name>' and field = '<field>';`) and remove it from the data file in the same PR, otherwise the next load writes it again. To stop a fill, set the GitHub variable `CATALOG_FILL` to `off` (or delete it) and run a deploy; values already set stay (nothing disappears silently, P-10) and carry their provenance.

**Data fix for the starting values of catalogs loaded before 0.2.0 (#1024, one-off, test host only).** Migrations `0095` and `0096` clear the invented starting values (P-08) only on rows that are still at version 1 and have `reviewed_by` null. But `review_case_guard` sets `reviewed_by` on every curated row, so the batch's rows never match that guard: on the test host all 137 species kept difficulty, default level, light need, growth measure, etiolation signs and success criteria. A catalog loaded with 0.2.0 or later holds none of these values (#1003, #1005) and needs no fix. The fix is not a migration. Two scripts in `docs/guides/operations/catalog-starting-values/` share one selection:

- `dry-run.sql` reads only (`begin read only`) and prints one JSON document.
- `fix.sql` writes, in one transaction, and only with `-v expected=<rows_to_change>` from the dry run.

Per species the selection requires: created by the operator, source = the batch marker (the text of `catalog:load` before #1004 or after it), review case `curated` and reviewed by the `catalog-load` account. A curated case cannot change afterwards, so no later review can exist. A species with a user correction or with a merged proposal pointing to it is counted and left alone. A field is cleared only when it holds exactly the value the batch wrote: difficulty and default level from the start list before #1004, light need from the default level (3000, 8000 or 20000 lx), growth measure `height`, and the two generic texts. Any other value is kept and counted. A cleared row gets the current source marker and `version + 1`.

1. **Back up first.** `make backup` (hosts without `make`: `app/config/deploy/scripts/backup.sh`, the same script). Check that the dump exists in `BACKUP_DIR` and keep its path for the rollback.
2. **Dry run.** Needs the checkout at a ref that has the two files. Read the output: `batch_reviewed_at` should show one time, `candidates` the batch size, `kept_differs_or_unknown` what was not cleared and why, `rows_to_change` the count for step 3, `sample_before` three rows before the fix.

   ```bash
   docker exec -i pflanzendex-db-1 sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -tA -f -' < docs/guides/operations/catalog-starting-values/dry-run.sql
   ```

3. **Write**, only after the dry run was reviewed, with the count from step 2:

   ```bash
   docker exec -i pflanzendex-db-1 sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -v expected=<rows_to_change> -tA -f -' < docs/guides/operations/catalog-starting-values/fix.sql
   ```

   It commits only if exactly `expected` rows changed; otherwise it rolls back and exits with status 3. Without `-v expected` it changes nothing. Running it again is harmless: the next dry run reports `rows_to_change` 0.

4. **Check.** The next dry run reports `rows_to_change` 0. The species profile on the test host shows "unbekannt" for the six fields (open one species; the profile is the check of P-08).
5. **Rollback.** A failed run changes nothing (one transaction). For a wrong result after the commit, restore the dump of step 1 as described in `staging-deploy-and-backup.md` ("Backup and restore").

The folder is a one-off. Remove it in a later pull request once every host that loaded the batch has run it; the dry-run output belongs in the pull request's test evidence. Production has no batch rows (a catalog loaded with 0.2.0 or later), so the dry run there reports `batch_rows` 0 and there is nothing to do.

**Must never run on production:** `pnpm run seed:catalog` and `pnpm run seed:demo` (dev and test only, they use a superuser connection and invented demo data; both refuse unless `PFLANZENDEX_ENV` is `local` or `test` and the database is on this machine). Do not run `catalog:load` against a database you did not name in `--confirm`.

## Data state of a release (US-DEV-06, FR-DEV-07)

The release notes end with a section "Data state": the approved species of the catalog and its number of errors with the time of the reading, and the taxonomy tree with the time of its last build, its resolved species and its errors (species the build could not resolve). The values are in the production database, which the release workflow on GitHub cannot reach. So the reading is part of the release preparation (release checklist, step 8), and the release workflow only prints it.

Read the database from a machine that reaches the host's daemon (as in "Filling the catalog"):

```bash
docker exec -i pflanzendex-db-1 sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atf -' <<'SQL'
select json_build_object(
  'readAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'catalog', json_build_object(
    'approvedSpecies', (select count(*) from species s join review_case v on v.object_kind = 'species' and v.object_id = s.id where v.status in ('curated', 'reviewed')),
    'fill', (select json_build_object(
      'days', 30,
      'jobs', count(*),
      'failed', count(*) filter (where status = 'dead'))
      from job where type in ('catalog.fill_from_sources', 'catalog.fill_attributes', 'pokedex.backfill_images')
        and status in ('succeeded', 'dead') and finished_at >= now() - interval '30 days')),
  'tree', (select case when count(*) = 0 then null else json_build_object(
    'builtAt', to_char(max(built_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'species', count(*) filter (where status = 'resolved'),
    'errors', count(*) filter (where status = 'unresolved')) end
    from taxon)
);
SQL
```

1. Save the one line the query prints as `docs/records/data-state.json` and format it: `cd app && pnpm exec prettier --write ../docs/records/data-state.json`. `tree` is `null` while no build has stored a tree.
2. Commit it as `docs(dev): data state <date> (US-DEV-06)` on a branch from `dev` and merge it into `dev` through a pull request (as the news release, step 12). It must be in `dev` before the release pull request.
3. `make release-dry-run BRANCH=dev` prints the section with the version and the notes (step 7).

A reading that is missing, not valid JSON or not in this shape makes the section say "unknown" with the reason (`tools/release/data-state-notes.mjs`); the release is not stopped by it, and the step 8 answer in the pull request then says so. The reading date is printed, so an old reading shows as old.

The catalog's number of errors is the number of fill jobs that failed after all their attempts (`dead` in the table `job`), out of the fill jobs that ended in the 30 days before the reading. The worker deletes older jobs, so the query cannot count further back. `jobs` is 0 when no fill ran, for example with `CATALOG_FILL` and `TAXON_IMAGES` off. A record without `catalog.fill` says "errors unknown" for this count alone.

## Hotfix path (E-13)

1. Branch from `main` (`fix/...`), keep the change small.
2. Pull request to `main` with the full suite (`gh pr create --base main`: `dev` is the default branch, so a PR without `--base` targets `dev`); no bypassing of gates. `Closes #n` in its body moves that issue to Done and closes it (issue 2696). semantic-release tags the patch release.
3. Deploy the new tag deliberately.
4. Merge `main` back into `dev` through a pull request so the branches do not drift.

## Feature switches (US-DEV-06)

Three function groups can be switched: `social` (friends, feed, swap, sharing, shared equipment), `ai` (the `/mcp/*` interface, `/ai/*`, the AI clients section in the account) and `recommendations` (placeholder, nothing is built yet).

- **Global:** the environment variable `FEATURES`, a comma separated list, e.g. `FEATURES=social,ai`, set as the GitHub variable of the environment. In production (`NODE_ENV=production`, set by the image) nothing set means all off; in development and tests nothing set means all on. An unknown name stops the start. Changing it needs a deploy, which recreates the api.
- **Per account:** the operator opens a function for single accounts without the global switch. A function is on for an account when the global switch is on **or** the account switch is on. In the database console (`docker exec -it pflanzendex-db-1 psql -U <cluster user> -d <app database>`):
  - on: `insert into account_feature (account, feature) values ('<account id>', 'social');` (the account id is `id` from `GET /account`, or `select id from account_data where email = '...'`)
  - off again: `delete from account_feature where account = '<account id>' and feature = 'social';`
  - look: `select account, feature from account_feature;`
- **What off means:** the API answers 404 like a path that does not exist, the navigation and sections of the web app do not appear, and no job of the function runs. The data stays untouched; switching on restores everything. The public metadata `/.well-known/oauth-protected-resource` stays reachable because it has no account.
- **Catalog fill from open sources (US-BES-12):** the GitHub variable `CATALOG_FILL=on` lets the api order and run the job `catalog.fill_from_sources`, which asks GBIF, Wikipedia and Wikidata for approved species with gaps (throttled, cached, with the user agent of the api). Unset or `off` means no foreign request at all; any other value stops the start. A deploy applies a change.
- **Catalog pictures (US-POK-03, issue 2979):** the GitHub variable `TAXON_IMAGES=on` lets the api order and run the job `pokedex.backfill_images`, which asks Wikipedia, Wikidata and Wikimedia Commons for the picture, license and author of approved species without a stored picture (throttled, cached, with the user agent of the api) and checks daily. Unset or `off` means no foreign request at all; any other value stops the start. A deploy applies a change. The run on production is the owner step in "Filling the catalog".
- **Attribute fill (US-ENT-09):** the environment variable `ATTRIBUTE_FILL=on` lets the api order and run the job `catalog.fill_attributes`, which turns the Wikidata answers stored by the catalog fill into species attributes (growth size) with source, license and date. It sends no request itself and finds nothing without `CATALOG_FILL=on` having run first. Unset or `off` means the job does not run; any other value stops the start. Restart the api after changing it.
- **Before a release:** check the values of the GitHub environment (the release checklist asks for it). Open the three start users first with the account switch, leave `FEATURES` empty.

## Open

- FR-DEV-05: check that the latest `v*` tag on `main` was created by semantic-release (no manual tags). Not implemented, no simple CI check exists; options are a tag ruleset on GitHub (only the release workflow may create `v*` tags) or a scheduled check.
- The smoke test does not yet check that the web app shows the same version (the root is only checked for 200).
