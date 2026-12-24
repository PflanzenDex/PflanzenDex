import type { ComponentProps } from "react";
import { EquipmentPageSkeleton } from "@/equipment";
import { readPageTitle, type ReadPage } from "@/shared/patterns/navigation/navigation/navigation";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import {
  useDevicesBack,
  useLightReferenceBack,
  useReadPage,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { CollectionModeSkeleton, ManageWaiting, WaitingBar } from "./collection-area.skeleton";
import table from "./collection-area.de.json";

const t = texts(table);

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
          <EquipmentPageSkeleton label={t("loading.equipment")} page="part" />
        </DelayedSkeleton>
      )}
    </Stack>
  );
}

/** A mode until its code is there: its skeleton, the management of locations with its header (its area has none, issue 2252). */
function ModeWaiting({ shape }: { shape: Shape }) {
  return shape.managing ? (
    <ManageWaiting shape={shape} />
  ) : (
    <CollectionModeSkeleton shape={shape} />
  );
}

/** What stands for a mode until its code is there: the waiting bar and the skeleton of its shape, a read page with its header. */
export function Waiting(props: {
  report: ComponentProps<typeof WaitingBar>["report"];
  shape: Shape;
}) {
  const page = useReadPage();
  return (
    <>
      <WaitingBar report={props.report} />
      {page === null ? (
        <ModeWaiting shape={props.shape} />
      ) : (
        <ReadPageWaiting page={page} shape={props.shape} />
      )}
    </>
  );
}
