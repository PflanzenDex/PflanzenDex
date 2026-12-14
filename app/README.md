---
topic: the app root of the monorepo: package.json, pnpm-lock.yaml, eslint.config.js, packages, tools and config
why: one pnpm workspace; ESLint finds its config only in this folder
expect: 9
---

# app

The TypeScript monorepo: the workspace packages in `packages/`, the tools in `tools/` and the configuration in `config/`. It holds at most 8 units plus this README; the limit is in this manifest (FR-QG-21).

## Tooling: pnpm + Turborepo

- **Package manager:** pnpm 12.29.0, pinned by `packageManager` in `package.json`. The lock file is `pnpm-lock.yaml`; the workspace file `pnpm-workspace.yaml` holds the packages, the shared versions (`catalog:`) and the build allowlist. Dependencies are strict: a package imports only what it declares, and nothing is hoisted publicly.
- **Task runner:** Turborepo 2.11.14, a root `devDependency`. `turbo.json` caches `typecheck`, `test` and `build` in `app/.cache/turbo` (gitignored). Telemetry is off and there is no remote cache.
- **Entry point:** `make setup` installs the dependencies and the git hooks. Run `pnpm run <script>` for the scripts of this folder.
- **Measurements** (devbox, arm64, Node 26, pnpm 12.29.0, Turborepo 2.11.14):
  - cold `pnpm install` with a near-empty store: 28.7 s; warm relink with the store present: 1.7 s.
  - `node_modules` after install: 858 MB with npm, 922 MB with pnpm (`du -sm`; pnpm's virtual store holds the same packages, the gain is strictness, not size).
  - `turbo run typecheck test --filter=@pflanzendex/core`: cold 17.9 s (core tests 16.7 s); unchanged inputs: 46 ms, `FULL TURBO`, all tasks from the cache.
- **Decision record:** `docs/adr/0021-pnpm-and-turborepo.md`.
