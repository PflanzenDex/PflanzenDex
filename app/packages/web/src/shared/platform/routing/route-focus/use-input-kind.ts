import { useEffect } from "react";

/**
 * The kind of input used last, on the page root (US-QS-15): tokens.css draws no frame on a heading focused after a tap or
 * click; a key press brings the browser's focus ring back.
 */
export function useInputKind(): void {
  useEffect(() => {
    const root = document.documentElement;
    const pointer = () => root.setAttribute("data-input", "pointer");
    const keyboard = () => root.setAttribute("data-input", "keyboard");
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", keyboard, true);
    };
  }, []);
}
