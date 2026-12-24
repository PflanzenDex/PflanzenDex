import { useRef } from "react";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent } from "@/shared/ui/dialog";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import { keepTogether } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { forgetRecentSearchesOf } from "@/shared/platform/browser/recent-searches/forget-recent-searches";
import { forgetRestockLinesOf } from "@/shared/platform/browser/restock-lines/restock-lines";
import { accountKey, useAccountId } from "../../shared/data";
import { requestDeletion } from "../privacy-api";
import { dueIfRequestedNow } from "../deletion-card/deletion-day";
import { WhatHappens } from "../deletion-card/what-happens/what-happens";
import {
  failureText,
  type useDeletionAction,
} from "../deletion-card/use-deletion-action/use-deletion-action";
import table from "../deletion-card/deletion-card.de.json";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";

const t = texts(table);

type Act = ReturnType<typeof useDeletionAction>;

/** The key of the request: it and its withdrawal share the account target (US-QS-03). */
const REQUEST = accountKey("deletion:request");

/** What goes and what stays, once, behind "Mehr erfahren" (Q14): the alert itself keeps to one line. */
function More() {
  return (
    <details className="text-sm text-muted-foreground">
      <DisclosureSummary className="inline-flex w-auto gap-2 text-primary underline underline-offset-2">
        {t("alert.more")}
      </DisclosureSummary>
      <WhatHappens />
    </details>
  );
}

/** What this device keeps of the account and drops with an accepted deletion (US-ENT-13, US-WUN-02, P-05). */
function forgetOnDevice(account: string | undefined): void {
  if (account === undefined) return;
  forgetRecentSearchesOf(account);
  forgetRestockLinesOf(account);
}

/**
 * The one confirmation of the account deletion (Q-153, US-ACC-04, SG-SHEET-05): an alert with one line that says what happens
 * and when, "Abbrechen" as the default (it has the focus) and the red "Konto in 7 Tagen löschen". No second step and no typed
 * word. What goes and what stays is behind "Mehr erfahren", once. A refusal stays in the alert (P-10); a request that
 * is sent closes it, and the row behind it shows the date and "Löschung zurücknehmen". An accepted request also drops the
 * recent searches (US-ENT-13) and the restock lines (US-WUN-02) of this account on this device; taking it back does not
 * bring them back.
 */
export function DeletionAlert(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  act: Act;
}) {
  const { act } = props;
  const cancel = useRef<HTMLButtonElement>(null);
  const account = useAccountId();
  const confirm = async () => {
    const sent = await act.send(requestDeletion, t("alert.sent"), REQUEST);
    if (!sent) return;
    forgetOnDevice(account);
    props.onOpenChange(false);
  };
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        role="alertdialog"
        title={t("alert.title")}
        description={t("alert.text", { date: dueIfRequestedNow() })}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cancel.current?.focus();
        }}
      >
        <More />
        {act.error && (
          <p role="alert" className="m-0 rounded-lg border border-destructive p-3 text-destructive">
            {failureText(act.error)}
          </p>
        )}
        <ControlRow justify="end">
          <Button
            ref={cancel}
            type="button"
            variant="plain"
            size="touch"
            onClick={() => props.onOpenChange(false)}
          >
            {t("alert.cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive-plain"
            size="touch"
            disabled={act.running}
            needsNetwork
            onClick={() => void confirm()}
          >
            {act.running ? t("alert.running") : keepTogether(t("alert.confirm"))}
          </Button>
        </ControlRow>
      </DialogContent>
    </Dialog>
  );
}
