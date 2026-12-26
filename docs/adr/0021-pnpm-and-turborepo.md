# 0021 · pnpm with strict dependencies and Turborepo task caching for the app monorepo

- **Status:** accepted by the project owner for issue #2864 (the owner decided the tools); recorded here with the measurements. Not yet merged, see PR #2868.
- **Story:** issue #2864 (tooling; no user story). It touches the Docker build of TE-21 (ADR 0020): the build stages install with pnpm, the runtime stages carry no package manager.
- **Tracking:** issue #2864, PR #2868

## Context

The app monorepo (`app/`) ran on npm workspaces. Four problems came with that setup:

- npm hoists the dependencies of all workspaces into one `node_modules`. A package could import a module it does not declare, because the module sat in the hoisted folder. Such an import worked on the developer machine and broke only when the hoisting changed.
- Every gate ran every task from scratch. `make ci` runs the typecheck and the test suites of all packages, and an unchanged package paid for the full run again.
- The Docker build stages and the setup action had to find the npm version and the npm lock file on each run. Node 26 on the devbox ships no `corepack` binary, so the version of the package manager was not pinned by the toolchain.
- The npm lock file held a copy of the npm CLI's own bundled `tar` package. That copy is outside the dependency graph of the app, but the audit read it.

## Decision

1. **pnpm 12.29.0 is the package manager.** The root `package.json` pins it with `packageManager` and `engines.pnpm`. The lock file is `app/pnpm-lock.yaml` (lock file version 9.0, imported from the npm lock with `pnpm import`). The install runs with `--frozen-lockfile` in CI and in the Docker build.
2. **Strict dependencies.** pnpm uses the isolated linker: a package sees only the modules it declares. Public hoisting and shamefully hoisting stay off. An import that a package does not declare fails at the import, not on a later install. Versions shared by several packages live in `app/pnpm-workspace.yaml` as catalog entries (`catalog:`).
3. **Turborepo runs the tasks and caches the results.** Turborepo 2.11.14 is a root `devDependency`. `app/turbo.json` names three cached tasks (`typecheck`, `test`, `build`), the dependency order (`dependsOn: ["^task"]`) and the environment that enters the hash (`VITE_*` for the build). The global inputs are the root tsconfig, the lock file and the workspace file. The cache lives in `app/.cache/turbo` (`--cache-dir`), which is gitignored. Telemetry is off. There is no remote cache: the cache is local to the machine that runs the task.
4. **The Docker build stages use pnpm.** The api and edge images install the packages with pnpm in the build stage. Their runtime stages copy the built output only. The api runtime image carries no package manager (#2859). The images of keycloak, tailscale and db-init have no npm code and do not change.
5. **The entry point stays.** `make setup` installs the dependencies and the git hooks. The `npm run` scripts of the app became `pnpm run` scripts, and the `node ../../node_modules/@typescript/native/bin/tsc` call stays as it was.

## Alternatives

| Option                                                       | Verdict                                                                                                                                                                                 |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep npm workspaces                                          | Rejected: hoisting lets a package import what it does not declare, and no task cache exists. The npm lock also carries the npm CLI's bundled `tar`, which the audit reads.             |
| Nx 24.1.1                                                    | Not installed; measured in the registry only. Its package is 22.6 MB unpacked with 89 direct dependencies, and it adds a project graph, plugins and a daemon. Turborepo needs one config file. |
| Turborepo with npm, without pnpm                             | Rejected: npm does not isolate the dependencies, so the strictness goal stays open.                                                                                                     |
| pnpm without a task runner                                   | Rejected: the workspace filters would run every task again on each push. The cache is the reason for the task runner.                                                                  |
| Turborepo 2.11.14 with pnpm 12.29.0 (chosen)                 | Turborepo is 0.8 MB of JavaScript plus a 57.6 MB platform binary (linux-arm64, unpacked), with one config file and no plugin. pnpm gives the strict linker and the catalogs.           |

## Consequences

- **Audit coverage changes.** `pnpm audit` reads the lock file. The `tar` copy bundled inside the npm CLI is no longer in the lock, so the 19 entries of `app/config/gates/audit-allowlist.json` that name it report "no longer appears" (a hint, not a failure). An advisory in a bundled package would then not show up. The owner decides whether those entries are removed or kept as they are. `make audit` runs in the nightly and the release workflows, not in the pre-push hook.
- **The app root gains two files.** `pnpm-workspace.yaml` and `turbo.json` sit next to `package.json` and `pnpm-lock.yaml`, so the root holds one more unit. The manifest of `app/README.md` allows seven units; the new count needs the owner's decision, because raising the limit is growth (US-QG-09).
- **pnpm is installed by npm, not by corepack.** Node 26 on the devbox ships no `corepack` binary, so the setup action and the Docker build install pnpm with `npm install -g "pnpm@…"` at the pinned version.
- **The cache is local.** A cache hit happens on the same machine only. Remote caching needs a decision about the cache store and its trust, and it is not in this scope.
- **A peer warning stays.** `pnpm peers check` reports a missing peer of `@typescript/native`. It was there under npm and is not changed by this ADR.
- **Historical records keep npm.** The records under `docs/records/` and the spikes keep the commands as they were run. Only the live guides, the specs and the tools name pnpm.
