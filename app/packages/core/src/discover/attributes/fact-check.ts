// Checks one researched attribute value before it may be stored (DM-ENT-01, FR-ENT-04, US-KI-06): its type and range,
// a citable source, an https link, a free license and a retrieval date. Pure; the model and its types are in `attributes.ts`.
import {
  ATTRIBUTE_FIELD_GROWTH_SIZE,
  ATTRIBUTE_FIELD_HUMIDITY,
  ATTRIBUTE_FIELD_LIGHT_DESCRIPTION,
  ATTRIBUTE_FIELD_MIN_TEMPERATURE,
  ATTRIBUTE_FIELD_TOXIC_TO_PETS,
  ATTRIBUTE_FIELDS,
  ATTRIBUTE_LICENSES,
  ATTRIBUTE_SOURCES,
  LIGHT_DESCRIPTIONS,
  MIN_TEMPERATURE_RANGE,
  type AttributeCheck,
  type AttributeFact,
  type AttributeProblem,
} from "./attributes";

const SCALE = {
  humidity: ["low", "medium", "high"],
  growthSize: ["small", "medium", "large"],
  lightDescription: LIGHT_DESCRIPTIONS,
} as const;

function valueFits(field: unknown, value: unknown): boolean {
  if (
    field === ATTRIBUTE_FIELD_HUMIDITY ||
    field === ATTRIBUTE_FIELD_GROWTH_SIZE ||
    field === ATTRIBUTE_FIELD_LIGHT_DESCRIPTION
  )
    return (SCALE[field] as readonly unknown[]).includes(value);
  if (field === ATTRIBUTE_FIELD_MIN_TEMPERATURE)
    return (
      typeof value === "number" &&
      Number.isFinite(value) &&
      value >= MIN_TEMPERATURE_RANGE.min &&
      value <= MIN_TEMPERATURE_RANGE.max
    );
  return field === ATTRIBUTE_FIELD_TOXIC_TO_PETS && typeof value === "boolean";
}

function dateFits(d: unknown): boolean {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const parsed = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(d);
}

/** Longest image or source address of an attribute fact. */
const MAX_URL_LENGTH = 2000;
/** Shortest and longest species name of an attribute fact (characters, after trimming for the short bound). */
const MIN_SPECIES_LENGTH = 2;
const MAX_SPECIES_LENGTH = 160;

/** An https link with a host, without credentials or whitespace (no URL parser in `core`: it has no I/O or platform types). */
function urlFits(u: unknown): boolean {
  if (
    typeof u !== "string" ||
    u.length > MAX_URL_LENGTH ||
    !u.startsWith("https://") ||
    /\s/.test(u)
  )
    return false;
  const authority = u.slice("https://".length).split(/[/?#]/, 1)[0] ?? "";
  return authority.length > 0 && !authority.includes("@");
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
const oneOf = (list: readonly unknown[], x: unknown) => list.includes(x);

function factProblems(raw: Record<string, unknown>): AttributeProblem[] {
  const problems: AttributeProblem[] = [];
  if (
    typeof raw.species !== "string" ||
    raw.species.trim().length < MIN_SPECIES_LENGTH ||
    raw.species.length > MAX_SPECIES_LENGTH
  )
    problems.push("attribute.species_invalid");
  if (!oneOf(ATTRIBUTE_FIELDS, raw.field)) problems.push("attribute.field_unknown");
  else if (!valueFits(raw.field, raw.value)) problems.push("attribute.value_invalid");
  return problems;
}

function evidenceProblems(ev: Record<string, unknown>): AttributeProblem[] {
  const checks: [boolean, AttributeProblem][] = [
    [oneOf(ATTRIBUTE_SOURCES, ev.source), "attribute.source_unknown"],
    [urlFits(ev.url), "attribute.url_invalid"],
    [oneOf(ATTRIBUTE_LICENSES, ev.license), "attribute.license_missing"],
    [dateFits(ev.retrievedAt), "attribute.date_invalid"],
  ];
  return checks.filter(([fits]) => !fits).map(([, problem]) => problem);
}

/**
 * Checks one researched value. Every problem is reported, not only the first (P-10). A field is accepted only with all
 * of: a value of its type and range, one of the citable sources, an https link, a free license and a retrieval date.
 */
export function checkAttributeFact(input: unknown): AttributeCheck {
  const raw = isObject(input) ? input : {};
  const problems = [
    ...factProblems(raw),
    ...evidenceProblems(isObject(raw.evidence) ? raw.evidence : {}),
  ];
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, fact: raw as unknown as AttributeFact };
}
