import { Navigate, useParams } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { usePlaceBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { PATHS } from "@/shared/patterns/navigation/navigation/paths";
import { DeletionSection } from "../deletion-section/deletion-section";
import { IntroductionSection } from "../introduction-section/introduction-section";
import { OperatorNumbers } from "../operator-numbers/operator-numbers";
import { LayerNotice } from "../operator-page/layer-notice/layer-notice";
import { useOperatorActions, type Actions, type Token } from "../operator-page/operator-actions";
import { useOperatorUndo } from "../operator-page/use-operator-undo";
import { sectionOf, type OperatorSection } from "../operator-parts/operator-sections";
import table from "./operator-section.de.json";

const t = texts(table);

/** The deadlines with the outcome of marking an identity removal above them (US-ACC-04). */
function Deadlines(props: { api: string; token: Token; actions: Actions }) {
  const { actions } = props;
  return (
    <>
      <LayerNotice notice={actions.notice} scope="deletion" />
      <DeletionSection
        api={props.api}
        token={props.token}
        running={actions.running}
        onMark={(entryId) => void actions.markIdentity(entryId)}
      />
    </>
  );
}

/** The body of one section: its figures, its introduction or its deadlines. */
function SectionBody(props: { section: OperatorSection; api: string; token: Token }) {
  const { section, api, token } = props;
  const actions = useOperatorActions(api, token);
  const undo = useOperatorUndo(api, actions);
  if (section === "zahlen")
    return <OperatorNumbers api={api} token={token} actions={actions} undo={undo} />;
  if (section === "einstieg") return <IntroductionSection api={api} token={token} />;
  return <Deadlines api={api} token={token} actions={actions} />;
}

/**
 * A read view of the operator area as a page of its own (US-ACC-05, HIG): "Zahlen", "Einstieg" and "Löschfristen" at
 * `/operator/<section>`. The chevron leads back to the rows of "Betreiber". A name that is no section goes back there too,
 * so an old or mistyped address never ends on an empty page (P-10).
 */
export function OperatorSectionPage(props: { api: string; token: Token }) {
  const section = sectionOf(useParams().section);
  const back = usePlaceBack(t("back"), PATHS.operator);
  if (section === null) return <Navigate to={PATHS.operator} replace />;
  return (
    // One frame around the whole page: its title and content end at the same edge, and it holds the layers of the section.
    <LayerHost className="min-h-0 flex-1">
      <FullView headingId="operator-section-title" title={t(`title.${section}`)} back={back}>
        <SectionBody section={section} api={props.api} token={props.token} />
      </FullView>
    </LayerHost>
  );
}
