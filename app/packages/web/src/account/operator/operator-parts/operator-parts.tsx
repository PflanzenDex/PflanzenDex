import type { CreatedInvitation } from "@pflanzendex/core";
import { useRef, type ReactNode } from "react";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { InvitationList } from "../invitation-list/invitation-list";
import type { Token } from "../operator-page/operator-actions";
import type { OperatorUndo } from "../operator-page/use-operator-undo";
import { InvitationForm } from "./invitation-form/invitation-form";
import { NewCode } from "./new-code/new-code";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/**
 * One topic of the operator area on the overview that only shows something (the figures, the introduction, the deadlines;
 * US-ACC-05, US-QS-15): a row of the inset list that links to its page (HIG: a read view is a page, not a sheet;
 * SG-SHAPE-03). Its value is a node, so a value that loads (the counts of "Löschfristen") keeps the row the same link while
 * it waits.
 */
export function OperatorLinkRow(props: { to: string; title: string; value: ReactNode }) {
  return (
    <GroupedRow to={props.to} linkState={pushedState()} title={props.title} meta={props.value} />
  );
}

/** One topic that asks for input (the codes): the row opens its sheet (`?sheet=<id>`, US-QS-15). */
export function OperatorRow(props: { id: string; title: string; value: ReactNode }) {
  const { open, openLayer } = useLayer(props.id);
  return (
    <GroupedRow
      haspopup="dialog"
      expanded={open}
      onClick={(event) => openLayer(event.currentTarget)}
      title={props.title}
      meta={props.value}
    />
  );
}

/**
 * The days field, the new code and the list, all in the sheet of the codes: the empty list sends the operator to the field (P-09).
 * The list loads its own pages (issue 1613), so no invitation is cut off silently.
 */
export function InvitationsArea(props: {
  api: string;
  token: Token;
  running: boolean;
  created: CreatedInvitation | null;
  undo: OperatorUndo;
  onCreate: (days: number) => Promise<boolean>;
}) {
  const field = useRef<HTMLInputElement | null>(null);
  return (
    <Stack>
      <InvitationForm running={props.running} onCreate={props.onCreate} focusRef={field} />
      {props.created && <NewCode created={props.created} />}
      <InvitationList
        api={props.api}
        token={props.token}
        undo={props.undo}
        running={props.running}
      />
    </Stack>
  );
}
