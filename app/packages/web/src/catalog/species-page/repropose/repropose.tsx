import { useEffect, useRef } from "react";
import { DECISION_STATUS_REJECTED, type Species } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  LayerSheet,
  useExitValue,
  useLayer,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { useLeaveLayerFor } from "@/shared/patterns/responsive/layer-sheet/use-layer.leave-for";
import { useOpenPage, type PageTab } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { Button } from "@/shared/ui/button";
import { proposalFieldsOf } from "../../proposal/form";
import { ProposalForm } from "../../proposal/proposal-form/proposal-form";
import type { SpeciesView } from "../../species-api";
import { useRepropose } from "../../species-hooks";
import table from "./repropose.de.json";

const t = texts(table);

/** The layer with the form that proposes a rejected species again (`?sheet=repropose`, US-BES-10, US-QS-21). */
export const REPROPOSE_LAYER = "repropose";

/**
 * The one filled action of the creator's own rejected proposal (US-BES-10, SG-BTN-02): it opens the proposal form with the
 * rejected values. The profile offers no "Pflanze anlegen" beside it, because the species is not one to choose.
 */
export function ReproposeButton() {
  const { openLayer, open } = useLayer(REPROPOSE_LAYER);
  return (
    <Button
      id={layerOpenerId(REPROPOSE_LAYER)}
      type="button"
      className="min-w-fit flex-1 px-4"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={(event) => openLayer(event.currentTarget)}
    >
      {t("action")}
    </Button>
  );
}

/**
 * Runs `run` when its place in a layer's body is gone: the body of a layer leaves the page only after the sheet has slid out
 * (`LayerSheet`), so this is the moment the layer is no longer on screen.
 */
function WhenLeft(props: { run: () => void }) {
  const run = useRef(props.run);
  useEffect(() => {
    run.current = props.run;
  });
  useEffect(() => () => run.current(), []);
  return null;
}

/**
 * The layer "Art vorschlagen" of a rejected proposal (US-BES-10): the form starts with the rejected values and the reason
 * stands above it. A send takes the species back to the review queue, with the same id; the layer closes when the page
 * behind it shows the new state, and `onLeft` runs once the layer has left the page. Closing without a send writes nothing.
 * The values are those of the moment the layer opened (`useExitValue`): the reload after a send turns the species into a
 * proposal, and the form still on screen must not change under the keeper's hands. A duplicate offers the species that
 * exists already.
 */
export function ReproposeLayer(props: {
  api: string;
  token: () => Promise<string | undefined>;
  species: SpeciesView;
  tab: PageTab;
  onSaved: () => void;
  onLeft: () => void;
}) {
  const { closeLayer } = useLayer(REPROPOSE_LAYER);
  const openPage = useOpenPage();
  const leaveLayer = useLeaveLayerFor(REPROPOSE_LAYER);
  const sent = useRef(false);
  const send = useRepropose(props.api, props.token, props.species.id, () => {
    sent.current = true;
    closeLayer();
    props.onSaved();
  });
  const rejected = useExitValue(props.species.reproposeAvailable === true ? props.species : null);
  if (rejected === undefined) return null;
  return (
    <LayerSheet id={REPROPOSE_LAYER} title={t("layer")}>
      <ProposalForm
        initial={proposalFieldsOf(rejected)}
        reason={rejected.reviewReason ?? null}
        onSend={send}
        onExisting={(id) =>
          leaveLayer((overPage) =>
            openPage(props.tab, "species", id, overPage ? { replace: false } : {}),
          )
        }
      />
      <WhenLeft run={() => sent.current && props.onLeft()} />
    </LayerSheet>
  );
}

/**
 * The line after a send (SG-FEED-01, P-10): the proposal is back in the queue and only the creator sees it. The status
 * look is neutral (F-0246). The button that opened the layer is gone with the rejected state, so the focus moves to the
 * line once the layer has left the page (`focus`, WCAG 2.4.3): earlier the layer still holds the focus.
 */
export function ReproposedNote(props: { focus: boolean }) {
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (props.focus) note.current?.focus();
  }, [props.focus]);
  return (
    <p ref={note} role="status" tabIndex={-1} className="rounded-lg border border-border p-3">
      {t("again")}
    </p>
  );
}

/**
 * The actions of the species profile: "Pflanze anlegen" for a species that can be chosen, "Erneut vorschlagen" for the
 * creator's own rejected proposal. A rejected species is not one to choose, so its one filled action is the new proposal
 * (SG-BTN-02, P-09).
 */
export function profileActions(species: SpeciesView, onChoose: (species: Species) => void) {
  return {
    ...(species.reviewStatus !== DECISION_STATUS_REJECTED && { onChoose: () => onChoose(species) }),
    ...(species.reproposeAvailable === true && { repropose: <ReproposeButton /> }),
  };
}

/** The lines above the page: a saved proposal (US-QS-32) and a proposal that was sent again (US-BES-10). */
export function SavedNotes(props: { saved: string | null; again: "sent" | "left" | null }) {
  return (
    <>
      {/* A saved proposal is a success: the neutral status look of StatusNote, no amber (F-0246, SG-COLOR-04). */}
      {props.saved && (
        <p role="status" className="rounded-lg border border-border p-3">
          {props.saved}
        </p>
      )}
      {props.again && <ReproposedNote focus={props.again === "left"} />}
    </>
  );
}
