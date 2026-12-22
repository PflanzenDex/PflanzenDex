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
});
