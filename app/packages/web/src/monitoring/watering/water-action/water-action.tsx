import type { WateringView } from "@pflanzendex/core";
import { createPortal } from "react-dom";
import { Button } from "@/shared/ui/button";
import { BUSY_LOOK, cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { summaryDate } from "@/shared/lib/format";
import { refusalText } from "@/shared/lib/error-text";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { todayLocal, type Request } from "../../../shared/data";
import { useLastWatered } from "./use-last-watered";
import { useWaterWrite } from "./use-water-write";
import table from "./water-action.de.json";

const t = texts(table);

/**
 * The two labels of the button, stacked in one grid cell: the button is as wide as the longer one, so nothing moves or wraps
 * when it turns (SG-FEED-05, issue 3069). The hidden label takes no part in the name (`aria-hidden`).
 */
function WaterLabels({ undo }: { undo: boolean }) {
  return (
    <span className="grid justify-items-center">
      {[t("action"), t("undo")].map((label, index) => {
        const shown = undo === (index === 1);
        return (
          <span
            key={label}
            className={cn("col-start-1 row-start-1", !shown && "invisible")}
            aria-hidden={!shown || undefined}
          >
            {label}
          </span>
        );
      })}
    </span>
  );
}

/**
 * "Zuletzt gegossen" with the server's date, "unbekannt" without an entry (P-08), "nicht geladen" for a failed read; the
 * label alone while the read is on its way (issue 3124). The date is read against the keeper's today on each render.
 */
function lastLine(read: Request<WateringView>): string {
  if (read.status === "error") return t("lastFailed");
  if (read.value === undefined) return t("lastOpen");
  const day = read.value.lastWateredOn;
  return day === null ? t("lastUnknown") : t("last", { when: summaryDate(day, todayLocal()) });
}

/**
 * "Gießen" for one plant (US-MON-05, US-QS-32): writes today's entry through the same operation as the list on "Heute".
 * When the write made the entry, the same button reads "Rückgängig" for 8 s and takes it back (SG-FEED-03, issue 3069,
 * owner decision 2026-12-22), then it reads "Gießen" again: nothing under the finger moves and the focus stays on it
 * (SG-FEED-05). A second click of a double tap does nothing, so it cannot take back what the first one wrote; nor does a
 * held Enter, whose key repeats would click again. While a write runs the button is `aria-disabled`, not `disabled`
 * (F-0094). The result is said once, by the shared live region (`useUndo`, `useSay`, SG-FEED-04). "Zuletzt gegossen" goes
 * into `lastHost`, the place in "Überblick" beside the plant photo (issues 3110, 3124): it stands there from the opening of
 * the page and shows the server's latest watering, read again after every answered write; without that place (another
 * tab) no line is drawn. A refused write or undo goes into `resultHost`, right below the quick actions (or next to the button without
 * one), as an alert with the German text of its code (never a toast, US-QS-32, P-10): a key conflict carries "Hinweis
 * schließen", which frees its key.
 */
export function WaterAction(props: {
  api: string;
  token: () => Promise<string | undefined>;
  specimen: { id: string; name: string };
  /** The place right below the quick actions for a refusal (`SlotContext.resultHost` of the plant layer). */
  resultHost?: HTMLElement | null | undefined;
  /** The place in "Überblick" for "Zuletzt gegossen" (`SlotContext.lastHost`). */
  lastHost?: HTMLElement | null | undefined;
}) {
  const { api, token, specimen, resultHost, lastHost } = props;
  const { held, write, restore, water, undoWater } = useWaterWrite(api, token, specimen);
  const lastWatered = useLastWatered(api, token, specimen.id);
  const refusal = restore.error ?? write.error;
  const shown = refusal && (
    <p role="alert" className="mt-2 text-sm text-destructive">
      {refusalText(refusal)}
      <RefusalClose error={refusal} />
    </p>
  );
  return (
    <>
      <Button
        type="button"
        variant="tinted"
        aria-disabled={write.running || restore.running || undefined}
        className={BUSY_LOOK}
        aria-label={t(held ? "undoLabel" : "label", { name: specimen.name })}
        onKeyDown={(event) => {
          // A repeated Enter clicks with `detail` 0, which the check below cannot tell apart. Only Enter: a held Tab moves on.
          if (event.repeat && event.key === "Enter") event.preventDefault();
        }}
        onClick={(event) => {
          if (event.detail > 1) return;
          if (held) undoWater();
          else water();
        }}
      >
        <WaterLabels undo={held} />
      </Button>
      {resultHost ? createPortal(shown, resultHost) : shown}
      {lastHost ? createPortal(<p>{lastLine(lastWatered)}</p>, lastHost) : null}
    </>
  );
}
