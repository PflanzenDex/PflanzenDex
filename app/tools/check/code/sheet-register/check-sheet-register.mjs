// Sheet register (FX-41, US-QS-32, issue 2748, rules SG-NAV-04, SG-NAV-05, SG-SHEET-01, SG-HEAD-04, SG-STATE-01, SG-STATE-04;
// findings F-0004, F-0045). Every `?sheet=` layer of the web app is an entry of config/ui/sheet-layers.json (a task: fill-in, pick,
// filter or confirm, with the control that ends it) or of the baseline (a read layer, which only shrinks); no task sheet nests
// another layer; no in-app photo or image opens in a new tab (F-0045). The check reads the TypeScript syntax (no browser, no
// type checker), so it runs in seconds. Usage:
//   node tools/check/code/sheet-register/check-sheet-register.mjs [--root <app dir>] [--write]
// `--write` removes the stale baseline entries and lowers maxEntries; it never adds an entry.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isEntryPoint } from "../../shared/entry-point.mjs";
import { buildIndex, readTexts } from "./reader/sheet-register-sources.mjs";
import { layerSites } from "./sheet-register-sites.mjs";
import { blankLinks, linkErrors } from "./sheet-register-links.mjs";
import { baselineShapeErrors, registerShapeErrors } from "./sheet-register-shape.mjs";
import {
  declaredValues,
  duplicateErrors,
  dynamicErrors,
  layerEntries,
  nestedStaleErrors,
  nestingErrors,
  siteErrors,
  staleEntries,
  staleMessage,
} from "./sheet-register-rules.mjs";

export const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const key = (kind, id, file) => `${kind}\u0000${id}\u0000${file}`;

// maxEntries is the exact count: it lowers with every removed entry and is never raised (SR-6).
function countErrors(baseline) {
  const count = baseline.entries.length;
  if (baseline.maxEntries === count) return [];
  return [
    `SR-6 baseline: it holds ${count} entries, maxEntries is ${baseline.maxEntries}: set maxEntries to ${count} (it only shrinks)`,
  ];
}

// The baseline entries that nothing uses, as keys (`--write` removes them). A nested-layer entry with a count left is
// lowered by hand, not removed (the count is judged), so only the entries that no task names are keys here.
function staleBaselineKeys(entries, usage, baseline) {
  const stale = staleEntries(entries, usage).filter((e) => e.origin === "baseline");
  const photo = baseline.entries.filter(
    (e) => e.kind === "blank-photo-link" && !usage.photo.has(e),
  );
  const nested = baseline.entries.filter((e) => e.kind === "nested-layer" && !usage.nested.has(e));
  return [
    ...stale.map((e) => key("layer", e.id, e.file)),
    ...photo.map((e) => key("blank-photo-link", e.id, e.file)),
    ...nested.map((e) => key("nested-layer", e.id, e.file)),
  ];
}

/**
 * The check over the texts of the web sources (relative paths as keys). Pure: no disk. Returns `errors` (one text each),
 * `summary` (the counts, null when the register or the baseline has a shape error) and `staleKeys` (the baseline entries
 * that nothing uses).
 */
export function checkSheetRegister({ texts, register, baseline }) {
  const shape = [...registerShapeErrors(register), ...baselineShapeErrors(baseline)];
  if (shape.length > 0) return { errors: shape, summary: null, staleKeys: [] };
  const index = buildIndex(texts);
  const cx = { index };
  const dynamicUsed = new Set();
  const sites = layerSites(index, cx).map((s) => ({
    ...s,
    values: declaredValues(s, register.dynamic, dynamicUsed),
  }));
  const entries = layerEntries(register, baseline);
  const usage = { sheet: new Set(), photo: new Set(), external: new Set(), nested: new Set() };
  const siteProblems = sites.flatMap((s) => siteErrors(s, entries, usage));
  const nestedDebt = baseline.entries.filter((e) => e.kind === "nested-layer");
  const links = blankLinks(index, cx);
  const errors = [
    ...siteProblems,
    ...duplicateErrors(entries),
    ...dynamicErrors(register.dynamic, dynamicUsed, entries),
    ...nestingErrors(register, sites, cx, { debt: nestedDebt, used: usage.nested }),
    ...nestedStaleErrors(nestedDebt, usage),
    ...linkErrors(links, register, baseline, usage),
    ...staleEntries(entries, usage).map(staleMessage),
    ...countErrors(baseline),
  ];
  return {
    errors,
    summary: summaryOf(register, baseline, sites, links),
    staleKeys: staleBaselineKeys(entries, usage, baseline),
  };
}

