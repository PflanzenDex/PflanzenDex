// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { ObjectRow } from "../object-row/object-row";
import { ObjectRowsSkeleton } from "./object-row-skeleton";

afterEach(cleanup);

/** The boxes of a row: the row itself and the text part and the action beside it. */
function boxes(root: Element) {
  const [text, action] = [...root.children];
  return [root.className, text?.className, action?.className];
}

describe("US-QS-14 Skelett der Objektzeilen", () => {
  it("US-QS-14 · DS-52 a row with an action has the text part and the action box of the loaded row", () => {
    const loaded = render(
      <MemoryRouter>
        <ObjectRow title="Bogenhanf" action={<button>Gießen eintragen</button>} />
      </MemoryRouter>,
    ).container.querySelector("[data-object-row]");
    const skeleton = render(<ObjectRowsSkeleton rows={1} action />).container.querySelector("li");

    expect(loaded).toBeTruthy();
    const row = skeleton?.firstElementChild;
    expect(row).toBeTruthy();
    const [rowClass, textClass, actionClass] = boxes(loaded as Element);
    const [skeletonRow, skeletonText, skeletonAction] = boxes(row as Element);
    expect(skeletonRow).toBe(rowClass);
    expect(skeletonText).toBe(textClass);
    expect(skeletonAction).toBe(actionClass);
    // A button of the size of the row action (44 px high, DS-52).
    expect(row?.querySelector('[aria-hidden="true"].h-11.w-36')).toBeTruthy();
  });

  it("US-QS-14 · a row without an action keeps one box", () => {
    const { container } = render(<ObjectRowsSkeleton rows={2} />);
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector(".h-11.w-36")).toBeNull();
  });
});
