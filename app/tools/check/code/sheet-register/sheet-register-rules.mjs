// The rules that tie the layer sites of the web app to the register and the baseline (FX-41, issue 2748). Pure: the caller
// gives the sites and the two files, the result is the list of error texts. Codes: SR-1 a layer the register does not name,
// SR-2 an id that cannot be read, SR-3 a task sheet with a nested layer, SR-4 a photo or in-app link that opens in a new tab,
// SR-5 an external link that is not listed, SR-6 the baseline count, SR-7 a stale baseline entry, SR-8 a stale register
// entry, SR-10 a duplicate or a stale dynamic declaration, SR-12 a stale external link. SR-9 (shape) is in shape.mjs.
import { nestingFindings } from "./sheet-register-nesting.mjs";
import { idMatches, SHEET_TAGS } from "./sheet-register-sites.mjs";

const isSheet = (site) => SHEET_TAGS.has(site.kind);
const where = (site) => `${site.rel}:${site.line}`;
const textOf = (v) => (v.t === "pre" ? `${v.v}…` : v.v);

// The values of a site with the ids its `dynamic` declaration gives for each unknown value (the declared place is used).
export function declaredValues(site, dynamic, used) {
  const hit = dynamic.findIndex((d) => d.file === site.rel && d.expression === site.expr);
  if (hit < 0) return site.values;
  used.add(hit);
  const declared = dynamic[hit].ids.map((id) =>
    id.endsWith("*") ? { t: "pre", v: id.slice(0, -1) } : { t: "str", v: id },
  );
  return site.values.flatMap((v) => (v.t === "unk" ? declared : [v]));
}

// The entries of the register and of the baseline, each with the label that the messages name it by.
export function layerEntries(register, baseline) {
  const fromRegister = register.layers.map((e, i) => ({
    origin: "register",
    id: e.id,
    file: e.file,
    label: `sheet-register.json layers[${i}] ${e.id} (${e.file})`,
  }));
  const fromBaseline = baseline.entries
    .filter((e) => e.kind === "layer")
    .map((e) => ({
      origin: "baseline",
      id: e.id,
      file: e.file,
      label: `baseline ${e.id} (${e.file})`,
    }));
  return [...fromRegister, ...fromBaseline];
}

function notRegistered(site, v) {
  if (isSheet(site)) {
    return `SR-1 ${where(site)}: layer \`${textOf(v)}\` has no entry for ${site.rel}: a task sheet needs an entry in sheet-register.json; a read layer may not be added, its topic is a pushed page (FX-41)`;
  }
  return `SR-1 ${where(site)}: layer \`${textOf(v)}\` is opened here, but no entry in the register or the baseline names it`;
}

/** The errors of one site; the entries that a sheet of it renders are added to `usage.sheet`. */
export function siteErrors(site, entries, usage) {
  const errors = [];
  for (const v of site.values) {
    if (v.t === "unk") {
      errors.push(
        `SR-2 ${where(site)}: the id \`${site.expr}\` cannot be read statically (${v.why}); declare the ids it can take in sheet-register.json dynamic, with a reason`,
      );
      continue;
    }
    const hits = entries.filter(
      (e) => idMatches(v, e.id) && (!isSheet(site) || e.file === site.rel),
    );
    if (hits.length === 0) errors.push(notRegistered(site, v));
    if (isSheet(site)) for (const h of hits) usage.sheet.add(h);
  }
  return errors;
}

/** Two entries with the same id and file (in one list or in both): an entry is listed once (SR-10). */
export function duplicateErrors(entries) {
  const seen = new Map();
  const errors = [];
  for (const e of entries) {
    const key = `${e.id}\u0000${e.file}`;
    if (seen.has(key))
      errors.push(`SR-10 ${e.label}: listed twice (${seen.get(key)} and ${e.origin})`);
    else seen.set(key, e.origin);
  }
  return errors;
}

/** The entries that no sheet of their file renders: a read layer that is gone, moved or now a task, or a task without it. */
export const staleEntries = (entries, usage) => entries.filter((e) => !usage.sheet.has(e));

export function staleMessage(e) {
  return e.origin === "register"
    ? `SR-8 ${e.label}: no sheet renders it in that file; fix the file or remove the entry`
    : `SR-7 ${e.label}: no sheet renders it in that file (gone, moved or now a task): remove the baseline entry`;
}

// The nested layers of one task entry, read from each of its sheets (the sheet's own id is its entry id).
function findingsOf(e, sites, cx) {
  return sites
    .filter(
      (s) =>
        isSheet(s) && s.element && s.rel === e.file && s.values.some((v) => idMatches(v, e.id)),
    )
    .flatMap((s) => nestingFindings(s.element, e.id, cx));
}

// The nested layers of every task sheet (SR-3). A counted debt (`nested-layer`, baseline) allows its count; more is an error
// and fewer is stale (SR-7: lower the count, or remove the entry when none is left). `nested` is { debt, used }: the
// nested-layer entries of the baseline and the set that records the entries a task names.
export function nestingErrors(register, sites, cx, nested) {
  const errors = [];
  for (const e of register.layers) {
    if (e.class === "read") continue;
    const found = findingsOf(e, sites, cx);
    const debt = nested.debt.find((d) => d.id === e.id && d.file === e.file);
    const allowed = debt?.count ?? 0;
    if (debt) nested.used.add(debt);
    if (found.length > allowed) {
      errors.push(...found.map((f) => `SR-3 ${f.rel}:${f.line}: task sheet ${e.id} ${f.why}`));
    } else if (found.length < allowed) {
      const what = found.length === 0 ? "remove the entry" : `lower its count to ${found.length}`;
      errors.push(
        `SR-7 baseline nested-layer ${e.id} (${e.file}): ${allowed} nested layer(s) in the baseline, ${found.length} left: ${what}`,
      );
    }
  }
  return errors;
}

/** A nested-layer debt that no task entry of its file names (SR-7). */
export function nestedStaleErrors(nestedDebt, usage) {
  return nestedDebt
    .filter((d) => !usage.nested.has(d))
    .map(
      (d) =>
        `SR-7 baseline nested-layer ${d.id} (${d.file}): no task sheet of that id in that file: remove the entry`,
    );
}

// A `dynamic` declaration must name a site, and its ids must be entries (SR-10).
export function dynamicErrors(dynamic, used, entries) {
  const errors = [];
  dynamic.forEach((d, i) => {
    if (!used.has(i))
      errors.push(
        `SR-10 sheet-register.json dynamic[${i}] (${d.file} ${d.expression}): no layer site has this expression; remove it`,
      );
    for (const id of d.ids) {
      if (!entries.some((e) => e.id === id))
        errors.push(
          `SR-10 sheet-register.json dynamic[${i}]: id ${id} is in neither the register nor the baseline`,
        );
    }
  });
  return errors;
}
