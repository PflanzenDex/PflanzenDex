// Test helper (US-QS-23, issue 2200): the rows of a fact grid (`FactGrid`) as a keeper reads them, [label, value] in their order, the
// no-break space read as a space.
import { plain } from "./plain-text";

export const factRows = (root: ParentNode = document.body): [string, string][] =>
  Array.from(root.querySelectorAll("dt")).map((term) => [
    plain(term.textContent),
    plain(term.nextElementSibling?.textContent),
  ]);