function summaryOf(register, baseline, sites, links) {
  const layers = baseline.entries.filter((e) => e.kind === "layer");
  const byStep = {};
  for (const e of layers) byStep[e.step] = (byStep[e.step] ?? 0) + 1;
  return {
    tasks: register.layers.length,
    reads: layers.length,
    debt: baseline.entries.length - layers.length,
    externalLinks: register.externalLinks.length,
    layerSites: sites.length,
    blankLinks: links.length,
    byStep,
  };
}

// The baseline without the stale entries, with maxEntries set to its count.
export function shrunkBaseline(baseline, staleKeys) {
  const drop = new Set(staleKeys);
  const entries = baseline.entries.filter((e) => !drop.has(key(e.kind, e.id, e.file)));
  return { ...baseline, maxEntries: entries.length, entries };
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/**
 * The register from its two files (issue 2893): `externalLinks` from the gate file config/gates/sheet-register.json (an exception
 * list, F-0045), `layers` and `dynamic` from config/ui/sheet-layers.json (no gate file). A list in the wrong file is an error, so
 * an exception cannot move out of the gate file. Pure.
 */
export function joinRegister(gate, layers) {
  const errors = [];
  for (const key of ["layers", "dynamic"])
    if (gate && key in gate)
      errors.push(`SR-9 sheet-register.json: ${key} belongs in config/ui/sheet-layers.json`);
  if (layers && "externalLinks" in layers)
    errors.push(
      "SR-9 sheet-layers.json: externalLinks belongs in the gate file config/gates/sheet-register.json (an exception list, F-0045)",
    );
  return {
    errors,
    register: {
      layers: layers?.layers,
      dynamic: layers?.dynamic,
      externalLinks: gate?.externalLinks,
    },
  };
}

function report(result) {
  if (result.errors.length === 0) {
    const s = result.summary;
    console.log(
      `sheet-register: ${s.tasks} task(s) in the register, ${s.reads} read layer(s) in the baseline, ${s.debt} debt entr(y/ies) (photo links, nested layers), ${s.externalLinks} external link file(s), ${s.layerSites} layer sites, ${s.blankLinks} blank-target links.`,
    );
    return 0;
  }
  console.error(result.errors.join("\n"));
  console.error(
    `sheet-register: ${result.errors.length} problem(s). FX-41: a read layer is a pushed page, a task sheet holds no other layer, and an in-app photo opens in the viewer (F-0045). Never raise the baseline to pass.`,
  );
  return 1;
}

function main(argv) {
  const at = argv.indexOf("--root");
  const root = at >= 0 ? path.resolve(argv[at + 1]) : APP_ROOT;
  const registerFile = path.join(root, "config/gates/sheet-register.json");
  const layersFile = path.join(root, "config/ui/sheet-layers.json");
  const baselineFile = path.join(root, "config/gates/baselines/sheet-register-baseline.json");
  const joined = joinRegister(readJson(registerFile), readJson(layersFile));
  if (joined.errors.length > 0) return report({ errors: joined.errors });
  const register = joined.register;
  const baseline = readJson(baselineFile);
  const result = checkSheetRegister({ texts: readTexts(root), register, baseline });
  if (argv.includes("--write")) {
    const next = shrunkBaseline(baseline, result.staleKeys);
    fs.writeFileSync(baselineFile, `${JSON.stringify(next, null, 2)}\n`);
    console.log(
      `sheet-register: removed ${result.staleKeys.length} stale baseline entr(y/ies) (${next.entries.length} left)`,
    );
    return report(checkSheetRegister({ texts: readTexts(root), register, baseline: next }));
  }
  return report(result);
}

if (isEntryPoint(import.meta.url)) process.exitCode = main(process.argv.slice(2));
