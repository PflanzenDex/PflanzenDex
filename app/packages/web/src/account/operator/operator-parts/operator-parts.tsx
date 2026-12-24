import type { CreatedInvitation } from "@pflanzendex/core";
import { ChevronRight } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { Button } from "@/shared/ui/button";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { InvitationList } from "../invitation-list/invitation-list";
import type { Token } from "../operator-page/operator-actions";
import type { OperatorUndo } from "../operator-page/use-operator-undo";
import { InvitationForm } from "./invitation-form/invitation-form";
import { NewCode } from "./new-code/new-code";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/** The row's look, for a link and for a button alike: a line of the topic's name and its value, and a chevron at the end. */
const ROW =
  "h-auto min-h-12 w-full justify-start whitespace-normal px-3 py-2 text-left font-normal";

/** The name and the value of a topic, and the chevron. The value wraps instead of being cut off, so it stays readable at 200 % text. */
function RowBody(props: { title: string; value: ReactNode }) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold">{props.title}</span>
        {/* A text value breaks between its " · " parts and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
        <span className="block text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {metaParts(props.value)}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </>
  );
}

/**
 * One topic of the operator area on the overview that only shows something (the figures, the introduction, the deadlines;
 * US-ACC-05, US-QS-15): a link to its page (HIG: a read view is a page, not a sheet). Its value is a node, so a value that
 * loads (the counts of "Löschfristen") keeps the row the same link while it waits.
 */
export function OperatorLinkRow(props: { to: string; title: string; value: ReactNode }) {
  return (
    <Button asChild variant="ghost" className={ROW}>
      <Link to={props.to} state={pushedState()}>
        <RowBody title={props.title} value={props.value} />
      </Link>
    </Button>
  );
}

/** One topic that asks for input (the codes): the row opens its sheet (`?sheet=<id>`, US-QS-15). */
export function OperatorRow(props: { id: string; title: string; value: ReactNode }) {
  const { open, openLayer } = useLayer(props.id);
  return (
    <Button
      type="button"
      variant="ghost"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={(event) => openLayer(event.currentTarget)}
      className={ROW}
    >
      <RowBody title={props.title} value={props.value} />
    </Button>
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
