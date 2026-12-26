# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# API image (TE-03, TE-21). Build context is `app/`. Reproducible: base image pinned to an exact version and a digest (#761,
# Dependabot keeps it current), `pnpm install --frozen-lockfile` from the lock file. Runs as the image's user `node`, never as root.
# The same image runs the migrations (`migrate` service in docker-compose.yml, #201) and the one-shots `object-store-bucket`
# (docker-compose.store.yml), `keycloak-mcp` (the MCP realm setup, `/mcp`, TE-21) and `keycloak-realm` (the realm settings,
# `/realm` and `/pflanzendex-realm.json`, US-QS-32): the config is baked in, nothing is mounted.
# `core` and `db` are exported as TypeScript source and the sources import without file extensions, so the build stage bundles
# the API, the migration command and the bucket one-shot into plain JavaScript (bundle.mjs, issue 2856). The runtime image has
# no tsx, no TypeScript, no npm and no dev dependencies: it holds Node, the bundles, the migration files and `sharp` (native).
# Three stages: `build` (all packages and the bundler), `native` (`sharp` alone) and the runtime stage.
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
RUN pnpm install --frozen-lockfile --filter @pflanzendex/api...
COPY --link config/project/tsconfig.base.json config/project/
COPY --link packages/core packages/core
COPY --link packages/db packages/db
COPY --link packages/api packages/api
# In packages/api, so that `esbuild` resolves from the api package's node_modules (pnpm hoists nothing to the root).
# The sharp version goes to a plain file: in pnpm's layout node_modules/sharp is a symbolic link.
COPY --link config/deploy/docker/api/bundle.mjs packages/api/bundle.mjs
RUN node packages/api/bundle.mjs \
    && node -p "require('./packages/api/node_modules/sharp/package.json').version" > /srv/sharp-version

# The native module `sharp` with its platform package, and nothing else. The version is the one of the lock file.
FROM node:26.15.0-alpine3.25@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS native
WORKDIR /srv/native
COPY --link --from=build /srv/sharp-version /tmp/sharp-version
RUN node -e 'const v=require("fs").readFileSync("/tmp/sharp-version","utf8").trim();require("fs").writeFileSync("package.json",JSON.stringify({private:true,dependencies:{sharp:v}}))' \
    && npm install --omit=dev --no-audit --no-fund

# The runtime stage is plain Alpine with the `node` binary of the pinned Node image and the two libraries it links. The Node image
# adds npm, npx, corepack, yarn, the headers and an entrypoint on top of that; a `rm` in a later layer would not make the image
# smaller, so they are left out here (issue 2856). The Alpine version is the one of the Node image.
FROM alpine:3.25@sha256:69447917796609cfd4bc55d0e4989e311549510ca3c5ee4eb768e25dce5f78bc
# Fixed Alpine packages arrive even when the upstream image is not rebuilt yet (issue 2849). uid 1000 `node` as in the Node image.
RUN apk upgrade --no-cache \
    && apk add --no-cache libstdc++ \
    && addgroup -g 1000 node && adduser -u 1000 -G node -s /bin/sh -D node
COPY --link --from=native /usr/local/bin/node /usr/local/bin/node
WORKDIR /srv/app
COPY --link --from=native /srv/native/node_modules node_modules
COPY --link --from=build /srv/app/packages/api/dist packages/api/dist
COPY --link --from=build /srv/app/packages/db/dist packages/db/dist
COPY --link packages/db/migrations packages/db/migrations
# The versioned catalog seeds (US-BES-12): the migrate one-shot applies them after the schema (kernel/migrate-cli.ts, CATALOG_SEED).
COPY --link packages/db/seeds packages/db/seeds
# The MCP realm setup (keycloak-mcp service): no file reads, one script with its two modules.
COPY --link config/deploy/keycloak/mcp /mcp
# The realm settings job (keycloak-realm service, US-QS-32, #2881): its script reads the realm file one folder up, so the file
# sits at /pflanzendex-realm.json next to /realm, as in the repo (keycloak/realm/job.mjs reads ../pflanzendex-realm.json).
COPY --link config/deploy/keycloak/realm /realm
COPY --link config/deploy/keycloak/pflanzendex-realm.json /pflanzendex-realm.json
ARG GIT_SHA=unknown
ARG APP_VERSION=unknown
# OCI image labels (issue 2520). The licence is not an SPDX identifier, so none is set.
LABEL org.opencontainers.image.title="PflanzenDex API" \
      org.opencontainers.image.description="PflanzenDex API: Hono HTTP API, MCP endpoint and background jobs" \
      org.opencontainers.image.source="https://github.com/PflanzenDex/PflanzenDex" \
      org.opencontainers.image.version="$APP_VERSION" \
      org.opencontainers.image.revision="$GIT_SHA"
ENV NODE_ENV=production GIT_SHA=$GIT_SHA APP_VERSION=$APP_VERSION PORT=3000
USER node
EXPOSE 3000
WORKDIR /srv/app/packages/api
CMD ["node", "dist/main.mjs"]
