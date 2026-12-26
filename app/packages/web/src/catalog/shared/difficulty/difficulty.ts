import { texts } from "@/shared/lib/text-rules/texts";
import table from "./difficulty.de.json";

const ui = texts(table);

/**
 * The difficulty words of the catalog (US-BES-05). They have a module of their own: the catalog's barrel exports them, and the
 * barrel must load no formatting code (`text.ts` imports `UNKNOWN`, whose module loads the core's root), so the start chunk
 * can draw the species skeleton of "Entdecken" through the barrel (issue 2243). Its table holds only these three words.
 */
export const DIFFICULTY: Record<number, string> = {
  1: ui("difficulty.easy"),
  2: ui("difficulty.medium"),
  3: ui("difficulty.hard"),
};
