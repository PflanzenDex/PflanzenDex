import type { OperatorOverview } from "@pflanzendex/core";
import { useCallback } from "react";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { LayerHost, LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useAccountBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadOverview } from "../../api/access-api";
import { DeadlineRow } from "../deletion-section/deletion-section";
import { SettingsRow } from "../../settings-page/groups/settings-row/settings-row";
import { InvitationsArea, OperatorLinkRow } from "../operator-parts/operator-parts";
import { sectionPath } from "../operator-parts/operator-sections";
import { RegistrationSwitch } from "../operator-parts/registration-switch/registration-switch";
import { OPERATOR_LOADING, OperatorPageSkeleton } from "./operator-page.skeleton";
import { LayerNotice } from "./layer-notice/layer-notice";
import { OPERATOR_KEY, useOperatorActions, type Actions, type Token } from "./operator-actions";
import { useOperatorUndo, type OperatorUndo } from "./use-operator-undo";
import table from "./operator-page.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);
const count = plurals(table);

/** The value of the codes row: how many are there, and how many of them are open when the overview knows every one (P-08). */
function codesValue(o: OperatorOverview): string {
  if (o.invitationTotal === 0) return ui("row.codes.none");
  // The overview carries the newest invitations only; the open count is named when they are all there, never guessed.
  if (o.invitations.length < o.invitationTotal)
    return ui("row.codes.total", { total: o.invitationTotal });
  const open = o.invitations.filter((i) => i.status === "open").length;
  return ui("row.codes.counts", { open, total: o.invitationTotal });
}

/**
 * One row per topic in one inset grouped list (SG-SHAPE-03), with the current value on it (P-09): the next step is on its
 * page or in its sheet.
 */
function Rows(props: { overview: OperatorOverview; api: string; token: Token; actions: Actions }) {
  const o = props.overview;
  const { actions } = props;
  return (
    <GroupedList>
      <OperatorLinkRow
        to={sectionPath("zahlen")}
        title={ui("row.numbers.title")}
        value={ui("row.numbers.value", {
          accounts: count.counted("accounts", o.accounts),
          active: o.activeAccounts,
        })}
      />
      <OperatorLinkRow
        to={sectionPath("einstieg")}
        title={ui("row.intro.title")}
        value={ui("row.intro.value")}
      />
      <DeadlineRow api={props.api} token={props.token} />
      {/* The registration mode applies at once, so it is a switch row, not a topic with its own view (US-QS-32, SG-CTRL-02). */}
      <RegistrationSwitch
        invitationOnly={o.invitationOnly}
        running={actions.running}
        error={actions.notice?.scope === "mode" ? actions.notice.error : null}
        message={actions.notice?.scope === "mode" ? actions.notice.message : null}
        onChange={(on) => void actions.setMode(on)}
      />
      <SettingsRow id="einladungscodes" title={ui("row.codes.title")} value={codesValue(o)} />
    </GroupedList>
  );
}

/** The codes ask for input (the days, a new code, a withdrawal), so they stay a sheet (HIG). */
function CodesSheet(props: { api: string; token: Token; actions: Actions; undo: OperatorUndo }) {
  const { actions } = props;
  return (
    <LayerSheet id="einladungscodes" title={ui("codes.title")}>
      <Stack>
        <LayerNotice notice={actions.notice} scope="codes" />
        <InvitationsArea
          api={props.api}
          token={props.token}
          running={actions.running}
          created={actions.created}
          undo={props.undo}
          onCreate={actions.create}
        />
      </Stack>
    </LayerSheet>
  );
}

/**
 * The operator area (US-ACC-05, US-QS-15): one row per topic with its current value. The figures, the introduction and
 * the deadlines are pages of their own below it (HIG: a read view is a page); the codes, which ask for input, open as a
 * sheet. No content of any account (P-05). The chevron leads to Konto, where the page is opened from (issue 2798).
 */
export function OperatorPage(props: { api: string; token: Token }) {
  const { api, token } = props;
  const actions = useOperatorActions(api, token);
  const undo = useOperatorUndo(api, actions);
  const back = useAccountBack();
  const load = useCallback((t: string) => loadOverview(api, t), [api]);
  return (
    <LayerHost className="min-h-0 flex-1">
      <FullView headingId="operator-title" title={ui("title")} back={back}>
        <LoadFrame
          queryKey={[...OPERATOR_KEY, "overview"]}
          token={token}
          load={load}
          loadingText={OPERATOR_LOADING}
          loadingFallback={<OperatorPageSkeleton label={OPERATOR_LOADING} />}
        >
          {(overview: OperatorOverview) => (
            <>
              <Rows overview={overview} api={api} token={token} actions={actions} />
              <CodesSheet api={api} token={token} actions={actions} undo={undo} />
            </>
          )}
        </LoadFrame>
      </FullView>
    </LayerHost>
  );
}
