// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as network from "@/shared/platform/browser/network";
import { Button, type ButtonProps } from "./button";
import { NetworkSlot } from "./button.network-gate";

// The network hook is spied on: a plain Button must never call it (no listener, no re-render for the network state).
vi.mock("@/shared/platform/browser/network", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/platform/browser/network")>();
  return { ...actual, useOnline: vi.fn(actual.useOnline) };
});

afterEach(cleanup);

// A border of the variant itself, not the forced-colors border of the base look (`forced-colors:border`).
const hasOwnBorder = (classes: string) => classes.split(/\s+/).some((c) => /^border(-|$)/.test(c));

describe("Button (US-QS-07, DS-15, DS-34, DS-36)", () => {
  it("US-QS-07 · DS-36 renders a native button that fires onClick and keeps its name", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Sichern</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("US-QS-07 · DS-36 forwards the ref and spreads native props", () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button ref={ref} type="submit" data-testid="b">
        Senden
      </Button>,
    );
    expect(ref.current).toBe(screen.getByTestId("b"));
    expect(ref.current?.type).toBe("submit");
  });

  it("US-QS-07 · DS-31 caller classes win over the variant classes", () => {
    render(<Button className="rounded-full px-10">Rund</Button>);
    const cls = screen.getByRole("button", { name: "Rund" }).className;
    expect(cls).toContain("rounded-full");
    expect(cls).toContain("px-10");
    expect(cls).not.toContain("px-4");
  });

  it("US-QS-07 · DS-15 every size keeps a 44 px minimum hit area", () => {
    for (const size of ["default", "sm", "lg", "touch"] as const) {
      render(<Button size={size}>{size}</Button>);
      expect(screen.getByRole("button", { name: size }).className).toMatch(/min-h-\[4[48]px\]/);
    }
    render(<Button size="icon" aria-label="Schließen" />);
    const icon = screen.getByRole("button", { name: "Schließen" }).className;
    expect(icon).toContain("min-h-[44px]");
    expect(icon).toContain("min-w-[44px]");
  });

  it("US-QS-32 the row size is a full-width, square row of at least 44 px with no pill radius (SG-SHAPE-03)", () => {
    render(
      <Button size="row" variant="ghost">
        Zeile
      </Button>,
    );
    const cls = screen.getByRole("button", { name: "Zeile" }).className;
    expect(cls).toContain("w-full");
    expect(cls).toContain("min-h-11");
    expect(cls).toContain("rounded-none");
    expect(cls).not.toContain("rounded-pill");
    expect(cls).not.toContain("rounded-control");
  });

  it("US-QS-07 · DS-15 sm button has a 44 px minimum width (issue 970)", () => {
    render(<Button size="sm">Ok</Button>);
    const cls = screen.getByRole("button", { name: "Ok" }).className;
    expect(cls).toContain("min-h-[44px]");
    expect(cls).toContain("min-w-[44px]");
  });

  it("US-QS-07 · DS-15 no size shrinks below 44 px on wider viewports", () => {
    for (const size of ["default", "sm", "lg", "touch", "icon"] as const) {
      render(
        <Button size={size} aria-label={size}>
          {size}
        </Button>,
      );
      expect(screen.getByRole("button", { name: size }).className).not.toMatch(
        /(?:sm|md|lg|xl|2xl):min-h-/,
      );
    }
  });

  it("US-QS-07 · DS-37 shows a focus ring that comes with outline-none", () => {
    render(<Button>Fokus</Button>);
    const cls = screen.getByRole("button", { name: "Fokus" }).className;
    expect(cls).toContain("focus-visible:ring-2");
    expect(cls).toContain("focus-visible:ring-ring");
  });

  it("US-QS-07 · DS-39 a disabled button is not clickable and says so", async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Gesperrt
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Gesperrt" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.className).toContain("disabled:pointer-events-none");
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  // jsdom computes no colours: the rule is read from the classes; the drawn contrast is measured in the PR (SG-COLOR-06).
  const classesOf = (name: string) => screen.getByRole("button", { name }).className.split(/\s+/);

  /** Renders the variant once disabled and once blocked and gives the classes of both. */
  const offButtons = (variant: NonNullable<ButtonProps["variant"]>) => {
    render(
      <>
        <Button variant={variant} disabled>
          Aus
        </Button>
        <Button variant={variant} blocked>
          Gesperrt
        </Button>
      </>,
    );
    return [classesOf("Aus"), classesOf("Gesperrt")];
  };

  it.each(["default", "secondary", "tinted", "destructive"] as const)(
    "US-QS-07 · SG-BTN-05 a disabled or blocked %s button is a neutral fill with neutral text, not a faded colour (issue 3466)",
    (variant) => {
      for (const classes of offButtons(variant)) {
        expect(classes).toEqual(
          expect.arrayContaining([
            "disabled:bg-muted",
            "disabled:text-muted-foreground",
            "aria-disabled:bg-muted",
            "aria-disabled:text-muted-foreground",
            // `aria-disabled` still gets the pointer: hover must not bring the variant colour back.
            "aria-disabled:hover:bg-muted",
            "aria-disabled:hover:text-muted-foreground",
          ]),
        );
        expect(classes.filter((c) => c.includes("opacity-"))).toEqual([]);
      }
    },
  );

  it.each(["plain", "destructive-plain", "ghost", "link"] as const)(
    "US-QS-07 · SG-BTN-05 a disabled or blocked %s button has neutral text and gains no fill (issue 3466)",
    (variant) => {
      for (const classes of offButtons(variant)) {
        expect(classes).toEqual(
          expect.arrayContaining([
            "disabled:text-muted-foreground",
            "aria-disabled:text-muted-foreground",
            "aria-disabled:hover:text-muted-foreground",
            "aria-disabled:hover:bg-transparent",
          ]),
        );
        // Only `link` underlines on hover, so only it takes the underline back.
        expect(classes.includes("aria-disabled:hover:no-underline")).toBe(variant === "link");
        expect(classes.filter((c) => /disabled:.*bg-muted|opacity-/.test(c))).toEqual([]);
      }
    },
  );

  it("US-QS-07 · SG-BTN-05 in forced colors GrayText marks a disabled or blocked button (issue 3466)", () => {
    render(<Button blocked>Gesperrt</Button>);
    expect(classesOf("Gesperrt")).toEqual(
      expect.arrayContaining([
        "forced-colors:disabled:text-[color:GrayText]",
        "forced-colors:disabled:border-[color:GrayText]",
        "forced-colors:aria-disabled:text-[color:GrayText]",
        "forced-colors:aria-disabled:border-[color:GrayText]",
      ]),
    );
  });

  it("US-QS-07 · DS-15 · US-QS-15 a pending button is busy, keeps the focus, takes no press and announces the German default text", async () => {
    const onClick = vi.fn();
    render(
      <Button pending onClick={onClick}>
        Sichern
      </Button>,
    );
    const button = screen.getByRole("button") as HTMLButtonElement;
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain("Lädt …");
    expect(button.textContent).toContain("Sichern");
    await userEvent.click(button);
    expect(document.activeElement).toBe(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("US-QS-15 · issue 3144 a blocked button keeps the focus: no press, no submit (Enter included), no spinner, nothing for an ancestor", async () => {
    const onClick = vi.fn();
    const onRow = vi.fn();
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <div onClick={onRow}>
        <form onSubmit={onSubmit}>
          <input aria-label="Name" />
          <Button type="submit" blocked onClick={onClick}>
            Sichern
          </Button>
        </form>
      </div>,
    );
    const button = screen.getByRole("button", { name: "Sichern" }) as HTMLButtonElement;
    button.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    await userEvent.click(button);
    expect(document.activeElement).toBe(button);
    expect(button.disabled).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("aria-busy")).toBeNull();
    expect(button.textContent).toBe("Sichern");
    // A held button does not move under a press either.
    expect(button.className).toContain("aria-disabled:active:scale-100");
    expect(onRow).not.toHaveBeenCalled();
    onRow.mockClear();
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Aloe{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("US-QS-32 SG-COPY-04 the default pending label is 'Lädt …' with a space before the ellipsis", () => {
    render(<Button pending>Sichern</Button>);
    const text = screen.getByRole("button").textContent ?? "";
    expect(text).toContain("Lädt …");
  });

  it("US-QS-07 · DS-15 the pending text can be replaced by the caller", () => {
    render(
      <Button pending pendingLabel="Wird gesichert…">
        Sichern
      </Button>,
    );
    expect(screen.getByRole("button").textContent).toContain("Wird gesichert…");
  });

  it("US-QS-07 · DS-15 an idle button is not marked busy", () => {
    render(<Button>Ruhig</Button>);
    expect(screen.getByRole("button").hasAttribute("aria-busy")).toBe(false);
  });

  it("US-QS-07 · DS-17 an icon-only button is named by its aria-label and hides the glyph", () => {
    render(
      <Button size="icon" aria-label="Schließen">
        <svg data-testid="glyph" aria-hidden="true" />
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Schließen" })).toBeTruthy();
    expect(screen.getByTestId("glyph").getAttribute("aria-hidden")).toBe("true");
  });

  it("US-QS-07 · SG-ICON-01 an icon in a button keeps its size and does not take the press (issue 2564)", () => {
    // jsdom has no layout: the rule is checked in the class string; the width at 320 px is the story `LongLabelWithIcon`.
    for (const size of ["default", "sm", "lg", "touch", "row"] as const) {
      render(
        <Button size={size}>
          <svg data-testid={`glyph-${size}`} aria-hidden="true" className="size-5" />
          Zur Pflanze mit dem sehr langen Namen
        </Button>,
      );
      const glyph = screen.getByTestId(`glyph-${size}`);
      const classes = (glyph.closest("button")?.className ?? "").split(/\s+/);
      expect(classes).toContain("[&_svg]:shrink-0");
      expect(classes).toContain("[&_svg]:pointer-events-none");
      // Upstream's default `size-4` is not taken: SG-ICON-01 fixes 20 px and every caller sets its own size class.
      expect(classes.some((c) => c.startsWith("[&_svg]:size-"))).toBe(false);
      // The icon's own size class stays on the icon, not on the button.
      expect(glyph.getAttribute("class")).toBe("size-5");
    }
  });

  it("US-QS-07 · SG-ICON-01 a link button (asChild) gets the same icon rules (issue 2564)", () => {
    render(
      <Button asChild variant="tinted">
        <a href="/pflanzen">
          <svg aria-hidden="true" className="size-5" />
          Zu den Pflanzen
        </a>
      </Button>,
    );
    const classes = screen.getByRole("link", { name: "Zu den Pflanzen" }).className.split(/\s+/);
    expect(classes).toContain("[&_svg]:shrink-0");
    expect(classes).toContain("[&_svg]:pointer-events-none");
  });

  it("US-QS-07 · DS-17 an icon-only button without aria-label does not type-check", () => {
    // @ts-expect-error size="icon" requires aria-label
    render(<Button size="icon" />);
  });

  it("US-QS-07 · DS-36 asChild renders the child element with the button styling and keeps link semantics", () => {
    render(
      <Button asChild variant="tinted">
        <a href="/pflanzen">Zu den Pflanzen</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Zu den Pflanzen" });
    expect(link.getAttribute("href")).toBe("/pflanzen");
    expect(screen.queryByRole("button")).toBeNull();
    expect(link.className.split(/\s+/)).toContain("bg-accent");
    expect(hasOwnBorder(link.className)).toBe(false);
  });

  it("US-QS-07 · DS-35 offers every named variant", () => {
    for (const variant of [
      "default",
      "secondary",
      "tinted",
      "plain",
      "destructive-plain",
      "ghost",
      "destructive",
      "link",
    ] as const) {
      render(<Button variant={variant}>{variant}</Button>);
      expect(screen.getByRole("button", { name: variant })).toBeTruthy();
    }
  });

  it("US-QS-32 · SG-BTN-01 tinted is an accent fill with dark green text and no border", () => {
    render(<Button variant="tinted">Anbieten</Button>);
    const classes = screen.getByRole("button", { name: "Anbieten" }).className.split(/\s+/);
    expect(classes).toContain("bg-accent");
    expect(classes).toContain("text-accent-foreground");
    expect(hasOwnBorder(classes.join(" "))).toBe(false);
  });

  it("US-QS-32 · SG-BTN-01 plain is green text only, with no fill and no border", () => {
    render(<Button variant="plain">Später</Button>);
    const classes = screen.getByRole("button", { name: "Später" }).className.split(/\s+/);
    expect(classes).toContain("text-primary");
    expect(classes.some((c) => /^bg-/.test(c))).toBe(false);
    expect(hasOwnBorder(classes.join(" "))).toBe(false);
  });

  it("US-QS-32 · SG-BTN-03 destructive-plain is red text with no fill and no border", () => {
    render(<Button variant="destructive-plain">Konto löschen</Button>);
    const classes = screen.getByRole("button", { name: "Konto löschen" }).className.split(/\s+/);
    expect(classes).toContain("text-destructive");
    expect(classes.some((c) => /^bg-/.test(c))).toBe(false);
    expect(hasOwnBorder(classes.join(" "))).toBe(false);
  });

  it("US-QS-32 · SG-BTN-01 no button variant draws a border of its own", () => {
    for (const variant of [
      "default",
      "secondary",
      "tinted",
      "plain",
      "destructive-plain",
    ] as const) {
      render(<Button variant={variant}>{`v-${variant}`}</Button>);
      const cls = screen.getByRole("button", { name: `v-${variant}` }).className;
      expect(hasOwnBorder(cls), variant).toBe(false);
    }
  });

  it("US-QS-14 · Greenhouse look: pill shape, semibold and a press scale; icon buttons use the control radius", () => {
    render(
      <>
        <Button>Sichern</Button>
        <Button size="icon" aria-label="Mehr">
          +
        </Button>
      </>,
    );
    const pill = screen.getByRole("button", { name: "Sichern" }).className;
    expect(pill).toContain("rounded-pill");
    expect(pill).toContain("font-semibold");
    expect(pill).toContain("active:scale-[0.98]");
    expect(screen.getByRole("button", { name: "Mehr" }).className).toContain("rounded-control");
  });

  it("US-QS-32 · SG-BTN-01 secondary is the tinted look without a border (owner decision 2026-11-20)", () => {
    render(
      <>
        <Button variant="tinted">Anbieten</Button>
        <Button variant="secondary">Abbrechen</Button>
      </>,
    );
    const tinted = screen.getByRole("button", { name: "Anbieten" }).className.split(/\s+/);
    const secondary = screen.getByRole("button", { name: "Abbrechen" }).className.split(/\s+/);
    expect(secondary).toContain("bg-accent");
    expect(secondary).toContain("text-accent-foreground");
    expect(secondary).toContain("hover:bg-accent/80");
    expect(secondary).not.toContain("bg-secondary");
    expect(secondary).not.toContain("border-input");
    expect(hasOwnBorder(secondary.join(" "))).toBe(false);
    expect(secondary.slice().sort()).toEqual(tinted.slice().sort());
  });

  it("US-QS-32 · SG-BTN-01 every button keeps its boundary in forced colors, whatever its fill", () => {
    render(<Button variant="secondary">Abbrechen</Button>);
    const cls = screen.getByRole("button", { name: "Abbrechen" }).className.split(/\s+/);
    expect(cls).toContain("forced-colors:border");
    expect(cls).toContain("forced-colors:border-[color:ButtonText]");
  });
});

describe("Button needsNetwork (US-QS-30 · SG-BTN-05, SG-STATE-05)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("US-QS-30 · offline a button that needs the network does not run its action and says why next to it", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onClick = vi.fn();
    render(
      <Button needsNetwork onClick={onClick}>
        Gießen
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Gießen" });
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button.getAttribute("aria-disabled")).toBe("true");
    const reason = document.getElementById(button.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Du bist offline. Das geht erst wieder mit Verbindung.");
    expect(reason?.className).not.toContain("sr-only");
  });

  it("US-QS-30 · going offline keeps the same button and its focus", () => {
    const state = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(true);
    render(<Button needsNetwork>Gießen</Button>);
    const button = screen.getByRole("button", { name: "Gießen" });
    button.focus();
    state.mockReturnValue(false);
    act(() => window.dispatchEvent(new Event("offline")));
    expect(screen.getByRole("button", { name: "Gießen" })).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBe("true");
  });

  it("US-QS-30 · online again the button is active without a reload", async () => {
    const state = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onClick = vi.fn();
    render(
      <Button needsNetwork onClick={onClick}>
        Gießen
      </Button>,
    );
    state.mockReturnValue(true);
    act(() => window.dispatchEvent(new Event("online")));
    const button = screen.getByRole("button", { name: "Gießen" });
    expect(button.hasAttribute("aria-disabled")).toBe(false);
    expect(button.hasAttribute("aria-describedby")).toBe(false);
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("US-QS-30 · a button without needsNetwork stays active offline and listens to nothing (buffered writes, DS-11)", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    vi.mocked(network.useOnline).mockClear();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Gießen</Button>);
    const button = screen.getByRole("button", { name: "Gießen" });
    expect(button.hasAttribute("aria-disabled")).toBe(false);
    expect(network.useOnline).not.toHaveBeenCalled();
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("US-QS-30 · in a NetworkSlot the reason stands once below the group and every button names it", () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    render(
      <NetworkSlot>
        <Button needsNetwork>Sichern</Button>
        <Button needsNetwork>Abbrechen-Ziel</Button>
      </NetworkSlot>,
    );
    const first = screen.getByRole("button", { name: "Sichern" });
    const second = screen.getByRole("button", { name: "Abbrechen-Ziel" });
    expect(first.getAttribute("aria-describedby")).toBe(second.getAttribute("aria-describedby"));
    const reason = document.getElementById(first.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Du bist offline. Das geht erst wieder mit Verbindung.");
    // The line is a sibling after the buttons, never inside the row of buttons.
    expect(reason?.parentElement).toBe(first.parentElement);
    expect(first.nextElementSibling?.contains(reason ?? null) ?? false).toBe(false);
  });

  it("US-QS-30 · a visible: false slot keeps the reason for assistive technology only", () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    render(
      <NetworkSlot visible={false}>
        <Button needsNetwork>Ja</Button>
      </NetworkSlot>,
    );
    const button = screen.getByRole("button", { name: "Ja" });
    const reason = document.getElementById(button.getAttribute("aria-describedby") ?? "");
    expect(reason?.className).toContain("sr-only");
  });

  it("US-QS-30 · a caller's aria-describedby is kept, the reason is added to it", () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    render(
      <>
        <p id="hint">Hilfe</p>
        <Button needsNetwork aria-describedby="hint">
          Gießen
        </Button>
      </>,
    );
    const ids = (
      screen.getByRole("button", { name: "Gießen" }).getAttribute("aria-describedby") ?? ""
    ).split(" ");
    expect(ids[0]).toBe("hint");
    expect(ids).toHaveLength(2);
    expect(document.getElementById(ids[1] ?? "")?.textContent).toContain("Du bist offline");
  });

  it("US-QS-30 · needsNetwork cannot be combined with asChild: the child's own press would run past the gate", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(
        <Button asChild needsNetwork>
          <a href="/x">Link</a>
        </Button>,
      ),
    ).toThrow(/needsNetwork cannot be combined with asChild/);
  });
});

describe("US-QS-15 a filled button in the top bar of a page (SG-BTN-07, issue 3077)", () => {
  const filled = ["default", "secondary", "tinted", "destructive"] as const;
  const unfilled = ["plain", "ghost", "link", "destructive-plain"] as const;
  type ButtonSize = NonNullable<ButtonProps["size"]>;
  // Read from the rendered element: the class merge of `cn` must keep every class of the shape.
  const barClasses = (variant: (typeof filled | typeof unfilled)[number], size: ButtonSize) => {
    cleanup();
    render(
      <Button variant={variant} size={size} aria-label="x">
        x
      </Button>,
    );
    return screen
      .getByRole("button")
      .className.split(/\s+/)
      .filter((c) => c.startsWith("page-bar:"));
  };

  it.each(filled)("US-QS-15 draws the %s fill 36 px high in the bar", (variant) => {
    for (const size of ["default", "sm", "icon"] as const)
      expect(barClasses(variant, size)).toEqual(
        expect.arrayContaining([
          "page-bar:border-y-4",
          "page-bar:border-transparent",
          "page-bar:bg-clip-padding",
        ]),
      );
  });

  it.each(unfilled)("US-QS-15 keeps the look of a %s button, which has no fill", (variant) => {
    for (const size of ["default", "sm", "icon"] as const)
      expect(barClasses(variant, size)).toEqual([]);
  });

  it("US-QS-15 changes no other button height", () => {
    for (const size of ["lg", "touch", "row"] as const)
      expect(barClasses("default", size)).toEqual([]);
  });
});
