import * as React from "react";
import type { KeyboardShortcutMode } from "@pflanzendex/core";
import { isTextTarget, matchesShortcut } from "@/shared/platform/device/keyboard/keys";
import { REGISTER } from "@/shared/platform/device/keyboard/register";
import { useShortcuts } from "@/shared/platform/device/keyboard/shortcut-provider/shortcut-provider";

const DIALOG = '[role="dialog"][data-state="open"]';
const SEARCH_FIELD = 'main input[type="search"]:not(:disabled)';

/**
 * Whether the app's shortcuts would take this key and leave the page (US-QS-11): not in a text field or behind a dialog,
 * not `?`, and not `/` on a page with its own search field, which only gets the focus.
 */
function leaves(event: KeyboardEvent, mode: KeyboardShortcutMode): boolean {
  if (event.defaultPrevented || isTextTarget(event.target)) return false;
  if (document.querySelector(DIALOG)) return false;
  const spec = REGISTER.find((s) => matchesShortcut(event, s, mode));
  if (!spec || spec.id === "overview") return false;
  return spec.id !== "search" || !document.querySelector(SEARCH_FIELD);
}

/**
 * A keyboard shortcut off the page with changed input (SG-FORM-06): it has no link to click, so the guard takes the key
 * before the shortcuts hear it, asks, and a discard presses the key again.
 */
export function useShortcutGuard(dirty: React.RefObject<boolean>, ask: (next: () => void) => void) {
  const { mode } = useShortcuts();
  React.useEffect(() => {
    if (mode === undefined) return;
    const onKey = (event: KeyboardEvent) => {
      if (!dirty.current || !leaves(event, mode)) return;
      event.preventDefault();
      const again = new KeyboardEvent("keydown", event);
      // Only once the question has gone: no shortcut fires while a dialog is open.
      ask(() => window.setTimeout(() => document.body.dispatchEvent(again)));
    };
    document.addEventListener("keydown", onKey, { capture: true });
    return () => document.removeEventListener("keydown", onKey, { capture: true });
  }, [dirty, ask, mode]);
}
