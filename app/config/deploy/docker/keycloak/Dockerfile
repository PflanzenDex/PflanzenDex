# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# Sign-in service image (E-03, TE-21): the pinned Keycloak image with the realm import and the PflanzenDex theme baked in,
# so the host mounts nothing. Build context is `app/`. Base image pinned to an exact version and a digest (#761).
# The image keeps its own user and entrypoint (the non-root Keycloak user, `start` from docker-compose.yml); the files
# are copied as root and only read at runtime, so the capability drop of docker-compose.yml changes nothing.
# The realm file keeps its placeholders (WEB_BASE_URL and the others of docker-compose.yml): they are filled at start.
FROM quay.io/keycloak/keycloak:26.8.1@sha256:a78d6b79572168cb25886b80a8b5b8d4ed4390743e3eecb810538683e209dd6b
# Imported on the first start of a realm only (`start --import-realm`), as before.
COPY --link config/deploy/keycloak/pflanzendex-realm.json /opt/keycloak/data/import/pflanzendex-realm.json
COPY --link config/dev/keycloak-theme/pflanzendex /opt/keycloak/themes/pflanzendex
