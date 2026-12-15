// Step eslint-shared of `make gates` (US-QG-01): the one ESLint pass of the gates (issue 2921). It runs every rule with
// the baseline switches off. It writes the findings of the metric, constants and ui-text rules to the file named by
// GATES_ESLINT_RESULTS, where the baseline, constants and ui-text checks read them and decide. For every other rule it
// gives the verdict that step `lint` gave before: it fails on each error that hooks-baseline.json does not suppress and on
// each unused suppression. `make lint` by hand and the pre-commit hook still run the ESLint CLI.
import fs from "node:fs";
import { METRIC_RULES } from "./check-baseline.mjs";
import { RULES as CONSTANT_RULES } from "../../code/constants/check-constants.mjs";
import { RULE as UI_TEXT_RULE } from "../../code/ui-text/check-ui-text.mjs";
import { RESULTS_ENV, lintEverythingWithoutBaselines, splitPass } from "./eslint-shared.mjs";

const SUPPRESSIONS = new URL(
  "../../../../config/gates/baselines/hooks-baseline.json",
  import.meta.url,
);

const file = process.env[RESULTS_ENV];
if (!file) {
  console.error(`eslint-shared: ${RESULTS_ENV} must name the file to write; make gates sets it`);
  process.exit(2);
}
const rules = [...METRIC_RULES, ...Object.values(CONSTANT_RULES), UI_TEXT_RULE];
const suppressions = JSON.parse(fs.readFileSync(SUPPRESSIONS, "utf8"));
const pass = splitPass(await lintEverythingWithoutBaselines(["."]), {
  sharedRules: rules,
  suppressions,
});
fs.writeFileSync(file, `${JSON.stringify({ rules, files: pass.shared })}\n`);
const count = pass.shared.reduce((sum, result) => sum + result.messages.length, 0);
console.log(
  `eslint-shared: ${count} finding(s) in ${pass.shared.length} file(s) for baseline, constants and ui-text`,
);
const line = (m) => `${m.file}:${m.line}:${m.column} ${m.ruleId ?? "parse error"}: ${m.message}`;
for (const m of pass.warnings) console.log(`warning ${line(m)}`);
for (const m of pass.failures) console.error(`error ${line(m)}`);
for (const u of pass.unused)
  console.error(
    `error ${u.file}: ${u.count} unused suppression(s) of ${u.rule} in hooks-baseline.json; lower the count or remove the entry (pnpm exec eslint --prune-suppressions --suppressions-location config/gates/baselines/hooks-baseline.json)`,
  );
const failed = pass.failures.length + pass.unused.length;
console.log(
  `eslint-shared: lint ${failed === 0 ? "passed" : "FAILED"} (${pass.failures.length} error(s), ${pass.warnings.length} warning(s), ${pass.unused.length} unused suppression(s))`,
);
process.exitCode = failed === 0 ? 0 : 1;
