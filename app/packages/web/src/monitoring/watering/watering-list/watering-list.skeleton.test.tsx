// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { WateringListSkeleton } from "./watering-list.skeleton";

afterEach(() => {
  cleanup();
});

/** The boxes of a row: the row itself and the text part and the action beside it. */
function boxes(root: Element | null | undefined) {
  const [text, action] = [...(root?.children ?? [])];
  return [root?.className, text?.className, action?.className];
}

describe("US-QS-14 Skelett der Gießliste", () => {
  it("US-QS-14 issue 1697 · DS-52 a row has the text part and the button box of the loaded row", async () => {
    const loaded = render(
      <MemoryRouter>
        <ObjectRow title="Bogenhanf" action={<button>Gießen eintragen</button>} />
      </MemoryRouter>,
    ).container.querySelector("[data-object-row]");
    const skeleton = render(<WateringListSkeleton label="Gießplan wird geladen …" />);
    await new Promise((done) => setTimeout(done, 350));

    const rows = skeleton.container.querySelectorAll("li");
    expect(rows).toHaveLength(3);
    const row = rows[0]?.firstElementChild;
    expect(loaded).toBeTruthy();
    expect(row).toBeTruthy();
    expect(boxes(row)).toEqual(boxes(loaded));
    // A button of the size of the row action (44 px high, DS-52).
    expect(row?.querySelector('[aria-hidden="true"].h-11.w-36')).toBeTruthy();
  });
});
