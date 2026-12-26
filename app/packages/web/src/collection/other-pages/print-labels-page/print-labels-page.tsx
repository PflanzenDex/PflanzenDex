// The page that prints the QR pot labels (US-BES-17, FR-BES-25): the keeper chooses plants and a format, "Etiketten drucken" opens the print dialog.
import { Navigate } from "react-router";
import type { SpecimenCard } from "@pflanzendex/core";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import {
  ADD_PLANT_ADDRESS,
  PATHS,
  plantAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { usePlaceBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { errorText } from "@/shared/lib/error-text";
import { useFeature } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { useCardPages } from "../../specimens/cards/use-card-pages";
import { ChoicePanel } from "./choice-panel/choice-panel";
import { PrintRegion } from "./label-sheet/label-sheet";
import {
  useLabelFormatChoice,
  type LabelFormatProps,
  type LabelPlant,
} from "./label-sheet/label-sheet";
import { useLabelChoice } from "./use-label-choice";
import { useLabelCultivars } from "./use-label-cultivars";
import table from "./print-labels-page.de.json";
import { PrintLabelsSkeleton } from "./print-labels-page.skeleton";

type Token = () => Promise<string | undefined>;
const ui = texts(table);

/**
 * The print page of the keeper's plants. The switch "pot_labels" off sends the address to the collection (P-12). The
 * format starts with `format` and each choice is passed to `onFormat`: the route gives both (US-QS-32).
 */
export function PrintLabelsPage(props: { api: string; token: Token } & Partial<LabelFormatProps>) {
  const on = useFeature("pot_labels");
  if (!on) return <Navigate to={PATHS.collection} replace />;
  return <LabelsView {...props} format={props.format ?? "sheet"} />;
}

/** Opened from a plant (owner answer Q-133), the way back leads there; else to the Sammlung. */
function useLabelsBack(plantId: string) {
  const toPlant = usePlaceBack(ui("backToPlant"), plantAddress(plantId));
  return plantId ? toPlant : { label: ui("back"), to: PATHS.collection };
}

function LabelsView(props: { api: string; token: Token } & LabelFormatProps) {
  const { api, token } = props;
  const list = useCardPages(api, token);
  const rows = useRowPageSize();
  const { plantId, unread, chosen, choose, toggle } = useLabelChoice(api, token);
  const back = useLabelsBack(plantId);
  const [format, chooseFormat] = useLabelFormatChoice(props);
  // The sample label shows the first chosen plant, else the first of the list: its species is read too.
  const shown = chosen[0] ?? list.cards[0];
  const speciesIds = [...chosen, ...(shown ? [shown] : [])].map((c) => c.speciesId);
  const cultivars = useLabelCultivars(api, token, speciesIds);
  const labelOf = (c: SpecimenCard): LabelPlant => ({
    id: c.id,
    name: c.name,
    scientific: c.speciesLatinName ?? null,
    cultivar: cultivars.cultivarOf(c.speciesId),
  });
  const status = list.status === "ready" && list.cards.length === 0 ? "empty" : list.status;

  return (
    // One screen (US-QS-15, DS-61): the frame fills the free height, and the list pages by what is left of it (issue 1413).
    <div className="flex min-h-0 min-w-0 flex-col">
      <FullView headingId="print-labels-title" title={ui("heading")} back={back}>
        {unread ? (
          <p role="status" className="text-sm">
            {ui("presetFailed")}
          </p>
        ) : null}
        <RequestState
          status={status}
          {...(list.error ? { errorText: errorText(list.error.code) } : {})}
          onRetry={list.retry}
          skeleton={<PrintLabelsSkeleton label={ui("loading")} />}
          empty={
            <EmptyState
              title={ui("emptyTitle")}
              description={ui("emptyText")}
              action={{ label: ui("addPlant"), href: ADD_PLANT_ADDRESS }}
            />
          }
        >
          <ChoicePanel
            api={api}
            token={token}
            list={list}
            rows={rows}
            chosen={chosen}
            onToggle={toggle}
            onChoose={(cards) => choose([...cards])}
            sample={shown ? labelOf(shown) : undefined}
            format={format}
            onFormat={chooseFormat}
            cultivars={cultivars}
          />
        </RequestState>
        {chosen.length > 0 ? (
          <PrintRegion label={ui("printRegion")} plants={chosen.map(labelOf)} format={format} />
        ) : null}
      </FullView>
    </div>
  );
}
