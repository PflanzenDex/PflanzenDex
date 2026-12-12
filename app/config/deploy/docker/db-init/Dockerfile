# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# One-shot image of the database set-up (TE-03, TE-21): the pinned PostgreSQL image with the two scripts that the services
# use, each with its own entrypoint in docker-compose.yml. `keycloak-db` runs init-db.sh (the sign-in service's role and
# database); `db-roles` runs init-db-roles.sh with transfer-ownership.sql (the owner role of the app database, #907).
# Build context is `app/`. Base image pinned to an exact version and a digest (#761).
FROM postgres:18.6-alpine3.24@sha256:123b17998ccaf47e53b502e8c6a1e79afd8f579c6f3eec83c563da026f957395
COPY --link config/deploy/docker/db-init/init-db.sh /init-db.sh
COPY --link config/deploy/docker/db-init/init-db-roles.sh /db-roles/init-db-roles.sh
COPY --link config/deploy/docker/db-init/transfer-ownership.sql /db-roles/transfer-ownership.sql
