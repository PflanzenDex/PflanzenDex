import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { withoutLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import { refreshPlace, rememberPlace } from "./place-store";
import { isRestorable } from "./restore";

/**
 * Records the place of the signed-in keeper for the next start (SG-SYS-02, US-QS-32): the address with its search, without an
 * open sheet (a start never opens with a dialog), on every step and again when the keeper leaves the app, so the 8 hours count
 * from the last moment they were here and not from the last tap. Only addresses that a route knows are stored. It needs
 * the account because the place belongs to it (P-04).
 */
export function usePlaceMemory(account: string): void {
  const { pathname, search } = useLocation();
  const address = `${pathname}${withoutLayer(search)}`;
  const latest = useRef<string | null>(null);

  useEffect(() => {
    latest.current = isRestorable(address) ? address : null;
    if (latest.current) rememberPlace(account, latest.current, Date.now());
  }, [account, address]);

  useEffect(() => {
    const leave = () => {
      if (latest.current) refreshPlace(account, latest.current, Date.now());
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") leave();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", leave);
    };
  }, [account]);
}
