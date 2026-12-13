# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# Sign-in service image (E-03, TE-21): the pinned Keycloak image with the realm import and the PflanzenDex theme baked in,
# so the host mounts nothing. Build context is `app/`. Base image pinned to an exact version and a digest (#761).
# The image keeps its own user and entrypoint (the non-root Keycloak user, `start` from docker-compose.yml); the files
# are copied as root and only read at runtime, so the capability drop of docker-compose.yml changes nothing.
# The realm file keeps its placeholders (WEB_BASE_URL and the others of docker-compose.yml): they are filled at start.
FROM quay.io/keycloak/keycloak:26.8.2@sha256:b12c63c23040beff917078db3d32acfefae21383dc96362cd4b47dd7a9e3ec43
# Imported on the first start of a realm only (`start --import-realm`), as before.
COPY --link config/deploy/keycloak/pflanzendex-realm.json /opt/keycloak/data/import/pflanzendex-realm.json
COPY --link config/dev/keycloak-theme/pflanzendex /opt/keycloak/themes/pflanzendex
# Optimized build (issue 2856): `kc.sh build` bakes the build-time options into the image (database vendor, health endpoints,
# the feature), so the start does not augment again and the unused database drivers drop out of the runtime. The values are
# the ones of docker-compose.yml (KC_DB, KC_HEALTH_ENABLED, KC_FEATURES); compose starts with `--optimized`.
ENV KC_DB=postgres KC_HEALTH_ENABLED=true KC_FEATURES=resource-indicators
RUN /opt/keycloak/bin/kc.sh build
