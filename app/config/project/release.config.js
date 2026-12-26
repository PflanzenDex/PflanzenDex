// Release (US-DEV-06, FR-QG-14, QG-R1): SemVer from Conventional Commits, only on `main`, only after a green CI.
// Result: git tag `vX.Y.Z` and a GitHub release with notes. Nothing is committed back to `main`
// (rulesets block direct pushes; the version comes from the tag, ADR 0002).

import { fileURLToPath } from "node:url";

// `0.x` until the first release for outside users (stage 2): a breaking change only bumps the minor version.
// Remove this rule in a dedicated PR to release 1.0.0.
const BEFORE_1_0 = [{ breaking: true, release: "minor" }];

// The preset hides a type with `effect: "hidden"` since version 10; it ignores the older `hidden: true` (issue 3294).
const SECTIONS = [
  { type: "feat", section: "Features" },
  { type: "fix", section: "Bug fixes" },
  { type: "perf", section: "Performance" },
  { type: "revert", section: "Reverts" },
  { type: "refactor", section: "Refactoring", effect: "hidden" },
  { type: "docs", section: "Documentation", effect: "hidden" },
  { type: "test", section: "Tests", effect: "hidden" },
  { type: "build", section: "Build", effect: "hidden" },
  { type: "ci", section: "CI", effect: "hidden" },
  { type: "chore", section: "Chores", effect: "hidden" },
  { type: "style", section: "Style", effect: "hidden" },
];

export default {
  // Fixed instead of derived from the local `origin`: local remote URLs differ between machines.
  repositoryUrl: "https://github.com/PflanzenDex/PflanzenDex.git",
  branches: ["main"],
  tagFormat: "v${version}",
  plugins: [
    [
      "@semantic-release/commit-analyzer",
      {
        preset: "conventionalcommits",
        // `docs:`, `chore:`, `ci:` etc. trigger no release (FR-DEV-09). Renovate opens runtime dependency updates
        // as `fix(deps)` (patch release) and tooling updates as `chore(deps)` (no release).
        releaseRules: BEFORE_1_0,
      },
    ],
    // US-DEV-06, FR-DEV-07: the notes of semantic-release's generator within GitHub's length limit (issue 3294), then the data
    // state of the catalog and the tree. An absolute path: semantic-release resolves relative plugin paths from the app
    // folder, knip from this file.
    [
      fileURLToPath(new URL("../../../tools/release/release-notes.mjs", import.meta.url)),
      { preset: "conventionalcommits", presetConfig: { types: SECTIONS } },
    ],
    [
      "@semantic-release/github",
      { successCommentCondition: false, failCommentCondition: false, releasedLabels: false },
    ],
  ],
};
