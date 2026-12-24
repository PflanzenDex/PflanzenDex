// Test helper (US-QS-23, issue 2200): label and value rows as a keeper reads them, [label, value] in their order, the no-break
// space read as a space. A row is a `GroupedRow` with a `value` (the group of "Überblick") or a term of a `FactGrid`.
import { plain } from "./plain-text";

type Pair = [Element | null | undefined, Element | null | undefined];

export const factRows = (root: ParentNode = document.body): [string, string][] => {
  const terms: Pair[] = Array.from(root.querySelectorAll("dt"), (term) => [
    term,
    term.nextElementSibling,
  ]);
  // A row with a value is the size container of its content; its text column holds the name, then the value.
  const rows: Pair[] = Array.from(root.querySelectorAll("li > div"))
    .filter((row) => row.classList.contains("@container"))
    .map((row) => {
      const column = row.querySelector(":scope > span");
      return [column?.children[0], column?.children[1]];
    });
  return [...terms, ...rows].map(([label, value]) => [
    plain(label?.textContent),
    plain(value?.textContent),
  ]);
};
