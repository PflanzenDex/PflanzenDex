# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# API image (TE-03, TE-21). Build context is `app/`. Reproducible: base image pinned to an exact version and a digest (#761,
# Dependabot keeps it current), `pnpm install --frozen-lockfile` from the lock file. Runs as the image's user `node`, never as root.
# The same image runs the migrations (`migrate` service in docker-compose.yml, #201) and the one-shots `object-store-bucket`
# (docker-compose.store.yml) and `keycloak-mcp` (the MCP realm setup, `/mcp`, TE-21): the config is baked in, nothing is mounted.
# `core` is exported as TypeScript source, so the API runs through tsx (there is no separate build step).
# Two stages (issue 2520): `deps` installs the packages, the runtime stage copies them. The pnpm store stays in `deps`,
# so the runtime image does not carry it.
FROM node:26.15.0-alpine3.25@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS deps
WORKDIR /srv/app
COPY --link package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# pnpm takes the version of the `packageManager` field of package.json (Node 26 ships no corepack).
RUN npm install -g "pnpm@$(node -p "require('./package.json').packageManager.slice(5)")"
COPY --link packages/core/package.json packages/core/
COPY --link packages/db/package.json packages/db/
COPY --link packages/api/package.json packages/api/
COPY --link packages/web/package.json packages/web/
COPY --link packages/e2e/package.json packages/e2e/
RUN pnpm install --frozen-lockfile --filter @pflanzendex/api...

FROM node:26.15.0-alpine3.25@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e
# Fixed Alpine packages arrive even when the upstream image is not rebuilt yet (issue 2849).
RUN apk upgrade --no-cache
# The runtime needs no package manager: npm bundles `tar` and other packages with findings, and the API starts through tsx
# (issue 2856). npm, npx and corepack go; `node` stays. The commands of docker-compose*.yml call `tsx` from the PATH.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn-*
WORKDIR /srv/app
# The packages with their node_modules from `deps`, then the sources of the context (the context excludes node_modules).
COPY --link --from=deps /srv/app /srv/app
COPY --link config/project/tsconfig.base.json config/project/
COPY --link packages/core packages/core
COPY --link packages/db packages/db
COPY --link packages/api packages/api
# The MCP realm setup (keycloak-mcp service): no file reads, one script with its two modules.
COPY --link config/deploy/keycloak/mcp /mcp
ARG GIT_SHA=unknown
ARG APP_VERSION=unknown
# OCI image labels (issue 2520). The licence is not an SPDX identifier, so none is set.
LABEL org.opencontainers.image.title="PflanzenDex API" \
      org.opencontainers.image.description="PflanzenDex API: Hono HTTP API, MCP endpoint and background jobs (tsx)" \
      org.opencontainers.image.source="https://github.com/PflanzenDex/PflanzenDex" \
      org.opencontainers.image.version="$APP_VERSION" \
      org.opencontainers.image.revision="$GIT_SHA"
ENV NODE_ENV=production GIT_SHA=$GIT_SHA APP_VERSION=$APP_VERSION PORT=3000
# pnpm links the binaries of each package into its own node_modules/.bin, so tsx of the API sits there.
ENV PATH=/srv/app/packages/api/node_modules/.bin:/srv/app/node_modules/.bin:$PATH
USER node
EXPOSE 3000
WORKDIR /srv/app/packages/api
CMD ["tsx", "src/main.ts"]
