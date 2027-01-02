// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setCoarsePointer, setViewportWidth } from "@/shared/testing/viewport-mock";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { ShortcutKeyNote } from "@/shared/patterns/navigation/nav-note/nav-note";
import { SearchInput } from "@/shared/ui/search-input";
import { ShortcutProvider, useShortcuts } from "./shortcut-provider/shortcut-provider";
import { useShowsShortcuts } from "./use-shows-shortcuts";

afterEach(() => {
  cleanup();
  setCoarsePointer(false);
  vi.unstubAllGlobals();
});

function Probe() {
  return <p>{useShowsShortcuts() ? "sichtbar" : "verborgen"}</p>;
}

describe("US-QS-11 what serves a hardware keyboard shows everywhere but on touch devices (SG-SYS-05)", () => {
  it("US-QS-11 a desktop shows it, also in a narrow window", () => {
    setViewportWidth(360);
    render(<Probe />);
    expect(screen.getByText("sichtbar")).toBeTruthy();
  });

  it("US-QS-11 a touch device hides it, and a change of the primary input brings it back", () => {
    setCoarsePointer(true);
    setViewportWidth(360);
    render(<Probe />);
    expect(screen.getByText("verborgen")).toBeTruthy();
    act(() => {
      setCoarsePointer(false);
      setViewportWidth(360);
    });
    expect(screen.getByText("sichtbar")).toBeTruthy();
  });

  it("US-QS-11 where the media query is not known, nothing is hidden by guess", () => {
    vi.stubGlobal("matchMedia", undefined);
    render(<Probe />);
    expect(screen.getByText("sichtbar")).toBeTruthy();
  });
});

const TARGETS = {
  search: "/discover",
  today: "/today",
  collection: "/collection",
  species: "/collection?view=species",
  wishlist: "/collection?view=wishlist",
};

/** The three places that show the key of a control: the navigation note, a segment and the search field. */
function Controls() {
  const { hint } = useShortcuts();
  return (
    <>
      <ShortcutKeyNote hint={hint("today")} />
      <SegmentedControl
        label="Bereich"
        value="a"
        onChange={() => undefined}
        options={[
          { value: "a", label: "Pflanzen", keyHint: hint("collection") },
          { value: "b", label: "Arten" },
        ]}
      />
      <SearchInput
        aria-label="Suche"
        value=""
        onChange={() => undefined}
        onClear={() => undefined}
        keyHint={hint("search")}
      />
    </>
  );
}

function renderControls(touch: boolean, width: number) {
  setCoarsePointer(touch);
  setViewportWidth(width);
  return render(
    <MemoryRouter>
      <ShortcutProvider mode="plain" targets={TARGETS}>
        <Controls />
      </ShortcutProvider>
    </MemoryRouter>,
  );
}

const keys = (container: HTMLElement) =>
  [...container.querySelectorAll("kbd")].map((k) => k.textContent);

describe("US-QS-11 the controls name their key on a desktop only", () => {
  it("US-QS-11 a desktop shows the key on the navigation, the segment and the search field", () => {
    const { container } = renderControls(false, 1024);
    expect(keys(container)).toEqual(["h", "s", "/"]);
  });

  it.each([360, 900])(
    "US-QS-11 a touch device of %i px shows no key, and the shortcuts stay announced",
    (width) => {
      const { container } = renderControls(true, width);
      expect(keys(container)).toEqual([]);
      // Nor the invisible copy that measures the segment labels.
      expect(container.querySelector('[data-label="s"]')).toBeNull();
      expect(
        screen.getByRole("button", { name: "Pflanzen" }).getAttribute("aria-keyshortcuts"),
      ).toBe("s");
      expect(
        screen.getByRole("searchbox", { name: "Suche" }).getAttribute("aria-keyshortcuts"),
      ).toBe("/");
    },
  );
});
