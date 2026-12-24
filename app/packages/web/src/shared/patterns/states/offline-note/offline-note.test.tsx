// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { OFFLINE_ANNOUNCEMENT, OfflineNote } from "./offline-note";

afterEach(() => {
  cleanup();
  delete (navigator as { onLine?: boolean }).onLine;
});

const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, "onLine", { configurable: true, value: online });

const TITLE = "Du bist offline";
const BODY =
  "Manches wird gesendet, sobald du wieder online bist. Anderes geht erst wieder mit Verbindung.";
// The note of a sheet or layer: one line, no title and no body (owner decision, issue 1866). Without a write that is kept
// and sent later it says only that the device is offline (issue 3223).
const SHORT = "Du bist offline.";

function SayBuffered() {
  const announcer = useAnnounce();
  return (
    <button
      type="button"
      onClick={() =>
        announcer?.announce("Du bist offline. Wird gesendet.", "Wird gesendet: Gesichert.")
      }
    >
      Puffern
    </button>
  );
}

describe("US-QS-32 · SG-STATE-05 the offline note is one piece with one wording", () => {
  it("US-QS-32 · SG-STATE-05 at the top offline it says so and what that means, in the banner look", () => {
    setOnline(false);
    render(<OfflineNote where="top" />);
    const note = screen.getByText(TITLE).closest("div[class*='border']");
    expect(note?.textContent).toContain(TITLE);
    expect(note?.textContent).toContain(BODY);
    // The warning look of the banner (SG-FEED-02, DS-38: icon and text).
    expect(note?.className).toContain("border-warning-border");
    expect(note?.querySelector("svg")).not.toBeNull();
  });

  it("US-QS-32 · SG-STATE-05 in a sheet offline it is one short line in the same banner look: no title, no body", () => {
    setOnline(false);
    render(<OfflineNote where="sheet" />);
    const note = screen.getByRole("note");
    expect(note.textContent).toBe(SHORT);
    expect(note.textContent).not.toContain(BODY);
    // One text block next to the icon, no heading line above it: the one line of the sheet.
    expect(note.querySelectorAll("p, strong, h1, h2, h3, h4, h5, h6")).toHaveLength(0);
    expect(note.className).toContain("border-warning-border");
    expect(note.querySelector("svg")).not.toBeNull();
    // The icon and the one line share their middle (a title and a body would align to the top edge).
    expect(note.className).toContain("items-center");
    expect(note.className).not.toContain("items-start");
  });

  it("US-QS-32 · SG-STATE-05 online it draws nothing, and it comes and goes with the network, without a reload", () => {
    setOnline(true);
    const { container } = render(<OfflineNote where="sheet" />);
    expect(container.textContent).toBe("");
    setOnline(false);
    act(() => void window.dispatchEvent(new Event("offline")));
    expect(screen.getByText(SHORT)).toBeTruthy();
    setOnline(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(screen.queryByText(SHORT)).toBeNull();
  });

  it("US-QS-32 · SG-FEED-04 the announced text is the title and the body of the note: one wording, no second text", () => {
    expect(OFFLINE_ANNOUNCEMENT).toBe(`${TITLE}. ${BODY}`);
  });
});

describe("US-QS-32 · SG-FEED-02 · SG-FEED-04 the note in a sheet shows the state and never announces it again", () => {
  it("US-QS-32 · SG-FEED-04 in a sheet it is no live region: no status, no alert, no aria-live, and the announcer stays silent", () => {
    setOnline(false);
    const { container } = render(
      <AnnouncerProvider>
        <OfflineNote where="sheet" />
      </AnnouncerProvider>,
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("note").textContent).toBe(SHORT);
    // The only live region is the announcer's, and the note put nothing into it.
    const live = container.querySelectorAll("[aria-live]");
    expect(live).toHaveLength(1);
    expect(live[0]?.textContent).toBe("");
    expect(container.querySelector("[aria-live] [role]")).toBeNull();
  });

  it("US-QS-32 · SG-FEED-02 at the top of the content it is the polite status that the shell announces once", () => {
    setOnline(false);
    render(<OfflineNote where="top" />);
    expect(screen.getByRole("status").textContent).toContain(TITLE);
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("US-QS-32 · SG-FEED-02 a note of the announcer takes the place of the offline text at the top; a sheet keeps its one short line", async () => {
    setOnline(false);
    render(
      <AnnouncerProvider>
        <SayBuffered />
        <OfflineNote where="sheet" />
        <OfflineNote where="top" />
      </AnnouncerProvider>,
    );
    expect(screen.getByRole("note").textContent).toBe(SHORT);
    expect(screen.getByRole("status").textContent).toContain(BODY);
    await act(async () => screen.getByRole("button", { name: "Puffern" }).click());
    expect(screen.getByRole("status").textContent).toContain("Wird gesendet: Gesichert.");
    expect(screen.getByRole("status").textContent).not.toContain("Manches wird gesendet");
    // The sheet says one thing, always: the state, not what the announcer reports.
    expect(screen.getByRole("note").textContent).toBe(SHORT);
  });

  it("US-QS-32 · SG-FEED-02 a note of the announcer while the device is online shows at the top of the content only, not in a sheet", async () => {
    setOnline(true);
    render(
      <AnnouncerProvider>
        <SayBuffered />
        <OfflineNote where="sheet" />
        <OfflineNote where="top" />
      </AnnouncerProvider>,
    );
    await act(async () => screen.getByRole("button", { name: "Puffern" }).click());
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Wird gesendet: Gesichert.");
  });
});
