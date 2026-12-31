import { useState, type ReactNode } from "react";
import { ResponsiveModal } from "@/shared/patterns/responsive/responsive-modal/responsive-modal";
import { PageGuard } from "@/shared/patterns/responsive/unsaved-input-dialog/page-guard/page-guard";

/**
 * A sheet with a form over the page of a plant (US-WAC-07, US-VAR-07): typed input asks "Eingabe verwerfen?" before the
 * sheet closes or the page is left (SG-FORM-06). `round` rises after each close, so the caller keys its form with it and
 * the form starts over: what was typed is saved or discarded by then. A direct link gets the plant's overview below it.
 */
export function GuardedSheet(props: {
  title: string;
  closeLabel: string;
  open: boolean;
  onClose: () => void;
  children: (round: number) => ReactNode;
}) {
  const [round, setRound] = useState(0);
  return (
    <PageGuard onBack={props.onClose} parentSearch="">
      {(close, refusals) => (
        <ResponsiveModal
          title={props.title}
          closeLabel={props.closeLabel}
          open={props.open}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          closeRefusals={refusals}
          onExited={() => setRound((n) => n + 1)}
        >
          {props.children(round)}
        </ResponsiveModal>
      )}
    </PageGuard>
  );
}
