import { texts } from "@/shared/lib/text-rules/texts";
import table from "../plan-layer.de.json";

const ui = texts(table);

/** Up to this many chosen plants all stand by name; a longer choice names two and counts the rest (Q-62, starting value, assumption). */
const NAMED = 3;

/** The part that may be cut (`head`) and the count that never is (`rest`). */
function parts(names: readonly string[]): { head: string; rest?: string } {
  if (names.length === 0) return { head: ui("pick.chosenNone") };
  if (names.length > NAMED)
    return {
      head: ui("pick.chosen", { names: names.slice(0, 2).join(", ") }),
      rest: ui("pick.chosenMore", { count: names.length - 2 }),
    };
  const last = names[names.length - 1] as string;
  const all =
    names.length === 1
      ? last
      : ui("pick.chosenPair", { names: names.slice(0, -1).join(", "), last });
  return { head: ui("pick.chosen", { names: all }) };
}

/**
 * The chosen plants by name in one line above the list (Q-62, US-BEH-01), so a choice outside the search or far down the
 * list stays in sight. Long names are cut, the count of the rest never is. The refused choice takes this line, so nothing
 * below it moves (F-0048).
 */
export function ChosenPlants({ names }: { names: readonly string[] }) {
  const { head, rest } = parts(names);
  return (
    <p className="flex min-w-0 text-sm text-muted-foreground">
      <span className="min-w-0 truncate">{head}</span>
      {rest === undefined ? null : <span className="shrink-0 whitespace-pre">{` ${rest}`}</span>}
    </p>
  );
}
