// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Dialog, DialogContent } from "@/shared/ui/dialog";
import { Sheet, SheetContent } from "@/shared/ui/sheet";
import { GroupedList, GroupedRow } from "../grouped-list";
import { GROUP, OBJECT_GROUP } from "../group-classes";
import { CHECK_GROUP, ROW_GROUP } from "../row-classes";
import { FLAT_GROUPS } from "./flat-groups";

beforeAll(() => {
  // jsdom has no matchMedia, Vaul reads it.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
});

afterEach(cleanup);

const [ATTRIBUTE] = Object.keys(FLAT_GROUPS);

const group = (
  <GroupedList label="Pflanzen">
    <GroupedRow title="Bogenhanf" />
    <GroupedRow title="Aloe" />
  </GroupedList>
);

/** The list of the group, and whether a surface around it says that it stands on a card. */
const onCard = (scope: HTMLElement) =>
  within(scope).getByRole("list").closest(`[${ATTRIBUTE}]`) !== null;

describe("US-QS-32 · SG-SHAPE-06 groups on a surface that is a card already (issue 3247)", () => {
  it("US-QS-32 · SG-SHAPE-06 a group in a sheet stands on a flat surface, so its rows stand on the text edge", async () => {
    render(
      <Sheet open>
        <SheetContent title="Filter">{group}</SheetContent>
      </Sheet>,
    );
    expect(onCard(await screen.findByRole("dialog"))).toBe(true);
  });

  it("US-QS-32 · SG-SHAPE-06 a group in a dialog stands on a flat surface", () => {
    render(
      <Dialog open>
        <DialogContent title="Filter">{group}</DialogContent>
      </Dialog>,
    );
    expect(onCard(screen.getByRole("dialog"))).toBe(true);
  });

  it("US-QS-32 · SG-SHAPE-03 a group on a page keeps its surface", () => {
    const { container } = render(group);
    expect(onCard(container)).toBe(false);
  });

  it("US-QS-32 · SG-SHAPE-06 the variant 'flat' of the stylesheet is the one the surfaces set", () => {
    const tokens = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8");
    expect(tokens).toContain(`@custom-variant flat (&:is([${ATTRIBUTE}] *));`);
  });

  it.each([
    ["a group", GROUP],
    ["a list of objects", OBJECT_GROUP],
    ["a list of rows", ROW_GROUP],
    ["a list of checks", CHECK_GROUP],
  ])(
    "US-QS-32 · SG-SHAPE-06 %s has no corners, no frame and no clipping on a card: nothing of them holds there",
    (_name, classes) => {
      // A corner, a border width or a clip; the colours of a border draw nothing without a width.
      const drawsAFrame = (c: string) => {
        const utility = c.slice(c.lastIndexOf(":") + 1);
        return (
          utility.startsWith("rounded") ||
          utility === "overflow-hidden" ||
          ["border", "border-x", "border-y", "border-t", "border-b"].includes(utility)
        );
      };
      const frame = classes.split(" ").filter(drawsAFrame);
      expect(frame.length).toBeGreaterThan(0);
      // Clipping at the edge would cut the focus ring of a switch or a button that stands on it (SG-A11Y, WCAG 2.4.7).
      for (const c of frame) expect(c).toMatch(/^not-flat:/);
    },
  );
});
