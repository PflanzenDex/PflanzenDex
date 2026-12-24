import { z } from "zod";
import { texts } from "@/shared/lib/text-rules/texts";
import { parseWhole } from "@/shared/lib/text-rules/typed-number";
import table from "../light.de.json";

const ui = texts(table);

/** Limits as the server enforces them (assumption: mirrored from the API operations, the server decides, P-03). */
export const LUX_LIMITS = [1, 200000] as const;
export const PPFD_LIMITS = [1, 3000] as const;
export const NAME_MAX = 60;

const whole = (text: string, [min, max]: readonly [number, number]) => {
  const n = parseWhole(text);
  return n >= min && n <= max;
};
/** The limits read as German numbers, thousands grouped: "200.000" (Q-124, SG-FMT). */
const grouped = (n: number) => new Intl.NumberFormat("de-DE").format(n);
const between = ([min, max]: readonly [number, number]) =>
  ui("form.between", { min: grouped(min), max: grouped(max) });

const name = z.string().trim().min(1, ui("form.name")).max(NAME_MAX);
const required = (limits: readonly [number, number]) =>
  z.string().refine((t) => whole(t, limits), between(limits));
const optional = (limits: readonly [number, number]) =>
  z.string().refine((t) => t.trim() === "" || whole(t, limits), between(limits));

/** Fields of the zone form (US-LIC-05, DS-47): numbers stay texts until they are sent; the server decides (P-03). */
export const zoneSchema = z.object({
  name,
  luxCeiling: required(LUX_LIMITS),
  ppfd: optional(PPFD_LIMITS),
  /** "Tageslicht reicht" (US-LIC-06): a switch, so it is always yes or no. */
  daylight: z.boolean(),
});
export type ZoneFields = z.infer<typeof zoneSchema>;

export const locationSchema = z.object({
  name,
  lightZoneId: z.string(),
  kind: z.enum(["indoor", "outdoor"]),
});
export type LocationFields = z.infer<typeof locationSchema>;

export const derivationSchema = z.object({
  lightDemandLux: required(LUX_LIMITS),
  standardLevel: z.enum(["2", "3", "4"]),
  softLeaf: z.boolean(),
});
export type DerivationFields = z.infer<typeof derivationSchema>;

const numberOrNull = (s: string): number | null => (s.trim() === "" ? null : parseWhole(s));

export const toZoneInput = (f: ZoneFields) => ({
  name: f.name,
  luxCeiling: parseWhole(f.luxCeiling),
  ppfd: numberOrNull(f.ppfd),
  daylight: f.daylight,
  // The form never sets the place: the operation puts the zone by its lux ceiling (Q-123).
  sortOrder: null,
});

export const toLocationInput = (f: LocationFields) => ({
  name: f.name,
  lightZoneId: f.lightZoneId || null,
  kind: f.kind,
});

export const toDerivationRequest = (f: DerivationFields) => ({
  lightDemandLux: parseWhole(f.lightDemandLux),
  standardLevel: Number(f.standardLevel),
  softLeaf: f.softLeaf,
});

/** Fields of each form a server refusal can point at, in the order of the form. */
export const ZONE_REFUSABLE = ["name", "luxCeiling", "ppfd"] as const;
export const LOCATION_REFUSABLE = ["name", "lightZoneId", "kind"] as const;
export const DERIVATION_REFUSABLE = ["lightDemandLux", "standardLevel"] as const;
