// The page a scanned pot label opens (US-BES-17, FR-BES-25): the plant of the signed-in keeper with the quick actions
// "Gießen eintragen", "Düngen eintragen" and "Messen", each with its state beside it (Q-136). The address carries only the specimen id, which is opaque (FR-BES-25); nothing of the plant
// is read before the keeper is signed in (the app shows the sign-in first), and a foreign id looks like an unknown one.
import { Navigate, useNavigate, useParams } from "react-router";
import { Tag } from "lucide-react";
import { isActive, type Specimen } from "@pflanzendex/core";
import { MeasurePage } from "@/care";
import { call, useFeature, useRequest } from "@/shared/data";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  ADD_PLANT_ADDRESS,
  PATHS,
  plantAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { UnsavedInputDialog } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import table from "./pot-label-page.de.json";
import { useFormAddress } from "../../plants-screen/plant-layers/plant-forms/address/use-form-address";
import { FormGuard } from "../../plants-screen/plant-layers/plant-forms/form-guard/form-guard";
import { Archived } from "./pot-label-page.archived";
import { QuickActions } from "./quick-actions/quick-actions";
import { PotLabelSkeleton } from "./pot-label-page.skeleton";

type Token = () => Promise<string | undefined>;
const ui = texts(table);

const loadSpecimen = (api: string, token: string, id: string) =>
  call<Specimen>(fetch, `${api}/specimens/${encodeURIComponent(id)}`, token);

/** The scanned label. Switched off (P-12), it leads to the plant's normal view and asks nothing of the server. */
export function PotLabelPage(props: { api: string; token: Token }) {
  const { id = "" } = useParams();
  const on = useFeature("pot_labels");
  if (!on) return <Navigate to={plantAddress(id)} replace />;
  // One screen (DS-61, US-QS-15): the page fits the window and its content scrolls inside it at a larger text size; a
  // page taller than the window (200 % text, the taller bar) would scroll the whole document instead.
  return (
    <LayerHost className="min-h-0">
      <LabelPlant api={props.api} token={props.token} id={id} />
    </LayerHost>
  );
}

function LabelPlant(props: { api: string; token: Token; id: string }) {
  const { api, token, id } = props;
  // Every state of the page leads back to the plants of the Sammlung (SG-HEAD-04): a scanned label is a direct link, so the
  // chevron replaces the page by the plants when no entry of the app lies below it.
  const parent = useParentBack("collection", "plant");
  const back = { label: parent.label, onBack: parent.onBack };
  // "Messen" is a form with its own history entry above the label (`?form=measure&plant=<id>`, issue 1979): Back, "Abbrechen",
  // Escape and the swipe return to the label, and typed input asks first (SG-NAV-05, SG-FORM-06).
  const form = useFormAddress(true);
  const measuring = form.kind === "measure" && form.plantId === id;
  const plant = useRequest<Specimen>({
    queryKey: ["label", "specimen", id],
    token,
    load: (t) => loadSpecimen(api, t, id),
  });
  const specimen = plant.value;
  // The same answer for a foreign and an unknown id (P-05): one view, no name, no hint that the plant exists.
  if (plant.error?.code === "specimen.not_found") return <NotFound back={back} />;
  if (specimen && !measuring && !isActive(specimen))
    return <Archived api={api} token={token} id={id} specimen={specimen} back={back} />;
  return (
    <RequestState
      status={plant.status}
      {...(plant.error ? { errorText: errorText(plant.error.code) } : {})}
      onRetry={plant.retry}
      skeleton={<PotLabelSkeleton label={ui("loading")} />}
      heading={ui("heading")}
      back={back}
    >
      {specimen && measuring ? (
        <FormGuard form={form}>
          <MeasurePage
            api={api}
            token={token}
            specimen={{ id: specimen.id, name: specimen.name }}
            onBack={form.requestLeave}
            asking={form.asking}
            onDone={() => form.leave()}
            onSaved={form.settle}
          />
        </FormGuard>
      ) : specimen ? (
        <QuickActions
          api={api}
          token={token}
          specimen={specimen}
          back={back}
          onMeasure={() => form.open("measure", id)}
        />
      ) : null}
      <UnsavedInputDialog open={form.asking} onKeep={form.keepEditing} onDiscard={form.discard} />
    </RequestState>
  );
}

/** Foreign and unknown labels (P-05): no name, its own mark, the cause in one line, two ways on; its title is the bar's (US-QS-32). */
function NotFound({ back }: { back: PageBack }) {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader title={ui("notFoundPage")} back={back} />
      <EmptyState
        level={2}
        icon={Tag}
        title={ui("notFound")}
        description={ui("notFoundCause")}
        action={{ label: ui("addPlant"), onClick: () => void navigate(ADD_PLANT_ADDRESS) }}
        secondary={{ label: ui("toCollection"), onClick: () => void navigate(PATHS.collection) }}
      />
    </>
  );
}
