// Resolves the references of a write tool of the AI client within the account (FR-KI-15, KI-R4): an id or a readable
// name, one hit is used, several or none are refused with the candidates or `not_found`, and nothing is written.
import { appError, failed, isId, ok, type Result } from "../../kernel";
import { resolveSpecies, type ReadDependencies } from "../reads/collection/catalog-reads";
import { resolveSpecimen } from "../reads/collection/collection-reads";
import { named, referenceError, resolveName } from "../reads/naming";
import { collectionView, type CollectionView } from "../reads/collection/views";
import { isLightWrite } from "./specs/light-write-specs";
import { measurementRef, measurementsOf } from "./refs/measurement-ref";
import { treatmentRef, type TreatmentPort } from "./refs/treatment-ref";
import { REFERENCE_LENGTH, type Ref, type RefKind } from "./specs/write-refs";
import { WRITE_SPECS, type ClientWrite } from "./specs/write-specs";

const NOT_FOUND = {
  species: "species.not_found",
  specimen: "specimen.not_found",
  location: "location.not_found",
  lightZone: "light_zone.not_found",
  treatment: "treatment.not_found",
  measurement: "measurement.not_found",
} as const;

const notOwn = (field: string, kind: RefKind) =>
  appError(NOT_FOUND[kind], {
    details: [{ field, code: NOT_FOUND[kind] }],
    data: { field, nearest: [] },
  });

const invalidOf = (field: string) =>
  appError("input.invalid", { details: [{ field, code: "input.invalid" }] });

/** The collection and the account's treatments: what a reference can name (FR-KI-15). */
export interface ResolveDependencies extends ReadDependencies {
  readonly treatments: TreatmentPort;
}

/** Where references are resolved: the account and its collection, loaded once per call. */
interface Scope {
  readonly deps: ResolveDependencies;
  readonly userId: string;
  readonly view: CollectionView;
  /** The operation's input as far as it is resolved: a measurement is looked up at the specimen before it. */
  readonly input: Readonly<Record<string, unknown>>;
}

/** A visible species; a foreign proposal's id answers `not_found` like an unknown one (P-04). */
async function speciesRef(scope: Scope, field: string, value: string): Promise<Result<string>> {
  const id = await resolveSpecies(scope.deps, scope.userId, value, field);
  if (!id.ok || !isId(value)) return id;
  const visible = await scope.deps.source.species(scope.userId, id.value);
  return visible ? id : failed(notOwn(field, "species"));
}

/** One of the account's specimens, active ones first, then the archive (US-BES-07). */
function specimenRef(view: CollectionView, field: string, value: string): Result<string> {
  const id = resolveSpecimen(view.rows, value);
  if (!id.ok) return failed({ ...id.error, details: [{ field, code: id.error.code }] });
  return view.rows.some((s) => s.id === id.value) ? id : failed(notOwn(field, "specimen"));
}

/** One of the account's locations or light zones; a zone also answers to its number. */
function placeRef(
  view: CollectionView,
  field: string,
  kind: "location" | "lightZone",
  value: string,
): Result<string> {
  const zoneNumber = (id: string) => [String(view.zoneNumbers.get(id) ?? "")];
  const items = kind === "location" ? named(view.locations) : named(view.zones, zoneNumber);
  const r = resolveName(items, value);
  if (r.kind !== "found") return failed(referenceError(r, field, NOT_FOUND[kind]));
  return items.some((i) => i.id === r.id) ? ok(r.id) : failed(notOwn(field, kind));
}

/** A measurement of the specimen the call names; without a specimen there is none to look at (US-WAC-08). */
async function measurementOf(scope: Scope, field: string, value: string): Promise<Result<string>> {
  const { specimenId, ...next } = scope.input;
  if (typeof specimenId !== "string") return failed(invalidOf("specimen"));
  const items = await measurementsOf(scope.deps.source, scope.userId, specimenId);
  return measurementRef(items, field, value, { date: next["date"], value: next["value"] });
}

type Resolver = (
  scope: Scope,
  field: string,
  value: string,
) => Result<string> | Promise<Result<string>>;

/** How a text of each kind is resolved. */
const RESOLVERS: Readonly<Record<RefKind, Resolver>> = {
  species: speciesRef,
  specimen: (scope, field, value) => specimenRef(scope.view, field, value),
  location: (scope, field, value) => placeRef(scope.view, field, "location", value),
  lightZone: (scope, field, value) => placeRef(scope.view, field, "lightZone", value),
  treatment: ({ deps, userId, view }, field, value) =>
    treatmentRef({ treatments: deps.treatments, userId, rows: view.rows }, field, value),
  measurement: measurementOf,
};

/** One reference argument: missing stays missing (`null` result), `null` clears, a text is resolved (FR-KI-15). */
async function refValue(
  scope: Scope,
  field: string,
  kind: RefKind,
  value: unknown,
): Promise<Result<string | null> | null> {
  if (value === undefined) return null;
  if (value === null) return ok(null);
  if (typeof value !== "string" || value.trim() === "" || value.length > REFERENCE_LENGTH.max)
    return failed(invalidOf(field));
  return RESOLVERS[kind](scope, field, value);
}

/**
 * A list of references (the watering of several specimens, US-MON-05): every entry is resolved, and one unknown or
 * foreign entry refuses the whole call, as the operation itself does (all or nothing).
 */
async function listValue(
  scope: Scope,
  field: string,
  ref: Ref,
  value: unknown,
): Promise<Result<string[]> | null> {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return failed(invalidOf(field));
  // The length bound comes first: a longer list is refused without resolving any of its entries (FR-KI-20).
  if (ref.max !== undefined && value.length > ref.max) return failed(invalidOf(field));
  const ids: string[] = [];
  for (const item of value) {
    const r = await refValue(scope, field, ref.kind, item);
    if (r === null) return failed(invalidOf(field));
    if (!r.ok) return failed(r.error);
    if (r.value === null) return failed(invalidOf(field));
    ids.push(r.value);
  }
  return ok(ids);
}

/** The resolved input of the operation and the entry it changes (null for a new one or a list). */
export interface ResolvedWrite {
  readonly input: Readonly<Record<string, unknown>>;
  readonly targetId: string | null;
  readonly view: CollectionView;
}

/** The entry an operation changes: a specimen, or the location, light zone or treatment under its own `id`. */
export function targetIdOf(input: Readonly<Record<string, unknown>>): string | null {
  const id = input["specimenId"] ?? input["id"];
  return typeof id === "string" ? id : null;
}

/** The operation's input: references resolved within the account (FR-KI-15, KI-R4), only listed fields passed on. */
export async function resolveWrite(
  deps: ResolveDependencies,
  userId: string,
  write: ClientWrite,
  args: unknown,
): Promise<Result<ResolvedWrite>> {
  const raw = (typeof args === "object" && args !== null ? args : {}) as Record<string, unknown>;
  // Locations and light zones name no specimen, so their writes do not read the plants.
  const view = await collectionView(deps.source, userId, isLightWrite(write) ? null : "UTC");
  const { refs, pass } = WRITE_SPECS[write];
  const input: Record<string, unknown> = {};
  for (const k of pass) if (raw[k] !== undefined) input[k] = raw[k];
  const scope = { deps, userId, view, input };
  for (const [field, ref] of Object.entries(refs)) {
    const r = ref.list
      ? await listValue(scope, field, ref, raw[field])
      : await refValue(scope, field, ref.kind, raw[field]);
    if (r === null) continue;
    if (!r.ok) return r;
    input[ref.to] = r.value;
  }
  return ok({ input, targetId: targetIdOf(input), view });
}
