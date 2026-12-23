// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TextPair } from "./text-pair";

afterEach(cleanup);

describe("US-QS-15 · SG-SHAPE-07 the two lines of a text pair", () => {
  it("US-QS-15 · stand 4 px apart", () => {
    render(
      <TextPair>
        <p>Zuletzt gegossen</p>
        <p>vor 3 Tagen</p>
      </TextPair>,
    );
    const pair = screen.getByText("vor 3 Tagen").parentElement as HTMLElement;
    expect(pair.className).toBe("flex min-w-0 flex-col gap-1");
  });

  it("US-QS-15 · takes no class that could set a distance", () => {
    const passed = (
      // @ts-expect-error the part takes no className
      <TextPair className="gap-9">
        <p>Zone</p>
      </TextPair>
    );
    render(passed);
    expect(screen.getByText("Zone").parentElement?.className).not.toContain("gap-9");
  });

  it("US-QS-15 · as a list takes no browser margin or marker and has its name", () => {
    render(
      <TextPair as="ul" label="Angaben">
        <li>3 Arten</li>
      </TextPair>,
    );
    expect(screen.getByRole("list", { name: "Angaben" }).className).toBe(
      "flex min-w-0 flex-col gap-1 m-0 list-none p-0",
    );
  });

  it.each(["span", "ol"] as const)("US-QS-15 · renders as %s when asked", (as) => {
    render(
      <TextPair as={as}>
        <li>Wert</li>
      </TextPair>,
    );
    expect(screen.getByText("Wert").parentElement?.tagName).toBe(as.toUpperCase());
  });

  it("US-QS-15 · as a figure keeps the caption a child of the figure, with no browser margin", () => {
    const { container } = render(
      <TextPair as="figure">
        <img src="data:," alt="Foto" />
        <figcaption>Erstes Foto</figcaption>
      </TextPair>,
    );
    const figure = container.querySelector("figure") as HTMLElement;
    expect(screen.getByText("Erstes Foto").parentElement).toBe(figure);
    expect(figure.className).toBe("flex min-w-0 flex-col gap-1 m-0");
  });

  it("US-QS-15 · places its lines at the start or in the middle with `align`", () => {
    render(
      <TextPair align="center">
        <p>Zone 2</p>
      </TextPair>,
    );
    expect(screen.getByText("Zone 2").parentElement?.className).toContain("items-center");
  });
});
