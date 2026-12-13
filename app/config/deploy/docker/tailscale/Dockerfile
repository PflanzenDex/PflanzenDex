# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# Tailscale node image of the Funnel names (TE-03, TE-21, docker-compose.funnel.yml): the pinned Tailscale image with the
# serve config baked in at /config/serve.json (TS_SERVE_CONFIG). Build context is `app/`. Base image pinned to an exact
# version and a digest (#761). The node keeps its state in its own volume, not in the image.
FROM tailscale/tailscale:v1.104.7@sha256:72c1e19e0aedca96b8533bbb0b4368564410ff20b17e53b804eb6c1f04a31be4
# Fixed Alpine packages arrive even when the upstream image is not rebuilt yet (issue 2849).
RUN apk upgrade --no-cache
COPY --link config/deploy/docker/tailscale/serve.json /config/serve.json
