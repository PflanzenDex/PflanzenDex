import { PATHS } from "@/shared/patterns/navigation/navigation/paths";

/**
 * The read views of the operator area (US-ACC-05, HIG): each is a page below "Betreiber" and no sheet, so Back leads to the
 * rows and the address names it (`/operator/zahlen`). The rows that ask for input (the codes, the cost) stay sheets.
 */
export const OPERATOR_SECTIONS = ["zahlen", "einstieg", "fristen"] as const;
export type OperatorSection = (typeof OPERATOR_SECTIONS)[number];

/** The address of one section page. */
export const sectionPath = (section: OperatorSection): string => `${PATHS.operator}/${section}`;

/** The section an address segment names, or `null` for any other segment. */
export const sectionOf = (segment: string | undefined): OperatorSection | null =>
  OPERATOR_SECTIONS.find((s) => s === segment) ?? null;
