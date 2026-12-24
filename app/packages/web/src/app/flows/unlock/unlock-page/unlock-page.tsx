import { useCallback, useEffect } from "react";
import { useParams } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { focusIt } from "@/shared/platform/routing/route-focus/view-start";
import { accountKey, useInvalidate, useWriteAction } from "../../../../shared/data";
import { unlockFunction } from "../model/unlock-api";
import { functionEmpty, functionName } from "../model/unlock-texts";
import { UNLOCKS_KEY, useUnlocks } from "../model/unlocks/unlocks";
import { useLandOnFunction } from "./land-on-function";
import { LockCard } from "./lock-card/lock-card";
import { useLockHeader } from "./lock-header";
import { UnavailableCard } from "./unavailable-card/unavailable-card";
import table from "./unlock-page.de.json";

const ui = texts(table);

const TITLE_ID = "unlock-title";

type Token = () => Promise<string | undefined>;

/** The tap removes the button the focus was on: the page title takes it, the status line is announced as before. */
function useFocusTitleOn(message: string | null) {
  useEffect(() => {
    const title = message ? document.getElementById(TITLE_ID) : null;
    if (title) focusIt(title);
  }, [message]);
}

/**
 * The page of a function that is not open yet, reached from a row, a bookmark or the AI client (US-ONB-05, FR-ONB-02):
 * the title of the page it locks in the frame, the reason and the way in plain words and "Jetzt freischalten". It is never
 * blank, never an error and never a 404 (P-09): an open or unknown function says so and leads on. One tap stores the unlock;
 * it is never revoked.
 */
export function UnlockPage(props: { api: string; token: Token; id?: string }) {
  const params = useParams();
  const id = props.id ?? params["id"] ?? "";
  const unlocks = useUnlocks();
  const refresh = useInvalidate(UNLOCKS_KEY);
  const write = useWriteAction(props.token, refresh);
  const { run } = write;
  useFocusTitleOn(write.message);
  const name = functionName(id);
  const entry = unlocks.entries.find((e) => e.id === id);
  const header = useLockHeader(id, unlocks.status === "ready" && !entry);
  // The unlock of "Freunde" ends on its page: no result box, no link, the buttons stay off until the address changes (F-0336).
  const landing = useLandOnFunction(id, entry, write.message);
  const unlock = useCallback(
    () =>
      run(
        (t, opts) => unlockFunction(props.api, t, id, opts),
        ui("unlocked", { name, rest: functionEmpty(id) }).trim(),
        accountKey(`unlock:${id}`),
      ),
    [run, props.api, id, name],
  );
  return (
    <FullView headingId={TITLE_ID} {...header}>
      {unlocks.status !== "ready" || !entry ? (
        <UnavailableCard status={unlocks.status === "ready" ? "unknown" : unlocks.status} />
      ) : (
        <LockCard
          entry={entry}
          message={write.message}
          error={write.error}
          running={write.running}
          landing={landing}
          onUnlock={() => void unlock()}
        />
      )}
    </FullView>
  );
}
