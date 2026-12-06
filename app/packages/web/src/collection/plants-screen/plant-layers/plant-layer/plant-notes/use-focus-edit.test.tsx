// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useFocusEditAfterFirstNote } from "./use-focus-edit";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

const ID = "notes-e1";
function bar() {
  const edit = document.createElement("button");
  edit.id = `${ID}-opener`;
  document.body.append(edit);
  return edit;
}

describe("US-QS-32 · SG-STATE-01 · WCAG 2.4.3 the focus goes to 'Notiz bearbeiten' after the first note, and only then", () => {
  it("US-QS-32 a write from the empty page that saved a note puts the focus on the bar's action once the sheet is closed", () => {
    const edit = bar();
    const { result, rerender } = renderHook(
      (p: { notes: string | null; open: boolean }) =>
        useFocusEditAfterFirstNote(p.notes, p.open, ID),
      {
        initialProps: { notes: null as string | null, open: false },
      },
    );
    result.current.current = true;
    rerender({ notes: null, open: true });
    rerender({ notes: "Text", open: false });
    expect(document.activeElement).toBe(edit);
    expect(result.current.current).toBe(false);
  });

  it("US-QS-32 a write that was cancelled clears the flag when the sheet closes: a note that arrives later does not take the focus", () => {
    const edit = bar();
    const { result, rerender } = renderHook(
      (p: { notes: string | null; open: boolean }) =>
        useFocusEditAfterFirstNote(p.notes, p.open, ID),
      {
        initialProps: { notes: null as string | null, open: false },
      },
    );
    result.current.current = true;
    rerender({ notes: null, open: true });
    rerender({ notes: null, open: false });
    expect(result.current.current).toBe(false);
    rerender({ notes: "von einem anderen Gerät", open: false });
    expect(document.activeElement).not.toBe(edit);
  });

  it("US-QS-32 nothing waits at the start: a note that is there moves no focus", () => {
    const edit = bar();
    renderHook(() => useFocusEditAfterFirstNote("Text", false, ID));
    expect(document.activeElement).not.toBe(edit);
  });
});
