import { useLocation } from "react-router";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { accountAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import { day } from "../deletion-card/deletion-day";
import { failureText } from "../deletion-card/use-deletion-action/use-deletion-action";
import { useDeletion } from "../deletion-card/use-deletion/use-deletion";
import table from "../deletion-card/deletion-card.de.json";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * The notice of a requested account deletion on every page (Q-153, issue 2056, SG-FEED-02, P-10): one banner under the bar with
 * the date and the plain action "Löschung zurücknehmen", for the seven days. It draws nothing while no deletion is requested
 * or the state cannot be read: the page "Daten und Datenschutz" shows that failure with its retry, and its own row takes
 * the place of the notice there. The code is its own chunk (DS-08): the signed-in frame mounts it once.
 */
export function DeletionNotice(props: { api: string; token: Token }) {
  const deletion = useDeletion(props);
  const { state, act } = deletion;
  // On "Daten und Datenschutz" the row "Löschung zurücknehmen" says the same with the same action: no second one beside it.
  const { pathname } = useLocation();
  if (!state?.requested || pathname === accountAddress("data")) return null;
  return (
    <Banner
      variant="warning"
      className="mb-3"
      action={{ label: t("withdraw"), onClick: deletion.withdraw }}
    >
      <TextPair as="span">
        {t("pending", { date: day(state.dueAt) })}
        {act.error && <span role="alert">{failureText(act.error)}</span>}
      </TextPair>
    </Banner>
  );
}
