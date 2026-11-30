import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import type { Candidate, CandidateList, ZoneStock } from "@pflanzendex/core";
import {
  LayerSheet,
  useExitValue,
  useLayer,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { ApiError } from "../../../../shared/data";
import { CandidateCard } from "../../../candidate-card/candidate-card";
import { BoughtList } from "../../../history/bought-list/bought-list";
import { DiscardedList } from "../../../history/discarded-list/discarded-list";
import { DuplicateWishes, type useRepair } from "../../../hints/duplicate-wishes/duplicate-wishes";
import { ReplenishWarning } from "../../../hints/replenish-warning/replenish-warning";
import { UnfitWishes } from "../../../hints/unfit-wishes/unfit-wishes";
import { WishForm } from "../../../wish-form/wish-form";
import type { WishInput, Wishlist } from "../../../wishlist-api";
import type { WishToPlant } from "../../../actions/actions";
import { wishLayerId } from "../../rows/wish-row/wish-row";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../wishlist.de.json";

const t = texts(table);

export const NEW_WISH_LAYER = "new-wish";
export const BOUGHT_LAYER = "bought";
export const DISCARDED_LAYER = "discarded";
export const HINTS_LAYER = "hints";

type Token = () => Promise<string | undefined>;

/** How many hints the list holds (duplicates, wishes without a fitting zone, zones below the buffer; US-QS-22). */
export function hintCount(list: CandidateList): number {
  return list.duplicates.length + list.unfit.length + list.replenishment.zones.length;
}

function NewWishLayer(props: {
  access: { api: string; token: Token };
  zones: readonly ZoneStock[];
  running: boolean;
  error: ApiError | null;
  onSend: (input: WishInput) => Promise<boolean>;
}) {
  const { closeLayer } = useLayer(NEW_WISH_LAYER);
  return (
    <LayerSheet id={NEW_WISH_LAYER} title={t("layers.newWish")}>
      <WishForm
        access={props.access}
        zones={props.zones}
        running={props.running}
        message={null}
        error={props.error}
        onSend={async (input) => {
          const saved = await props.onSend(input);
          // The saved wish is announced on the screen behind; a refusal keeps the layer open at its field (P-10).
          if (saved) closeLayer();
          return saved;
        }}
      />
    </LayerSheet>
  );
}

/**
 * The layers of the bought and the discarded wishes (US-WUN-03, US-WUN-05): the lists with "Wieder offen" and, above them,
 * the outcome of the last write, because the screen behind a layer is covered (P-10).
 */
function HistoryLayers(props: {
  data: Wishlist;
  onReopen: (w: WishToPlant) => void;
  busy: boolean;
  outcome: ReactNode;
  onCreateSpecimen?: (w: WishToPlant) => void;
}) {
  const { data, outcome, onReopen, busy } = props;
  const create = props.onCreateSpecimen ? { onCreateSpecimen: props.onCreateSpecimen } : {};
  return (
    <>
      <LayerSheet id={BOUGHT_LAYER} title={t("layers.bought")}>
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          {outcome}
          <BoughtList bought={data.bought} onReopen={onReopen} busy={busy} {...create} />
        </div>
      </LayerSheet>
      <LayerSheet id={DISCARDED_LAYER} title={t("layers.discarded")}>
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          {outcome}
          <DiscardedList discarded={data.discarded} onReopen={onReopen} busy={busy} />
        </div>
      </LayerSheet>
    </>
  );
}

/** The layer of the hints (US-QS-22): the outcome of a write or a repair on top, then the three kinds of hint. */
function HintsLayer(props: {
  list: CandidateList;
  repair: ReturnType<typeof useRepair>;
  outcome: ReactNode;
}) {
  return (
    <LayerSheet id={HINTS_LAYER} title={t("layers.hints")}>
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        {props.outcome}
        <ReplenishWarning replenishment={props.list.replenishment} />
        <DuplicateWishes list={props.list} repair={props.repair} />
        <UnfitWishes wishes={props.list.unfit} />
      </div>
    </LayerSheet>
  );
}

/**
 * The layers of the wishlist (US-QS-22): the form, the full card of a wish, the bought and the discarded wishes and
 * the hints. Each mounts its content only while it is open. The layers of the bought and the discarded wishes show the
 * outcome of a write too ("Wieder offen"), as the screen behind them is covered (US-WUN-03, P-10).
 */
export function WishlistLayers(props: {
  data: Wishlist;
  access: { api: string; token: Token };
  running: boolean;
  error: ApiError | null;
  onSend: (input: WishInput) => Promise<boolean>;
  card: {
    onBuy: (c: Candidate) => void;
    onDiscard: (c: Candidate) => void;
    onStoreImage: (c: Candidate) => void;
    busy: boolean;
  };
  repair: ReturnType<typeof useRepair>;
  /** "Wieder offen" on a row of the bought or the discarded wishes (US-WUN-03). */
  onReopen: (w: WishToPlant) => void;
  /** The outcome of a write is shown inside the layer, because the screen behind it is covered (P-10). */
  outcome: ReactNode;
  onCreateSpecimen?: (w: WishToPlant) => void;
}) {
  const [params] = useSearchParams();
  const { data } = props;
  const wish = data.list.candidates.find((c) => wishLayerId(c.id) === params.get("sheet"));
  // The wish layer keeps its wish and rank while it slides out: the address has lost it at once (US-QS-15, F12).
  const shown = useExitValue(wish && { wish, rank: data.list.candidates.indexOf(wish) + 1 });
  const create = props.onCreateSpecimen ? { onCreateSpecimen: props.onCreateSpecimen } : {};
  return (
    <>
      <NewWishLayer
        access={props.access}
        zones={data.list.zones}
        running={props.running}
        error={props.error}
        onSend={props.onSend}
      />
      {shown ? (
        <LayerSheet id={wishLayerId(shown.wish.id)} title={t("layers.wish")}>
          <ul className="m-0 grid list-none gap-3 p-0">
            <CandidateCard
              c={shown.wish}
              rank={shown.rank}
              photoAccess={props.access}
              onStoreImage={props.card.onStoreImage}
              busy={props.card.busy}
            />
          </ul>
        </LayerSheet>
      ) : null}
      <HistoryLayers
        data={data}
        onReopen={props.onReopen}
        busy={props.card.busy}
        outcome={props.outcome}
        {...create}
      />
      <HintsLayer list={data.list} repair={props.repair} outcome={props.outcome} />
    </>
  );
}
