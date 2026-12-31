import { createContext, type ComponentType } from "react";

/** The link of one source to its outside site: the address, what it is called and the classes of its target. */
export type OutsideSourceLink = ComponentType<{ href: string; name: string; className: string }>;

/**
 * The app hands the link of the sources to the place that shows them, so the links that open a new tab stay in the one file
 * that the sheet register lists (FX-41, F-0045), and `shared` imports no module (AB-15, ADR 0003). Without it a source is
 * named as plain text.
 */
export const SourceLinkContext = createContext<OutsideSourceLink | null>(null);
