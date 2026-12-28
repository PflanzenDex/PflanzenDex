# Runbook: a new PostgreSQL major

Story US-DEV-07 (#981, #3388). Basis: NFR-15 (a restorable backup before every change), E-01 (one host, Docker Compose). The deploy moves the data to a new major by itself, from PostgreSQL 18 on. Nobody has to run commands on the host. This page says how that works, how to prepare the next major, and what to do when something goes wrong.

The one-time upgrade from 16 to 18 used other steps, because 18 introduced a new folder layout. Those steps are in the git history of this file.

## How the deploy moves the data

The volume `pflanzendex_dbdata` is mounted at `/var/lib/postgresql`. PostgreSQL keeps each major in a folder of its own there, for example `18/docker` and `19/docker`. The highest major in the volume holds the live data.

Each deploy compares the volume with the PostgreSQL image in `app/config/deploy/docker-compose.yml`:

| The volume contains                          | What the deploy does                                         |
| -------------------------------------------- | ------------------------------------------------------------ |
| nothing (new host)                           | starts                                                       |
| data of the same major                       | starts                                                       |
| data of an older major, 18 or newer          | moves the data (phase `upgrade`), then starts                |
| data of a newer major                        | refuses before any change, see "Go back to the old major"    |
| data at the root of the volume (17 or older) | refuses before any change; the old layout has no way forward |

The phase `upgrade` (`app/config/deploy/scripts/db-upgrade/run.sh`) runs after the images are pulled and before the stack starts:

1. It checks that the old server answers and that the disk has room for a second copy of the data plus 1 GB.
2. It stops `api` and `keycloak`, so nothing writes any more. The app is down from here until the deploy has started the new version.
3. It backs up both databases into the volume `pflanzendex_backups`.
4. It starts the new version beside the old one, on the hidden folder `.upgrade`, and copies the roles and all databases.
5. It compares both servers: databases, roles, row counts, sequences, constraints, triggers, row rules and extensions.
6. It stops both servers and renames `.upgrade/data` to the folder of the new major. This one rename is the switch.

The old folder is only read, so it stays complete.

## When it fails

- **Before the rename:** the script removes its copy and starts the old containers again. The rollback of the deploy then checks that the previous version answers. The run is red, and no data has changed. Read the log, fix the cause and deploy again.
- **After the rename:** the rollback starts the previous app version on the new PostgreSQL major. The data stays where it is.
- **The run was killed:** the containers may be stopped, but the old folder is complete. Deploy again: the next run removes the leftovers and starts from the beginning.
- **"no container of that version is left to read it":** someone removed the old `db` container. Deploy the commit before the new major first, so that the old server runs again. Then deploy the new commit.
- **"cannot read the volume after the switch":** the connection broke at the rename, so the script started nothing. Deploy again: the deploy reads the volume and continues with the version it finds.

## After the upgrade

Sign in and open one of your own records. Look at the app for a few days before you remove the old folder. The old folder needs as much disk space as the live data.

The owner decides when to remove it. This cannot be undone. Replace `18` by the old major, and never use the major that runs:

```bash
docker run --rm -v pflanzendex_dbdata:/v alpine:3 ls /v
docker run --rm -v pflanzendex_dbdata:/v alpine:3 rm -rf /v/18
```

## Go back to the old major

Everything that users wrote after the upgrade is lost for the old version. It stays in the folder that you set aside. The old folder must still exist.

1. Stop the stack: `docker stop` for the containers `api`, `keycloak` and `db` of the project `pflanzendex`.
2. Set the new folder aside. The deploy ignores names that start with a dot:

   ```bash
   docker run --rm -v pflanzendex_dbdata:/v alpine:3 mv /v/19 /v/.19-set-aside
   ```

3. Deploy the last commit with the old major through the Deploy workflow.

These steps have not been rehearsed on a host.

## Prepare the next major

Dependabot does not propose PostgreSQL majors (`ignore` in `.github/dependabot.yml`), so the owner plans each one. The scripts name no version. For a new major, change these places in one pull request:

1. The image with its digest in `app/config/deploy/docker-compose.yml`, `app/config/deploy/scripts/restore/restore-test.sh` and the target `db-up` in the `Makefile`.
2. The package `postgresql<major>-client` in `app/config/deploy/docker/db-init/Dockerfile`.
3. `pg_version` in `app/config/lint/squawk.toml`.
4. The expected major in `app/packages/web/src/shared/testing/test-setup/deploy-config.test.ts`. This test fails when one of the places above is missing.
5. The old image in `app/config/deploy/scripts/restore/upgrade-test.sh`, so that the test starts from the major that runs today.

Then run `make upgrade-test`, `make restore-test` and the database tests on the new major. Read the release notes of PostgreSQL for changed behaviour, and check that Keycloak supports the new major.

## What was tested

`make upgrade-test` moved real data from 18.7 to 19.0 in throwaway containers on 2026-12-28. It covers a failed copy (the old version runs again with all data), a run after an aborted one, a sign-in with an old role password on the new major, and an unchanged old folder. The order of the deploy phases and the rollback are tested with stand-ins (`app/tools/dev/tests/deploy/remote-deploy.test.mjs`). Only a real deploy shows the move over the SSH connection and with the sign-in service's real data.
