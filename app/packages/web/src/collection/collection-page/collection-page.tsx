import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { useInvalidate } from "../../shared/data";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { useSay } from "@/shared/platform/announcer/use-say";
import { texts } from "@/shared/lib/text-rules/texts";
import { ARCHIVE_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { usePlantPageId } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { PlantPageSkeleton } from "../plants-screen/plant-page/plant-page.skeleton";
import table from "./collection-page.de.json";
import { CollectionPageSkeleton } from "@/shared/patterns/skeletons/collection-mode-skeletons/collection-mode-skeletons";
import { PageFrame, Plain } from "../specimens/cards/parts/parts";
import type { Props } from "./collection-props";
import { COLLECTION_KEY, useCollection, useHostReport } from "../specimens/hooks/use-collection";
import { usePlantsAddAction } from "../plants-screen/plants-parts/plants-bar/plants-bar";
import { useZoneList } from "../insights/zone-plants-page/use-zone-list";
import { useArchive } from "../specimens/hooks/use-archive";
import { useArchiveLoadShape } from "../archived/archive-page/archive-page.skeleton";
import { useRepot } from "../specimens/hooks/use-repot";
import { useMarker } from "../markers/marker/use-marker";
import { useCatchDate } from "../markers/catch-date/catch-date-field/catch-date-field";
import { useLightZone } from "../markers/locate/light-zone-form/light-zone-form";
import { useCardPages } from "../specimens/cards/use-card-pages";
import { usePageAddress } from "../plants-screen/plant-layers/plant-forms/use-page-address";
import { useFormMirrors } from "../plants-screen/plant-layers/plant-forms/mirror/use-form-mirrors";
import { Views } from "../plants-screen/plant-layers/plant-forms/collection-views/collection-views";

const ui = texts(table);

/** The state of the page from its two reads: ready only when both are ready, pending while one waits, else an error. */
function pageStatus(summary: string, first: string): "ready" | "pending" | "error" {
  if (summary === "ready" && first === "ready") return "ready";
  return summary === "pending" || first === "pending" ? "pending" : "error";
}

/** How the load of the page shows: the archive has its own header and shape (US-QS-14, issue 1697). */
function useLoadShape(hosted: boolean, archived: boolean) {
  const archive = useArchiveLoadShape();
  if (archived) return archive;
  return {
    skeleton: <CollectionPageSkeleton label={ui("loading")} />,
    ...(hosted ? {} : { heading: ui("heading") }),
  };
}

/** A plant's address waits in the shape of the plant page, not of the list it was never opened from (US-QS-14, issue 1697). */
function PlantWaiting({ pending, children }: { pending: boolean; children: ReactNode }) {
  const onPlant = usePlantPageId() !== null;
  return onPlant && pending ? <PlantPageSkeleton /> : children;
}

/**
 * Collection, create (US-BES-02), markers (US-BES-03), archive (US-BES-07): the form with a chosen species, otherwise the
 * list with the archive below (the archive itself is one tap with an undo row in the plant's place, no form). The species comes from the catalog; the app wires the two. The forms of a plant are full
 * views with an address (US-QS-15): the address opens them, Back closes them, and their state follows the address.
 * Shown inside the Sammlung (`host`) the page is flat like the other arrangements of it (US-QS-32): the destination's
 * gutter is the only one, so the list and its skeleton start at the same x as the grouped lists.
 */
export function CollectionPage(props: Props) {
  const { api, token } = props;
  const Frame = props.host ? Plain : PageFrame;
  const { form, formPlant } = usePageAddress(api, token, props);
  const request = useCollection(api, token);
  // The plants are read page by page; the first page is part of the view, a failure of it fails the whole view (P-10).
  const plants = useCardPages(api, token);
  const afterAction = useInvalidate(COLLECTION_KEY);
  // Results of the writes are said to the live region and show in place, so the list keeps its place (DS-54, US-QS-32).
  const say = useSay();
  const archived = useArchive(api, token, afterAction, say);
  const potted = useRepot(api, token, afterAction, say);
  const marked = useMarker(api, token, afterAction, say);
  const caught = useCatchDate(api, token, afterAction, say);
  const zoned = useLightZone(api, token, afterAction, say);
  const hooks = { potted, marked, caught, zoned };
  const opened = [potted.open, marked.open, caught.open, zoned.open];
  // A list behind a row of the page "Lichtzonen" is a full view with its own heading, like a form (US-LIC-05), and so is the
  // archive (US-BES-07, issue 1855).
  const zoneList = useZoneList() !== null;
  const archiveShown = useLocation().pathname === ARCHIVE_PATH;
  useHostReport(props.host, opened.some(Boolean) || zoneList || archiveShown);
  const shape = useLoadShape(props.host !== undefined, archiveShown);
  useFormMirrors({
    form,
    plant: formPlant,
    archivedEntry: request.value?.archived.find((e) => e.id === form.plantId),
    archiveRead: request.status !== "pending",
    hooks,
  });
  // The view waits for the summary and the first page; either failing fails the whole view with its text (P-10).
  const requestFailed = request.status === "error" ? request.error : plants.error;
  const status = pageStatus(request.status, plants.status);
  // Until the list is there the "+" waits inactive in the destination's bar, so the bar does not move (SG-BTN-05, US-QS-32);
  // the list takes it over (`PlantsScreen`).
  usePlantsAddAction({
    report: status === "ready" ? undefined : props.host?.onActions,
    count: null,
    failed: status === "error",
    onAdd: props.onAdd ?? props.onSpeciesChoose,
  });
  return (
    // min-h-0 down to the list (US-QS-15, SG-LIST-01): the list takes the free height of the frame and scrolls in its own box,
    // so the last row ends above the bar. The list keeps `min-h-24` (rem): at a larger text size what does not fit
    // overflows the frame, which scrolls (issue 1113).
    <Frame className="flex min-h-0 flex-1 flex-col">
      <PlantWaiting pending={status === "pending"}>
        <RequestState
          status={status}
          {...(requestFailed ? { errorText: requestFailed.text } : {})}
          onRetry={() => {
            request.retry();
            plants.retry();
          }}
          {...shape}
        >
          {request.value && (
            <Views
              data={request.value}
              plants={plants}
              actions={{ ...hooks, archived, say, open: form.open }}
              form={form}
              props={props}
            />
          )}
        </RequestState>
      </PlantWaiting>
    </Frame>
  );
}
