import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { plantAddress } from "../../../shared/patterns/navigation/navigation/navigation";

/**
 * After the save the sheet closes and the page of the new plant opens (US-QS-32, SG-SHEET-09). The page is pushed only when the
 * sheet's address is gone, so Back from the plant lands on the list and not on the sheet again. Returns the function that
 * closes the sheet and names the plant to land on.
 */
export function useLanding(open: boolean, closeLayer: () => void) {
  const navigate = useNavigate();
  const [landOn, setLandOn] = useState<string | null>(null);
  useEffect(() => {
    if (landOn === null || open) return;
    setLandOn(null);
    void navigate(plantAddress(landOn));
  }, [landOn, open, navigate]);
  return (id: string) => {
    setLandOn(id);
    closeLayer();
  };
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
