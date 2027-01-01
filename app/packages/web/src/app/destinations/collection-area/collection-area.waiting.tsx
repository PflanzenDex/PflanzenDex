import type { ComponentProps } from "react";
import { useLocation } from "react-router";
import { ArchivePageSkeleton, PlantPageSkeleton } from "@/collection";
import { DevicePagesWaiting, EquipmentPageSkeleton } from "@/equipment";
import {
  ARCHIVE_PATH,
  readPageTitle,
  type ReadPage,
} from "@/shared/patterns/navigation/navigation/navigation";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import {
  useDevicePageId,
  useDevicesBack,
  useDevicesPage,
  useLightReferenceBack,
  usePlantPageId,
  useReadPage,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { ManageWaiting, WaitingBar } from "./collection-area.skeleton";
import {
  CollectionModeSkeleton,
  EQUIPMENT_LOADING,
} from "./collection-mode-body/collection-mode-body";

type Shape = ComponentProps<typeof CollectionModeSkeleton>["shape"];

/**
 * A page of a read topic until its code is there (US-QS-32): its title as the one h1 and the way back stand at once, and
 * only the body waits for the delay (DS-57). A page of the equipment takes the shape of its own loading state.
 */
function ReadPageWaiting({ page, shape }: { page: ReadPage; shape: Shape }) {
  const devices = useDevicesBack();
  const locations = useLightReferenceBack();
  const light = page === "lightReference";
  return (
    <Stack>
      <PageHeader fallback title={readPageTitle(page)} back={light ? locations : devices} />
      {light ? (
        <CollectionModeSkeleton shape={shape} />
      ) : (
        <DelayedSkeleton>
          <EquipmentPageSkeleton label={EQUIPMENT_LOADING} page="part" />
        </DelayedSkeleton>
      )}
    </Stack>
  );
}

/**
 * The list of the devices, one device and the archive are pages of their own: their header and their shape stand until
 * their code is there (US-QS-14, issue 1697). `null` for every other address.
 */
function useOwnPageWaiting() {
  const list = useDevicesPage();
  const device = useDevicePageId() !== null;
  const archive = useLocation().pathname === ARCHIVE_PATH;
  if (list || device) return <DevicePagesWaiting device={device} />;
  return archive ? <ArchivePageSkeleton /> : null;
}

/** A mode until its code is there: its skeleton, the management of locations with its header (its area has none, issue 2252). */
function ModeWaiting({ shape }: { shape: Shape }) {
  return shape.managing ? (
    <ManageWaiting shape={shape} />
  ) : (
    <CollectionModeSkeleton shape={shape} />
  );
}

/**
 * What stands for a mode until its code is there: the waiting bar and the skeleton of its shape, a read page with its header,
 * the page of a plant with its own (issue 1697).
 */
export function Waiting(props: {
  report: ComponentProps<typeof WaitingBar>["report"];
  shape: Shape;
}) {
  const page = useReadPage();
  const onPlant = usePlantPageId() !== null;
  const own = useOwnPageWaiting();
  const body =
    page === null ? (
      (own ?? <ModeWaiting shape={props.shape} />)
    ) : (
      <ReadPageWaiting page={page} shape={props.shape} />
    );
  return (
    <>
      <WaitingBar report={props.report} />
      {onPlant ? <PlantPageSkeleton /> : body}
    </>
  );
}
