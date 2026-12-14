// The shape of the sheet register and of its baseline (FX-41, issue 2748): the fields each entry must have, the allowed
// classes and FX-41 steps, and the rules that a read layer never enters the register. Pure: returns the error texts.
export const TASK_CLASSES = ["fill-in", "pick", "filter", "confirm"];
export const STEPS = [
  "foundation",
  "plant page",
  "today lists",
  "collection",
  "wishes and devices",
  "friends",
  "account",
  "operator and review",
  "unassigned",
];
// layer: a read layer; blank-photo-link: a photo that opens in a new tab (debt, F-0045); nested-layer: the counted nested
// layers of a task sheet (debt, SR-3). Only the nested-layer entries carry a count.
export const BASELINE_KINDS = ["layer", "blank-photo-link", "nested-layer"];

const isText = (v) => typeof v === "string" && v.length > 0;
const isList = (v) => Array.isArray(v);

// One error text for each field that an entry lacks or gets wrong.
function layerErrors(e, i) {
  const at = `sheet-layers.json layers[${i}]`;
  const errors = [];
  if (!isText(e.id)) errors.push(`SR-9 ${at}: id is missing`);
  if (!isText(e.destination)) errors.push(`SR-9 ${at}: destination is missing`);
  if (!isText(e.file)) errors.push(`SR-9 ${at}: file is missing`);
  if (e.class === "read") {
    errors.push(
      `SR-9 ${at}: a read layer is not registered; it belongs in the baseline (only shrinks, FX-41)`,
    );
  } else if (!TASK_CLASSES.includes(e.class)) {
    errors.push(`SR-9 ${at}: class must be one of ${TASK_CLASSES.join(", ")}`);
  }
  if (!isText(e.endsWith))
    errors.push(`SR-9 ${at}: endsWith (the control that ends the task) is missing`);
  return errors;
}

// The file that holds each list (issue 2893): the exception list stays in the gate file, the task sheets are in config/ui.
const FILE_OF = {
  layers: "sheet-layers.json",
  dynamic: "sheet-layers.json",
  externalLinks: "sheet-register.json",
};

/** Errors of the joined register (`layers` and `dynamic` from sheet-layers.json, `externalLinks` from sheet-register.json). */
export function registerShapeErrors(register) {
  if (!register || typeof register !== "object")
    return ["SR-9 the sheet register is not an object"];
  const errors = [];
  for (const key of ["layers", "externalLinks", "dynamic"]) {
    if (!isList(register[key])) errors.push(`SR-9 ${FILE_OF[key]}: ${key} is not a list`);
  }
  (register.layers ?? []).forEach((e, i) => errors.push(...layerErrors(e, i)));
  (register.externalLinks ?? []).forEach((e, i) => {
    if (!isText(e.file) || !isText(e.reason))
      errors.push(`SR-9 sheet-register.json externalLinks[${i}]: file and reason are required`);
  });
  (register.dynamic ?? []).forEach((e, i) => {
    const ok =
      isText(e.file) &&
      isText(e.expression) &&
      isList(e.ids) &&
      e.ids.length > 0 &&
      isText(e.reason);
    if (!ok)
      errors.push(
        `SR-9 sheet-layers.json dynamic[${i}]: file, expression, ids and reason are required`,
      );
  });
  return errors;
}

/** Errors of the baseline file (`maxEntries` and `entries`). */
export function baselineShapeErrors(baseline) {
  if (!baseline || typeof baseline !== "object")
    return ["SR-9 sheet-register-baseline.json is not an object"];
  const errors = [];
  if (!Number.isInteger(baseline.maxEntries) || baseline.maxEntries < 0)
    errors.push("SR-9 baseline: maxEntries is not a count");
  if (!isList(baseline.entries)) return [...errors, "SR-9 baseline: entries is not a list"];
  baseline.entries.forEach((e, i) => {
    const at = `baseline entries[${i}]`;
    if (!BASELINE_KINDS.includes(e.kind))
      errors.push(`SR-9 ${at}: kind must be ${BASELINE_KINDS.join(" or ")}`);
    if (!isText(e.id) || !isText(e.file)) errors.push(`SR-9 ${at}: id and file are required`);
    if (!STEPS.includes(e.step)) errors.push(`SR-9 ${at}: step must be one of ${STEPS.join(", ")}`);
    const countOk = e.count === undefined || (Number.isInteger(e.count) && e.count > 0);
    if (!countOk) errors.push(`SR-9 ${at}: count must be a whole number above 0 when it is given`);
  });
  return errors;
}
