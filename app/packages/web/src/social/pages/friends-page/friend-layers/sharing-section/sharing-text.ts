import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../social.de.json";

const tx = texts(table);

/** How far a refused bulk action got: the species changed, the species of all, and the ones left unchanged (P-10). */
export function partialText(done: number, total: number): string {
  return tx("sharing.partial", { done, total, rest: total - done });
}
