# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# One-shot image of the database set-up (TE-03, TE-21): Alpine with the PostgreSQL client alone (`psql`) and the two scripts
# that the services use, each with its own entrypoint in docker-compose.yml. `keycloak-db` runs init-db.sh (the sign-in
# service's role and database); `db-roles` runs init-db-roles.sh with transfer-ownership.sql (the owner role of the app
# database, #907). The scripts only call `psql` over the network, so the server image (postgres:18-alpine) is not needed
# (issue 2856). Build context is `app/`. Base image pinned to an exact version and a digest (#761).
FROM alpine:3.25@sha256:69447917796609cfd4bc55d0e4989e311549510ca3c5ee4eb768e25dce5f78bc
# The client has the major of the server (PostgreSQL 18). `apk upgrade` brings fixed Alpine packages (issue 2849).
# compose runs the scripts as the user `postgres` (user: postgres); the package creates it (uid 70, as in the server image).
RUN apk upgrade --no-cache \
    && apk add --no-cache postgresql18-client
COPY --link config/deploy/docker/db-init/init-db.sh /init-db.sh
COPY --link config/deploy/docker/db-init/init-db-roles.sh /db-roles/init-db-roles.sh
COPY --link config/deploy/docker/db-init/transfer-ownership.sql /db-roles/transfer-ownership.sql
