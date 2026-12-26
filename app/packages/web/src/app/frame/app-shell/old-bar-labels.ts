import { useEffect } from "react";
import { removeStored } from "@/shared/platform/browser/storage";

/**
 * The key under which the shell stored the slots of its bottom bar on the device until issue 2778. The bar is the same five
 * tabs for every account now (SG-NAV-01) and the start frame draws them from a constant, so nothing reads the copy any more.
 */
const OLD_BAR_LABELS_KEY = "pflanzendex.bar-labels";

/** Removes the copy that the earlier shell left on this device; one `removeItem` at the start of the shell (issue 2778). */
export function useForgetOldBarLabels(): void {
  useEffect(() => {
    removeStored(OLD_BAR_LABELS_KEY);
  }, []);
}
