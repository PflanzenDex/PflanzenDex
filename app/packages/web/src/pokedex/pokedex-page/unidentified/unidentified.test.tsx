// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { UnidentifiedSpecimen } from "@pflanzendex/core";
import { afterEach, describe, it } from "vitest";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { Unidentified } from "./unidentified";

afterEach(cleanup);

const specimen = (extra: Partial<UnidentifiedSpecimen> = {}): UnidentifiedSpecimen => ({
  specimenId: "s1",
  specimenName: "Fensterblatt",
  latinName: "Monstera deliciosa",
  text: "Die Art zählt noch nicht.",
  nextAction: "Art im Katalog wählen.",
  ...extra,
});

const show = (specimens: UnidentifiedSpecimen[]) =>
  render(
    <MemoryRouter>
      <Unidentified specimens={specimens} />
    </MemoryRouter>,
  );

describe("US-QS-15 SG-TYPE-05 the meta line of a plant that does not count yet breaks only between its parts (issue 2675)", () => {
  it("US-QS-15 at 360 px the Latin name and the own next step are one part each when the rows do not share a step", () => {
    setViewportWidth(360);
    show([
      specimen(),
      specimen({
        specimenId: "s2",
        specimenName: "Ableger",
        latinName: null,
        nextAction: "Name prüfen.",
      }),
    ]);
    const [first, second] = within(screen.getByRole("list")).getAllByRole("listitem");
    expectWholeParts(first as HTMLElement, ["Monstera deliciosa ·", "Art im Katalog wählen."]);
    expectWholeParts(second as HTMLElement, ["Art nicht lesbar ·", "Name prüfen."]);
  });
});
