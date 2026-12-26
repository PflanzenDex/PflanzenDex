import js from "@eslint/js";
import globals from "globals";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import fs from "node:fs";
import { matchesGlob } from "node:path";
import sonarjs from "eslint-plugin-sonarjs";
import security from "eslint-plugin-security";
import { walkCode, hasMarker } from "./tools/check/code/check-boundaries.mjs";
import uiText from "./tools/check/code/ui-text/eslint-ui-text.mjs";
import { constantsConfigs } from "./tools/check/code/constants/constants-config.mjs";
import pluginQuery from "@tanstack/eslint-plugin-query";
import reactHooks from "eslint-plugin-react-hooks";
import storybook from "eslint-plugin-storybook";
import { layoutDistanceConfig } from "./tools/check/code/design-system/eslint-layout-distances.mjs";

// Files with `MAX_LINES_IGNORE: <reason>` in their first 5 lines are exempt from max-lines (US-QG-03).
// Thresholds live once in quality-limits.json (FR-QG-16); per-area overrides are merged over `default`.
const limits = JSON.parse(
  fs.readFileSync(new URL("./config/gates/quality-limits.json", import.meta.url), "utf8"),
);
const rulesFor = (l) => ({
  complexity: ["error", l.complexity],
  "sonarjs/cognitive-complexity": ["error", l.cognitiveComplexity],
  "max-lines": ["error", { max: l.maxLines }],
  "max-lines-per-function": [
    "error",
    { max: l.maxLinesPerFunction, skipBlankLines: true, skipComments: true },
  ],
  "max-depth": ["error", l.maxDepth],
  "max-params": ["error", l.maxParams],
});
const areaOverrides = Object.entries(limits.overrides).map(([glob, o]) => ({
  files: [glob],
  rules: rulesFor({ ...limits.default, ...o }),
}));

// Ratchet baseline (FR-QG-17): known violations may not get worse. A baselined file is allowed up to its recorded
// value per rule; tools/check/quality/gates/check-baseline.mjs runs with QUALITY_BASELINE=off and verifies the list is exact.
const baseline =
  process.env.QUALITY_BASELINE === "off"
    ? []
    : JSON.parse(
        fs.readFileSync(
          new URL("./config/gates/baselines/quality-baseline.json", import.meta.url),
          "utf8",
        ),
      ).entries;
const baselineOverrides = [...new Set(baseline.map((e) => e.file))].map((file) => {
  const own = baseline.filter((e) => e.file === file);
  const area = areaOverrides.find((a) => matchesGlob(file, a.files[0]));
  const current = area?.rules ?? rulesFor(limits.default);
  const rules = {};
  for (const rule of new Set(own.map((e) => e.rule))) {
    const value = Math.max(...own.filter((e) => e.rule === rule).map((e) => e.value));
    rules[rule] = [
      "error",
      rule === "max-lines-per-function" ? { ...current[rule][1], max: value } : value,
    ];
  }
  return { files: [file], rules };
});

// UI texts come from message tables (FR-QG-26, QG-C8); no file has an allowance (issue 2944). Tests, stories and the
// story harness hold sample data, not UI texts.
const uiTextFiles = ["packages/web/src/**/*.ts", "packages/web/src/**/*.tsx"];
const uiTextIgnores = [
  "**/*.test.ts",
  "**/*.test.tsx",
  "**/*.stories.tsx",
  "packages/web/src/app/stories/harness/**",
  "packages/web/src/app/stories/data/**",
  "packages/web/src/app/stories/screens/**",
  "packages/web/src/shared/testing/test-setup/**",
];
// Plain .ts modules that only tests and stories load: helpers, fakes, play functions and what they measure, and the list
// of retired words that a test compares the message tables with. They hold sample data or search terms (issue 3038).
const uiTextTestModules = [
  "packages/web/src/**/*{.,-}test-helpers.ts",
  "packages/web/src/**/*-fake.ts",
  "packages/web/src/**/*.play.ts",
  "packages/web/src/shared/patterns/elements/swipe-card/decision-row/decision-row.measure.ts",
  "packages/web/src/shared/testing/**/*.ts",
  "packages/web/src/shared/lib/text-rules/term-table.ts",
];

// Files with `COMPLEXITY_IGNORE: <reason>` in the first 5 lines are exempt from the function metric rules (US-QG-08).
const complexityIgnored = walkCode("packages")
  .filter((f) => hasMarker(fs.readFileSync(f, "utf8"), "COMPLEXITY_IGNORE"))
  .map((f) => f.split("\\").join("/"));

