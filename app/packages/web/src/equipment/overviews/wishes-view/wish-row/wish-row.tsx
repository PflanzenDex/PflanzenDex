import { useEffect, useRef } from "react";
import { WISH_STATUS_BOUGHT, localToday } from "@pflanzendex/core";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { onDate } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { returnFocus } from "@/shared/platform/routing/route-focus/view-start";
import { Button } from "@/shared/ui/button";
import { currentTimeZone } from "../../../../shared/data";
import table from "../../../equipment.de.json";
import { TYPE_LABELS } from "../../../labels";
import type { EquipmentWishRow } from "../wishes-api";
import type { WishActions } from "../use-wish-actions";

const t = texts(table);

/** The sheet of an open equipment wish (`?sheet=equipment-wish-<id>`, issue 1943). */
export const wishLayerId = (id: string): string => `equipment-wish-${id}`;

const amount = (priceEur: number): string => `${priceEur.toFixed(2).replace(".", ",")} €`;

/** "gekauft vor 3 Tagen" or "gekauft am 03.10.2026" under "Gekauft"; no date is stored, so none is shown (P-08, US-EQU-08). */
const boughtOn = (w: EquipmentWishRow): string[] =>
  w.status === WISH_STATUS_BOUGHT && w.boughtAt !== null
    ? [
        t("wishes.boughtOn", {
          date: onDate(w.boughtAt, localToday(new Date(), currentTimeZone())),
        }),
      ]
    : [];

/** All facts of an open wish, as its sheet says them; an unknown value says so (P-08). */
const facts = (w: EquipmentWishRow): string =>
  [
    TYPE_LABELS[w.equipmentType],
    t("wishes.productId", { productId: w.productId ?? t("wishes.unknown") }),
    t("wishes.price", { price: w.priceEur === null ? t("wishes.unknown") : amount(w.priceEur) }),
  ].join(" · ");

/** The meta line of a row (issue 1943): the type and a known price; an unknown price is left out, the sheet says it. */
const inRow = (w: EquipmentWishRow): string[] => [
  TYPE_LABELS[w.equipmentType],
  ...(w.priceEur === null ? [] : [amount(w.priceEur)]),
];

/** A bought or discarded wish opens no sheet, so its row also carries the date and a known product id (P-10). */
const closedMeta = (w: EquipmentWishRow): string =>
  [
    ...inRow(w),
    ...boughtOn(w),
    ...(w.productId === null ? [] : [t("wishes.productId", { productId: w.productId })]),
  ].join(" · ");

/** The sheet of an open wish: what it says, and "Verwerfen", which asks nothing and can be undone (SG-FEED-03, Q-28). */
function WishSheet(props: { wish: EquipmentWishRow; busy: boolean; onDiscard: () => void }) {
  const { wish: w } = props;
  return (
    <LayerSheet id={wishLayerId(w.id)} title={w.name}>
      <Stack>
        {/* The type, the product id and the price break between them and not inside one (SG-TYPE-05, issue 2675). */}
        <p className="m-0 text-sm text-muted-foreground">{metaParts(facts(w))}</p>
        <Button
          size="touch"
          variant="destructive-plain"
          blocked={props.busy}
          aria-label={t("wishes.discard", { name: w.name })}
          onClick={props.onDiscard}
        >
          {t("wishes.discard.short")}
        </Button>
      </Stack>
    </LayerSheet>
  );
}

/**
 * The state of a discard that the keeper chose in the sheet: the sheet closes first, so it gives the focus back before the
 * row turns into "Verworfen · Rückgängig" (SG-FEED-03); after an undo the row gets the focus again.
 */
function useDiscard(wish: EquipmentWishRow, actions: WishActions, left: () => void) {
  const layer = useLayer(wishLayerId(wish.id));
  const chosen = useRef(false);
  const held = actions.held.has(wish.id);
  const wasHeld = useRef(held);
  useEffect(() => {
    if (!chosen.current || layer.open) return;
    chosen.current = false;
    actions.onDiscard(wish);
  }, [layer.open, actions, wish]);
  useEffect(() => {
    if (wasHeld.current && !held)
      returnFocus(document.getElementById(layerOpenerId(wishLayerId(wish.id))));
    wasHeld.current = held;
  }, [held, wish.id]);
  const discard = () => {
    chosen.current = true;
    left();
    layer.closeLayer();
  };
  return { layer, held, discard };
}

/**
 * A wish that is bought or discarded leaves the open list, and its row goes with it, so the focus would fall to the body.
 * When the row leaves after the keeper chose one of both, the focus goes to the start of the view, as after a delete
 * (`useDeleteWithFocus`), and only when nothing else holds it (US-QS-15, SG-BASE-01). The result is to be called with the choice.
 */
function useFocusAfterLeave() {
  const chosen = useRef(false);
  useEffect(
    () => () => {
      if (chosen.current) returnFocus(null);
    },
    [],
  );
  return () => {
    chosen.current = true;
  };
}

/** An open wish: the row opens its sheet, "Gekauft" is its one tinted action (SG-BTN-02, SG-LIST-03). */
function OpenWish(props: { wish: EquipmentWishRow; actions: WishActions }) {
  const { wish: w, actions } = props;
  const leaving = useFocusAfterLeave();
  const { layer, held, discard } = useDiscard(w, actions, leaving);
  return (
    <>
      {held ? (
        <div className="flex min-h-11 items-center px-4 py-3">
          <UndoRow
            result={t("wishes.group.discarded.short")}
            subject={w.name}
            onUndo={() => actions.onUndo(w)}
          />
        </div>
      ) : (
        <ObjectRow
          id={layerOpenerId(wishLayerId(w.id))}
          title={w.name}
          meta={inRow(w).join(" · ")}
          haspopup="dialog"
          expanded={layer.open}
          onClick={(event) => layer.openLayer(event.currentTarget)}
          action={
            <Button
              size="touch"
              variant="tinted"
              blocked={actions.busy}
              aria-label={t("wishes.buy", { name: w.name })}
              onClick={() => {
                leaving();
                actions.onBuy(w);
              }}
            >
              {t("wishes.buy.short")}
            </Button>
          }
        />
      )}
      <WishSheet wish={w} busy={actions.busy} onDiscard={discard} />
    </>
  );
}

/** One equipment wish as a flat row of the list (US-EQU-08, issue 1943); a bought or discarded wish has no action. */
export function WishRow(props: { wish: EquipmentWishRow; actions?: WishActions | undefined }) {
  const { wish: w, actions } = props;
  if (actions) return <OpenWish wish={w} actions={actions} />;
  return <ObjectRow title={w.name} meta={closedMeta(w)} />;
}
