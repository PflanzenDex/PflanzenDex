// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Banner, RefusalClose } from "./banner";

afterEach(cleanup);

describe("Banner (US-QS-07, DS-56)", () => {
  it.each(["info", "success", "warning"] as const)(
    "US-QS-07 · P-10 variant %s is a polite status",
    (variant) => {
      render(<Banner variant={variant}>Text</Banner>);
      expect(screen.getByRole("status").textContent).toBe("Text");
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it("US-QS-07 · P-10 error is an alert, read at once", () => {
    render(<Banner variant="error">Senden fehlgeschlagen</Banner>);
    expect(screen.getByRole("alert").textContent).toBe("Senden fehlgeschlagen");
  });

  it("US-QS-32 · SG-STATE-03 a focusable error banner shows its focus ring, for every error that takes the focus", () => {
    render(
      <Banner variant="error" tabIndex={-1}>
        Sichern hat nicht geklappt.
      </Banner>,
    );
    const banner = screen.getByRole("alert");
    expect(banner.className).toContain("focus-visible:outline-none");
    expect(banner.className).toContain("focus-visible:ring-2");
    expect(banner.className).toContain("focus-visible:ring-ring");
  });

  it("US-QS-32 · SG-SHAPE-08 · C-03 the content stands 12 px from the edge: 11 px of padding and the 1 px border inside it", () => {
    render(<Banner variant="warning">Text</Banner>);
    const classes = screen.getByRole("status").className.split(" ");
    expect(classes).toContain("border");
    expect(classes).toContain("p-[calc(--spacing(3)-1px)]");
    expect(classes).not.toContain("p-4");
  });

  it("US-QS-07 · info is the default variant and the icon is hidden from assistive technology", () => {
    const { container } = render(<Banner>Text</Banner>);
    expect(screen.getByRole("status").className).toContain("bg-secondary");
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("US-QS-07 · P-09 shows the title and an action that runs on click", () => {
    const onClick = vi.fn();
    render(
      <Banner variant="warning" title="Lichtzone unbekannt" action={{ label: "Wählen", onClick }}>
        Text
      </Banner>,
    );
    expect(screen.getByText("Lichtzone unbekannt")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Wählen" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("US-QS-07 · has no buttons without action and dismiss, and never closes itself", () => {
    vi.useFakeTimers();
    render(<Banner>Text</Banner>);
    expect(screen.queryByRole("button")).toBeNull();
    vi.advanceTimersByTime(600_000);
    vi.useRealTimers();
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("US-QS-07 · P-10 the close button has a German name and only calls onDismiss", () => {
    const onDismiss = vi.fn();
    render(<Banner onDismiss={onDismiss}>Text</Banner>);
    fireEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("US-QS-32 · SG-STATE-03 an onDismiss that is undefined (no held key) draws no close button", () => {
    render(
      <Banner variant="error" onDismiss={undefined}>
        Text
      </Banner>,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-QS-07 · DS-36 forwards ref, native props and puts caller classes last", () => {
    const ref = createRef<HTMLDivElement>();
    render(<Banner ref={ref} className="mx-auto" data-testid="b" />);
    expect(screen.getByTestId("b")).toBe(ref.current);
    expect(ref.current?.className.endsWith("mx-auto")).toBe(true);
  });

  it("US-QS-03 the dismiss and the action control of a banner inside a form do not submit the form", () => {
    const onSubmit = vi.fn();
    const onDismiss = vi.fn();
    const onAction = vi.fn();
    render(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <Banner
          variant="error"
          onDismiss={onDismiss}
          action={{ label: "Wählen", onClick: onAction }}
        >
          Text
        </Banner>
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    fireEvent.click(screen.getByRole("button", { name: "Wählen" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("RefusalClose, the control of a key conflict in a notice that is no Banner (US-QS-03, P-10)", () => {
  it("US-QS-03 a refusal that carries dismiss shows 'Hinweis schließen', and the click calls it", () => {
    const dismiss = vi.fn();
    render(
      <p role="alert">
        Deine erste Eingabe ist gesichert.
        <RefusalClose error={{ dismiss }} />
      </p>,
    );
    const button = screen.getByRole("button", { name: "Hinweis schließen" });
    // On its own line inside the notice, under its text (the class merge drops the button's inline-flex for flex).
    expect(button.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["flex", "w-fit", "mt-2"]),
    );
    expect(button.className.split(/\s+/)).not.toContain("inline-flex");
    fireEvent.click(button);
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it("US-QS-03 a refusal without dismiss (every code but the key conflict) and no refusal show no control", () => {
    const { rerender } = render(<RefusalClose error={{}} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<RefusalClose error={null} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-QS-03 the control is type=button: inside a form it never submits the form", () => {
    const onSubmit = vi.fn();
    render(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <RefusalClose error={{ dismiss: vi.fn() }} />
      </form>,
    );
    const button = screen.getByRole("button", { name: "Hinweis schließen" });
    expect(button.getAttribute("type")).toBe("button");
    fireEvent.click(button);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("US-QS-30 a banner action that writes at once", () => {
  afterEach(() => vi.restoreAllMocks());

  it("US-QS-30 · offline it does not run, keeps the button and says why in the banner", () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onClick = vi.fn();
    render(
      <Banner variant="warning" action={{ label: "Zurücknehmen", onClick, needsNetwork: true }}>
        Text
      </Banner>,
    );
    const button = screen.getByRole("button", { name: "Zurücknehmen" });
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button.getAttribute("aria-disabled")).toBe("true");
    const reason = document.getElementById(button.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Du bist offline. Das geht erst wieder mit Verbindung.");
    expect(screen.getByRole("status").contains(reason ?? null)).toBe(true);
  });

  it("US-QS-30 · online again the action runs without a reload", () => {
    const state = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onClick = vi.fn();
    render(<Banner action={{ label: "Erneut", onClick, needsNetwork: true }}>Text</Banner>);
    state.mockReturnValue(true);
    act(() => window.dispatchEvent(new Event("online")));
    fireEvent.click(screen.getByRole("button", { name: "Erneut" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
