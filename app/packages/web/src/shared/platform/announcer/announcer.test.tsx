// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { AnnouncerProvider } from "./announcer";
import { useAnnounce } from "./context";

afterEach(cleanup);

function Save() {
  const announcer = useAnnounce();
  return (
    <>
      <input aria-label="Name" />
      <button type="button" onClick={() => announcer?.announce("Gesichert")}>
        Sichern
      </button>
      <button type="button" onClick={() => announcer?.announce("Behandlung abgehakt")}>
        Abhaken
      </button>
    </>
  );
}

// The announcer's own region (`sr-only`).
const region = () => document.querySelector<HTMLElement>(".sr-only[aria-live=polite]");

function Offline() {
  const announcer = useAnnounce();
  return (
    <>
      <button
        type="button"
        onClick={() =>
          announcer?.announce("Du bist offline.", "Die Änderung wartet, bis du wieder online bist.")
        }
      >
        Offline melden
      </button>
      <button type="button" onClick={() => announcer?.announce("", null)}>
        Note zurücknehmen
      </button>
      <p data-testid="note">{announcer?.note ?? "keine Note"}</p>
    </>
  );
}

describe("US-QS-32 · a note is text in the context and no overlay: the shell shows it in its banner (SG-FEED-05, SG-FEED-02)", () => {
  it("US-QS-32 · SG-FEED-05 the provider covers nothing: the note is in the context, announced once, and no element floats over the page", async () => {
    render(
      <AnnouncerProvider>
        <p>Inhalt</p>
        <Offline />
      </AnnouncerProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Offline melden" }));
    expect(screen.getByTestId("note").textContent).toBe(
      "Die Änderung wartet, bis du wieder online bist.",
    );
    // The text is on screen once (the context's reader), and the provider adds no overlay of its own.
    expect(screen.getAllByText("Die Änderung wartet, bis du wieder online bist.")).toHaveLength(1);
    expect(document.querySelector(".fixed")).toBeNull();
    expect(document.querySelector(".pointer-events-none")).toBeNull();
    expect(region()?.textContent).toBe("Du bist offline.");
    await userEvent.click(screen.getByRole("button", { name: "Note zurücknehmen" }));
    expect(screen.getByTestId("note").textContent).toBe("keine Note");
  });
});

describe("US-QS-10 · one polite live region for every announcement (4.1.3)", () => {
  it("US-QS-10 announces a result in the live region without moving the focus", async () => {
    render(
      <AnnouncerProvider>
        <Save />
      </AnnouncerProvider>,
    );
    await userEvent.click(screen.getByLabelText("Name"));
    await userEvent.keyboard("{Tab}");
    const button = screen.getByRole("button", { name: "Sichern" });
    expect(document.activeElement).toBe(button);
    await userEvent.keyboard("{Enter}");
    expect(region()?.textContent).toBe("Gesichert");
    expect(document.activeElement).toBe(button);
  });

  it("US-QS-10 the region exists before the first message, so a screen reader notices the change", () => {
    render(
      <AnnouncerProvider>
        <Save />
      </AnnouncerProvider>,
    );
    expect(region()).not.toBeNull();
    expect(region()?.textContent).toBe("");
    expect(document.querySelectorAll(".sr-only[aria-live]")).toHaveLength(1);
  });

  it("US-QS-10 the same message twice in a row is announced twice", async () => {
    render(
      <AnnouncerProvider>
        <Save />
      </AnnouncerProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    const first = region()?.textContent;
    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    });
    const second = region()?.textContent;
    expect(second?.trim()).toBe("Gesichert");
    expect(second).not.toBe(first);
  });

  it("US-QS-10 without a provider an announcement does nothing and does not fail", async () => {
    render(<Save />);
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    expect(region()).toBeNull();
  });
});
