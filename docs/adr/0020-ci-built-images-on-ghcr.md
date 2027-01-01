# 0020 · CI-built arm64 images on GHCR, compose over the host's daemon

- **Status:** accepted: the project owner merged it with PR #2837 on 2026-12-12. Amended by TE-22 (content tags, see below) and TE-23 (ADR 0022).
- **Story:** `TE-21` (the deploy path of TE-03 and TE-19), E-14 (manual deploys; TE-23 changed this for the test environment), QG-S1 (no secrets in the repository), FR-QG-14
- **Amends:** the deploy design of TE-03 and TE-19 as written in `docs/guides/operations/staging-deploy-and-backup.md`: the host no longer builds, keeps no checkout and holds no `.env`.
- **Tracking:** issue #2832, PR #2837

## Context

Until TE-21 the test host built its images from a checkout, ran `deploy.sh` from that checkout and wrote the settings into a host `.env` with `apply-env.sh`. Four problems came with that design:

- The host built the images on a 7.4 GB SD card with 3.4 GB free, and it built them from source on every deploy. A `vite build` and an `npm ci` peak on that host.
- The repository's compose files mounted repository files into the containers (init scripts, the realm file, the theme, the Caddy configs). The running stack therefore depended on a checkout that matched the commit.
- A deploy ran the scripts of the commit the host had checked out before the deploy. A host that lagged behind ran old scripts against new helpers (the bridge of 2026-10-29).
- The rollback target was a git ref. It said nothing about the images that actually ran.

The test host is an arm64 machine with a 7.4 GB SD card. GitHub provides an arm64 Linux runner, so the images can be built natively, without emulation.

## Decision

1. **CI builds the images.** The Deploy workflow builds seven images for `linux/arm64` on the arm64 runner from the resolved commit and pushes them to GHCR under the full commit SHA (`ghcr.io/pflanzendex/pflanzendex-<name>:<sha>`). Images: `api`, `web` (one per environment, `pflanzendex-web-<environment>`, because the Vite build bakes in the sign-in and API addresses), `proxy`, `proxy-mail`, `keycloak`, `db-init` and `tailscale`. The release tag is added when the commit has one.
2. **The images carry their configuration.** Each Dockerfile copies what its service needs (Caddy configs, the realm file and theme, the init scripts, the MCP setup job, the Tailscale serve config). The compose files mount no repository file: they reference images only, `IMAGE_TAG` and `DEPLOY_ENV`.
3. **Compose runs on the runner, over the host's daemon.** The deploy job joins the tailnet as `tag:ci` and runs `remote-deploy.sh` on the runner with `DOCKER_HOST=ssh://deploy@<host>` (Tailscale SSH). The host runs Docker Engine only. It has no checkout, no `.env` and no deploy script, and it pulls the images from GHCR.
4. **Settings come from the GitHub environment.** The allowlist `.github/deploy-env-allowlist.txt` names what a run may send. `compose-env.sh` writes the settings of the run to a new 0600 file on the runner. The workflow sets `COMPOSE_FILE` per environment (test: the four files, prod: the base file); no environment setting carries it.
5. **Rollback goes to the previous SHA.** When a step fails and the host runs a GHCR version of `pflanzendex-api`, `remote-deploy.sh` starts that SHA again with the same steps and reports `ROLLBACK ok` or `ROLLBACK FAILED`. The run stays red in both cases. A running image that is not a GHCR SHA (an interim local image, a release tag, a foreign registry) gives no rollback target.
6. **Pruning is bounded.** Pruning starts only after a green deploy, or after a rollback. It keeps the new and the previous SHA (after a rollback: the running SHA only), removes the other `ghcr.io/pflanzendex/pflanzendex-*` tags and the dangling layers. It never removes volumes and never runs `docker image prune -a`. The interim images of the first host are removed by exact name, after the first green deploy, and only the ones that exist.
7. **SD-card limits.** Before a pull, the deploy reads the free space of the Docker root and stops below `MIN_FREE_MB` (1536 MB). The check runs before any change.

**Since TE-22 (#2965):** the tag is per image, not the commit SHA. Each image has a content tag `h-<first 20 hex characters of a SHA-256>` computed from its own inputs (`app/config/deploy/scripts/image-inputs.txt`, `image-tags.sh`); the build reuses an image whose tag GHCR already has. The compose files read one variable per image (`IMAGE_TAG_API` to `IMAGE_TAG_TAILSCALE`) in place of `IMAGE_TAG`, so `up -d` recreates only the services whose image changed. The rollback goes back to the tag set of the previous deploy, and the pruning keeps that set. The commit SHA is the name of the deploy in the log and the run summary. Decision 1 (the SHA tag), decision 5 (the rollback target) and decision 6 (the pruning) are read with this note; the first consequence (every deploy recreates the app containers) no longer holds.

## Alternatives

| Option                                                       | Verdict                                                                                                                                |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Keep building on the host from a checkout                    | Rejected: builds peak on the SD card, the host keeps a checkout and scripts that can lag behind, and the rollback target is a git ref. |
| Build on the host, but pull from GHCR for the old images     | Rejected: it keeps both paths, the host still builds, and the mounts of repository files stay.                                         |
| Build images on an emulated arm64 runner (QEMU on amd64)     | Rejected: the native arm64 runner of GitHub is available, and emulation is slow for the Node and Keycloak layers.                      |
| Let the host pull and run a script from GHCR                 | Rejected for now: a script on the host would need its own update path. The runner-side script keeps the host free of repository code.  |
| Run compose on the runner against the host's daemon (chosen) | The runner already holds the settings and the Tailscale join, so the host needs no script and no settings file.                        |
| Roll back to the interim images on the first GHCR deploy     | Rejected: the interim images have no SHA and no build record. The first GHCR deploy fails red instead, and the owner fixes forward.    |

## Consequences

- **Every deploy recreates the app containers.** The image tags change with each commit, so the services of `pflanzendex-*` images are recreated on every deploy, `keycloak` included. The database containers use upstream digests and are not recreated unless their settings change.
- **The first GHCR deploy has no rollback.** The test host's cutover (runbook, "Cutover of the test host (TE-21)") runs the first deploy on the interim stack, and a failure there fails red without a rollback. The owner fixes it forward.
- **Pulls need the packages readable.** The GHCR packages must be public, or the host needs a login. The owner checks each package once after its first push.
- **Images are arm64 only.** A local amd64 build checks the Dockerfiles and the compose files, not the arm64 runtime. The first real arm64 run is the test host's deploy.
- **The docker group is root on the host.** The deploy user can start containers with any mount. The host holds no data outside the volumes, and the single SSH rule for `tag:ci` stays the only way in.
- **Secrets reach the runner.** The runner holds the settings of the run for the length of the job. The trust model is the one of the test environment: a writer of an accepted branch can read the environment's secrets.
- **The test host keeps no backup from the deploy.** The deploy takes no database backup (changed by TE-23: the test deploy backs up the databases before a migration). The test host holds no production data; the production backup is a decision for the prod host.
- **Dependabot tracks the base digests** of the Dockerfiles under `app/config/deploy/docker/`. The gate file `.github/dependabot.yml` names the paths of the new layout.
