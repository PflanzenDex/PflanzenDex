// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ObjectRowsSkeleton } from "./object-row-skeleton";

afterEach(cleanup);

describe("US-QS-14 Skelett der Objektzeilen", () => {
  it("US-QS-14 · DS-52 a list that frames its rows gets the thumbnail and the lines of each row into its own boxes", () => {
    const { container } = render(
      <ObjectRowsSkeleton rows={2} frame={(text) => <div data-testid="frame">{text}</div>} />,
    );
    const frames = screen.getAllByTestId("frame");
    expect(frames).toHaveLength(2);
    expect(frames[0]?.parentElement).toBe(container.querySelector("li"));
    // The thumbnail and the two lines stand inside the frame.
    expect(frames[0]?.querySelectorAll('[aria-hidden="true"]')).toHaveLength(3);
  });

  it("US-QS-14 · a row without a frame keeps one box", () => {
    const { container } = render(<ObjectRowsSkeleton rows={2} />);
    const rows = container.querySelectorAll("li");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.querySelectorAll('[aria-hidden="true"]')).toHaveLength(3);
    // The thumbnail stands in the row itself, with no box in between.
    expect(rows[0]?.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
});
