import { useLocation } from "react-router";
import { ARCHIVE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import {
  useDevicePageId,
  useDevicesPage,
  usePlantPageId,
  useWishPageId,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useSammlungView, type SammlungView } from "../../../../sammlung-view";

/**
 * The mode of the area: the page of a plant and the archive are pages of the plants (FX-41.2, US-BES-07), the page of a wish
 * one of the wishes (F-0163), the page of a device and the page of their list ones of the devices (US-EQU-01), whatever
 * mode the device remembers.
 */
export function useAreaView() {
  const mode = useSammlungView();
  const onPlant = usePlantPageId() !== null;
  const onWish = useWishPageId() !== null;
  const onOneDevice = useDevicePageId() !== null;
  const onDevice = useDevicesPage() || onOneDevice;
  const onArchive = useLocation().pathname === ARCHIVE_PATH;
  const view =
    onPlant || onArchive
      ? ("plants" as const)
      : onWish
        ? ("wishlist" as const)
        : onDevice
          ? ("equipment" as const)
          : mode.view;
  return { choose: mode.choose, view, onPlant, onWish, onDevice, onArchive };
}

/** The modes whose full views are pages with a header of their own: the plants and the wishes. */
const PAGE_MODES: Partial<Record<SammlungView, true>> = { plants: true, wishlist: true };

/**
 * Whether the shown page has its own header with its way back, so the area's title and switch stay away (SG-HEAD-04): the
 * page of a plant, the archive, a full view of the plants or the wishes, the management of the locations, the list "Geräte"
 * and the page of a device (`onDevice`), and the page of a wish and the lists of the bought and discarded wishes (F-0163,
 * Q-109). The forms of a plant are sheets above the plants (SG-SHEET-02):
 * they replace nothing, so the title area stays.
 */
export function ownsHeader(p: {
  view: SammlungView;
  onPlant: boolean;
  onWish: boolean;
  onDevice: boolean;
  onArchive: boolean;
  fullView: boolean;
  managing: boolean;
}): boolean {
  return (
    p.onPlant ||
    p.onWish ||
    p.onDevice ||
    p.onArchive ||
    p.managing ||
    (p.fullView && PAGE_MODES[p.view] === true)
  );
}
