# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# Tailscale node image of the Funnel names (TE-03, TE-21, docker-compose.funnel.yml): the pinned Tailscale image with the
# serve config baked in at /config/serve.json (TS_SERVE_CONFIG). Build context is `app/`. Base image pinned to an exact
# version and a digest (#761). The node keeps its state in its own volume, not in the image.
FROM tailscale/tailscale:v1.104.4@sha256:ed6480b33c6eb67c9cbd203ed42b9fb57e361986725b6856def71b7a3d9e276c
COPY --link config/deploy/docker/tailscale/serve.json /config/serve.json
