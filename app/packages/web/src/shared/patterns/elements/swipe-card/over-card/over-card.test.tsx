// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { classesOf } from "@/shared/ui/button.roles";
import { OverCard, overCardSurface } from "./over-card";

// US-ENT-04, US-TAU-02, SG-FEED-05, SG-SHAPE-09: the result line of a swipe deck lies over the top of the card stack and
// reserves no room. jsdom has no layout: the classes that set this are read here, the real boxes by the deck-fit plays.

afterEach(cleanup);

const setup = (line?: React.ReactNode) =>
  render(
    <OverCard className="mx-auto max-w-md" line={line}>
      <article>Karte</article>
    </OverCard>,
  );
const holder = () => screen.getByRole("article").nextElementSibling as HTMLElement;

describe("US-ENT-04 · US-TAU-02 the line over the card stack", () => {
  it("US-ENT-04 SG-FEED-05 the line lies over the card: an absolute box at the top of a relative wrapper, so it takes no room", () => {
    setup(<p>Aloe vera auf der Wunschliste</p>);
    const box = holder();
    expect(classesOf(box)).toContain("absolute");
    expect(classesOf(box)).toContain("top-2");
    expect(classesOf(box.parentElement as Element)).toContain("relative");
    expect(box.textContent).toBe("Aloe vera auf der Wunschliste");
  });

  it("US-QS-15 the line comes after the card in the DOM, so Tab reaches it after the card and before the decision row", () => {
    setup(<button type="button">Rückgängig</button>);
    expect(
      screen.getByRole("article").compareDocumentPosition(screen.getByRole("button")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("US-QS-15 SG-TOUCH-01 only the button of the line takes a press: a drag on its surface reaches the card underneath", () => {
    setup(<button type="button">Rückgängig</button>);
    expect(classesOf(holder())).toContain("pointer-events-none");
    expect(classesOf(holder())).toContain("[&_button]:pointer-events-auto");
  });

  it("US-ENT-04 an empty slot shows nothing", () => {
    setup();
    expect(holder().textContent).toBe("");
  });

  it("US-ENT-04 the surface of the line is a bordered card surface that lets long text wrap", () => {
    const classes = overCardSurface.split(" ");
    expect(classes).toContain("bg-card");
    expect(classes).toContain("border");
    expect(classes).toContain("border-border");
    expect(classes).not.toContain("truncate");
    expect(classes).not.toContain("whitespace-nowrap");
  });
});
