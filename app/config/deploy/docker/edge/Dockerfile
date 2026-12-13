# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# Edge images (TE-03, TE-21): the web app and the public reverse proxy, from one file. Build context is `app/`.
# Targets (one image each, see docker-compose.yml):
#   web         the static web build (Vite), served by unprivileged Caddy with web.Caddyfile. Environment-specific: the sign-in
#               and API addresses are compiled into the bundle, so the image name carries DEPLOY_ENV (pflanzendex-web-test).
#   proxy       the public reverse proxy with proxy.Caddyfile (the same unprivileged Caddy as web).
#   proxy-mail  proxy plus the mail catcher route of the test environment (proxy.mail.caddy in /etc/caddy/conf.d/).
# Base images are pinned to an exact version and a digest (#761); Dependabot keeps them current (FR-QG-15).
FROM node:26.15.0-alpine3.25@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS build
WORKDIR /srv/app
COPY --link package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# pnpm takes the version of the `packageManager` field of package.json (Node 26 ships no corepack).
RUN npm install -g "pnpm@$(node -p "require('./package.json').packageManager.slice(5)")"
COPY --link packages/core/package.json packages/core/
COPY --link packages/db/package.json packages/db/
COPY --link packages/api/package.json packages/api/
COPY --link packages/web/package.json packages/web/
COPY --link packages/e2e/package.json packages/e2e/
# vite.config.ts imports `vitest/config`; the web package declares vitest itself, so no root devDependencies are installed.
RUN pnpm install --frozen-lockfile --filter @pflanzendex/web...
COPY --link config/project/tsconfig.base.json config/project/
# vite.config.ts imports the coverage settings of the test setup; the build fails without them.
COPY --link tools/check/quality/coverage/coverage-config.mjs tools/check/quality/coverage/
COPY --link config/gates/coverage-thresholds.json config/gates/
COPY --link packages/core packages/core
COPY --link packages/web packages/web
ARG APP_VERSION=unknown
# Sign-in and API addresses are compiled into the bundle (Vite); without them the local development defaults apply.
ARG VITE_OIDC_AUTHORITY
ARG VITE_OIDC_CLIENT_ID
ARG VITE_API_URL
ENV VITE_APP_VERSION=$APP_VERSION
# An empty build argument must not override the default of the app (`??` does not treat "" as missing).
RUN for v in VITE_OIDC_AUTHORITY VITE_OIDC_CLIENT_ID VITE_API_URL; do eval "[ -n \"\$$v\" ] || unset $v"; done; pnpm --filter @pflanzendex/web run build

# Unprivileged Caddy (#761), the base of the three Caddy targets below.
# The image's binary carries the file capability cap_net_bind_service; under no-new-privileges with every capability
# dropped, a non-root user cannot execute it ("operation not permitted"). A plain copy drops the capability, and Docker
# lets unprivileged users bind ports below 1024 inside a container. /data (certificates) and /config belong to `caddy`,
# so a new volume on /data does too.
FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS caddy
# `apk upgrade` brings fixed Alpine packages even when the upstream image is not rebuilt yet (issue 2849).
RUN apk upgrade --no-cache \
	&& cp /usr/bin/caddy /tmp/caddy && mv /tmp/caddy /usr/bin/caddy \
	&& addgroup -S -g 10001 caddy && adduser -S -D -H -u 10001 -G caddy caddy \
	&& chown -R caddy:caddy /data /config
USER caddy

FROM caddy AS web
# OCI image labels (issue 2520). The licence is not an SPDX identifier, so none is set.
ARG APP_VERSION=unknown
LABEL org.opencontainers.image.title="PflanzenDex web" \
      org.opencontainers.image.description="PflanzenDex web app: the static build, served by unprivileged Caddy" \
      org.opencontainers.image.source="https://github.com/PflanzenDex/PflanzenDex" \
      org.opencontainers.image.version="$APP_VERSION"
COPY --link --from=build /srv/app/packages/web/dist /srv/web
# The config is the last layer: a change of the Caddyfile re-pulls kilobytes, not the build (TE-21, the Pi's SD card).
COPY --link config/deploy/docker/edge/web.Caddyfile /etc/caddy/Caddyfile
EXPOSE 8080

FROM caddy AS proxy
ARG APP_VERSION=unknown
LABEL org.opencontainers.image.title="PflanzenDex proxy" \
      org.opencontainers.image.description="PflanzenDex public reverse proxy: app, /api and the sign-in service (unprivileged Caddy)" \
      org.opencontainers.image.source="https://github.com/PflanzenDex/PflanzenDex" \
      org.opencontainers.image.version="$APP_VERSION"
COPY --link config/deploy/docker/edge/proxy.Caddyfile /etc/caddy/Caddyfile

# Test environment only: the mail catcher route under /mail/ of the sign-in host (docker-compose.test.yml).
FROM proxy AS proxy-mail
COPY --link config/deploy/docker/edge/proxy.mail.caddy /etc/caddy/conf.d/mail.caddy
