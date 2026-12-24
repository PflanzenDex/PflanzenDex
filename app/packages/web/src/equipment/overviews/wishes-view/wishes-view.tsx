import { useState } from "react";
import { WISH_STATUS_BOUGHT, localToday } from "@pflanzendex/core";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { LayerOpener, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { Button } from "@/shared/ui/button";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import { onDate } from "@/shared/lib/format";
import { currentTimeZone } from "../../../shared/data";
import table from "../../equipment.de.json";
import { TYPE_LABELS } from "../../labels";
import type { EquipmentWishInput, EquipmentWishList, EquipmentWishRow } from "./wishes-api";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

export interface WishActions {
  busy: boolean;
  /** Resolves true when the wish was saved, so the form can be emptied. */
  onCreate: (input: EquipmentWishInput) => Promise<boolean>;
  onBuy: (wish: EquipmentWishRow) => void;
  onDiscard: (wish: EquipmentWishRow) => void;
}

/** The layer with the form of a new equipment wish (`?sheet=new-equipment-wish`, issue 1154). */
export const NEW_WISH_LAYER = "new-equipment-wish";

type Group = "open" | "bought" | "discarded";
const GROUPS: readonly Group[] = ["open", "bought", "discarded"];
/** Wishes per page until the layout measures the free height (starting value, assumption; issue 1154). */
const PAGE_SIZE = 2;

const price = (w: EquipmentWishRow) =>
  w.priceEur === null ? t("wishes.unknown") : `${w.priceEur.toFixed(2).replace(".", ",")} €`;

/** "gekauft vor 3 Tagen" or "gekauft am 03.10.2026" under "Gekauft"; no date is stored, so none is shown (P-08, US-EQU-08). */
const boughtOn = (w: EquipmentWishRow): string[] =>
  w.status === WISH_STATUS_BOUGHT && w.boughtAt !== null
    ? [
        t("wishes.boughtOn", {
          date: onDate(w.boughtAt, localToday(new Date(), currentTimeZone())),
        }),
      ]
    : [];

function WishCard(props: { wish: EquipmentWishRow; actions?: WishActions | undefined }) {
  const { wish: w, actions } = props;
  return (
    <div className="min-w-0 rounded-lg border border-border p-3">
      <Stack dense>
        <div>
          <p className="m-0 break-words font-semibold">{w.name}</p>
          {/* The type, the product id and the price break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
          <p className="m-0 text-sm text-muted-foreground">
            {metaParts(
              [
                TYPE_LABELS[w.equipmentType],
                t("wishes.productId", { productId: w.productId ?? t("wishes.unknown") }),
                t("wishes.price", { price: price(w) }),
                ...boughtOn(w),
              ].join(" · "),
            )}
          </p>
        </div>
        {actions ? (
          <ControlRow>
            <Button
              size="touch"
              variant="tinted"
              disabled={actions.busy}
              onClick={() => actions.onBuy(w)}
            >
              {t("wishes.buy", { name: w.name })}
            </Button>
            <Button
              size="touch"
              variant="plain"
              disabled={actions.busy}
              onClick={() => actions.onDiscard(w)}
            >
              {t("wishes.discard", { name: w.name })}
            </Button>
          </ControlRow>
        ) : null}
      </Stack>
    </div>
  );
}

/**
 * A group without a wish says so in one line. "Offen" also offers the form there (SG-STATE-01, US-QS-32, issue 1942); the
 * button carries the id of the form's opener, so the focus finds the way back to it.
 */
function NoWishes(props: { group: Group }) {
  const { openLayer } = useLayer(NEW_WISH_LAYER);
  if (props.group !== "open")
    return (
      <EmptySection
        text={t(
          props.group === WISH_STATUS_BOUGHT ? "wishes.empty.bought" : "wishes.empty.discarded",
        )}
      />
    );
  return (
    <EmptySection
      text={t("wishes.none")}
      action={{
        id: layerOpenerId(NEW_WISH_LAYER),
        label: t("wishes.create"),
        onClick: (event) => openLayer(event.currentTarget),
      }}
    />
  );
}

/**
 * The equipment wishes (US-EQU-08): wishes of type equipment next to the plant wishes, counted apart from them, so the
 * buffer and the zone hints of the plants stay as they are. "Gekauft" opens the equipment form with name, product id,
 * type and price filled in; a missing price stays unknown (P-08). A segment shows one group, in pages; the section is as
 * high as its content, so the layer around it scrolls and the cards below the first stay reachable (US-QS-32, issue 1940). The
 * form is a layer of its own (issue 1154).
 */
export function WishesView(props: { wishes: EquipmentWishList; actions: WishActions }) {
  const { wishes, actions } = props;
  const [group, setGroup] = useState<Group>("open");
  const items = wishes[group];
  // The empty group of the open wishes offers the form itself, so no second button follows it.
  const offered = group === "open" && items.length === 0;
  return (
    <section aria-labelledby="equipment-wishes-title" className="min-w-0">
      <Stack>
        {/* The layer title names the part, so the heading is only for screen readers (US-QS-18, A-05). */}
        <h2 id="equipment-wishes-title" className="sr-only">
          {t("wishes.title")}
        </h2>
        <SegmentedControl
          label={t("wishes.groups")}
          options={GROUPS.map((g) => ({
            value: g,
            label: t(`wishes.group.${g}`, { count: wishes[g].length }),
            shortLabel: t(`wishes.group.${g}.short`),
          }))}
          value={group}
          onChange={setGroup}
        />
        {items.length === 0 ? (
          <NoWishes group={group} />
        ) : (
          <ScrollEntries
            items={items}
            pageSize={PAGE_SIZE}
            label={t(`wishes.list.${group}`)}
            resetKey={group}
            getKey={(w) => w.id}
            renderItem={(w) => (
              <WishCard wish={w} actions={group === "open" ? actions : undefined} />
            )}
          />
        )}
        {offered ? null : (
          <LayerOpener id={NEW_WISH_LAYER} className="self-start">
            {t("wishes.create")}
          </LayerOpener>
        )}
      </Stack>
    </section>
  );
}
