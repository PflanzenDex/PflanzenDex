// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import {
  expectLargeTitle,
  renderInTopBar,
} from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot.test-helpers";
import { SammlungHeader } from "./sammlung-header";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("US-QS-15 the title area at a larger text size (issue 1019)", () => {
  it("US-QS-15 the header action goes below the heading when there is no room beside it: the row wraps and the title block may shrink", () => {
    render(
      <SammlungHeader
        view="plants"
        options={[
          { value: "plants", label: "Pflanzen" },
          { value: "species", label: "Arten" },
        ]}
        onChoose={vi.fn()}
        caption="3 Pflanzen"
        action={<button type="button">Ansicht</button>}
      />,
    );
    // The heading and the action share one row (PageHeader); the action sits in its own wrapper inside it.
    const heading = screen.getByRole("heading", { level: 1, name: "Sammlung" });
    const row = heading.parentElement;
    expect(row?.className).toContain("flex-wrap");
    expect(row?.className).toContain("min-w-0");
    expect(screen.getByRole("button", { name: "Ansicht" }).parentElement?.className).toContain(
      "max-w-full",
    );
  });
});

describe("US-QS-32 the count line keeps its place while it loads (SG-STATE-02, F-0018, issue 1871)", () => {
  const header = (caption: string | null, reserveCaption = true) =>
    render(
      <SammlungHeader
        view="plants"
        options={[{ value: "plants", label: "Pflanzen" }]}
        onChoose={vi.fn()}
        caption={caption}
        reserveCaption={reserveCaption}
      />,
    );

  it("US-QS-32 · SG-STATE-02 while the count loads an empty box of the line's height stands under the heading", () => {
    const { container } = header(null);
    const reserve = container.querySelector("[data-caption-reserve]");
    expect(reserve?.className).toContain("h-5");
    // The heading row of PageHeader stands right above the controls that hold it (in the content here; in the top bar below lg).
    const row = reserve?.parentElement?.previousElementSibling?.querySelector("[data-page-header]");
    expect(row?.hasAttribute("data-page-header")).toBe(true);
    expect(row?.querySelector("h1")?.textContent).toBe("Sammlung");
  });

  it("US-QS-32 · SG-STATE-02 the loaded count takes the place of the bar", () => {
    const { container } = header("3 Pflanzen");
    expect(container.querySelector("[data-caption-reserve]")).toBeNull();
    expect(screen.getByText("3 Pflanzen").className).toContain("text-sm");
  });

  it("US-QS-32 a header without a count line (Entdecken) reserves nothing", () => {
    const { container } = header(null, false);
    expect(container.querySelector("[data-caption-reserve]")).toBeNull();
  });
});

describe("US-QS-32 from lg only the title row sticks: the count, the switch and the sort scroll away with the list (owner decision, round 8)", () => {
  it("US-QS-32 the title row of the head is sticky from lg, and the controls below it are not, so they scroll away with the list", () => {
    render(
      <SammlungHeader
        view="plants"
        options={[
          { value: "plants", label: "Pflanzen" },
          { value: "species", label: "Arten" },
        ]}
        onChoose={vi.fn()}
        caption="3 Pflanzen"
      >
        <button type="button">Sortieren</button>
      </SammlungHeader>,
    );
    const row = screen
      .getByRole("heading", { level: 1, name: "Sammlung" })
      .closest("[data-page-header]");
    // The sticky part is the wrapper of the title row (the row itself is not sticky inside it).
    expect(row?.parentElement?.className).toContain("lg:sticky");
    expect(row?.className).not.toContain("sticky");
    const controls = screen.getByText("3 Pflanzen").parentElement;
    expect(controls?.className).not.toContain("sticky");
    expect(
      screen.getByRole("button", { name: "Sortieren" }).closest("[class*='sticky']"),
    ).toBeNull();
  });
});

describe("US-QS-32 · SG-HEAD-01 the title of a destination with modes is its large title in every mode", () => {
  it.each([
    ["Sammlung", undefined],
    ["Entdecken", "Entdecken"],
  ])(
    'US-QS-32 below lg the title "%s" is the large title and the one h1 in the content, the action stands in the bar, the mode names stay in the switch',
    (name, title) => {
      renderInTopBar(
        <SammlungHeader
          {...(title ? { title } : {})}
          view="plants"
          options={[
            { value: "plants", label: "Pflanzen" },
            { value: "species", label: "Arten" },
          ]}
          onChoose={vi.fn()}
          caption={null}
          action={<button type="button">Ansicht</button>}
        />,
      );
      expectLargeTitle(name);
      const bar = document.querySelector("[data-app-bar-slot]") as HTMLElement;
      expect(bar.querySelector("button")?.textContent).toBe("Ansicht");
      expect(screen.getByRole("group", { name: "Ansicht der Sammlung" })).toBeTruthy();
    },
  );
});

