# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# One-shot image of the database set-up (TE-03, TE-21): the pinned PostgreSQL image with the two scripts that the services
# use, each with its own entrypoint in docker-compose.yml. `keycloak-db` runs init-db.sh (the sign-in service's role and
# database); `db-roles` runs init-db-roles.sh with transfer-ownership.sql (the owner role of the app database, #907).
# Build context is `app/`. Base image pinned to an exact version and a digest (#761).
FROM postgres:18.7-alpine3.25@sha256:160c9d77c84f677c94b26bd4756374f9e5a482a2d225b727776e4d8ad864bf58
# Fixed Alpine packages arrive even when the upstream image is not rebuilt yet (issue 2849).
RUN apk upgrade --no-cache
COPY --link config/deploy/docker/db-init/init-db.sh /init-db.sh
COPY --link config/deploy/docker/db-init/init-db-roles.sh /db-roles/init-db-roles.sh
COPY --link config/deploy/docker/db-init/transfer-ownership.sql /db-roles/transfer-ownership.sql
