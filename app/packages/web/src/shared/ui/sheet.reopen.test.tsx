// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Sheet, SheetContent } from "./sheet";
import { useSnapBack } from "./sheet.snap-back";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
});

afterEach(cleanup);

function Toggle(props: { onOpen: (event: Event) => void }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button onClick={() => setOpen((o) => !o)}>Schicht wechseln</button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title="Messen" onOpenAutoFocus={props.onOpen}>
          <input aria-label="Wert" />
        </SheetContent>
      </Sheet>
    </>
  );
}

const order = () => {
  const dialog = screen.getByRole("dialog", { name: "Messen", hidden: true });
  const overlay = document.querySelector("[data-vaul-overlay]") as HTMLElement;
  return overlay.compareDocumentPosition(dialog) & Node.DOCUMENT_POSITION_FOLLOWING;
};

// US-QS-32 · SG-SHEET-03: a sheet that a layer above it hides and shows again has its overlay before its content in the page, so
// the overlay never lies on the form; the content is not made again, so the focus on open runs once for each opening.
describe("US-QS-32 a sheet that opens again", () => {
  it("US-QS-32 an overlay that enters the page after the content of its sheet (the old content was still leaving) is put before it", () => {
    const { result } = renderHook(() => useSnapBack(0, null, () => undefined));
    const content = document.createElement("div");
    const overlay = document.createElement("div");
    document.body.append(content);
    result.current.content(content);
    document.body.append(overlay);
    expect(content.compareDocumentPosition(overlay) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    result.current.overlay(overlay);
    expect(overlay.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // An overlay that is before its content, or whose content is somewhere else, stays where it is.
    const other = document.createElement("section");
    const apart = document.createElement("div");
    document.body.append(other);
    other.append(apart);
    result.current.overlay(apart);
    expect(apart.parentElement).toBe(other);
    content.remove();
    overlay.remove();
    other.remove();
  });

  it("US-QS-32 once its old content is gone, it opens as it always did: the overlay before the content, the focus on open once more", async () => {
    const onOpen = vi.fn((event: Event) => event.preventDefault());
    render(<Toggle onOpen={onOpen} />);
    await screen.findByRole("dialog", { name: "Messen" });
    fireEvent.click(screen.getByText("Schicht wechseln"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Messen" })).toBeNull());
    fireEvent.click(screen.getByText("Schicht wechseln"));
    await screen.findByRole("dialog", { name: "Messen" });
    await waitFor(() => expect(onOpen).toHaveBeenCalledTimes(2));
    expect(order()).not.toBe(0);
  });
});
