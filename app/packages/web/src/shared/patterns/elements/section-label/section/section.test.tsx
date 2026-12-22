// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Section } from "./section";

afterEach(cleanup);

describe("US-QS-15 · SG-HEAD-03 · SG-SHAPE-07 a section that is not a list", () => {
  it("US-QS-15 · is a region named by its level 2 heading, with 8 px between heading and content", () => {
    render(
      <Section label="Standort">
        <p>Fensterbank Süd</p>
      </Section>,
    );
    const region = screen.getByRole("region", { name: "Standort" });
    expect(screen.getByRole("heading", { level: 2, name: "Standort" })).toBeTruthy();
    expect(region.className).toBe("flex min-w-0 flex-col gap-2");
    expect(region.lastElementChild?.textContent).toBe("Fensterbank Süd");
  });

  it("US-QS-15 · two sections have their own names", () => {
    render(
      <>
        <Section label="Standort">
          <p>Fensterbank</p>
        </Section>
        <Section label="Licht">
          <p>Hell</p>
        </Section>
      </>,
    );
    expect(screen.getByRole("region", { name: "Licht" }).textContent).toBe("LichtHell");
    expect(screen.getByRole("region", { name: "Standort" }).textContent).toBe(
      "StandortFensterbank",
    );
  });

  it("US-QS-15 · takes no class that could set a distance", () => {
    const passed = (
      // @ts-expect-error the part takes no className
      <Section label="Wasser" className="gap-9">
        <p>Trocken</p>
      </Section>
    );
    render(passed);
    expect(screen.getByRole("region", { name: "Wasser" }).className).not.toContain("gap-9");
  });
});
