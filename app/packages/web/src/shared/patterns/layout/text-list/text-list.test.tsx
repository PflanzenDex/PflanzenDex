// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TextList } from "./text-list";

afterEach(cleanup);

const listOf = (kind: ComponentProps<typeof TextList>["kind"]) => {
  render(
    <TextList kind={kind}>
      <li>Eins</li>
    </TextList>,
  );
  return screen.getByRole("list");
};

describe("US-QS-15 · SG-SHAPE-07 a list with markers", () => {
  it.each([
    ["bulleted", "UL", "list-disc"],
    ["numbered", "OL", "list-decimal"],
  ] as const)("US-QS-15 · kind %s is a %s with its markers, 4 px apart", (kind, tag, marker) => {
    const list = listOf(kind);
    expect(list.tagName).toBe(tag);
    expect(list.className).toBe(`m-0 flex min-w-0 flex-col gap-1 pl-5 ${marker}`);
  });

  it("US-QS-15 · takes no class that could set a distance", () => {
    const passed = (
      // @ts-expect-error the part takes no className
      <TextList kind="bulleted" className="gap-9">
        <li>Zwei</li>
      </TextList>
    );
    render(passed);
    expect(screen.getByRole("list").className).not.toContain("gap-9");
  });
});