describe("US-QS-32 · SG-HEAD-01 · SG-HEAD-02 at 768 to 1023 px the large title and its action are those of a phone", () => {
  it.each([768, 1023])(
    "US-QS-32 at %i px the title is the large title in the content, the action stands in the bar, no brand",
    (width) => {
      renderInTopBar(
        <SammlungHeader
          view="plants"
          options={[
            { value: "plants", label: "Pflanzen" },
            { value: "species", label: "Arten" },
          ]}
          onChoose={vi.fn()}
          caption={null}
          action={<button type="button">Ansicht</button>}
        />,
        "/",
        width,
      );
      expectLargeTitle("Sammlung");
      const bar = document.querySelector("[data-app-bar-slot]") as HTMLElement;
      expect(bar.querySelector("button")?.textContent).toBe("Ansicht");
    },
  );
});

describe("US-QS-32 · #2797 the stuck title row keeps room below it and tells the group headings how tall it is", () => {
  const observers: (() => void)[] = [];
  let height = 72;
  const clearance = () => document.documentElement.style.getPropertyValue("--title-clearance");
  const header = () =>
    render(
      <SammlungHeader
        view="plants"
        options={[{ value: "plants", label: "Pflanzen" }]}
        onChoose={vi.fn()}
        caption="3 Pflanzen"
      />,
    );

  beforeEach(() => {
    observers.length = 0;
    height = 72;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: () => void) {
          observers.push(callback);
        }
        observe() {}
        unobserve() {}
        disconnect() {
          observers.splice(observers.indexOf(this.callback), 1);
        }
      },
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      return { height: this.hasAttribute("data-title-row") ? height : 0 } as DOMRect;
    });
  });

  it("US-QS-32 · #2797 the stuck title row has room below its text (padding, so the surface covers the gap), not outside it as a margin", () => {
    setViewportWidth(1024);
    header();
    const row = screen.getByRole("heading", { level: 1 }).closest("[data-title-row]");
    expect(row?.className).toContain("lg:sticky");
    expect(row?.className).toContain("lg:pb-1.5");
    expect(row?.className).not.toContain("lg:mb-1.5");
    expect(row?.className).not.toContain("md:sticky");
  });

  it("US-QS-32 · SG-HEAD-05 the stuck title row lies above the sticky group headings (z-10), so the menu Ansicht opened in it is not covered", () => {
    setViewportWidth(1024);
    header();
    const row = screen.getByRole("heading", { level: 1 }).closest("[data-title-row]");
    // The row is a stacking context from lg (sticky and z): the panel of a menu in it (z-30) counts as the row's layer, which
    // must be above the layer of the headings that stick below the row (`grouped-list` STICKY, z-10).
    expect(row?.className).toContain("lg:z-20");
    expect(row?.className).not.toContain("lg:z-10");
  });

  it("US-QS-32 · #2797 from lg the height of the title row is written as `--title-clearance`, and it follows the row when the row changes", () => {
    setViewportWidth(1024);
    header();
    expect(clearance()).toBe("72px");
    height = 96;
    act(() => observers.forEach((callback) => callback()));
    expect(clearance()).toBe("96px");
  });

  it("US-QS-32 · #2797 the value goes when the page does: no stale room for the next page", () => {
    setViewportWidth(1024);
    const view = header();
    expect(clearance()).toBe("72px");
    view.unmount();
    expect(clearance()).toBe("");
  });

  it.each([360, 768, 1023])(
    "US-QS-32 · #2797 at %i px (below lg) the row is in the top bar and nothing sticks under it: no clearance",
    (width) => {
      setViewportWidth(width);
      header();
      expect(clearance()).toBe("");
    },
  );

  it("US-QS-32 · #2797 crossing lg writes and removes the value, so a turned tablet does not keep a stale height", () => {
    setViewportWidth(1024);
    header();
    expect(clearance()).toBe("72px");
    act(() => setViewportWidth(360));
    expect(clearance()).toBe("");
  });
});

describe("US-QS-15 · SG-SHAPE-07 the body of the shown view stands under the switch", () => {
  const view = (bare: boolean) => (
    <SammlungHeader
      view="plants"
      options={[{ value: "plants", label: "Pflanzen" }]}
      onChoose={vi.fn()}
      caption="3 Pflanzen"
      body={<div data-testid="body">Liste</div>}
      bare={bare}
    />
  );

  it("US-QS-15 · SG-SHAPE-07 the count, the switch and the body are one column, 8 px apart", () => {
    render(view(false));
    const column = screen.getByTestId("body").parentElement;
    expect(column?.className).toContain("gap-2");
    expect(column?.firstElementChild?.textContent).toBe("3 Pflanzen");
  });

  it("US-QS-15 · US-QS-32 a mode with a title area of its own takes the header away and keeps the body mounted", () => {
    const { rerender } = render(view(false));
    const body = screen.getByTestId("body");
    rerender(view(true));
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.queryByText("3 Pflanzen")).toBeNull();
    expect(screen.getByTestId("body")).toBe(body);
    rerender(view(false));
    expect(screen.getByTestId("body")).toBe(body);
  });
});
