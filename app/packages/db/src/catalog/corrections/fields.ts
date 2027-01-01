import type { ProposalField } from "@pflanzendex/core";

// Column names and timestamp format shared by the correction queries (US-BES-14 to US-BES-16, US-VAR-01). `tradeName`
// is a value of the correction's field only: it never names a column of `species`.
export const COLUMN: Record<ProposalField, string> = {
  familyLatin: "family_latin",
  germanName: "german_name",
  botanicalStory: "botanical_story",
  tradeName: "trade_name",
};
export const FIELD = Object.fromEntries(Object.entries(COLUMN).map(([k, v]) => [v, k])) as Record<
  string,
  ProposalField
>;
export const ISO = (column: string) =>
  `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
