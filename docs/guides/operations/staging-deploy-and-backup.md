# Runbook: deploy staging, back up, restore

Ticket TE-03 (#40), deploy path changed by TE-21 (#2832, ADR 0020). Basis: E-01 (self-hosting, Docker Compose, one host), R-09, R-11, NFR-15, QG-S1. The deploy files live in `app/config/deploy/`: `docker/<image>/` holds one Dockerfile per image (`api`, `edge`, `keycloak`, `db-init`, `tailscale`), `keycloak/` the realm and the setup jobs, `scripts/` the deploy scripts (`remote-deploy.sh`, `compose-env.sh`, `smoke.sh`).

## Overview

| Service       | Job                                                                                                                                                                                                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `proxy`       | Caddy: two hostnames (app, sign-in); plain HTTP behind a TLS-terminating proxy or HTTPS with automatic certificates; `/health` (status only) and `/api/*` (prefix removed) go to the API, `/health/*` and `/api/health/*` answer 404, the rest of the app host to web, the sign-in host to Keycloak |
| `api`         | Hono API (Node 26, from bundles: the image build bundles `core`, TypeScript source, so no tsx runs)                                                                                                                                                                                                 |
| `web`         | static PWA (Vite build, served by Caddy in the image `pflanzendex-web-<environment>`)                                                                                                                                                                                                               |
| `db`          | PostgreSQL 19, data in the `dbdata` volume, one folder per major (`postgres-major-upgrade.md`)                                                                                                                                                                                                      |
| `migrate`     | one-shot, same image as `api`: applies pending SQL migrations, then exits (#201)                                                                                                                                                                                                                    |
| `keycloak`    | sign-in service (Keycloak 26.8, production mode), data in its own database in `db`; imports the realm `pflanzendex` on its first start                                                                                                                                                              |
| `db-roles`    | one-shot (image `pflanzendex-db-init`): creates the application role and the plain schema owner role, hands an existing database to it (#907, "DB roles in production")                                                                                                                             |
| `keycloak-db` | one-shot (image `pflanzendex-db-init`): creates the sign-in role and database in `db`, idempotently (also on an existing volume)                                                                                                                                                                    |
| `mailpit`     | test environment only (`docker-compose.test.yml`): catches the confirmation emails                                                                                                                                                                                                                  |

The database and Keycloak are not exposed. Only the proxy listens (ports from `HTTP_PORT`/`HTTPS_PORT`). Every service has a memory limit (starting values for a 3 GB host, assumptions; see "Memory" below) and keeps at most 3 log files of 10 MB (`json-file` driver, anchor `x-logging`; the overlays repeat it; starting values, assumption), so a noisy client cannot fill the disk. The API limits writes per client (120 per minute, 429 `request.rate_limited`; `docs/guides/reference/app.md`) and redeeming an invitation code per subject and address (5 and 20 per minute, starting values; the address is the forwarded client address, so it is only as good as the proxy in front of the API). The limit applies when a container is created: a deploy recreates the services with the new setting; `docker inspect --format '{{.HostConfig.LogConfig}}' <container>` shows it.

**Compression and caching (NFR-12):** the proxy compresses text responses (HTML, JS, CSS, JSON, SVG) with zstd or gzip, whichever `Accept-Encoding` asks for; Brotli would need a Caddy plugin and is not used. `web` sends `Cache-Control: public, max-age=31536000, immutable` for the hashed files under `/assets/` and `no-cache` (revalidate) for `index.html`, the service worker, the web manifest and SPA routes. The configs are `app/config/deploy/docker/edge/proxy.Caddyfile` and `app/config/deploy/docker/edge/web.Caddyfile`; the test is `serving-headers.test.ts` in `app/packages/web/src/shared/testing/test-setup/`.

## Host setup (TE-21)

The host runs Docker Engine and Tailscale, and nothing else. It has no checkout, no `.env` and no deploy script. The Deploy workflow runs `docker compose` on the runner against the host's daemon (`DOCKER_HOST=ssh://deploy@<host>`, Tailscale SSH), and the host pulls the images from GHCR by their content tags (one per image since TE-22). Decision record: `docs/adr/0020-ci-built-images-on-ghcr.md`.

1. Install Docker Engine (the daemon and the CLI). The Compose plugin is not needed on the host; compose runs on the runner.
2. Create the Linux user `deploy` and add it to the group `docker`. It needs no checkout and no `sudo`.
3. Install `tailscaled` in userspace mode and join with Tailscale SSH and the tag `tag:pflanzendex-deploy`, as in "One-time setup (owner)" below.
4. Do not create `app/config/deploy/.env` on the host. The settings of each run come from the GitHub environment.
5. After the first green GHCR deploy, the old checkout goes (see "Cutover of the test host (TE-21)").

**Commands on the host.** The host has no compose files, so the operator commands name the container. The containers of the project `pflanzendex` are named `pflanzendex-<service>-1`, for example `pflanzendex-keycloak-1`, `pflanzendex-db-1`, `pflanzendex-api-1`. List them with `docker ps --format '{{.Names}}'`. `docker exec`, `docker logs` and `docker stop` do the rest.

**The docker group is root on the host.** Membership in the group `docker` lets a user start a container with any mount. So whoever gets a shell as `deploy` controls the host. Keep the group to `deploy`.

### Disk on the SD card (TE-21)

The test host runs from an SD card of 7.4 GB. The homelab session reported 3.4 GB free before the cutover. The images stay lean for that reason, and the deploy keeps the disk within bounds:

- Before each pull, `remote-deploy.sh` reads the free space of `DOCKER_ROOT_DIR` (default `/var/lib/docker`) with a one-off `alpine` container. It stops when less than `MIN_FREE_MB` (default 1536, that is 1.5 GB) is free. Since TE-23 (#3219) the check runs in the `check-host` job of the Deploy workflow, next to the image build and before the deploy job starts, so a stop leaves the stack as it is. The same job reads the engine version and the database volume (see "Deploy" below).
- After the deploy is live and `Deploy ok` is printed, the `prune` phase of `remote-deploy.sh` removes the `ghcr.io/pflanzendex/pflanzendex-*` images whose tag is neither in the tag set of this deploy nor in the previous tag set, then the dangling layers (`docker image prune -f`). It never removes volumes and never runs `docker image prune -a`. An image that a container still uses is kept (`kept image`, not a failure). Any other removal that fails turns the run red (TE-23): the deploy is live, so no rollback follows, and the log says `ERROR: prune of <sha> failed (see above). The deploy is live; no rollback was started.`
- After a rollback, the prune keeps only the tag set that is live again; the images of the failed deploy go.
- Check `df -h /var/lib/docker` after the first deploys. The 1.5 GB floor is the stop line, not a target.

## Deploy

Deploys run only from the Deploy workflow (section "Deploying with GitHub Actions (TE-19)"). No command runs on the host, and there is no `make deploy`.

**Content tags (TE-22, #2965).** Each of the seven images has its own tag `h-<first 20 hex characters of a SHA-256>`, computed from the inputs of that image only (`app/config/deploy/scripts/image-inputs.txt`, read by `image-tags.sh`). The tag does not change with the commit, so an image whose inputs did not change keeps its tag. The Deploy workflow's plan job asks GHCR for each tag (TE-23): the build job builds only the images whose tag GHCR lacks, and the plan job keeps the others (it copies their release tag and writes their records, without a pull); a release commit (`vX.Y.Z`) also gets the release tag as an alias of the same image, copied from the content tag (`docker buildx imagetools create`), with a record of the state (`built` or `reused`) per image. The commit SHA stays in the log and the run summary as the name of the deploy. The stack reads one variable per image: `IMAGE_TAG_API`, `IMAGE_TAG_WEB`, `IMAGE_TAG_PROXY`, `IMAGE_TAG_PROXY_MAIL`, `IMAGE_TAG_KEYCLOAK`, `IMAGE_TAG_DB_INIT` and `IMAGE_TAG_TAILSCALE` (they replace `IMAGE_TAG`).

A deploy then runs the phases of `app/config/deploy/scripts/remote-deploy.sh <sha>` against the host's daemon, one workflow step per phase, each with its own log group:

- `check-host` (its own job, TE-23): the Docker engine version (25 or newer, the api healthcheck uses `start_interval`), the free space (`MIN_FREE_MB`) and the database volume, in one probe container of the pinned `alpine` image. It runs in parallel with the image build, and the deploy job needs its success. A refusal changes nothing.
- `preflight`: only reads the set of tags the host runs now (`previous=name=tag,…`, which the later rollback needs) and the keycloak container (`keycloak-before`), which decides whether the keycloak jobs run. The checks of the host moved to `check-host` (TE-23).
- `pull`: the database volume check, then the seven images of the tags. An image the host already has under its tag is `unchanged`; the others are pulled. The step prints `host-<name>=pulled|unchanged` for each image, and the run summary shows it.
- `upgrade`: moves the data to a new PostgreSQL major when `docker-compose.yml` pins a newer one than the volume holds (`db-upgrade/run.sh`, #3388; `postgres-major-upgrade.md`). Otherwise it prints `upgrade: nothing to do`.
- `up`: `docker compose up -d --remove-orphans` (the one-shot `migrate` runs inside `up`). Compose recreates only the services whose image tag changed.
- `wait`: `api`, `keycloak` and the realm `pflanzendex` answer in time.
- `jobs`: the Keycloak setup jobs (`master-realm.sh`, `keycloak-mcp`, and the realm settings job of `keycloak/realm/`, US-QS-32, #2881) run only when this deploy recreated the keycloak container or the realm differs from `pflanzendex-realm.json`. Otherwise the step prints `skipped: keycloak and realm unchanged`.
- `smoke`: the smoke test against `APP_URL`; it checks the version of the api image and prints it. The realm settings are read back in check mode after a real change only (US-QS-32). When the `jobs` phase found the realm unchanged, it has checked them already, and the read back is skipped (`REALM_CHECKED=yes`, TE-23); the sign-in check still runs.
- `Deploy ok: <version> (<sha>)`: printed once the stack is live and the smoke test passed. It is printed before `prune`, so a later failure cannot be mistaken for a failed deploy.
- `prune`: the images that the deploy does not use, after `Deploy ok`. A failing prune turns the run red, but the deploy stays live and no rollback follows (TE-23).

The test-only task `reset-db` drops and recreates the test database after `preflight` and a backup that succeeded. It needs the environment's name typed into `confirm_reset`.

Migrations run on every deploy: the one-shot `migrate` (image `pflanzendex-api`) applies pending files before the `api` starts (`depends_on: service_completed_successfully`). They are forward only and guarded by an advisory lock and checksums. A failing migration fails `up`, the deploy fails and the rollback step starts the previous tag set, so the API never runs against a half-migrated schema. Migrations are not rolled back. For data problems, use the backup (section "Restore").

**Rollback.** When a phase after `preflight` fails, the step "rollback" runs `remote-deploy.sh rollback <sha> <previous>`. `previous` is the tag set the host ran before the deploy (`name=tag` for each image, for example `api=h-2156b1aac82871dc601e,…`); the `preflight` step reads it from the running containers. The rollback starts that tag set again with the phases `pull`, `up`, `wait`, `jobs` and `smoke`, then prunes the images of the failed deploy. The run stays red. A failing `prune` after `Deploy ok` is different: the new version is live and healthy, so no rollback starts; the run is red and the log names the failed removal (TE-23). An image whose container ran no GHCR version (an interim local image or a foreign image) has an empty tag in the set, and the rollback refuses it: it is never a target. The first GHCR deploy has no such target (see "Cutover of the test host (TE-21)"). Across a PostgreSQL major there are two cases (`postgres-major-upgrade.md`): before the data has moved, the rollback starts the previous containers again and runs the smoke test; afterwards it starts the previous app images on the new major. A deploy of an older commit whose major is lower than the data is refused by the database volume check.

`GET /health/details` (inside the stack, see "Health check") shows the running version. The version is the `APP_VERSION` that the api image was built with (its OCI version label, which the smoke test expects). `APP_VERSION` and the commit SHA are labels, not inputs of the content tag: an image that is reused keeps the version of the build that made it, so the version shown can be older than the commit that was deployed.

Builds are reproducible: `pnpm install --frozen-lockfile` from the lock file, every base image pinned to an exact version and a digest (Dependabot keeps the pins current, FR-QG-15). A PostgreSQL major is never taken over by Dependabot; `postgres-major-upgrade.md` lists what to change, and the deploy moves the data.

### Local trial (a developer machine, not a host)

Without a domain, on a developer machine: copy `app/config/deploy/.env.example` to `app/config/deploy/.env` and set `CADDY_SCHEME=` (empty), `APP_HOST=localhost`, `AUTH_HOST=auth.localhost`, `APP_URL=https://localhost:8443` and `AUTH_URL=https://auth.localhost:8443`. The template sets the seven `IMAGE_TAG_<NAME>=local` lines (`IMAGE_TAG_API` to `IMAGE_TAG_TAILSCALE`, since TE-22) and `DEPLOY_ENV=test`. Then build and start the stack with the build overlay, which builds the images on this machine:

```bash
docker compose --env-file app/config/deploy/.env -f app/config/deploy/docker-compose.yml -f app/config/deploy/docker-compose.build.yml --profile images up -d --build
curl -k https://localhost:8443/health
```

## Container privileges (#761)

Every service runs with `no-new-privileges` and without any Linux capability (`cap_drop: [ALL]`), and none runs as root: `db`, `keycloak-db` and `db-roles` as `postgres` (uid 70), `migrate` and `api` as `node`, `keycloak` as uid 1000, `web` and `proxy` as `caddy` (uid 10001, the `caddy` stage of `docker/edge/Dockerfile`), `mailpit` as `nobody`. The Tailscale nodes run as `uid 65532` (the nonroot user of the node image, #2872), without any capability (userspace networking needs none); their state volumes belong to that user. `app/packages/web/src/shared/testing/test-setup/deploy-config.test.ts` checks all of it. Check a running stack with `docker exec pflanzendex-<service>-1 grep Cap /proc/1/status` (all zero).

**One-time step on a host that ran the stack before #761:** the volume `caddydata` still belongs to root, and Caddy as `caddy` cannot write it (the proxy keeps serving, but logs `permission denied` for `/data/caddy`; with `CADDY_SCHEME=` empty it could not store certificates). New volumes get the right owner from the image. Before the first deploy with #761, in `app/config/deploy`:

```bash
docker run --rm -v pflanzendex_caddydata:/data caddy:2.11.7-alpine chown -R 10001:10001 /data
```

The other volumes need nothing: the PostgreSQL entrypoint already gave the data directory in `dbdata` (`<major>/docker`) to `postgres`, which is all `db` needs as that user (checked on a volume set up by the old root entrypoint and on a fresh one), and the earlier Tailscale state volumes belong to root; since #2872 the Funnel nodes use new volumes (see "Re-registration of the Funnel nodes (#2872)"). A rollback to an older version keeps working (root can use the files).

**Image scan (report only):** `make image-scan` scans every image of the deploy and dev compose files plus the `api` and `web` images built from the checkout with Grype (`tools/lint/image-scan.sh`, pinned by digest, no Docker socket, no capabilities) and writes `app/.cache/image-scan.md`. The nightly job `image-scan` runs it on `dev` and shows the report in its summary; findings never fail it, a scan that cannot run does. A critical or high finding with a fixed version is the cue for an image update PR (new exact tag and digest). The CI service containers, the test database (`make db-up`), the restore test and `remote-deploy.sh` use pinned images too; `deploy-config.test.ts` checks all of them.

## Realm security defaults (#757)

The deployment realm is stricter than the development realm, because anyone may register on a public installation. The development realm keeps a password length of 10 (its rules are otherwise the same) and its long sessions, so its test users and their passwords stay valid: Keycloak refuses to import a password that is shorter than the policy. The development realm also keeps its own user names (`registrationEmailAsUsername` off), because the accounts of the seed and the gates sign in with them (`test`, `test2`, …).

| Setting                                           | Deployment realm                                             | Why                                                                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `passwordPolicy`                                  | `length(12) and maxLength(128) and notUsername and notEmail` | at least 12 characters (starting value, assumption); Keycloak shows its own German messages ("muss mindestens 12 Zeichen beinhalten") |
| `ssoSessionIdleTimeout` / `ssoSessionMaxLifespan` | 7 days / 30 days                                             | the long session of every keeper: sign in again at the latest after a month (US-QS-32; starting values, assumption)                   |
| `rememberMe`                                      | off                                                          | the sign-in page has no box "Angemeldet bleiben" (US-QS-32)                                                                           |
| `registrationEmailAsUsername`                     | on                                                           | the sign-up asks for the e-mail address and no user name (US-QS-32); Keycloak sets the user name to the e-mail                        |
| `eventsEnabled`, `eventsExpiration`               | on, 30 days                                                  | failed and successful sign-ins can be traced after an incident; they hold IP addresses, so they expire (assumption)                   |
| `adminEventsEnabled`, `adminEventsDetailsEnabled` | on, without details                                          | every change in the admin console is logged; the details would copy whole representations into the log                                |

A list of forbidden passwords (`passwordBlacklist`) needs a file inside the Keycloak container and is not set yet. Whether self-registration stays on is decided per installation (test: on; invitation phase: off, `invitation-phase.md`).

**Existing realm.** The realm file is imported only on the first start (`IGNORE_EXISTING`). On a running realm the same file is applied by the deploy (US-QS-32, #2881, no `kcadm.sh` by hand): the `jobs` phase runs the realm settings job (`app/config/deploy/keycloak/realm/job.mjs`, the one-shot `keycloak-realm`) after the master realm job and the MCP job, and the `smoke` phase reads the settings back in check mode. A difference fails the deploy, and the rollback applies the file of the version it starts. The job covers the settings of the table above, the user profile (`firstName` and `lastName` not required, edit for admins only) and the web client's base URL, redirect URIs and web origins; `WEB_BASE_URL` is `APP_URL`. Change a setting in `pflanzendex-realm.json`, never in the admin console: the next deploy resets the realm to the file. The job applies nothing while an identity client (`pflanzendex-identity` or `pflanzendex-api`) holds the role `manage-realm` (#2765): remove the role from its service account first. No workflow task runs this job alone. To apply the file again without a new version, run Deploy again: the `jobs` phase finds the difference and runs the job.

The new password policy applies to passwords set from now on; existing passwords stay valid until they are changed. Running sessions keep their old limits until they end.

**Sign-up with the e-mail alone, and the link of "Konto aktualisiert" (US-QS-32).** The job sets the base URL of the web client, so the page "Konto aktualisiert" can show its action "Zu PflanzenDéx", and the user profile of `firstName` and `lastName` (not required), so the sign-up form asks for the e-mail address only. Accounts that exist keep their user names; Keycloak sets the user name of every new account to its e-mail address, also when an admin creates it (`smoke-user.sh` does this).

## Backup

```bash
make backup          # $BACKUP_DIR/pflanzendex-<UTC time>.dump and keycloak-<UTC time>.dump (pg_dump -Fc)
```

`make backup` runs on a machine with a checkout and a Docker CLI that reaches the daemon of the environment (`DOCKER_HOST=ssh://deploy@<host>`), with the settings of that environment in `DEPLOY_ENV_FILE`. The test host has no checkout and no backup job since TE-21. The Deploy workflow backs up the test databases only before a migration (TE-23, see "Automatic deploy of dev to test (TE-23)"); other test deploys take no backup, because the test data is not production data. Backups of production are a decision for the prod host (see "Open").

`BACKUP_DIR` defaults to `~/pflanzendex-backups`, outside the repository: the dumps hold password hashes and the realm keys, and a folder inside the checkout could be committed by a `git add -A` on the host (#760). The script runs with `umask 077`, so the folder is 0700 and every dump 0600; dumps of earlier runs are tightened to 0600 on the next run. `.gitignore` also ignores the old folder `app/config/deploy/backups/` and every `*.dump`.

Each run writes two files when the sign-in service exists: `pflanzendex-*.dump` (app data) and `keycloak-*.dump` (identities, sessions, realm settings; without it nobody could sign in after a restore). The script verifies the file with `pg_restore -l`, deletes backups older than `BACKUP_RETENTION_DAYS` and copies them to `BACKUP_REMOTE` with `rsync` if set (second location, R-11). An unreadable backup fails with an error (a backup that cannot be restored is an incident, NFR-15). `backup.sh` and `restore.sh` load the env file named by `DEPLOY_ENV_FILE` (default `app/config/deploy/.env` of the checkout); `DEPLOY_ENV_FILE=` (empty) or a missing file loads none, so the values of the caller apply (#1010).

## Restore

The commands run on the machine with the checkout (see "Backup"), with that machine's settings file:

```bash
# into a second database (safe, for checking):
app/config/deploy/scripts/restore/restore.sh ~/pflanzendex-backups/<file>.dump pdx_check
# over the production database (overwrites it; stop the API first; a keycloak-*.dump goes into the sign-in database,
# stop `keycloak` first instead):
docker stop pflanzendex-api-1
CONFIRM=yes app/config/deploy/scripts/restore/restore.sh ~/pflanzendex-backups/<file>.dump
docker start pflanzendex-api-1
```

## Restore test (NFR-15)

`make restore-test` starts a throwaway Postgres, creates 500 test rows, backs them up with `backup.sh`, restores them with `restore.sh` into a second database and compares row count and checksum. The production database stays untouched, and `make restore-test` ignores the settings file of the checkout: it sets `DEPLOY_ENV_FILE=` for both scripts, so a `BACKUP_DIR` or `BACKUP_REMOTE` in that file never receives the throwaway dumps (#1010). Once a month, also run the "second database" path above on the host with a real backup and record the result.

Test log:

| Date       | Where                        | Result                                                                                                 |
| ---------- | ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| 2026-10-03 | development machine (Docker) | `make restore-test` passed (500 rows, same checksum); backup and restore run against the Compose stack |

## Database pool and time limits (NFR-12, #1242)

The api keeps one pool of connections to the database (the schema owner, `DATABASE_URL`). Requests, the background jobs, the reminders and the taxonomy check share it. Starting values (assumptions) and their environment variables; an empty variable keeps the value, `0` switches a time limit off, a value that is not a whole number stops the api at start and the message names the variable. Set them as variables of the GitHub environment (they are on the allowlist, `.github/deploy-env-allowlist.txt`) and run the Deploy workflow: the `api` starts with the new value.

| Variable                                     | Default | What it bounds                                                                                       |
| -------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------- |
| `PFLANZENDEX_DB_POOL_MAX`                    | 12      | connections of the pool                                                                              |
| `PFLANZENDEX_DB_CONNECT_TIMEOUT_MS`          | 5000    | wait for a free connection (or for a new one) before the request answers 503                         |
| `PFLANZENDEX_DB_STATEMENT_TIMEOUT_MS`        | 5000    | one statement of a request transaction (`statement_timeout`)                                         |
| `PFLANZENDEX_DB_LOCK_TIMEOUT_MS`             | 3000    | wait for a lock inside a request transaction (`lock_timeout`)                                        |
| `PFLANZENDEX_DB_IDLE_TRANSACTION_TIMEOUT_MS` | 30000   | pause inside a request transaction before PostgreSQL ends it (`idle_in_transaction_session_timeout`) |

**Pool size (measured 2026-11-04 on a development machine, AMD Ryzen 5 3600 with 12 threads, PostgreSQL 18.6 in Docker, 32 accounts with 100 specimens, the Heute screen = `/today` and `/specimens/hints`, `pnpm run perf:concurrency`):** at 32 users the throughput was 59 screens/s with 4 connections, 94 with 8, 106 with 12 and 110 with 16; the median per screen fell from 534 ms (4 connections) to 301 ms (12). 12 is the smallest pool that reaches at least 90 % of the best throughput. The numbers and the method are in `docs/records/test-logs/nfr-12.md`, section 2. On a host with fewer cores (assumption) measure with the same script before raising the size above 8.

**Where the limits apply:**

- Requests: every transaction of the application role `pflanzendex_app` (`withAccount`, sign-in, access check, handover) sets the three limits at its start, in one statement; they end with the transaction, so the next user of the pooled connection gets the server default.
- Long operations keep a bounded budget instead of none: the account export, the account deletion and the catalog load (`LONG_LIMITS`: 10 minutes per statement, 30 s lock wait, 10 minutes idle). These are constants in `packages/db/src/kernel/connection/limits.ts`, not environment variables.
- The background jobs, the reminders and the taxonomy check run as the schema owner. They have no statement limit, as before, but they take connections from the same pool, so a long job can make requests wait for a connection (the wait is then bounded by `PFLANZENDEX_DB_CONNECT_TIMEOUT_MS`).

**Why the limits are not role settings (checked on PostgreSQL 18.6):** `ALTER ROLE pflanzendex_app SET statement_timeout` would be the natural place, but it does not work here. The requests switch to the role with `SET ROLE`, and PostgreSQL applies role settings only at login, so the request transactions would not see them. And no session starts as that role: it is `NOLOGIN`. And the migrations run as the schema owner `pflanzendex_owner`, which is `NOCREATEROLE`: `alter role pflanzendex_app set ...` fails with "permission denied to alter role". The limits are therefore set per transaction in the code, and the environment variables above are the override for a deployment.

**Overriding for one session** (a manual repair on `psql` as the owner): `set statement_timeout = 0;` and the other two settings the same way apply to that session only. A single request is changed in code: use `withLongAccount` for the operation, or change the constants in `limits.ts`.

**What a failure looks like:** a request that hits a limit answers `503` with the code `system.database_unavailable` and the text "Die Datenbank antwortet gerade nicht rechtzeitig …" (no cause in the answer). The api log shows `Database unavailable <message>` (for example `canceling statement due to statement timeout`, `timeout exceeded when trying to connect`, `Client has encountered a connection error`) and no user data. A server that drops an idle connection logs `database connection lost <message>`. Any other unexpected failure answers `500` with the code `system.unexpected`, and its cause is logged as `Request failed (version <tag>)`; a write that fails this way logs `Operation failed (version <tag>)`. The version is the running build (`APP_VERSION`, the same as `/health/details`; `unknown` when none is set).

**Runbook "requests answer 503 database_unavailable":** first `docker ps -a --filter name=pflanzendex-db-1` and `docker logs --tail 100 pflanzendex-db-1` (restarts, out of memory, disk). Then look for long or blocked statements: `select pid, state, now() - query_start as age, wait_event_type, left(query, 80) from pg_stat_activity where datname = current_database() order by age desc;` run as the cluster user. If the pool is exhausted with many `active` connections of a job, understand the job before raising `PFLANZENDEX_DB_POOL_MAX`. Keep the pool below the server's `max_connections` (100 by default): above it, new connections fail with `too many clients already`.

## Test environment behind a reverse proxy

**Scope (TE-21):** the Deploy workflow sets the overlays of the test environment to the four files of "Public test environment through Tailscale Funnel" and the object store. The reverse-proxy variant below is a valid setup of the stack (its `CADDY_SCHEME`, `TRUSTED_PROXIES` and mail settings), but the workflow does not deploy it as written. Using it needs a change of the `COMPOSE_FILE` that the workflow sets.

Goal: a self-contained test environment with sign-in on one x86_64 Linux host (for example an LXC container with Docker, 2 cores, 3 GB RAM). TLS ends at a reverse proxy in front of the host; it forwards plain HTTP to the host's port 80 and sets `X-Forwarded-Proto`, `X-Forwarded-For` and `X-Forwarded-Host`. Two public hostnames point at the proxy (placeholders below, use your own): `app.example.test` (web, `/api`, `/health`) and `auth.example.test` (sign-in service, and the mail catcher under `/mail/`).

```text
browser --https--> upstream proxy --http :80--> proxy (Caddy) --+--> web          app.example.test/
                                                                |--> api          app.example.test/api/*, /health
                                                                |--> keycloak     auth.example.test/
                                                                `--> mailpit      auth.example.test/mail/   (test only)
```

How it fits together:

- **One variable picks the mode.** `CADDY_SCHEME=http://` makes Caddy serve both hostnames on plain HTTP :80 without certificates (this setup). Empty makes Caddy get its own certificates (host facing the internet). Forwarded headers are believed only from `TRUSTED_PROXIES` (the upstream proxy's address); from anyone else they are overwritten. Keycloak builds its public links from them (`KC_PROXY_HEADERS=xforwarded`) and from `KC_HOSTNAME` (= `AUTH_URL`), so make the upstream proxy pass `X-Forwarded-Proto: https`.
- **Keycloak** (`quay.io/keycloak/keycloak:26.8.1`, same as `make auth-up`) runs in production mode (`start`) with HTTP enabled inside the network. Its data lives in its own database `keycloak` with its own role in the existing `db` service (a second PostgreSQL would cost 100+ MB of the scarce memory). The one-shot `keycloak-db` creates role and database idempotently on every `up`, also on an existing volume, and revokes `CONNECT` on the app database from everyone but the cluster user: the sign-in role cannot reach tenant data (P-04). Port 8080 is published only on the host's loopback (`127.0.0.1:${KEYCLOAK_ADMIN_PORT}`, default 8180) for the admin console over an SSH tunnel (see "Admin console over an SSH tunnel"); the management port 9000 is not published.
- **Realm** `pflanzendex` is imported on the first start from `app/config/deploy/keycloak/pflanzendex-realm.json`. It matches the development realm (clients `pflanzendex-api` and `pflanzendex-web` with S256 PKCE, audience mapper, `fullScopeAllowed: false`, access token 5 minutes (ADR 0009), login theme `pflanzendex`, email verification, self-registration) and differs in four ways: no test users, redirect addresses and web origin come from `APP_URL` (placeholder `${WEB_BASE_URL}`), SMTP comes from `SMTP_*` (placeholders `${KC_SMTP_*}`), and stronger security defaults (see "Realm security defaults" above). The import of a first start ends about 20 s after the keycloak healthcheck turns healthy, and until then every realm URL answers 503: `remote-deploy.sh` waits for the realm before it uses it (`release-and-rollback.md`, "The realm wait", TE-03 #1002). Checked on 2026-10-11 with Keycloak 26.8.0: string placeholders (also inside arrays and empty values) are resolved; for booleans they are not reliable (see `invitation-phase.md`), which is why `registrationAllowed` stays a command, not a placeholder. **A changed realm file reaches an existing realm through the deploy, for the settings the realm settings job covers** (US-QS-32, #2881; see "Realm security defaults" above): the password policy, the sign-in and session settings, the events, the user profile and the URLs and origins of `pflanzendex-web`. The import itself (`IGNORE_EXISTING`) still runs only on the first start, so anything else in the file, such as the SMTP server, the themes and the other clients, changes only in the admin console or with `kcadm.sh`, as before. To re-import everything, drop the `keycloak` database (stop the `keycloak` container, then drop the database and run a deploy) and lose its accounts.
- **API settings.** `OIDC_ISSUER` is the public issuer (`${AUTH_URL}/realms/pflanzendex`), because tokens carry it in `iss`. The API does not fetch keys through that public address (that would need the host to reach its own proxy and TLS): `OIDC_JWKS_URL=http://keycloak:8080/realms/pflanzendex/protocol/openid-connect/certs` points the key fetch inside the network, while signature, issuer and audience (`OIDC_AUDIENCE=pflanzendex-api`) are still checked as before (test `token.test.ts`, TE-03). `WEB_ORIGIN=${APP_URL}` sets CORS; `AI_RESOURCE_URL=${APP_URL}/api/mcp`.
- **Web build.** `VITE_OIDC_AUTHORITY`, `VITE_OIDC_CLIENT_ID` and `VITE_API_URL=${APP_URL}/api` are build arguments of the `web` target of `docker/edge/Dockerfile` (Vite compiles them into the bundle). CI passes them for each environment, so changing `APP_URL` or `AUTH_URL` needs a new build, which the next deploy makes. The API is reached under `/api` on the same origin, so there is no cross-origin call; the proxy removes the `/api` prefix.
- **Mail.** The realm requires email confirmation. `docker-compose.test.yml` adds Mailpit (no ports published) and a Caddy route to its UI at `https://auth.example.test/mail/` behind basic auth (`MAIL_UI_USER`, `MAIL_UI_HASH`, see "Settings for Funnel" below); the realm sends to it by default. It shows every email, so it must exist only in the test environment. Production sets `SMTP_*` in the GitHub environment and does not load the overlay (`COMPOSE_FILE` of `prod` is `docker-compose.yml` only).

### One-time setup

1. Set up the upstream proxy: both hostnames to `http://<host>:80`, WebSocket not needed, forward `Host`, `X-Forwarded-Proto: https`, `X-Forwarded-For`. Note the proxy's address as seen from the host.
2. Set the settings of the environment `test` in the GitHub environment (section "Settings from the GitHub environment"). At least:

   | Name                                                                                        | Kind     | Value                                                                                                        |
   | ------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------ |
   | `POSTGRES_PASSWORD`, `DB_OWNER_PASSWORD`, `KEYCLOAK_DB_PASSWORD`, `KEYCLOAK_ADMIN_PASSWORD` | secret   | four different random values, e.g. `openssl rand -hex 24` (hex only: the settings file is read by the shell) |
   | `APP_URL`, `AUTH_URL`                                                                       | variable | `https://app.example.test`, `https://auth.example.test` (what the browser shows, no trailing slash)          |
   | `APP_HOST`, `AUTH_HOST`                                                                     | variable | `app.example.test`, `auth.example.test`                                                                      |
   | `CADDY_SCHEME`                                                                              | variable | `http://`                                                                                                    |
   | `TRUSTED_PROXIES`                                                                           | variable | the upstream proxy's address(es) as CIDR, space separated, e.g. `192.0.2.10/32`                              |
   | `DEPLOY_HOST`                                                                               | secret   | the host's tailnet name (MagicDNS); a secret, so the name stays out of the public run logs                   |

   `POSTGRES_USER`, `POSTGRES_DB` and `KEYCLOAK_ADMIN_USER` are variables with defaults in the template. The optional settings (`SMTP_*`, `KEYCLOAK_DB_NAME`, `KEYCLOAK_DB_USER`, `KEYCLOAK_JAVA_HEAP`, `HTTP_PORT`, `BACKUP_RETENTION_DAYS`) are listed in `.env.example`; set only the ones you need, compose uses its defaults for the rest. `SMOKE_USER` and `SMOKE_PASSWORD` (the deploy's sign-in check, section "Deploy and update") are a variable and a secret of the environment; `keycloak/smoke-user.sh` creates the tester account. `COMPOSE_FILE` is not a setting: the workflow sets it for each environment. The settings are not in the repository: never write real hostnames or addresses into it, it is public (QG-S1).

### First start

Start the deploy: Actions, "Deploy", on the branch `dev`, environment `test`, ref `dev`, task `deploy`. The first deploy onto the existing test host is the cutover; read "Cutover of the test host (TE-21)" first.

The first start of an empty volume takes a few minutes (image pulls, then Keycloak builds its optimized runtime and imports the realm, about 30 to 60 seconds). Check on the host (replace the hostnames; the `Host` header and `X-Forwarded-Proto` imitate the upstream proxy):

```bash
curl -s -H 'Host: app.example.test' -H 'X-Forwarded-Proto: https' http://127.0.0.1/health
curl -s -H 'Host: auth.example.test' -H 'X-Forwarded-Proto: https' http://127.0.0.1/realms/pflanzendex/.well-known/openid-configuration | grep -o '"issuer":"[^"]*"'
# expected issuer: https://auth.example.test/realms/pflanzendex
```

A deploy of `prod` is a deliberate, manual step (E-14). The test environment also deploys by itself after a marked merge into `dev` (TE-23). The workflow is the only path to the host.

### First account and the operator role

1. Open `https://app.example.test`, press the sign-in button and choose register (self-registration is on in the test environment). Keycloak asks for email confirmation.
2. Open `https://auth.example.test/mail/` (the mail catcher), open the email and follow the link; set the password (at least 12 characters, not the username or the email address). Sign in; the first sign-in creates the account.
3. Make the account the operator: follow `invitation-phase.md` steps 4 to 5. The subject is the Keycloak user id (`kcadm.sh get users -r pflanzendex -q email=<email> --fields id`; the admin console `/admin/` is blocked on the public name; open it over an SSH tunnel, see "Admin console over an SSH tunnel"). Run the `kcadm.sh` commands in the container: `docker exec -i pflanzendex-keycloak-1 /opt/keycloak/bin/kcadm.sh ...`. The tab "Betreiber" appears after a reload.

### Closing self-registration

Registration is a per-installation switch, not part of the build (`invitation-phase.md`). When the test environment should accept only invited people: realm switch `docker exec -it pflanzendex-keycloak-1 /opt/keycloak/bin/kcadm.sh config credentials --server http://localhost:8080 --realm master --user admin` (asks for the password), then `docker exec -i pflanzendex-keycloak-1 /opt/keycloak/bin/kcadm.sh update realms/pflanzendex -s registrationAllowed=false`; and the app switch "nur mit Einladungscode" in the operator area. Both layers and the consequence (the operator creates the identities) are described in `invitation-phase.md`. To reopen: `-s registrationAllowed=true`.

### Deploy and update

Run the Deploy workflow (section "Deploy"). The smoke test runs on the runner after the start. It calls `APP_URL` (the public name of the app), reads the version inside the `api` container (`/health/details`) and checks that it equals the version the images carry. With `SMOKE_USER` and `SMOKE_PASSWORD` set, it also signs in as the tester and opens Heute (#1404; without them the output says the sign-in check is skipped). A failed check fails the run and starts the rollback. A Keycloak image update is a change of the tag in `docker-compose.yml` (keep it equal to `app/config/dev/compose.yaml`).

### Backup and restore

`make backup` writes `pflanzendex-*.dump` and `keycloak-*.dump` (see "Backup"). Restore the sign-in database into a check database: `app/config/deploy/scripts/restore/restore.sh ~/pflanzendex-backups/keycloak-<time>.dump kc_check`; over the live one: stop `keycloak`, `CONFIRM=yes app/config/deploy/scripts/restore/restore.sh ~/pflanzendex-backups/keycloak-<time>.dump`, start `keycloak`. The restored objects keep their owner (the `keycloak` role). Restore app and sign-in dump from the same run so account subjects and identities match. `make restore-test` covers both databases.

### Memory

Limits in `docker-compose.yml` are starting values for a 3 GB host (assumptions): `db` 384 MB (256 MB before #1242, see below), `keycloak` 900 MB (JVM heap `-Xms128m -Xmx512m`), `api` 512 MB, `migrate` 512 MB (only while it runs), `web` 96 MB, `proxy` 64 MB, `mailpit` 64 MB, `keycloak-db` 64 MB (only while it runs). Measured on 2026-10-11 on a development machine (not the target host) after the first requests, one registered account (`docker stats --no-stream`):

| Container  | Memory used   | Limit  |
| ---------- | ------------- | ------ |
| `keycloak` | 522 MiB       | 900 MB |
| `api`      | 116 MiB       | 512 MB |
| `db`       | 76 MiB        | 256 MB |
| `web`      | 43 MiB        | 96 MB  |
| `mailpit`  | 41 MiB        | 64 MB  |
| `proxy`    | 16 MiB        | 64 MB  |
| total      | about 815 MiB | 2.0 GB |

That leaves room on a 3 GB host for the OS and Docker. The images are built in CI since TE-21, so `vite build` and `pnpm install --frozen-lockfile` no longer run on the host. Keycloak's first start peaks higher than its idle figure; the 900 MB limit was not hit in the local run. Recheck on the real host.

Object store (US-WAC-06, `docker-compose.store.yml`; see "Object store of the test environment"): `object-store` 256 MB, the one-shot `object-store-bucket` 512 MB while it runs (starting values, assumptions). On 2026-11-06, on a development machine (not the target host), the store used about 50 MiB after the bucket runs and the S3 adapter test (`docker stats --no-stream`).

On 2026-11-04 (#1242, the same machine, `docker stats` once per second during `perf:measure` and `perf:concurrency`), `db` peaked at 77 MiB with the old settings and 4 connections, at 59 MiB with the new settings (`perf:measure`), and at 94 MiB during the concurrency runs with up to 16 connections on a 27 MB dataset. The limit rose to 384 MB and the compose file sets `shared_buffers` 128 MB, `work_mem` 4 MB and `effective_cache_size` 256 MB: a buffer pool that fills up on a larger database and 12 connections each with its own memory need more than the old 256 MB (assumption, not measured on a large database). The planner hint of the default (4 GB) would assume a cache this container does not have, so it is set to 256 MB.

Test log (test environment):

| Date       | Where                                | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-10-11 | development machine (Docker Compose) | Stack with Keycloak and Mailpit started. Through port 80 with `Host` and `X-Forwarded-Proto: https`: `/health` ok, web served (zstd, `no-cache`), discovery document with the public https issuer, Mailpit UI at `/mail/`, verification email link on the public address, password-grant token accepted by `GET /api/account` (issuer public, keys fetched inside), foreign redirect address refused (400). Backup wrote both dumps; restore into check databases and over the live sign-in database worked, sign-in still worked afterwards. `make restore-test` passed for both databases. Not covered: the real upstream proxy, the browser flow, the target host. The development machine's bridge networking was broken (veth module missing), so the run used host networking with a local override outside the repo. |

## Object store of the test environment (US-WAC-06)

Photos need an S3-compatible store. The test environment gets one from the overlay `app/config/deploy/docker-compose.store.yml`: MinIO in the image of the development storage (same digest, `app/config/dev/storage.compose.yaml`). It publishes no port: the API reaches it over the Docker network, and the photos stream through the API (no signed URLs, no public bucket). The Deploy workflow loads the overlay for the test environment (`COMPOSE_FILE` of `test` lists it, TE-21); prod does not load it (see "Open" below).

**Check the disk first.** The store's volume (`pflanzendex_objectdata` in the project `pflanzendex`) lives on the Docker disk of the host, the same disk as the images and the database. Check the free space of the host (`df -h /var/lib/docker`) before enabling it. The volume grows with every photo: one stored copy of at most 5 MB and its 256 px thumbnail (starting values, assumption).

**Enable (TE-21, the workflow does it):**

1. Set the secret `MINIO_ROOT_PASSWORD` in the GitHub environment `test` (at least 8 characters, for example `openssl rand -hex 24`). It must equal the value the store was created with (see "Cutover of the test host (TE-21)").
2. Check the free disk space (above).
3. Run the Deploy workflow for `test`. The one-shots `object-store-bucket` and the store start with the deploy. A failure fails the run, and the rollback starts the previous version.

**What the one-shot does.** `object-store-bucket` runs `dist/ensure-bucket-cli.mjs` (the bundle of `src/media/ensure-bucket-cli.ts`) in the API image and creates the bucket `pflanzendex-photos` when it is missing. An existing bucket is fine (idempotent). While the store does not answer, it tries again: 30 tries, 2 s apart (starting values, assumption). An authorization error fails at once. A failure fails `up`, as with `migrate`: the API starts only after the one-shot succeeded, and the deploy rolls back. Its output: `docker logs pflanzendex-object-store-bucket-1` shows `ensure-bucket: bucket pflanzendex-photos is ready`, or an `ERROR: ensure-bucket:` line that names the cause (never the secret).

**Check that it works:**

- `docker ps --filter label=com.docker.compose.service=object-store` shows `healthy`. The healthcheck is `mc ready local` (the MinIO client inside the container).
- `docker exec pflanzendex-api-1 wget -qO- http://127.0.0.1:3000/health/details`: `checks.storage` is `configured` when the `S3_*` variables are set. That does not prove that the store answers, because the storage is not called on every check. Prove it with a photo upload in the app.

**Memory.** The store has a limit of 256 MB and the one-shot 512 MB while it runs (starting values, assumptions). The figure in the "Memory" section above is from a development machine, not from this host.

**Backup.** `make backup` dumps only the databases (`pflanzendex-*.dump`, `keycloak-*.dump`); the photos in the store are not in them. The store is covered only by a backup of the whole host or of the Docker volume `pflanzendex_objectdata`, and such a copy is crash-consistent: MinIO writes while it runs. For a consistent copy, stop `object-store` for the copy (`docker stop pflanzendex-object-store-1`, then `docker start pflanzendex-object-store-1`). Take the database dump and the store copy at the same time: measurements keep the object name of their photo, so a database from one point in time with a store from another points to photos that are gone.

**Credentials.** The API uses the store's root credentials: the user `pflanzendex` and `MINIO_ROOT_PASSWORD` as `S3_SECRET_ACCESS_KEY`. That is acceptable only on a test host without real data. Production needs its own decision: its own store, an access key limited to its bucket, and its own backup.

## Public test environment through Tailscale Funnel

Goal: make the test environment reachable from the public internet without a reverse proxy, without an inbound port and without a domain, for a host that only has outbound internet (for example an unprivileged LXC container without `/dev/net/tun`). Visitors need no VPN and no Tailscale account. Overlay: `app/config/deploy/docker-compose.funnel.yml`, serve config: `app/config/deploy/docker/tailscale/serve.json`. Checked statically by `deploy-config.test.ts` (TE-03).

```text
browser --https--> Tailscale edge --relay (does not decrypt)--> ts-app / ts-auth (tailscaled, TLS ends here)
                                                                      |--http :80 (Docker network)--> proxy (Caddy) --> web, api, keycloak, mailpit
```

- **Two public names, two Tailscale nodes.** `ts-app` (name `TS_APP_NAME`) serves the app, `ts-auth` (name `TS_AUTH_NAME`) serves the sign-in service. Each runs the image `pflanzendex-tailscale` (built from `docker/tailscale/Dockerfile` on the pinned `tailscale/tailscale` digest) in userspace networking (`TS_USERSPACE=true`) as uid 65532: no tun device, no capabilities, only outbound connections. State lives in the volumes `tsstate2-app` and `tsstate2-auth` (#2872; the earlier `tsstate-app` and `tsstate-auth` belonged to root and are no longer used); without them every restart would register a new node and use up the name. The public names are `<TS_APP_NAME>.<tailnet>.ts.net` and `<TS_AUTH_NAME>.<tailnet>.ts.net` (below: `app.example-tailnet.ts.net` and `auth.example-tailnet.ts.net`).
- **Serve config.** Both nodes load the same `serve.json`: HTTPS on 443, `AllowFunnel` for `${TS_CERT_DOMAIN}:443` (the container replaces the variable with its own name), everything proxied to `http://proxy:80`. 443 is the only Funnel port in use (Funnel also allows 8443 and 10000).
- **Caddy stays in plain HTTP mode** (`CADDY_SCHEME=http://`) and routes by `Host`: the two site blocks are keyed by `APP_HOST` and `AUTH_HOST`, which are now the `ts.net` names. tailscaled's serve proxy forwards the original `Host` and adds `X-Forwarded-For` (the visitor), `X-Forwarded-Proto: https` and `X-Forwarded-Host`; Keycloak builds its https links from `KC_HOSTNAME` (= `AUTH_URL`) and these headers. This header behavior comes from the tailscaled source and was **not** observed on the real host yet; check it once after the first start (see "First start and verify" below).
- **Trusted proxies.** The overlay pins the stack network to `172.29.40.0/24` and the two Tailscale nodes to `172.29.40.2` and `172.29.40.3`; `TRUSTED_PROXIES=172.29.40.2/32 172.29.40.3/32`. Only from these two addresses Caddy believes `X-Forwarded-*`; from anyone else (another container on the network) it overwrites them. If the subnet collides with another network on the host, change it in the overlay and in `TRUSTED_PROXIES` together (the test `deploy-config.test.ts` expects the documented values).
- **Nothing public on the host.** The overlay drops the base file's mappings for ports 80 and 443 (`ports: !override`) and publishes only `127.0.0.1:${HTTP_PORT}:80`. That loopback port serves the local checks of the host (`curl` in "First start"); the smoke test of the deploy runs on the runner against `APP_URL`, the public name. Check with `ss -ltn`: nothing but `127.0.0.1:80` (and SSH) may listen.
- **Path blocks live in the base `proxy.Caddyfile`**, not in an overlay: the sign-in host answers 404 for `/admin*`, `/realms/master*`, `/metrics*` and `/health*`. Production behind a TLS proxy or with its own certificates faces the same internet, and with an overlay a forgotten `COMPOSE_FILE` would silently expose the admin console. The login pages need only `/realms/pflanzendex/*`, `/resources/*` and `/js/*`, which stay open (also `/realms/pflanzendex/account` and the registration page). Management port 9000 is not routed at all.
- **Mail catcher UI** `https://auth.example-tailnet.ts.net/mail/` shows every email of the realm, so it is behind HTTP basic auth (`basic_auth` in `docker/edge/proxy.mail.caddy`, user `MAIL_UI_USER`, bcrypt hash `MAIL_UI_HASH`). Testers need it to read their confirmation email: give them the user and password through a separate channel. Without both variables `docker-compose.test.yml` refuses to start (`:?`).

### One-time Tailscale steps

1. Create a Tailscale account (free plan is enough) and note the tailnet name (`<tailnet>.ts.net`, admin console, DNS).
2. Admin console, DNS: enable **MagicDNS** and **HTTPS certificates**. Optionally rename the tailnet to something neutral (the name is public in the URLs).
3. Access controls (policy file): declare the tag and allow your admin to own it, and grant the `funnel` node attribute to it:

   ```json
   {
     "tagOwners": { "tag:pflanzendex-funnel": ["autogroup:admin"] },
     "nodeAttrs": [{ "target": ["tag:pflanzendex-funnel"], "attr": ["funnel"] }]
   }
   ```

   (Merge into the existing policy. `autogroup:member` gets `funnel` by default; the explicit rule keeps it to the tagged nodes if you restrict it later.) The tagged nodes need no other access rule: they accept no tailnet traffic.

4. Settings, Keys, **Generate auth key**: reusable (two nodes register with it), pre-approved, **not ephemeral**, tag `tag:pflanzendex-funnel`, **expiry 1 day**. Treat the key as a secret. The key is needed only to register the nodes; later starts use the state volumes (`tsstate2-app`, `tsstate2-auth`). Whoever holds a valid key can register further nodes with the tag, and with it the Funnel right, in your tailnet; so after the first start, revoke the key in the admin console. A key is needed again only if a state volume is lost, or once for the change to uid 65532 (see "Re-registration of the Funnel nodes (#2872)"). The key reaches the host as the GitHub secret `TS_AUTHKEY` (allowlist, #2872) and only while that secret exists: the workflow sends no key otherwise, and the host has no `.env`.
5. After the first start check in the admin console (Machines) that both nodes carry the tag and that their key expiry is disabled (tagged nodes have none by default); otherwise they drop out after the key lifetime.

### Settings for Funnel

Set these in the GitHub environment `test`, in addition to the settings of "Test environment behind a reverse proxy":

| Name                          | Kind     | Value                                                                                                    |
| ----------------------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| `APP_URL`, `AUTH_URL`         | variable | `https://app.example-tailnet.ts.net`, `https://auth.example-tailnet.ts.net`                              |
| `APP_HOST`, `AUTH_HOST`       | variable | the same names without scheme                                                                            |
| `CADDY_SCHEME`                | variable | `http://`                                                                                                |
| `TRUSTED_PROXIES`             | variable | `172.29.40.2/32 172.29.40.3/32`                                                                          |
| `TS_APP_NAME`, `TS_AUTH_NAME` | variable | `app`, `auth` (first labels of the public names; choose names that fit your tailnet, they become public) |
| `TS_TAG`                      | variable | optional, default `tag:pflanzendex-funnel` (must be a tag of the auth key)                               |
| `MAIL_UI_USER`                | variable | the user of the mail catcher's basic auth                                                                |
| `MAIL_UI_HASH`                | secret   | the bcrypt hash of its password (below)                                                                  |

`COMPOSE_FILE` is not a setting: the workflow sets `docker-compose.yml:docker-compose.test.yml:docker-compose.funnel.yml:docker-compose.store.yml` for `test`.

Create the mail hash (no Caddy install needed):

```bash
docker run --rm caddy:2.11.7-alpine caddy hash-password --plaintext 'the-password'
```

Store the output as the secret `MAIL_UI_HASH`. The hash contains `$`. The workflow writes it into the settings file of the run, where `compose-env.sh` quotes it for the shell and Compose, so store it unchanged.

### First start and verify

Start the deploy: Actions, "Deploy", on the branch `dev`, environment `test`, ref `dev`, task `deploy` (on the existing host, see "Cutover of the test host (TE-21)"). Then read the Funnel log of the nodes on the host:

```bash
docker logs pflanzendex-ts-app-1 2>&1 | tail     # "Funnel on: https://..."
docker logs pflanzendex-ts-auth-1 2>&1 | tail
```

The first sign-in of a node fetches a certificate from Let's Encrypt (a few seconds). Then, from any machine outside (phone on mobile data):

```bash
curl -s https://app.example-tailnet.ts.net/health
curl -s https://auth.example-tailnet.ts.net/realms/pflanzendex/.well-known/openid-configuration | grep -o '"issuer":"[^"]*"'
curl -s -o /dev/null -w '%{http_code}\n' https://auth.example-tailnet.ts.net/admin/        # 404
curl -s -o /dev/null -w '%{http_code}\n' https://auth.example-tailnet.ts.net/mail/         # 401
```

If the app answers 404 or the issuer shows `http://`, the forwarded headers are not as described above. Do not edit the host. Put `log` into the site blocks of `docker/edge/proxy.Caddyfile` on a branch (do not merge it), deploy that branch to `test`, read `docker logs pflanzendex-proxy-1` and report what `Host` and `X-Forwarded-*` look like. Then remove the change again.

Then register the first account and follow "First account and the operator role" with these differences: the admin console is **not** reachable on the public name; use the SSH tunnel ("Admin console over an SSH tunnel" below) or `kcadm.sh` ("Operator work without the admin console"). The mail catcher is `https://auth.example-tailnet.ts.net/mail/` with the basic-auth login.

### Switching an existing installation to the Funnel names

`APP_URL`/`AUTH_URL` are compiled into the web bundle (a new build) and the realm is imported only once (`IGNORE_EXISTING`), so its redirect addresses still name the old host. Either:

1. **Update the live realm** (keeps accounts). After setting the new values in the GitHub environment and running the deploy (it builds `web` again), the realm settings job of that deploy sets the web client's root URL, redirect URIs, web origins and logout redirect from `APP_URL` (US-QS-32, #2881). No `kcadm.sh` step is needed; the smoke phase reads the values back and fails the deploy when they differ.

   Existing sessions and tokens carry the old issuer, so everyone signs in again.

2. **Start the sign-in database over** when no accounts exist yet (the realm is imported with the new values): stop the `keycloak` container (`docker stop pflanzendex-keycloak-1`), then

   ```bash
   docker exec pflanzendex-db-1 sh -c 'psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE keycloak"'     # name from KEYCLOAK_DB_NAME
   ```

   and run the deploy again: `keycloak-db` creates the empty database, and `keycloak` starts and imports the realm. (The bootstrap admin is created again from `KEYCLOAK_ADMIN_*`.) This loses all accounts and sessions.

### Re-registration of the Funnel nodes (#2872)

The Funnel nodes run as uid 65532 from now on, with new state volumes (`tsstate2-app`, `tsstate2-auth`). A new volume starts empty, so both nodes register again on the first deploy that brings this change. The owner does the registration. The key goes into the GitHub secret only, never into a file or a chat.

Before the deploy:

1. **Admin console, Machines:** remove the old machines `app` and `auth` (the nodes of the earlier volumes). A node whose name is still taken registers under a numbered name (`app-1`); the public address then changes, and `APP_URL`, `AUTH_URL` and the smoke test no longer match. The test environment is unreachable until the deploy is green.
2. **Admin console, Settings, Keys:** generate an auth key with the settings of "One-time Tailscale steps", step 4 (reusable, pre-approved, not ephemeral, tag `tag:pflanzendex-funnel`, expiry 1 day).
3. Store the key as the GitHub secret of the environment: `gh secret set TS_AUTHKEY --env test` (paste the key when asked). The Deploy workflow sends the secret with the other settings of the run (`TS_AUTHKEY secret` in `.github/deploy-env-allowlist.txt`) while the secret exists.

Run "Deploy" from the branch `dev` for `test` (ref `dev` or a release commit, task `deploy`). Then:

4. Read the Funnel log of both nodes (`docker logs pflanzendex-ts-app-1 2>&1 | tail`, `docker logs pflanzendex-ts-auth-1 2>&1 | tail`). Each reports `Funnel on: https://` with its expected name, without a number. In the admin console, Machines: both nodes carry the tag, and their key expiry is disabled. Then run the checks of "First start and verify" from outside. The first sign-in of each node fetches a new certificate.
5. Check that the containers use the new volumes: `docker inspect -f '{{range .Mounts}}{{.Name}} {{end}}' pflanzendex-ts-app-1 pflanzendex-ts-auth-1` lists `pflanzendex_tsstate2-app` and `pflanzendex_tsstate2-auth`.
6. Once the deploy is green: `gh secret delete TS_AUTHKEY --env test`, and revoke the key in the admin console (Settings, Keys). Keep the secret until the deploy is green: a rollback in the same run starts the nodes from the new volumes and needs the key.
7. Remove the old volumes on the host (the owner, with a Docker account on the host), only after step 5 and with their literal names:

   ```bash
   docker volume rm pflanzendex_tsstate-app pflanzendex_tsstate-auth
   ```

   The workflow never removes them. Once they are gone, a rollback to a version before #2872 starts the nodes from empty volumes and needs a new registration as well. Do step 7 only when no such rollback is planned.

### Admin console over an SSH tunnel

**Why `/admin/` answers 404 on the public name.** `proxy.Caddyfile` blocks `/admin*`, `/realms/master*`, `/metrics*` and `/health*` on the sign-in host. The admin console controls every account and the realm settings; on a public name anyone could try passwords against it. The block lives in the base Caddyfile, so it applies to every installation, not only the test environment.

**How the console is reached instead.** Keycloak gives the admin console and the master realm their own address, `KC_HOSTNAME_ADMIN=http://localhost:${KEYCLOAK_ADMIN_PORT}` (default port 8180), and publishes its HTTP port on the host's loopback only (`127.0.0.1:8180`). Nothing on the network can reach that port; only someone who can log in to the host over SSH can forward it. The public issuer (`AUTH_URL/realms/pflanzendex`) and the login pages stay unchanged.

1. On your workstation, open the tunnel (keeps running in that terminal):

   ```bash
   ssh -N -L 8180:127.0.0.1:8180 <host>
   ```

2. Open `http://localhost:8180/admin/master/console/` in the browser on that workstation.
3. Log in as `KEYCLOAK_ADMIN_USER` (default `admin`) with `KEYCLOAK_ADMIN_PASSWORD`, the GitHub secret of the environment `test`. The host keeps it only in the environment of the `keycloak` container. After the first start, hand the master realm over to a named admin with a second factor (see "Master realm and admin handover").
4. Close the tunnel with Ctrl+C when done.

If port 8180 is taken on the host or the workstation, set the variable `KEYCLOAK_ADMIN_PORT` in the GitHub environment and run the Deploy workflow, and use the same number on both sides of `-L`. The local port in the browser must equal `KEYCLOAK_ADMIN_PORT`, because Keycloak builds the console's links from it.

### Operator work without the admin console

Everything the console does also works on the command line inside the container, without a tunnel: `docker exec -it pflanzendex-keycloak-1 /opt/keycloak/bin/kcadm.sh ...` (log in first with `kcadm.sh config credentials --server http://localhost:8080 --realm master --user <admin>`, as in "Existing realm"; after the handover `<admin>` is the named admin). The operator role steps of `invitation-phase.md` use `kcadm.sh get users` and need no console.

### Master realm and admin handover (#758)

The master realm controls every realm. It is blocked on the public name, but every container on the stack network reaches Keycloak directly, so it needs a lockout of its own.

**Brute-force protection.** `remote-deploy.sh` runs `app/config/deploy/keycloak/master-realm.sh` after Keycloak is healthy and the realm `pflanzendex` answers (the realm wait of `release-and-rollback.md`, TE-03 #1002, which the first start after an empty volume needs: its import ends about 20 s after the healthcheck). It signs in as the bootstrap admin with the credentials the container already has (`KC_BOOTSTRAP_ADMIN_*`, no password on the host's command line) and sets `bruteForceProtected=true` and `failureFactor=5` (as in the app realm; starting value, assumption) in the master realm, every time, idempotently. So a fresh installation ends with the protection on. After the handover below the bootstrap admin no longer exists: Keycloak rejects its sign-in with `Invalid user credentials [invalid_grant]`, the script prints `master realm: the bootstrap admin cannot sign in ...` and the deploy goes on; from then on the named admin owns the setting (check it in step 4). Any other failure of the sign-in fails the deploy and rolls it back, with the cause printed (US-DEV-06, #1461; measured with Keycloak 26.8.1): a stopped keycloak container (`service "keycloak" is not running`), Keycloak not listening yet (`Failed to send request ... Connection refused`), or the realm still importing (`503 Service Unavailable`). The script never reports the setting as handed over without that rejection. The same rejection comes for a mistyped or rotated bootstrap password and for a brute-force lockout of the bootstrap admin, which kcadm cannot tell from the handover: when the message appears while the admin still exists, check step 4 by hand.

**Hand over the bootstrap admin.** The bootstrap admin (`KEYCLOAK_ADMIN_USER`, default `admin`) is a permanent user with a password only. Replace it with a named admin who needs a one-time code (TOTP), once per installation:

1. Create the named admin as the bootstrap admin (the `config credentials` line asks for `KEYCLOAK_ADMIN_PASSWORD` interactively, QG-S1; `set-password` without `--new-password` asks too):

   ```bash
   c="docker exec -it pflanzendex-keycloak-1 /opt/keycloak/bin/kcadm.sh"
   $c config credentials --server http://localhost:8080 --realm master --user admin
   $c create users -r master -s username=<name> -s email=<email> -s emailVerified=true -s enabled=true \
     -s 'requiredActions=["CONFIGURE_TOTP"]'
   $c set-password -r master --username <name>
   $c add-roles -r master --uusername <name> --rolename admin
   ```

2. Open the admin console over the SSH tunnel (above) and sign in as `<name>`. Keycloak asks to set up the authenticator app right away (`CONFIGURE_TOTP`). Sign out and in again to check that the code is asked for.
3. As `<name>`, in the console: realm `master` > Users > `admin` > Delete. (With kcadm: `$c get users -r master -q username=admin -q exact=true --fields id`, then `$c delete users/<id> -r master`.)
4. Still as `<name>`: realm `master` > Realm settings > Security defenses > Brute force detection is on ("Lockout temporarily", 5 failures).
5. Replace the secret `KEYCLOAK_ADMIN_PASSWORD` in the GitHub environment `test` with a new random value (`openssl rand -hex 24`, `gh secret set KEYCLOAK_ADMIN_PASSWORD --env test`) and keep it nowhere else. The compose file still requires the variable, because Keycloak creates a bootstrap admin from it whenever its database is empty (a restore into a new volume, the re-import above); on an existing database it is not used, so the old password no longer opens anything. Before the next deploy, give the one-shot `keycloak-mcp` its own user (`KEYCLOAK_SETUP_*`, see "AI access: the MCP endpoint"), or the deploy fails at that step.

Checked on 2026-10-20 with Keycloak 26.8.0 in a local container: the script turned the protection on (it was off with `failureFactor` 30), a second run changed nothing, steps 1 and 3 worked with kcadm, and after deleting `admin` the script printed the handover message and exited 0. Step 2 (TOTP in the browser) and the run on the test environment are still to do. Checked again on 2026-11-06 with Keycloak 26.8.1 in a throwaway compose project (#1461): the rejection after the handover, a stopped container, a refused connection and a 503 during the first import gave the outputs named above; the script exits 0 on the rejection and 1 on the other three. If every admin is locked out, Keycloak can create a temporary admin with `kc.sh bootstrap-admin user` against the same database (Keycloak documentation "Recovering the admin account"; not tried here).

### Limits and when to leave this setup

- Funnel is a beta feature of Tailscale; it can change or be withdrawn. Bandwidth is limited and not configurable; this suits a test group, not production traffic.
- Funnel serves only ports 443, 8443 and 10000 and only names in your tailnet domain `<tailnet>.ts.net`; the names are public and appear in certificate transparency logs.
- TLS ends at tailscaled in your container. Tailscale's relays carry the encrypted stream and do not decrypt it.
- Certificates are requested per name and node; recreating state volumes repeatedly hits Let's Encrypt rate limits (up to 34 hours of lockout).
- Production should run on a VPS or a host with its own domain: `CADDY_SCHEME` empty (Caddy gets certificates), no `docker-compose.test.yml` (real `SMTP_*` instead of the mail catcher) and no Funnel overlay. The path blocks in `proxy.Caddyfile` apply there too.

## Deploying with GitHub Actions (TE-19)

Ticket TE-19 (#749), images and runner-side deploy since TE-21 (#2832). The workflow `.github/workflows/deploy.yml` ("Deploy") deploys a ref to the environment `test` or `prod`. It runs **by hand** (Actions, "Deploy", "Run workflow"). For the environment `test` it also runs by itself after a marked merge into `dev` (TE-23, ADR 0022, which changes E-14 for the test environment only: `prod` never deploys because of a merge). A test run by hand starts from the branch `dev`: the GitHub environment `test` allows only that branch, so the run is `gh workflow run deploy.yml --ref dev -f environment=test -f ref=<branch>`, and `ref` names what to deploy. A change to `deploy.yml` itself can therefore be tried on the test host only after it is on `dev`.

```text
Run workflow (environment, ref, task) -> target job on the runner: guard (ref, prod rules, host secret)
  -> plan job: reads GHCR for the seven content tags and writes the build matrix (no build, no pull; the only secret is GITHUB_TOKEN);
     for the images GHCR has it copies the release tag (when the commit has one) and writes their records (state "reused")
     -> build job (arm64 runner): only the images that GHCR lacks, under their content tags
  -> check-host job (beside the build): joins the tailnet as tag:ci; engine version, free space, database volume
  -> deploy job (needs target, plan, check-host and build; a skipped build does not block it): writes the settings file of the run (compose-env.sh)
     -> remote-deploy.sh phases on the runner, DOCKER_HOST=ssh://deploy@<host>: preflight, pull, up (migrate inside), wait, jobs, smoke, Deploy ok, prune; the rollback step on a failure
  -> notice job: writes a job summary when the deploy did not run or was cancelled
```

TE-23 (#3219) splits the first deploy into these jobs so the host checks and the image build run at the same time, and so the connection to the host is set up once per job (`ControlMaster auto`, `ControlPersist 10m`, the socket in a folder of the runner that only its user can read, named by a hash of the connection, so no host name appears in the path). When the shared connection cannot be set up, ssh opens a normal connection. If it breaks in the middle of a job, the step that uses it fails with the ssh error (exit 255) and the run is red, as for any failed step. After their last step that uses the host, `check-host` and `deploy` close the shared connection (`ssh -O exit`, #3355), also after a failed step. Otherwise the host ends the leftover connection later and logs that as a rejected session, which looks like a refused login. The step never turns the run red. If the runner dies before it, that message can still appear and is harmless.

### Rules per environment

| Environment | Allowed refs                                                                      | Version                                                |
| ----------- | --------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `test`      | any branch, tag or commit of this repository as `ref` (the run starts from `dev`) | snapshots allowed (`git describe` = `vX.Y.Z-N-g<sha>`) |
| `prod`      | only a commit on `main` that carries a stable release tag `vX.Y.Z`                | non-snapshot only                                      |

- **Snapshot** means every state that is not exactly a release (ADR 0002: releases are the tags `vX.Y.Z` that semantic-release creates on `main`; the workflow shows the version as `git describe --tags --always`, so anything after a tag reads `vX.Y.Z-N-g<sha>`). **Non-snapshot** means: the resolved commit has a tag matching `^vX.Y.Z$` (digits only, no pre-release suffix) and is an ancestor of `origin/main`. The seed tag `v0.0.0` is not a release.
- The guard runs on the runner right after checkout (full history and tags), before the tailnet join and before any contact with the host. It resolves the ref to a full SHA, checks the rule above and the configuration, and fails with a clear message, for example `prod refused: <sha> is a snapshot, not a stable release tag (vX.Y.Z) on main.` or `The host secret of the environment prod is not set`.
- `ref` defaults to the branch the workflow is run from. For `test` that is `dev` (the only branch the environment allows), so a test run names another branch, tag or commit as `ref`. For `prod` run the workflow from `main` and enter the release tag (for example `v0.4.0`) as `ref`.
- Only people with write access can start workflows; forks cannot. The host never receives a branch name: the images are pulled by their content tags from GHCR, and the host has no checkout.
- One deploy per environment at a time: the concurrency group `deploy-<environment>` sits on the deploy job only (TE-23), so the plan, check-host and build jobs of a second run are not held back by a running deploy. A running deploy is never cancelled. A run that waits for the group starts after the running deploy. An automatic run (push to `dev`) whose commit is older than the deployed one is skipped and the run summary says so (TE-23, FR-QG-14), so a queued older run never replaces a newer commit. A run by hand is not skipped: an older commit deployed by hand is deliberate. GitHub keeps one waiting run per group, so a marked merge can cancel a run by hand (also the task `reset-db`) that waits behind a running deploy; the run summary of the cancelled run says so. Start it again when the deploy has finished.

### One-time setup (owner)

Nothing below goes into the repo: hostnames, tailnet name and secrets stay with the owner (the repo is public). Placeholders: `<host>` is the tailnet name of the host.

1. **Test host:** install `tailscaled` as a system service in userspace mode (no TUN device, outbound only) and join with Tailscale SSH and the tag. This is a node of its own, next to the two Funnel containers; it gets its own tag so a public Funnel node is never a deploy target. Do it after step 3, or `tailscale up` refuses the tag:

   ```bash
   curl -fsSL https://tailscale.com/install.sh | sh
   # Change only FLAGS: /etc/default/tailscaled also holds PORT, and without it tailscaled fails to start (--port=).
   sudo sed -i 's/^FLAGS=.*/FLAGS="--tun=userspace-networking"/' /etc/default/tailscaled
   sudo systemctl restart tailscaled
   sudo tailscale up --ssh --advertise-tags=tag:pflanzendex-deploy --hostname=<host-label>
   ```

   `tailscale up` prints a login link; approve it in the admin console. Create the Linux user `deploy` and add it to the group `docker`. It needs no checkout, no `.env` and no `git`. Give it **no** `sudo` (no group, no `/etc/sudoers.d` entry): whoever deploys gets a shell as `deploy`, and the deploy needs only the Docker daemon. Administer the host as another user or as root from the hypervisor.

2. **Prod host (does not exist yet):** the same with `--advertise-tags=tag:pflanzendex-prod`. Until it exists, leave the secret `DEPLOY_HOST` unset in the environment `prod`; the workflow then fails at once with a clear message.
3. **Tailnet policy:** the tags, a network grant for port 22 only and one SSH rule per target; `tag:ci` gets nothing else. Merge into the existing policy (keep the Funnel tag and its `nodeAttrs`):

   ```json
   "tagOwners": {
     "tag:ci": ["autogroup:admin"],
     "tag:pflanzendex-deploy": ["autogroup:admin"],
     "tag:pflanzendex-prod": ["autogroup:admin"]
   },
   "grants": [
     { "src": ["tag:ci"], "dst": ["tag:pflanzendex-deploy", "tag:pflanzendex-prod"], "ip": ["tcp:22"] }
   ],
   "ssh": [
     { "action": "accept", "src": ["tag:ci"], "dst": ["tag:pflanzendex-deploy"], "users": ["deploy"] },
     { "action": "accept", "src": ["tag:ci"], "dst": ["tag:pflanzendex-prod"], "users": ["deploy"] }
   ],
   "sshTests": [
     { "src": "tag:ci", "dst": ["tag:pflanzendex-deploy"], "accept": ["deploy"], "deny": ["root"] }
   ]
   ```

   The first working setup (2026-10-29) used exactly this; whether Tailscale SSH works without the `tcp:22` grant was not tested. `accept` (not `check`) because a runner cannot answer a browser check. If a catch-all rule exists, make sure its `src` does not cover `tag:ci` (a rule with `src: ["autogroup:member"]` does not). Right after joining, `tailscale status` on the host may warn "access controls don't allow anyone to access this device" (seen on 2026-10-29 before the first run, gone after it; the cause was not pinned down). Run the check in step 7; if the "deploy" step then fails with an SSH error, the policy is missing one of the rules above.

4. **OAuth client** (Tailscale admin console, Settings, OAuth clients): scope "Auth Keys" with write access, tag `tag:ci` only. One client for both environments, or one per environment (then the prod client can be revoked on its own).
5. **GitHub environments** (repository Settings, Environments). Both use the same names, set per environment. **Secrets:** `TS_OAUTH_CLIENT_ID`, `TS_OAUTH_SECRET` and `DEPLOY_HOST` (`<host>`, a MagicDNS name; a secret, so the host name stays out of the public run logs). Plus the settings of "Settings from the GitHub environment". There is no `DEPLOY_REPO_PATH` any more: the host has no checkout.
   - `test`: "Deployment branches and tags" set to the branch **`dev` only** (owner setting, 2026-12-26; ADR 0022). Every test run starts from `dev`: the automatic one after a marked merge, and a run by hand with `--ref dev` (see the start of this section). The `ref` input still names any branch, tag or commit to deploy. Its secrets are out of reach for fork pull requests: nothing on `pull_request` uses the environment, forks cannot dispatch workflows, and environment secrets are never given to fork runs.
   - `prod`: "Deployment branches and tags" limited to the branch `main` and the tag pattern `v*`; optionally add required reviewers so every prod deploy waits for an approval.
6. **Settings complete:** every name the environment needs is set (see "Settings from the GitHub environment"). Compose defaults cover the rest. A missing required name (for example `DB_OWNER_PASSWORD`, `openssl rand -hex 24`, #910) stops `docker compose` with a `... is missing` message, and the run fails.
7. **Check:** run "Deploy" for `test` with `dev`, then try `prod` with a branch and with `main` (both must be refused by the guard before the tailnet join), and later with a release tag.

### Settings from the GitHub environment (#1013, TE-21)

The Deploy workflow writes the settings of the run from the GitHub environment (`test` or `prod`) into a file on the runner. The job `deploy` maps the allowlisted names, `app/config/deploy/scripts/compose-env.sh` writes the file (mode 0600, in the runner's temporary folder), and `remote-deploy.sh` reads it. The host gets no settings file.

- **What is sent:** only the names in `.github/deploy-env-allowlist.txt` (`<KEY> var|secret`), and only when the value is set and not empty. A **variable** (kind `var`) is read from the environment's variables, a **secret** (kind `secret`) from its secrets. Names that are not listed are never sent. An empty value sends nothing, so compose uses its default. `COMPOSE_FILE` and the seven `IMAGE_TAG_<NAME>` are not on the list: the workflow computes and sets them for each run.
- **Allowlist and template stay in step:** `app/tools/dev/tests/deploy/deploy-env-allowlist.test.mjs` checks that every allowlisted key exists in `.env.example`, that every key of the template is either allowlisted or excluded with a reason, and that the workflow maps exactly the allowlisted secrets (`SECRET_<KEY>: ${{ secrets.<KEY> }}`, never `toJSON(secrets)`). Adding a key to `.env.example` fails the test until you list it in one of the two.
- **Values never leak:** they travel as environment variables and on the standard input of `compose-env.sh`, never in a command line. Secrets are masked before use. The run log lists the number of keys only. `compose-env.sh` refuses a control character, a single quote, a trailing backslash, a key given twice and a value longer than 4096 characters; it names the key, never the value.
- **Database and store values:** `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` and `MINIO_ROOT_PASSWORD` must equal the values the cluster and the store were created with. A deploy does not change them (see "Rotating a password").
- **Limits:** whoever can change the workflow on an accepted branch can change the allowlist (see "Security notes"). Values are limited to 4096 characters.

### Rotating a password

The database and store values are fixed when their volume is created. The cluster keeps its own password, and the store keeps its root credentials. A new value in the GitHub environment alone splits it from what the database or the store holds, so the stack breaks until both sides match. No guard stops a deploy with a changed value any more: the TE-21 workflow reads no file on the host.

- `DB_OWNER_PASSWORD` and `KEYCLOAK_DB_PASSWORD`: the one-shots `db-roles` and `keycloak-db` set the role password (`alter role ... password`) on every `up`, so a new secret takes effect with the deploy. There is no app-role password (`pflanzendex_app` cannot log in).
- `POSTGRES_PASSWORD` (cluster user), `MINIO_ROOT_PASSWORD` (store root), `KEYCLOAK_ADMIN_PASSWORD` (bootstrap admin, used only while the database is empty) and `SMTP_PASSWORD` (the realm import skips an existing realm): change the value where it lives first, then the GitHub secret.

To rotate one of these on purpose:

1. Change it where it lives: `\password` in `psql` as the cluster user (`docker exec -it pflanzendex-db-1 psql -U <cluster user> -d postgres`); the Keycloak admin console over the SSH tunnel for the admin user and SMTP; the MinIO root credentials (not tried on the test host; read the MinIO documentation first).
2. `gh secret set <NAME> --env test` with the new value (paste it when asked, so it stays out of the shell history).
3. Run "Deploy" from the branch `dev` with task `deploy` for `test`.

### Cutover of the test host (TE-21)

The test host runs the stack from interim local images (`pflanzendex-api:latest`, `pflanzendex-migrate:latest`, `pflanzendex-object-store-bucket:latest`, `pflanzendex-proxy:latest` and `pflanzendex-web:latest`, built on the host before TE-21) and from a checkout at `/srv/pflanzendex/repo`. The compose project is `pflanzendex`. The first GHCR deploy takes over this stack:

State: the first green GHCR deploy ran on 2026-12-13 (run 49045232205), so the steps below are history. The removal of the interim checkout (step 4) is not recorded here.

1. Set the GitHub secrets and variables of `test` to the values that the host's `.env` holds today. Compare the names with `.github/deploy-env-allowlist.txt` first. Read the values in the owner's terminal and set them with `gh secret set <NAME> --env test` or `gh variable set <NAME> --env test`. Do not write them into a file or into a chat. The values of `POSTGRES_*`, `MINIO_ROOT_PASSWORD`, `KEYCLOAK_*` and `DB_OWNER_PASSWORD` must match what the volumes were created with: a different value breaks the stack (see "Rotating a password"). A missing value is left out, and compose then uses its default.
2. The volumes `pflanzendex_dbdata`, `pflanzendex_caddydata` and `pflanzendex_objectdata` are reused unchanged. The Funnel nodes use the new volumes `pflanzendex_tsstate2-app` and `pflanzendex_tsstate2-auth` (#2872); if this cutover runs after #2872, both nodes register again (see "Re-registration of the Funnel nodes (#2872)"). The workflow does not remove any volume.
3. Run "Deploy" from the branch `dev` for `test` with the ref `dev` (or a release commit) and task `deploy`. The first deploy has no previous GHCR version: a failure cannot roll back to the interim images. The run ends red, with `ERROR: no previous GHCR version` in the rollback step, and the stack stays as it is. Fix forward: read the log, fix the cause, run again.
4. After the first green deploy, the `prune` phase of `remote-deploy.sh` removes the five interim images by exact name, only those that exist and are not in use (`docker image inspect` first). The homelab session then removes the interim checkout at `/srv/pflanzendex/repo`. No other change on the host is needed.
5. The host has no deploy record yet, so the order check of TE-23 asks for a backup of the app and the sign-in database before the migration (see "Automatic deploy of dev to test (TE-23)").

**GHCR visibility.** The packages of the organisation default to public. The owner checks each package once after its first push (`pflanzendex-api`, `pflanzendex-web-test`, `pflanzendex-proxy`, `pflanzendex-proxy-mail`, `pflanzendex-keycloak`, `pflanzendex-db-init`, `pflanzendex-tailscale`): visibility public, so the host pulls without a login. A private package makes the host's pull fail with an authentication error.

### Deploy by hand

Actions, "Deploy", "Run workflow": choose the workflow's branch (`dev` for test, `main` for prod; the environment `test` allows only `dev`), the environment, the task and optionally a `ref`. A change to `deploy.yml` itself is tried on the test host only after it is on `dev`. There is no rollback button. An earlier commit is deployed as a new deploy: the build job builds each image whose content tag GHCR does not have yet and reuses the others, so an unchanged image is not built again. An automatic rollback goes to the tag set that ran before the failed deploy, not to the commit you chose.

### Automatic deploy of dev to test (TE-23)

The caller `.github/workflows/deploy-test.yml` ("Deploy the test environment after a marked merge") runs on every push to `dev` and calls `deploy.yml` with the environment `test`, the ref `dev` and the task `deploy`. It never deploys `prod`. Its `decide` step reads the pull request that brought the commit into `dev` and writes the reason to the run summary:

- `[skip-deploy]` in the title or the body: no deploy. It wins over the next rule.
- `[deploy-test]` in the title or the body: deploy, also without a news fragment.
- Otherwise: deploy when the pull request is a `feat` or `fix` that adds a news fragment (the rule of the changelog check).

Rules of the automatic run:

- One automatic run waits behind a running deploy at a time: a newer waiting run replaces an older one (GitHub's rule for a pending run), so the newest commit of `dev` goes out. A run whose commit is older than the deployed commit skips and changes nothing on the host; the run summary says so.
- A branch deployed by hand is replaced by the next marked merge into `dev`.
- A deploy with a migration among the commits since the deployed one (`app/packages/db/migrations/`, or a change under `app/config/deploy/docker/keycloak/` or `app/config/deploy/docker/db-init/`), or with no record yet, backs up the app and the sign-in database first, before the reset and before the migration. The dumps are written into a temporary folder on the runner, copied to the host's volume `pflanzendex_backups` under temporary names, and renamed only after the size and the sha256 match the runner's copy; the newest three of each kind are kept, and the host copies are readable by the owner only. A run needs exactly one dump of each kind; any other result stops the run before anything on the host changes. The backup is taken for the test environment only: for `prod`, the run summary says to take the backup by the release checklist.
- The deployed commit is written to the host's volume `pflanzendex_deploystate` (file `deployed-commit`) after the smoke test succeeds. A failed deploy restores the old version (rollback), leaves the record as it was, and the run is red; no issue is opened.
- After a green deploy of `dev`, the run comments once per commit on the issues that the merged pull requests close or reference with a keyword, with the date, the time and the version. The comment carries a hidden marker of the commit, so a rerun adds nothing. At most 20 issues get a comment per deploy; the run summary and a warning name the issues left out. Markers and issue keywords inside HTML comments (the pull request template's hidden comments) are not read.

To turn the automatic deploy off, disable the caller (Actions, "Deploy the test environment after a marked merge", menu, "Disable workflow", or `gh workflow disable deploy-test.yml`), or put `[skip-deploy]` in the pull request. To pause the deploy by hand, see the next section.

### Pause deploys

Disable the workflow (Actions, "Deploy", menu, "Disable workflow", or `gh workflow disable deploy.yml`), or remove `TS_OAUTH_SECRET` from the environment. Revoking the OAuth client in the Tailscale admin console cuts the path completely.

### Reading a failed run

Open the run. The job summary of the deploy job lists the commit, the app version of the images and the deployed version, then one row per image: its content tag, whether the build made it or reused it (`built` or `reused`), and whether the host pulled it or kept it (`pulled` or `unchanged`). Below it, one line per phase. The build job's step summary gives the unpacked size and the history of each image it built; an image that GHCR already had is not pulled by the run and has no such block. A red "target" step is a guard or configuration failure (nothing was contacted). A red "build" step stops the run before the host is contacted. Each phase of `remote-deploy.sh` is its own step: `preflight`, `pull`, `up`, `wait`, `jobs`, `smoke`, `prune`. Open the first red one and read its log group to the end: the last `ERROR:` line names the phase or the check that refused (for example the engine version, the free space or the database volume in the `check-host` job, or `ERROR: pull:` or `ERROR: smoke:`). The summary of the deploy job also shows the result of `check-host`. A failure after `preflight` starts the step "rollback", which runs the previous version again and ends with `ROLLBACK ok` (previous version live again) or `ROLLBACK FAILED` (manual intervention on the host, see `release-and-rollback.md`); the environment keeps running the previous version, and the run is still red. A red `check-host` job changes nothing on the host, the deploy job does not start, and the `notice` job writes "Deploy did not run" to the run summary. A red `preflight` changes nothing and starts no rollback. A red `prune` after `Deploy ok` means the new version is live: read the removal that failed and remove the image by hand if it matters; no rollback starts. `ERROR: no previous GHCR version` in the rollback step means the first GHCR deploy failed; the cutover section explains it. Migrations are not rolled back (restore the backup for data problems). An SSH or Tailscale error before any `remote-deploy.sh` output means a setup problem (policy, tag, revoked OAuth client, wrong `DEPLOY_HOST`); the host was not touched.

### Security notes

- **Who can run code on a host:** whoever can get code into a deploy run of the `test` environment (a merge into `dev` that the automatic run deploys, or a run by hand of a ref the person chooses), or holds the OAuth secret, can run commands as `deploy` (member of the `docker` group, which is root-equivalent on the host) on that host. Contained by the isolated network of the hosts (no inbound connections), the single SSH rule per target for `tag:ci`, the `prod` restriction to `main` and `v*` tags (changing `main` needs a pull request and a green `ci-status`; workflow files are gate files that the owner reviews), and optional required reviewers. The `test` environment allows only the branch `dev` (owner setting, 2026-12-26), so a workflow change reaches the test host only after it is on `dev`. A run by hand starts from `dev` and deploys the commit named in `ref`: the deploy scripts of that commit run on the host, chosen by the person who starts the run. That is the intended trade-off and why the test host holds no real data.
- **Secrets in the run:** the deploy job runs the scripts of the chosen commit on the runner (`remote-deploy.sh`, `compose-env.sh`) with the secrets of the environment, and the host receives the images, not the scripts. A writer who can change the workflow on an accepted branch can therefore read the environment's secrets. This is the trust of the test environment, as above.
- **Untrusted input:** the workflow never puts event data into a shell script; inputs arrive through `env:`, are validated (ref, host name, full SHA) and quoted. The `build` job holds the only write scope (`packages: write`, to push to GHCR).
- **Blast radius of `tag:ci`:** it can open Tailscale SSH sessions as `deploy` on the tagged hosts and nothing else. The node is ephemeral and disappears after the run.
- **Host key:** Tailscale SSH authenticates the host by its tailnet node key. The workflow uses `StrictHostKeyChecking=accept-new` (the runner starts with an empty `known_hosts`; `yes` would fail on every run, `no` would also accept a changed key).

## DB roles in production

Issue #907. Why: a `security definer` function runs with the rights of the table owner. Row-level security does not bind a superuser or a role with `BYPASSRLS`, so with such an owner every function that trusted the row rule saw all accounts (audit: `docs/guides/reference/security-definer-audit.md`; the functions now name the account, this is the second line of defence). The postgres image's cluster user is a superuser, so the schema must not belong to it.

| Role                                          | Is                                                        | Used by                                                                                 |
| --------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `POSTGRES_USER` (cluster user)                | superuser                                                 | administration only: `backup.sh`, `restore.sh`, the one-shots `db-roles`, `keycloak-db` |
| `DB_OWNER_USER` (default `pflanzendex_owner`) | login, NOSUPERUSER, NOBYPASSRLS, NOCREATEROLE, NOCREATEDB | owns the schema; connection of `migrate` and `api` (background jobs run as it)          |
| `pflanzendex_app`                             | NOLOGIN, NOSUPERUSER, NOBYPASSRLS                         | the api switches to it per transaction (`set local role`), all row rules apply          |
| `keycloak` (`KEYCLOAK_DB_USER`)               | login, own database only                                  | the sign-in service                                                                     |

The migration role is the owner role. A separate runtime role is not possible yet: the background jobs and the checked functions need the owner's rights, and the policies that name the owner (`owner_count`, `owner_decides`, `lock_for_merge`, ...) are bound to whoever runs the migrations (the baseline binds them to `current_user`, the role that applies it).

### Checklist

1. The settings of the environment have `DB_OWNER_PASSWORD` (a GitHub secret; random hex, different from the other secrets; `DB_OWNER_USER` only if you want another name than `pflanzendex_owner`). `docker compose` stops with "DB_OWNER_PASSWORD is missing" otherwise.
2. The deploy runs the one-shot `db-roles` (as the cluster user) before `migrate`: it creates `pflanzendex_app` and the owner role, makes the owner the database owner and, on an existing volume, moves every table, sequence, type and function of schema `public` from the cluster user to the owner (the scripts of the image `pflanzendex-db-init`, `app/config/deploy/docker/db-init/`). Idempotent; the password follows the setting on every run.
3. `migrate` and `api` connect as the owner and run with `DB_ROLE_CHECK=enforce`: they refuse to start when the connection role, the owner of the tables or `pflanzendex_app` is a superuser or has `BYPASSRLS`. Since issue 2519 no migration converts a superuser-owned database any more: the test host is reset to the baseline instead (section "Reset the test host database to the baseline"). `transfer-ownership.sql` now holds the owner-policy step that migration 0094 held before the squash, so a conversion in place re-targets the policies as well.
4. Check afterwards, on the host:

   ```bash
   docker exec -i pflanzendex-db-1 sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atf -' <<'SQL'
   select r.rolname, r.rolsuper, r.rolbypassrls from pg_class c join pg_roles r on r.oid = c.relowner where c.relname = 'account';
   select count(*) from pg_proc p join pg_roles r on r.oid = p.proowner where p.pronamespace = 'public'::regnamespace and (r.rolsuper or r.rolbypassrls);
   SQL
   ```

   Expected: `pflanzendex_owner|f|f` and `0`. `docker logs pflanzendex-api-1 2>&1 | grep "DB role check"` prints nothing.

5. Restore: `restore.sh` restores the app dump as `DB_OWNER_USER` (`pg_restore --role`), so a restore keeps the ownership; the role must exist (run a deploy once on a fresh host before restoring). `make restore-test` proves it. Never restore the app dump with another tool as the cluster user: the objects would belong to the superuser again and the api would refuse to start.
6. Local development (`make dev`, `make db-up`) still uses the image's superuser; `DB_ROLE_CHECK` defaults to `warn` there and logs the finding. The test suite runs as a plain owner (QG-D1) and in a superuser-owner scratch database for the functions that matter.
7. Rolling back to a release before this change works without touching the database: the old compose file connects as the cluster user (a superuser can use everything the owner owns), the policies already follow the owner. Do not move the ownership back; fix forward.

## Reset the test host database to the baseline

A reset rebuilds the database of the test host from `app/packages/db/migrations/0001_baseline.sql`. The migrations 0001 to 0120 are deleted from the repository; git history keeps them. **The reset deletes all app data of the test environment, and that is real data** (owner, 2027-01-01, #3489). Run it only when the owner asks for it; agents never start it. The volume `${COMPOSE_PROJECT_NAME:-pflanzendex}_dbdata` stays. It also holds the sign-in service's database (`KEYCLOAK_DB_NAME`, default `keycloak`), so only the app database (`POSTGRES_DB`) is dropped and created again. The steps follow the normal deploy path. Nothing here is run from the devbox.

The Deploy workflow runs steps 2 and 3 in one go: Actions, "Deploy", on the branch `dev`, environment `test`, task `reset-db`, the ref from step 1, and `test` typed into `confirm_reset`. It refuses `prod`, and it refuses a run without the typed name before it connects to the host. It always takes a verified backup of the app and the sign-in database first (`migration-backup.sh`); when the backup fails, nothing is emptied. The host keeps only the newest three backups of each kind, so later deploys with a migration remove this one: copy it from the volume `pflanzendex_backups` first if you may need it longer. The backup does not hold the photos (see "Backup to a second location").

Steps 2 and 3 below are what the workflow runs, for a reset by hand. By hand there is no protection: take a backup first (`app/config/deploy/scripts/migration-backup.sh`, with the `DOCKER_HOST`, `DEPLOY_ENV_FILE` and `COMPOSE_FILE` that the workflow sets) and stop if it fails.

1. The owner gives the go. The ref to deploy is the commit on `dev` that holds `0001_baseline.sql`.
2. From a machine that reaches the host's daemon (`DOCKER_HOST=ssh://deploy@<host>`, the Tailscale SSH path of the workflow): stop the `api` (it holds connections to the app database), then drop and create the app database as the cluster user. The role and database names (`POSTGRES_USER`, `POSTGRES_DB`) are read inside the `db` container from its own environment. The sign-in database and all roles stay.

   ```bash
   docker stop pflanzendex-api-1
   docker exec -i pflanzendex-db-1 sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 \
     -c "drop database \"$POSTGRES_DB\" with (force)" -c "create database \"$POSTGRES_DB\""'
   ```

3. Actions, "Deploy", on the branch `dev`, environment `test`, the ref from step 1. The deploy runs `db-roles` (the owner role becomes the owner of the new, empty database), `migrate` applies `0001_baseline.sql` as the owner, and the API starts. The deploy does not seed demo data and needs no workflow input.
4. Check: `docker logs pflanzendex-migrate-1 2>&1` ends with `Applied: 0001_baseline.sql`; the two queries of item 4 of the checklist above give `pflanzendex_owner|f|f` and `0`; `docker ps` shows `pflanzendex-api-1` healthy and `pflanzendex-keycloak-1` unchanged; `GET /health` answers `{"status":"ok"}` (section "Health check").

These steps follow the reset-db task of `remote-deploy.sh` and the compose files. They have not been run on the test host. On 2027-01-01 the `reset` command ran against a throwaway local database: the app database was empty afterwards, `db-roles` and `migrate` rebuilt it, and the sign-in database stayed.

## Health check (US-DEV-09)

`GET /health` (no sign-in, public) answers only the status, for example `{"status":"ok"}` (HTTP 503 with `{"status":"error"}`). Version, commit and queue counts would help an attacker match the deployment to known issues (#759), so they are on `GET /health/details`, which the proxy answers with 404 on the public name (also as `/api/health/details`). Read it inside the stack: `docker exec pflanzendex-api-1 wget -qO- http://127.0.0.1:3000/health/details`. It answers with version, commit and `checks`:

| Field             | Values                                                                          | Meaning                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `status`          | `ok`, `degraded`, `error`                                                       | `error` (HTTP 503) when the database does not answer within 2 s (assumption); `degraded` (HTTP 200) for the job queue |
| `checks.database` | `ok`, `error`, `not_configured`                                                 | `select 1` against the API's pool; the error text is never passed on                                                  |
| `checks.jobs`     | `{ status: ok \| dead_jobs, queued, running, dead }`, `error`, `not_configured` | counts of the job queue (TE-06); `dead_jobs` = at least one job gave up with its error kept                           |
| `checks.storage`  | `configured`, `not_configured`                                                  | whether the photo storage (S3) is set up; it is not called on every check                                             |

The Compose health check of `api` uses `/health`: a 503 marks the container unhealthy and fails the deploy, which then rolls back. The smoke test of the deploy (`remote-deploy.sh`) reads the version from `/health/details` inside the api container. Monitoring needs only the public status: alert on `status != "ok"` and on HTTP 503.

## Runbooks for incidents (US-DEV-09)

Each runbook: what you see, what to check, what to do. Restoring a backup and the fallback to the previous version are above ("Restore") and in `release-and-rollback.md`.

### Migration fails

- **You see:** the Deploy run ends red in the step `up`, at the `migrate` service; the step "rollback" has put the previous tag set back, and the old version keeps running.
- **Check:** `docker logs pflanzendex-migrate-1 2>&1` names the file and the SQL error (the one-shot keeps its log; `docker ps -a` lists it). Migrations are forward only and run under an advisory lock, so a half-applied file is rolled back by its transaction.
- **Do:** fix the migration in a new PR (never edit an applied file: the checksum check refuses it), deploy again. If data was changed by hand meanwhile, take a backup first (section "Backup"). Restore from the backup taken before the deploy only if the data itself is wrong.

### Database not reachable

- **You see:** `/health` answers 503 with `status: "error"`, `/health/details` shows `checks.database: "error"`; the API container is unhealthy.
- **Check:** `docker ps -a --filter name=pflanzendex-db-1` and `docker logs pflanzendex-db-1` (disk full, crash loop, wrong password).
- **Do:** free disk space, or correct the secret in the GitHub environment and run Deploy. `docker start pflanzendex-db-1` restarts the container only. If the data volume is damaged: restore the latest backup (above).

### Dead jobs

- **You see:** `/health` answers `degraded`, `/health/details` shows `checks.jobs.status: "dead_jobs"`.
- **Check:** on the database, `select type, last_error, finished_at from job where status = 'dead' order by finished_at desc limit 20;` (owner role). Handlers are repeatable (US-QS-03).
- **Do:** fix the cause (external source down, bug), then order the job again through the feature that creates it (the queue merges duplicates). Old finished jobs are purged by the worker.

### Photo storage full or unavailable

- **You see:** photo uploads fail with `media.storage_unavailable` (HTTP 502); measurements are still saved without photo. `/health/details` shows `checks.storage: "configured"`, because the storage is not called on every check.
- **Check:** the S3 provider's console (quota, credentials, bucket); the `S3_*` variables of the API (`S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, optional `S3_ENDPOINT`).
- **Do:** raise the quota or fix the credentials, restart `api`. Nothing has to be repaired in the database: a failed upload stores nothing (P-10).

### Security incident

- **You see:** a leaked secret (GitHub secret scanning, QG-S1), unusual sign-ins, or a report through `SECURITY.md`.
- **Do, in this order:** rotate the affected secret (the GitHub secret, then the value where it lives; see "Rotating a password") and run Deploy; if tokens may be affected, end all sessions at the sign-in service; take a backup and keep the logs; follow `SECURITY.md` for disclosure. Personal data affected: the operator has to decide about the notification duty (GDPR Art. 33, 72 hours).

**Open:** runbooks for reminders and the GDPR deletion follow (the AI interface: see "AI access: the MCP endpoint") with their features (KI, MON, US-ACC-04); operator messages for errors and dead jobs (NFR-18) and operating metrics (NFR-16) do not exist yet.

## AI access: the MCP endpoint (E-04, ADR 0013)

The keeper's AI client (Claude, ChatGPT, ...) connects to `https://<APP_HOST>/api/mcp` (`docs/guides/reference/app.md`, "AI access: the MCP endpoint"). What the operator sets up, as a checklist:

1. **Switch on `ai`.** In production an empty `FEATURES` switches everything off; the endpoint then answers 404 to every signed-in client. Set the variable `FEATURES` to `ai` (or `social,ai`) in the GitHub environment and run Deploy, or switch it on per account (US-DEV-06).
2. **`AI_RESOURCE_URL` needs nothing.** `docker-compose.yml` derives it from `APP_URL` (`${APP_URL}/api/mcp`); it is the audience the endpoint expects and the `resource` of its metadata. A GitHub environment variable `AI_RESOURCE_URL` has no effect on the stack. Only browser-based clients that send an `Origin` other than `APP_URL` need `AI_ALLOWED_ORIGINS` (comma-separated, not in the compose file yet); server-side clients send no `Origin`.
3. **Proxy.** `proxy.Caddyfile` (`docker/edge/proxy.Caddyfile`) forwards `/api/*` (also `/api/.well-known/oauth-protected-resource`, the address the 401 names) and `/.well-known/oauth-protected-resource*` (root and path-inserted, RFC 9728) on the app host to the API. Every other `/.well-known/*` path on the app host answers 404: MCP clients probe `/.well-known/oauth-authorization-server` there, and the SPA's index page would make them fail with "JSON Parse error: Unrecognized token '<'" instead of falling back to the authorization server the metadata names (the sign-in host; seen with Claude Code on 2026-11-02, TE-16). The proxy reads its Caddyfile only at start; a deploy recreates it when its image changed (the tag changes only when an input of the image changed, TE-22). Check after a deploy:

   ```bash
   for p in /.well-known/oauth-protected-resource /.well-known/oauth-protected-resource/api/mcp /api/.well-known/oauth-protected-resource; do
     curl -s -o /dev/null -w "$p %{http_code} %{content_type}\n" "https://<APP_HOST>$p"
   done   # each: 200 application/json; the body has "resource":"https://<APP_HOST>/api/mcp"
   for p in /.well-known/oauth-authorization-server /.well-known/openid-configuration; do
     curl -s -o /dev/null -w "$p %{http_code} %{content_type}\n" "https://<APP_HOST>$p"
   done   # each: 404, never text/html
   curl -si -X POST https://<APP_HOST>/api/mcp -H 'content-type: application/json' -d '{}' | grep -i '^www-authenticate'
   ```

   The last line shows `Bearer resource_metadata="https://<APP_HOST>/api/.well-known/oauth-protected-resource"` (HTTP 401). If a well-known path still returns `text/html` right after a deploy, the proxy runs an old image: run Deploy again, which recreates the proxy when its image tag changed.

4. **Keycloak (realm `pflanzendex`): the one-shot `keycloak-mcp` does it.** `app/config/deploy/keycloak/mcp/` (US-KI-07, spike TE-15 findings 1 to 6) runs inside the compose network and sets, idempotently (it reads first and writes only what differs; a second run prints `mcp realm: ready (no change)`):
   - the optional realm scopes `pflanzen:read`, `pflanzen:draft`, `pflanzen:write` ("Include in token scope" on), each with the audience mapper `aud-mcp` that puts the resource URL `${APP_URL}/api/mcp` itself into `aud` (custom audience; the API accepts only that audience). Checked on 2026-11-02 against Keycloak 26.8.1 with a DCR client and the authorization code flow: `aud` is the URL with or without the `resource` parameter (Claude Code sends none), a wrong `resource` gets `invalid_target`, a token without a `pflanzen:*` scope has no `aud`. The first version of the job used the client audience `pflanzendex-mcp`, which ends up in `aud` whenever `resource` is missing, and the API refused those tokens (`invalid_token`); the job replaces that mapper config;
   - the resource client `pflanzendex-mcp` (no flows) with `resource_url` = `${APP_URL}/api/mcp`;
   - the anonymous registration policies: "Allowed Client Scopes" (default scopes allowed, plus `pflanzen:read|draft|write` and `offline_access`) and "Trusted Hosts" (`client-uris-must-match`, hosts `claude.ai`, `chatgpt.com`, `localhost`, `127.0.0.1`, no sender IP check);
   - the client profile `pkce-s256` (executor `pkce-enforcer`) and the policy `pkce-s256-all-clients` (condition `any-client`): every authorization request needs PKCE with S256.

   `docker-compose.yml` turns on the feature `resource-indicators` only (`KC_FEATURES`; experimental in Keycloak 26.8, an update risk). **`cimd` stays off** until a CIMD client policy is built and verified (open item of TE-16, #181): with `cimd` on, discovery announces `client_id_metadata_document_supported: true`, Claude Code then sends `client_id=https://claude.ai/oauth/claude-code-client-metadata` and Keycloak answers "Client not found" (seen on the test environment on 2026-11-02); with it off, clients register by DCR. At the end the job reads the realm's discovery inside the network and fails if `client_id_metadata_document_supported` is `true` or a `pflanzen:*` scope is missing from `scopes_supported`.

   **When it runs.** `remote-deploy.sh` runs it in the `jobs` phase (after `master-realm.sh`), only when the deploy recreated the keycloak container or the realm differs from `pflanzendex-realm.json` (TE-22); a failure fails the deploy and rolls it back. A change of the job alone does not run it: use the task `keycloak-mcp`. It prints names and counts only, never a password or token. **By hand**, e.g. after a change in the admin console: Actions, "Deploy", "Run workflow", task `keycloak-mcp` (deploys nothing; runs the job of the version the host runs now). The host has no checkout, so there is no other way to run it.

   **Sign-in of the job.** It signs in to the master realm with `KEYCLOAK_SETUP_USER`/`KEYCLOAK_SETUP_PASSWORD` if set, else with the bootstrap admin (`KEYCLOAK_ADMIN_*`). After the admin handover (above) the bootstrap admin is gone and the job fails with `cannot sign in`; then give it a user of its own that can change only the app realm (password only, it signs in without a person), as the named admin:

   ```bash
   c="docker exec -it pflanzendex-keycloak-1 /opt/keycloak/bin/kcadm.sh"
   $c config credentials --server http://localhost:8080 --realm master --user <name>
   $c create users -r master -s username=pflanzendex-setup -s enabled=true
   $c set-password -r master --username pflanzendex-setup
   $c add-roles -r master --uusername pflanzendex-setup --cclientid pflanzendex-realm \
     --rolename manage-realm --rolename manage-clients --rolename view-realm --rolename view-clients
   ```

   Then set `KEYCLOAK_SETUP_USER=pflanzendex-setup` (GitHub variable) and `KEYCLOAK_SETUP_PASSWORD` (GitHub secret). Checked on 2026-11-02 against Keycloak 26.8.1 in a local container: a fresh import of the realm file got 14 changes, a second run none, the restricted user above was enough for every step, anonymous registration with `pflanzen:read pflanzen:write offline_access` and a `localhost` redirect answered 201, a redirect to another host 403, and an authorization request with `code_challenge_method=plain` or without PKCE was refused (`invalid_request`).

   **Acceptance check after a deploy** (public, no host access needed):

   ```bash
   curl -s https://<AUTH_HOST>/realms/pflanzendex/.well-known/openid-configuration \
     | jq '{scopes: [.scopes_supported[] | select(startswith("pflanzen:"))], pkce: .code_challenge_methods_supported, cimd: .client_id_metadata_document_supported}'
   ```

   Expected: `scopes` lists `pflanzen:read`, `pflanzen:draft`, `pflanzen:write`; `cimd` is `false` or `null` (CIMD off, clients use DCR). `pkce` still reads `["plain","S256"]`: Keycloak 26.8 announces both whatever the client policy says, so check the refusal instead: `curl -s -o /dev/null -w '%{redirect_url}\n' 'https://<AUTH_HOST>/realms/pflanzendex/protocol/openid-connect/auth?response_type=code&client_id=pflanzendex-web&redirect_uri=https://<APP_HOST>/&scope=openid&code_challenge=abcdefghijklmnopqrstuvwxyzabcdefghijklmnopq&code_challenge_method=plain'` ends in `error=invalid_request` and `code+challenge+method+is+not+matching`.

   Still by hand:
   - [ ] The list "KI-Clients" shows the name that the client states over MCP after its first call (issue 3397). No Keycloak mapper is needed: the token carries no name. Before that it shows "Unbenannter KI-Client", never the client id.
   - [ ] Consent page: names client, requested rights and that the AI provider receives what the client retrieves (US-KI-06; theme text).
   - [ ] CIMD (open item of TE-16, #181): build and verify a CIMD client policy (`client-id-metadata-document` executor, condition `client-id-uri`; spike finding 6) against Claude's real metadata document, which the spike saw refused; only then add `cimd` to `KC_FEATURES` and flip the job's discovery check.

5. **Connect a real client** (Claude: Settings, Connectors, "Add custom connector", URL `https://<APP_HOST>/api/mcp`) and record the result in TE-16 (#181): the spike saw Claude's CIMD document rejected by Keycloak 26.8.0.

## Open (needs hardware, a domain or a decision)

None of this is done or made up:

- **Host:** the hardware for production is not named yet. The test environment runs on a Raspberry Pi and is deployed from GHCR (deploy run 51956248136 of 2026-12-26 was green).
- **Domain and DNS:** the test environment needs two hostnames at the upstream proxy; there is no public address yet for staging/production. Needed: a domain, an A/AAAA record (dynamic DNS if the IP changes) or a tunnel, ports 80/443 forwarded to the host. Without these Caddy cannot get a public certificate. Reachability from outside over HTTPS (criterion from #40) is therefore **not** proven (R-11, spike TE-15).
- **Security updates:** set up automatic updates on the host (e.g. `unattended-upgrades`, reboot policy) and document them here.
- **Backup to a second location:** decide the target for `BACKUP_REMOTE` (second machine, external storage) and how the copy is encrypted. Photos are not in `make backup`, which dumps only the databases. The test environment's store (`docker-compose.store.yml`) is covered only by a backup of the whole host or of its Docker volume, crash-consistent (see "Object store of the test environment"). The backup of the photos on the target host is open (TE-05, US-WAC-06). No backup job runs on the host, and the workflow backs up the test databases only before a migration or a reset (TE-23); the prod host brings its own decision.
- **Monitoring and alerts:** `/health` now reports database and job queue (see "Health check"); an external monitor that polls it and alerts, and a check of the backup age, are not set up yet (DEV-09, #172).
- **Image pins:** base images are pinned by digest where the Dockerfiles name them (`docker/*/Dockerfile`); Dependabot (FR-QG-15) keeps the pins current. The test host (arm64) runs the upstream digests of PostgreSQL, Mailpit and MinIO.
- **Migrations:** applied by the deploy itself (see above, #201). Since TE-23 the test deploy backs up the app and the sign-in database before a migration (see "Automatic deploy of dev to test (TE-23)"), and a `reset-db` run always backs them up before the reset (#3489). The deploy of `prod` does not back up; its backup is taken by the release checklist. The test host holds real data, so treat it like production; the production backup is open (see the backup item above).
- **Sign-in service:** now in the stack (see "Test environment behind a reverse proxy"). The admin, master realm and management paths are blocked in `proxy.Caddyfile`. Still open for production: a real SMTP server (`SMTP_*`), a realm review for production (the file is shared with the test environment), Keycloak's own security updates, and the invitation phase on a public deployment (`invitation-phase.md`, #301).
- **Test environment on the real host:** it runs on the Raspberry Pi; the figures above come from a development machine and were not measured again there. The browser sign-in flow (redirect, PKCE, token refresh) was not repeated by hand here; the pieces (redirect address, issuer, key fetch, mail link) were each checked.
- **Confirmation:** `restore.sh` over the production database now expects `CONFIRM=yes` (was `CONFIRM=ja` before the tooling was translated).
- **Prod deploy:** `prod` runs the base stack only (`COMPOSE_FILE=docker-compose.yml`, an assumption of TE-21). A prod overlay, its secrets, its host and its backups are decisions for the owner when the prod host exists.
