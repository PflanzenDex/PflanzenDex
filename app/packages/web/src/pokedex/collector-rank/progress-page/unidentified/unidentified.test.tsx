// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { UnidentifiedSpecimen } from "@pflanzendex/core";
import { afterEach, describe, expect, it } from "vitest";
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
    const [first, second] = within(screen.getByRole("grid")).getAllByRole("row");
    expectWholeParts(first as HTMLElement, ["Monstera deliciosa ·", "Art im Katalog wählen."]);
    expectWholeParts(second as HTMLElement, ["Art nicht lesbar ·", "Name prüfen."]);
  });
});

describe("US-QS-32 · SG-TYPE-06 a plant that does not count yet", () => {
  it("US-QS-32 · SG-TYPE-06 the Latin name stands in italics, in the meta line and as the plant's name", () => {
    show([specimen({ specimenName: "Monstera deliciosa – rot" })]);
    const row = screen.getByRole("grid");
    expect([...row.querySelectorAll("i")].map((i) => i.textContent)).toEqual([
      "Monstera deliciosa",
      "Monstera deliciosa",
    ]);
  });
});

describe("US-POK-06 · issue 3272 a plant named like its species", () => {
  const genus = specimen({ specimenName: "Echeveria", latinName: "Echeveria" });
  const times = (el: HTMLElement, text: string) => el.textContent?.split(text).length ?? 0;

  it("US-POK-06 · issue 3272 says the name once: the meta line does not repeat it", () => {
    show([genus]);
    expect(times(screen.getByRole("grid"), "Echeveria")).toBe(2);
  });

  it("US-POK-06 · issue 3272 keeps the own next step, without the name again, when the rows do not share one", () => {
    show([genus, specimen({ specimenId: "s2", nextAction: "Name prüfen." })]);
    const [first] = within(screen.getByRole("grid")).getAllByRole("row");
    expect(times(first as HTMLElement, "Echeveria")).toBe(2);
    expect(first?.textContent).toContain("Art im Katalog wählen.");
    expect(first?.textContent).not.toContain("·");
  });

  it("US-POK-06 · issue 3272 keeps the Latin name of a plant with its own name", () => {
    show([specimen({ specimenName: "Rosette", latinName: "Echeveria" })]);
    expect(screen.getByRole("grid").textContent).toContain("Rosette");
    expect(screen.getByRole("grid").textContent).toContain("Echeveria");
  });
});
