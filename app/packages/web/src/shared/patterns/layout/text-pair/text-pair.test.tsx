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
});
