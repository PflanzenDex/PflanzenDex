import { texts } from "@/shared/lib/text-rules/texts";
import table from "../plan-layer.de.json";

const ui = texts(table);

/** Up to this many chosen plants all stand by name; a longer choice names two and counts the rest (Q-62, starting value, assumption). */
const NAMED = 3;
/** About the characters the line holds on a phone of 360 px at 100 % text; a longer line names fewer plants (starting value, assumption). */
const ROOM = 40;

type Line = { head: string; rest?: string };

/** The first `count` names, and how many chosen plants stay unnamed. */
function counted(names: readonly string[], count: number): Required<Line> {
  return {
    head: ui("pick.chosen", { names: names.slice(0, count).join(", ") }),
    rest: ui("pick.chosenMore", { count: names.length - count }),
  };
}

/** Every chosen plant by name. */
function named(names: readonly string[]): string {
  const last = names[names.length - 1] as string;
  const all =
    names.length === 1
      ? last
      : ui("pick.chosenPair", { names: names.slice(0, -1).join(", "), last });
  return ui("pick.chosen", { names: all });
}

/** The part that may be cut (`head`) and the count that never is (`rest`). */
function parts(names: readonly string[]): Line {
  if (names.length === 0) return { head: ui("pick.chosenNone") };
  const all = named(names);
  if (names.length === 1 || (names.length <= NAMED && all.length <= ROOM)) return { head: all };
  if (names.length > 2) {
    const two = counted(names, 2);
    if (`${two.head} ${two.rest}`.length <= ROOM) return two;
  }
  return counted(names, 1);
}

/**
 * The chosen plants by name in one line above the list (Q-62, US-BEH-01), so a choice outside the search or far down the
 * list stays in sight. A choice too long for the line names fewer plants and counts the rest; only a name that is too long
 * by itself is cut, the count never is. The refused choice takes this line, so nothing below it moves (F-0048).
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
