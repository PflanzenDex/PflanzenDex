import { createContext, Suspense, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { SpecimenCard } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import type { SlotFallback, SlotRender } from "../layer-ids";
import table from "../plant-layers.de.json";
import { PlantSlotSkeleton, type SlotPart } from "./plant-layer.skeleton";

const t = texts(table);

/**
 * "Gießen" while its part loads (SG-STATE-02, F-0082, issue 1889): the same tinted button in its place, disabled and
 * busy, from the first frame, so the action row has all its buttons at once and nothing moves when the part arrives.
 * In the same way the label "Zuletzt gegossen:" stands in "Überblick" (`lastHost`), where the part then writes its line
 * (US-MON-05, US-QS-32, issue 3124).
 */
function WaterPlaceholder({ lastHost }: { lastHost: HTMLElement | null }) {
  return (
    <>
      <Button type="button" variant="tinted" disabled aria-busy="true">
        {t("slot.water")}
      </Button>
      {lastHost ? createPortal(<p>{t("slot.lastWatered")}</p>, lastHost) : null}
    </>
  );
}

/**
 * What a part shows while its chunk loads: "Gießen" its disabled button; the part's own fallback when the app gives one (the
 * growth line in the height of its loaded line, US-QS-32); otherwise the part's shape (US-QS-14).
 */
function slotFallback(
  props: { part: SlotPart; fallback?: SlotFallback | undefined; card: SpecimenCard },
  lastHost: HTMLElement | null,
): ReactNode {
  const label = t("slot.loading");
  if (props.part === "water") return <WaterPlaceholder lastHost={lastHost} />;
  if (props.fallback) return props.fallback(label, props.card);
  return <PlantSlotSkeleton part={props.part} label={label} />;
}

/**
 * The place directly below the quick actions for what the button "Gießen" cannot say (`SlotContext.resultHost`, SG-FEED-05,
 * issues 2462, 2536, 2734, 3069): the quick actions provide it around the part, the slot hands it on; `null` outside them and
 * until it has mounted. It takes no height while it is empty (SG-SHAPE-09).
 */
export const ResultHost = createContext<HTMLElement | null>(null);

/**
 * A part from another module, loaded when its tab opens. While its chunk loads it shows its fallback or the part's shape
 * (US-QS-14, US-QS-32), after the delay, so the layer does not move when the part arrives; a shaped skeleton is never held
 * (DS-57). "Gießen" stands as its disabled button at once.
 */
export function Slot(props: {
  render?: SlotRender | undefined;
  part: SlotPart;
  fallback?: SlotFallback | undefined;
  card: SpecimenCard;
  measure: () => void;
  /** The place in "Überblick" for "Zuletzt gegossen" (`SlotContext.lastHost`), for the slot "Gießen". */
  lastHost?: HTMLElement | null;
}) {
  const resultHost = useContext(ResultHost);
  const { measure, lastHost = null } = props;
  if (!props.render) return null;
  return (
    <Suspense fallback={slotFallback(props, lastHost)}>
      {props.render(props.card, { measure, resultHost, lastHost })}
    </Suspense>
  );
}

/**
 * "Verlauf": the calm note of the first measurement (US-ONB-07) stands first, where the measurements will show; the row to the
 * page of the growth and the curve (`link`, US-QS-32) stands before the short list. The note is no part of the overview, which
 * fits the layer without scroll while a note is due (US-QS-23, owner decision 2026-11-21).
 */
export function HistoryTab(props: { note: ReactNode; link?: ReactNode; children: ReactNode }) {
  return (
    <Stack>
      {props.note}
      {props.link}
      {props.children}
    </Stack>
  );
}
