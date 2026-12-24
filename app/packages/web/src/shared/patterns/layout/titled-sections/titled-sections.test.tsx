// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TitledSections } from "./titled-sections";

afterEach(cleanup);

describe("US-QS-15 · SG-SHAPE-07 the sections of a page under its title and line", () => {
  it("US-QS-15 · the header and the line are children of one column, 8 px apart, and the sections stand 24 px below", () => {
    render(
      <TitledSections header={<header>Titel</header>} line={<p>Zeile</p>}>
        <section>Erster</section>
        <section>Zweiter</section>
      </TitledSections>,
    );
    const column = screen.getByText("Titel").parentElement as HTMLElement;
    expect(column.className).toBe("flex min-w-0 flex-1 flex-col gap-2");
    expect(screen.getByText("Zeile").parentElement).toBe(column);
    const sections = screen.getByText("Erster").parentElement as HTMLElement;
    expect(sections.className).toContain("gap-6");
    expect(sections.parentElement?.className).toBe("mt-4 min-w-0");
    expect(sections.parentElement?.parentElement).toBe(column);
  });

  it("US-QS-15 · without a line the sections stand 24 px below the title", () => {
    render(
      <TitledSections header={<header>Titel</header>}>
        <section>Erster</section>
      </TitledSections>,
    );
    const header = screen.getByText("Titel");
    expect(header.nextElementSibling).toBe(screen.getByText("Erster").parentElement?.parentElement);
  });
});
