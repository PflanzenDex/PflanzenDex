import { useEffect, useRef, useState } from "react";
import type { Species } from "@pflanzendex/core";
import { useNavigate } from "react-router";
import { plantAddress } from "../../../shared/patterns/navigation/navigation/navigation";

/** How long the sheet may take to leave after a save before the landing is dropped (starting value, assumption). */
const LANDING_MS = 1500;

/**
 * After the save the sheet closes and the page of the new plant opens (US-QS-32, SG-SHEET-09). The page is pushed only when the
 * sheet's address is gone, so Back from the plant lands on the list and not on the sheet again. Returns the function that
 * closes the sheet and names the plant to land on. The landing belongs to the opening that saved: a save that ends after the
 * keeper has left the sheet, and a sheet that opens again before the landing, open no page of a plant nobody asked for.
 */
export function useLanding(open: boolean, closeLayer: () => void) {
  const navigate = useNavigate();
  const [landOn, setLandOn] = useState<{ id: string; opening: number } | null>(null);
  const opening = useRef(0);
  const was = useRef(false);
  if (open && !was.current) opening.current += 1;
  was.current = open;
  useEffect(() => {
    if (landOn === null || open) return;
    setLandOn(null);
    if (landOn.opening === opening.current) void navigate(plantAddress(landOn.id));
  }, [landOn, open, navigate]);
  // A close that does not come (the address did not change) ends the landing: a later close is the keeper's own.
  useEffect(() => {
    if (landOn === null || !open) return;
    const timer = window.setTimeout(() => setLandOn(null), LANDING_MS);
    return () => window.clearTimeout(timer);
  }, [landOn, open]);
  return (id: string) => {
    if (!open) return;
    setLandOn({ id, opening: opening.current });
    closeLayer();
  };
}

/**
 * The species of the long form: shown as soon as the app hands one over, and kept while the sheet leaves, although the app
 * drops it at the save (so the quick flow does not flash under the exit). The next opening shows what the app hands over then.
 */
export function useKeptSpecies(species: Species | null, open: boolean): Species | null {
  const [state, setState] = useState({ shown: species, was: open });
  if (species && state.shown?.id !== species.id) setState({ shown: species, was: open });
  else if (open && !state.was) setState({ shown: species, was: true });
  else if (!open && state.was) setState({ shown: state.shown, was: false });
  return state.shown;
}

/** Tells once when the sheet went from open to closed, so a species that was handed over is dropped with it. */
export function useWhenLeft(open: boolean, onLeft: (() => void) | undefined) {
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) wasOpen.current = true;
    else if (wasOpen.current) {
      wasOpen.current = false;
      onLeft?.();
    }
  }, [open, onLeft]);
}
