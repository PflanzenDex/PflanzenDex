// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Stack } from "./stack";

afterEach(cleanup);

const column = () => screen.getByText("Feld").parentElement as HTMLElement;

describe("US-QS-15 · SG-SHAPE-07 · SG-FORM-01 the parts of a group and the fields of a form", () => {
  it("US-QS-15 · stand in one column, 12 px apart", () => {
    render(
      <Stack>
        <p>Feld</p>
      </Stack>,
    );
    expect(column().className).toBe("flex min-w-0 flex-col gap-3");
  });

  it("US-QS-15 · stand 8 px apart when dense", () => {
    render(
      <Stack dense>
        <p>Feld</p>
      </Stack>,
    );
    expect(column().className).toBe("flex min-w-0 flex-col gap-2");
  });

  it("US-QS-15 · stand 16 px apart in a state that fills a page", () => {
    render(
      <Stack state>
        <p>Feld</p>
      </Stack>,
    );
    expect(column().className).toBe("flex min-w-0 flex-col gap-4");
  });

  it("US-QS-15 · takes no class that could set a distance", () => {
    const passed = (
      // @ts-expect-error the part takes no className
      <Stack className="gap-9">
        <p>Feld</p>
      </Stack>
    );
    render(passed);
    expect(column().className).not.toContain("gap-9");
  });

  it.each(["span", "ul", "ol"] as const)("US-QS-15 · renders as %s when asked", (as) => {
    render(
      <Stack as={as}>
        <li>Feld</li>
      </Stack>,
    );
    expect(column().tagName).toBe(as.toUpperCase());
  });

  it("US-QS-15 · as a list takes no browser margin or marker and has its name", () => {
    render(
      <Stack as="ul" dense label="Pausen">
        <li>Feld</li>
      </Stack>,
    );
    expect(screen.getByRole("list", { name: "Pausen" }).className).toBe(
      "flex min-w-0 flex-col gap-2 m-0 list-none p-0",
    );
  });

  it("US-QS-15 · places its parts at the start or in the middle with `align`", () => {
    const { rerender } = render(
      <Stack align="start">
        <p>Feld</p>
      </Stack>,
    );
    expect(column().className).toContain("items-start");
    rerender(
      <Stack align="center">
        <p>Feld</p>
      </Stack>,
    );
    expect(column().className).toContain("items-center");
  });

  it("US-QS-15 · with `fill` takes the rest of a flex column", () => {
    render(
      <Stack fill>
        <p>Feld</p>
      </Stack>,
    );
    expect(column().className).toBe("flex min-w-0 flex-col gap-3 min-h-0 flex-1");
  });
});
