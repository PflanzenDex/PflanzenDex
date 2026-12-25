// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PokedexPageSkeleton } from "./collection-mode-skeletons";

afterEach(cleanup);

describe("US-POK-06 · SG-STATE-02 the loading picture of the species", () => {
  it("US-POK-06 · issue 3272 the rank row is as high as the loaded one, with or without an uncounted plant", () => {
    const { container } = render(<PokedexPageSkeleton label="Lädt …" />);
    const rank = container.querySelector('[data-skeleton="rank"]') as HTMLElement;
    const [first] = [...rank.querySelectorAll("li")];
    expect(first?.querySelector(".min-h-12")).not.toBeNull();
  });
});
