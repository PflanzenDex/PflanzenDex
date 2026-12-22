// Strict check for literal UI texts (FR-QG-26, QG-C8; FR-QG-17 applied to the message tables). Every UI text lives in a
// message table, so no file has an allowance (issue 2944). The check fails when
//   UT-1  a file has a literal UI text. Move it into the feature's *.de.json and read it through texts().
// ESLint (rule ui-text/no-literal-text, eslint.config.js) reports the same literals with their line in `lint`.
import { lintFindings } from "../../quality/gates/eslint-shared.mjs";
import { isEntryPoint } from "../../shared/entry-point.mjs";

export const RULE = "ui-text/no-literal-text";
const SOURCES = ["packages/web/src"];

// Pure check: `counts` maps a file (relative to app/) to its number of literal UI texts.
export function checkUiText(counts) {
  return [...counts]
    .filter(([, count]) => count > 0)
    .map(([file, count]) => `UT-1 ${file}: ${count} literal UI text(s), none are allowed`);
}

async function currentCounts() {
  const counts = new Map();
  for (const { file, messages } of await lintFindings({ dirs: SOURCES, rules: [RULE] })) {
    const n = messages.filter((m) => m.ruleId === RULE).length;
    if (n) counts.set(file, n);
  }
  return counts;
}

if (isEntryPoint(import.meta.url)) {
  const errors = checkUiText(await currentCounts());
  if (errors.length) {
    console.error(errors.join("\n"));
    console.error("UI text check failed (FR-QG-26). Move texts into the feature's *.de.json.");
    process.exit(1);
  }
  console.log("ui-text: no literal UI text.");
}
