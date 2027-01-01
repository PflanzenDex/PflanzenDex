import { Stack } from "@/shared/patterns/layout/stack/stack";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { AddAction } from "@/shared/patterns/navigation/page-header/add-action/add-action";
import {
  useDevicesBack,
  useParentBack,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { EquipmentPageSkeleton } from "./equipment-page.skeleton";
import { DevicePageSkeleton } from "./equipment-screen/device-page/device-page.skeleton";
import table from "../equipment.de.json";

const t = texts(table);

/**
 * The list "Geräte" or the page of one device until the code of the equipment is there (US-QS-14, issue 1697): the header and
 * the skeleton of the page's own pending state, so nothing changes when the page takes over. The header is a fallback, so
 * the focus waits for the heading of the page (issue 1097).
 */
export function DevicePagesWaiting({ device }: { device: boolean }) {
  const list = useDevicesBack();
  const back = useParentBack("collection", "device");
  if (device)
    return <DevicePageSkeleton title={t("device.title")} label={t("device.loading")} back={back} />;
  return (
    <Stack>
      <PageHeader
        fallback
        title={t("page.title")}
        back={list}
        actions={[<AddAction key="add" label={t("items.none.action")} opensDialog />]}
      />
      <EquipmentPageSkeleton label={t("page.loading")} page="list" />
    </Stack>
  );
}