const maxLinesIgnored = walkCode("packages")
  .filter((f) => hasMarker(fs.readFileSync(f, "utf8"), "MAX_LINES_IGNORE"))
  .map((f) => f.split("\\").join("/"));

// Thresholds (starting values, assumptions; E-15): file length ≤ 200, complexity ≤ 15, in `core` ≤ 10.
// Local-date handling (NFR-08): UTC slicing of ISO strings yields the wrong day around midnight (US-QG-05, D4/B-01).
const utcDateSlice = (method, args) =>
  `CallExpression[callee.property.name='${method}'][callee.object.callee.property.name='toISOString']${args}`;
const noUtcDateSlice = ["slice", "substring", "substr"].map((m) => ({
  selector: utcDateSlice(m, "[arguments.0.value=0][arguments.1.value=10]"),
  message:
    "Do not derive a calendar date via toISOString().slice(0, 10): that is the UTC day. Use the local-date helpers (NFR-08).",
}));
export default defineConfig([
  { ignores: ["**/dist/**", "**/node_modules/**", "**/coverage/**", "**/.lighthouseci/**"] },
  js.configs.recommended,
  tseslint.configs.strict,
  // QG-S3: security rules at error level. detect-object-injection is off: it flags every `obj[key]` and is
  // known for false positives in typed code (E-16: revisit with Semgrep after R1).
  {
    ...security.configs.recommended,
    rules: {
      ...Object.fromEntries(
        Object.keys(security.configs.recommended.rules).map((r) => [r, "error"]),
      ),
      "security/detect-object-injection": "off",
    },
  },
  // Scripts and tests build file paths from trusted constants and temp dirs.
  {
    files: ["tools/**", "config/**", "eslint.config.js", "**/*.test.ts", "**/*.test.mjs"],
    rules: { "security/detect-non-literal-fs-filename": "off" },
  },
  {
    plugins: { sonarjs },
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: { ...rulesFor(limits.default), "no-restricted-syntax": ["error", ...noUtcDateSlice] },
  },
  ...areaOverrides,
  {
    files: ["**/*.test.ts", "**/*.test.tsx", "**/*.test.mjs"],
    rules: {
      "max-lines": "off",
      "max-lines-per-function": "off",
      "max-params": "off",
      "sonarjs/cognitive-complexity": "off",
    },
  },
  ...baselineOverrides,
  {
    files: uiTextFiles,
    ignores: [...uiTextIgnores, ...uiTextTestModules],
    plugins: { "ui-text": uiText },
    rules: { "ui-text/no-literal-text": "error" },
  },
  // Pages set no distance between blocks; the layout parts do (SG-SHAPE-07, issue 3121). hooks-baseline.json lists what
  // is left to convert: a temporary work list, not exceptions.
  layoutDistanceConfig(uiTextIgnores),
  ...constantsConfigs,
  ...(maxLinesIgnored.length ? [{ files: maxLinesIgnored, rules: { "max-lines": "off" } }] : []),
  ...(complexityIgnored.length
    ? [
        {
          files: complexityIgnored,
          rules: {
            complexity: "off",
            "sonarjs/cognitive-complexity": "off",
            "max-lines-per-function": "off",
            "max-depth": "off",
            "max-params": "off",
          },
        },
      ]
    : []),
  // Hooks (issue 2512, US-QG-01): the two classic rules for web sources. The React Compiler rules stay off (owner decision
  // 2026-11-19); the exhaustive-deps hits are in config/gates/baselines/hooks-baseline.json,
  // the ESLint suppressions file that also holds the layout distances.
  {
    files: ["packages/web/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: { "react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "error" },
  },
  // TanStack Query (issue 2512, US-QG-01): the recommended rules of the web sources, with an empty baseline.
  ...pluginQuery.configs["flat/recommended"].map((config) => ({
    ...config,
    files: ["packages/web/src/**/*.{ts,tsx}"],
  })),
  // Storybook (issue 2512, US-QG-01): the recommended rules of the stories and csf-component for them. The main rule of
  // .storybook/main.ts is set here (the recommended glob is relative to app/); rules-of-hooks is off for stories, .storybook and the story frame.
  ...storybook.configs["flat/recommended"],
  {
    files: ["**/*.stories.@(ts|tsx|js|jsx|mjs|cjs)"],
    rules: { "storybook/csf-component": "error" },
  },
  {
    files: ["packages/web/.storybook/main.ts"],
    rules: {
      "storybook/no-uninstalled-addons": [
        "error",
        { packageJsonLocation: "packages/web/package.json" },
      ],
    },
  },
  {
    files: ["**/*.stories.tsx", "packages/web/{.storybook,src/shared/testing/story-frame}/*.tsx"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
]);
