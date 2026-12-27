# 0028 · Technology and hosting

- **Status:** accepted by the project owner on 2026-12-27 (issue #20). Most parts were decided on 2026-10-03, hosting on 2026-11-06 (issue #40).
- **Decision record:** E-01 in `docs/specs/product/16-releases-and-decisions.md`
- **Refs:** ADR [0003](0003-modulith.md) (modulith), ADR [0006](0006-vite-spa-pwa-capacitor.md) (web runtime, E-21), R-01, R-11

## Context

E-01 was partly decided. React was still marked as a proposal, although the web app uses it. The choice of a rented hosting provider was deferred.

## Decision

1. The stack is TypeScript in a monorepo, with a `core` without I/O.
2. The database is PostgreSQL with session-variable rules. The job queue runs on PostgreSQL too.
3. The web app uses React (Vite, PWA).
4. The Pokédex build is TypeScript in `core`. There is no Python job (owner decision 2026-11-05).
5. Hosting stays on own hardware with Docker. No rented provider is chosen.

## Consequences

- E-01 blocks nothing any more.
- Availability, reachability and the off-site backup stay with the team (R-11).
- Production is set up closer to launch (issue #40).
