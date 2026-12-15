import { plurals } from "@/shared/lib/text-rules/texts";
import { SCIENTIFIC } from "@/shared/species-name/species-name";
import table from "./name-diff.de.json";

const plural = plurals(table);

export interface NamePart {
  readonly text: string;
  readonly differs: boolean;
}

/**
 * The parts of `other` that `own` does not have in the same order (US-BES-10, near spelling): the longest run of letters
 * both names share stays plain, every other letter of `other` differs. Case is no difference, as in the catalog's own
 * reading of a name. Neighbouring letters of the same kind make one part.
 */
export function differingParts(own: string, other: string): NamePart[] {
  const a = own.toLowerCase();
  const b = other.toLowerCase();
  // Longest common subsequence: `tail(i, j)` is its length for the tails `a[i..]` and `b[j..]`.
  const lengths = new Map<number, number>();
  const key = (i: number, j: number) => i * (b.length + 1) + j;
  const tail = (i: number, j: number) => lengths.get(key(i, j)) ?? 0;
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lengths.set(
        key(i, j),
        a[i] === b[j] ? tail(i + 1, j + 1) + 1 : Math.max(tail(i + 1, j), tail(i, j + 1)),
      );
  const parts: NamePart[] = [];
  const add = (char: string, differs: boolean) => {
    const last = parts.at(-1);
    if (last?.differs === differs) parts[parts.length - 1] = { text: last.text + char, differs };
    else parts.push({ text: char, differs });
  };
  let i = 0;
  for (let j = 0; j < other.length;) {
    const char = other.charAt(j);
    if (i < a.length && a[i] === b[j]) {
      add(char, false);
      i++;
      j++;
    } else if (i < a.length && tail(i + 1, j) >= tail(i, j + 1)) i++;
    else {
      add(char, true);
      j++;
    }
  }
  return parts;
}

/**
 * The name of a similar species with its difference to the proposal's name (US-BES-10): the letters that differ are bold and
 * underlined, and the number of them stands in words, so the sign is not weight or colour alone (SG-COLOR-05).
 */
export function NearName(props: { own: string; other: string; distance: number }) {
  return (
    <span className="[overflow-wrap:anywhere]">
      <i className={SCIENTIFIC}>
        {differingParts(props.own, props.other).map((part, index) =>
          part.differs ? (
            <strong key={index} className="font-bold underline decoration-2 underline-offset-2">
              {part.text}
            </strong>
          ) : (
            part.text
          ),
        )}
      </i>{" "}
      <span className="text-sm text-muted-foreground">
        {plural.counted("differs", props.distance)}
      </span>
    </span>
  );
}
