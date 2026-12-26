import {
  INVITATION_VALIDITY_DAYS,
  OPERATOR_COST_CENTS,
  POSITION_THRESHOLD_DEFAULTS,
  POSITION_THRESHOLD_LIMITS as THRESHOLDS,
  REPLENISH_BUFFER_LIMITS as BUFFER,
} from "@pflanzendex/core";
import { z } from "zod";
import { texts } from "@/shared/lib/text-rules/texts";
import { ungroupNumber } from "@/shared/lib/text-rules/typed-number";
import { OCCASIONS, type AccountProfile } from "./api/account-api";
import table from "./views/views.de.json";

const ui = texts(table);

/** A whole lux value as typed: digits, with or without German grouping ("10000", "10.000"); `null` otherwise. */
export function parseLux(text: string): number | null {
  const compact = text.replace(/\s/g, "");
  const [head = "", ...groups] = compact.split(".");
  const valid =
    groups.length === 0
      ? /^\d+$/.test(head)
      : /^\d{1,3}$/.test(head) && groups.every((g) => /^\d{3}$/.test(g));
  return valid ? Number(compact.replace(/\./g, "")) : null;
}

/** 10000 as "10.000" (German grouping, US-LIC-03). */
export const formatLux = (n: number): string => n.toLocaleString("de-DE");

/** The four fields as numbers; `null` while one is not a whole number in the limits or they do not descend. */
export function parseThresholds(texts: readonly string[]): number[] | null {
  const parsed = texts.map(parseLux);
  if (parsed.length !== THRESHOLDS.count || parsed.some((n) => n === null)) return null;
  const numbers = parsed as number[];
  const ok = numbers.every(
    (n, i) =>
      n >= THRESHOLDS.min && n <= THRESHOLDS.max && (i === 0 || n < (numbers[i - 1] as number)),
  );
  return ok ? numbers : null;
}

const sameNumbers = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/** The fields of the settings form (US-ACC-02, DS-47): texts stay texts, the server operation decides (P-03). */
export const profileSchema = z.object({
  displayName: z.string(),
  timeZone: z.string(),
  everythingPrivate: z.boolean(),
  noRecommendations: z.boolean(),
  rarityConsent: z.boolean(),
  /** Whole number as text; the server decides again (P-03). */
  replenishBuffer: z.string().refine(
    (text) => {
      const n = Number(text);
      return /^\d+$/.test(text.trim()) && n >= BUFFER.min && n <= BUFFER.max;
    },
    ui("schema.replenish", { min: BUFFER.min, max: BUFFER.max }),
  ),
  /** Four whole lux values, one field each, descending (US-LIC-03); the server decides again (P-03). */
  positionThresholds: z.array(z.string()).superRefine((texts, ctx) => {
    let above: number | null = null;
    texts.forEach((text, i) => {
      const n = parseLux(text);
      if (n === null || n < THRESHOLDS.min || n > THRESHOLDS.max) {
        ctx.addIssue({
          code: "custom",
          path: [i],
          message: ui("schema.lux", {
            min: formatLux(THRESHOLDS.min),
            max: formatLux(THRESHOLDS.max),
          }),
        });
        return;
      }
      if (above !== null && n >= above)
        ctx.addIssue({
          code: "custom",
          path: [i],
          message: ui("schema.order"),
        });
      above = n;
    });
  }),
  notifications: z.object({
    phase: z.boolean(),
    treatment: z.boolean(),
    measurement: z.boolean(),
    watering: z.boolean(),
    swap: z.boolean(),
    friends: z.boolean(),
    equipment: z.boolean(),
  }),
});
export type ProfileFields = z.infer<typeof profileSchema>;

/** Every occasion has a switch: a new occasion without a field in the schema fails the typecheck here. */
OCCASIONS satisfies readonly (keyof ProfileFields["notifications"])[];

export const toProfileFields = (p: AccountProfile, deviceZone: string | null): ProfileFields => ({
  displayName: p.displayName ?? "",
  timeZone: p.timeZone ?? deviceZone ?? "",
  everythingPrivate: p.everythingPrivate,
  noRecommendations: p.noRecommendations,
  rarityConsent: p.rarityConsent,
  replenishBuffer: String(p.replenishBuffer),
  positionThresholds: (p.positionThresholds ?? POSITION_THRESHOLD_DEFAULTS).map(formatLux),
  notifications: { ...p.notifications },
});

/**
 * The profile to save. An untouched empty name stays "none"; a cleared one is sent as empty text, so the server
 * refuses it and names the field. An empty zone means none.
 */
export function toProfile(f: ProfileFields, saved: AccountProfile): AccountProfile {
  return {
    ...saved,
    displayName: f.displayName === "" && saved.displayName === null ? null : f.displayName,
    timeZone: f.timeZone === "" ? null : f.timeZone,
    everythingPrivate: f.everythingPrivate,
    noRecommendations: f.noRecommendations,
    rarityConsent: f.rarityConsent,
    replenishBuffer: Number(f.replenishBuffer.trim()),
    positionThresholds: thresholdsToSave(f.positionThresholds, saved.positionThresholds),
    notifications: { ...f.notifications },
  };
}

/** Standard values stay "not set" (`null`) while the keeper did not change them (P-08: the default is no own number). */
function thresholdsToSave(texts: readonly string[], stored: number[] | null): number[] | null {
  const numbers = parseThresholds(texts);
  if (numbers === null) return stored;
  return stored === null && sameNumbers(numbers, POSITION_THRESHOLD_DEFAULTS) ? null : numbers;
}

export const invitationCodeSchema = z.object({
  code: z.string().trim().min(1, ui("schema.inviteCode")),
});
export type InvitationCodeFields = z.infer<typeof invitationCodeSchema>;

/** Limits of the validity in days, as the server enforces them (INVITATION_VALIDITY_DAYS). */
export const DAYS = INVITATION_VALIDITY_DAYS;

export const invitationDaysSchema = z.object({
  days: z.string().refine(
    (text) => {
      const n = Number(text);
      return text.trim() !== "" && Number.isInteger(n) && n >= DAYS.min && n <= DAYS.max;
    },
    ui("schema.days", { min: DAYS.min, max: DAYS.max }),
  ),
});
export type InvitationDaysFields = z.infer<typeof invitationDaysSchema>;

/**
 * `12,50`, `1.234,5`, `1.500` or `1234.50` in cents; `null` if it is no amount with at most two decimals. A comma is
 * the decimal separator, points group thousands (SG-FMT-02); a single point before one or two digits is a decimal one.
 */
export function parseAmount(text: string): number | null {
  const plain = ungroupNumber(text.replace(/\s/g, "")).replace(",", ".");
  const [whole = "", part = "", ...rest] = plain.split(".");
  if (rest.length > 0 || !/^\d+$/.test(whole) || !/^\d{0,2}$/.test(part)) return null;
  if (plain.endsWith(".")) return null;
  const cents = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  return cents <= OPERATOR_COST_CENTS.max ? cents : null;
}

export const costSchema = z.object({
  amount: z.string().refine((a) => parseAmount(a) !== null, ui("schema.cost")),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/, ui("schema.currency")),
  month: z.string().regex(/^\d{4}-\d{2}$/, ui("schema.month")),
});
export type CostFields = z.infer<typeof costSchema>;
