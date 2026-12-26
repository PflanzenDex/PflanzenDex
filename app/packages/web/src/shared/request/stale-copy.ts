// A page that shows a stored copy tells it here when that copy was loaded, and one line above the page names the day
// (US-QS-30). Outside such a line a copy is told to nobody: the line belongs to the content of a page, not to the frame.
import { createContext, useContext, useEffect } from "react";

/** Adds the time of a copy that is on screen; the returned function takes it away. */
export type Register = (at: number) => () => void;

export const StaleCopyContext = createContext<Register>(() => () => undefined);

export function useStaleCopy(at: number | undefined): void {
  const register = useContext(StaleCopyContext);
  useEffect(() => (at === undefined ? undefined : register(at)), [at, register]);
}
