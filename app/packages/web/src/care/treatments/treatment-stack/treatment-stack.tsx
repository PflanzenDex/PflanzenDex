import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import { TreatmentPage } from "../treatment-page/treatment-page";
import { useTreatmentDelete } from "../treatment-page/use-treatment-delete";
import { TreatmentsPage } from "../treatments-page/treatments-page";

type Token = () => Promise<string | undefined>;

/**
 * The stack "Behandlungen" of "Heute" (US-BEH-01, US-QS-32): the list of the treatments and the page of one of them
 * (`treatment`, its id). The deletion that waits for its undo lives here, above both: the page leaves for the list, and the
 * row of the list keeps "Gelöscht · Rückgängig". `title` and `back` are those of the list page.
 */
export function TreatmentStack(props: {
  api: string;
  token: Token;
  treatment: string | null;
  title: string;
  back: PageBack;
  onPlan: () => void;
}) {
  const { api, token, treatment } = props;
  const del = useTreatmentDelete(api, token);
  if (treatment !== null)
    return <TreatmentPage key={treatment} api={api} token={token} id={treatment} del={del} />;
  return (
    <FullView title={props.title} back={props.back}>
      <TreatmentsPage api={api} token={token} host onPlan={props.onPlan} del={del} />
    </FullView>
  );
}
