# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# Tailscale node image of the Funnel names (TE-03, TE-21, docker-compose.funnel.yml): the pinned Tailscale image with the
# serve config baked in at /config/serve.json (TS_SERVE_CONFIG). Build context is `app/`. Base image pinned to an exact
# version and a digest (#761). The node keeps its state in its own volume, not in the image.
FROM tailscale/tailscale:v1.106.5@sha256:9119cc18a8d35d208f30dab95072c4311516c05f2419bc58b6f380008d10b387
# Fixed Alpine packages arrive even when the upstream image is not rebuilt yet (issue 2849).
RUN apk upgrade --no-cache
# The node runs as uid 65532 (docker-compose.funnel.yml, #2872). A new named volume copies the owner and mode of this
# directory, so the state directory is owned by that user from the first start, without a root step at run time.
RUN mkdir -p /var/lib/tailscale && chown 65532:65532 /var/lib/tailscale && chmod 0700 /var/lib/tailscale
COPY --link config/deploy/docker/tailscale/serve.json /config/serve.json
