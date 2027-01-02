import type { ReactNode } from "react";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { ReadPage } from "@/shared/patterns/navigation/navigation/navigation";
import { useReadPage } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import type { ApiError } from "../../../../shared/data";
import type { EquipmentData } from "../../../equipment-api";
import type { StockActions } from "../../../overviews/substrate-view/use-stock-actions";
import { NeedsView } from "../../../overviews/needs-view/needs-view";
import { RecommendationsView } from "../../../overviews/needs-view/recommendations-view/recommendations-view";
import { SubstrateView } from "../../../overviews/substrate-view/substrate-view";
import type { useWishActions } from "../../../overviews/wishes-view/use-wish-actions";
import { WishesView } from "../../../overviews/wishes-view/wishes-view";
import { NewLayer, NewWishLayer } from "../layers/equipment-layers/equipment-layers";
import {
  CostsPart,
  LampsPart,
  SensorsPart,
  type Lamps,
} from "../layers/equipment-parts/equipment-parts";
import type { useRecord } from "../use-record/use-record";

/** The topics of the equipment that have a page of their own (US-QS-32, SG-NAV-04). */
export type EquipmentPart = Exclude<ReadPage, "lightReference">;

/** The key of the page "Substrat" (US-SUB-01), named here because core uses the same word for a field of the care profile. */
export const SUBSTRATE_PART = "substrate" satisfies EquipmentPart;

/** What the page "Substrat" needs from the writes (US-SUB-01). */
export interface Substrate {
  actions: StockActions;
  /** The refusal of a write, shown in the sheet of the add. */
  error: ApiError | null;
  /** The refusal of the save of "Bearbeiten". */
  editError: ApiError | null;
}

/** The title of each page: the words of its row on the equipment (SG-HEAD-04). */
export const PART_TITLES = {
  costs: "layers.costs",
  needs: "layers.needs",
  lamps: "layers.lamps",
  sensors: "layers.sensors",
  equipmentWishes: "layers.wishes",
  substrate: "layers.substrate",
} as const satisfies Record<EquipmentPart, string>;

/** The topic whose page the address names (`/collection/costs` and so on), or `null`. */
export function useEquipmentPart(): EquipmentPart | null {
  const page = useReadPage();
  return page === null || page === "lightReference" ? null : page;
}

interface PartProps {
  part: EquipmentPart;
  data: EquipmentData;
  lamps: Lamps;
  wishes: ReturnType<typeof useWishActions>;
  /** The writes on the substrate stock, with the refusal that belongs to the place of the page (US-SUB-01). */
  substrate: Substrate;
  /** The recording of "Neues Gerät"; a need, a zone or a missing sensor opens it with what it names (US-QS-32). */
  record: ReturnType<typeof useRecord>;
}

function PartContent({ part, data, lamps, wishes, substrate, record }: PartProps) {
  const fill = record.fill;
  switch (part) {
    case "costs":
      return <CostsPart data={data} fill={fill} />;
    case "needs":
      return (
        <PageSections>
          <NeedsView needs={data.needs} unknown={data.needsBasis} fill={fill} />
          <RecommendationsView data={data} />
        </PageSections>
      );
    case "lamps":
      // One list: a section per zone with a visible label, 24 px apart (SG-HEAD-03, SG-SHAPE-07, issue 1939).
      return <LampsPart data={data} lamps={lamps} fill={fill} />;
    case "sensors":
      return <SensorsPart data={data} lamps={lamps} fill={fill} />;
    case "equipmentWishes":
      return <WishesView wishes={data.wishes} actions={wishes.actions} />;
    case SUBSTRATE_PART:
      return <SubstrateView view={data.substrate} wishes={data.wishes.open} {...substrate} />;
  }
}

/**
 * The page of one topic of the equipment (US-QS-22, US-QS-32): a page of its own, not a sheet, because it is read (SG-NAV-04);
 * its header stands above it on the screen. The form of a new device opens above it, and above the wishes that of a new wish.
 */
export function PartPage(
  props: PartProps & {
    /** The refusal of a write, shown here unless a layer covers the page (P-10). */
    outcome: ReactNode;
  },
) {
  return (
    <Stack>
      {props.outcome}
      <PartContent {...props} />
      <NewLayer data={props.data} record={props.record} />
      {props.part === "equipmentWishes" ? <NewWishLayer actions={props.wishes.actions} /> : null}
    </Stack>
  );
}
