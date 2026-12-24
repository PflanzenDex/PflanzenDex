import { useCallback, useRef } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { useSay } from "@/shared/platform/announcer/use-say";
import {
  appendKey,
  todayLocal,
  entityKey,
  useInvalidate,
  useQueryClient,
  useWriteAction,
  type WriteOptions,
} from "../../../shared/data";
import { summaryDate } from "@/shared/lib/format";
import { madeEntries, markWatered, unwaterPlants } from "../../api/reminders-api";
import { lastWateredKey } from "./use-last-watered";
import table from "./water-action.de.json";

const t = texts(table);

/** What the last answers said: whether the write made the entry, the day the server used, how many entries the undo removed. */
type Answer = { made: boolean; day: string | null; removed: number };

/** Writes today's entry of one plant and keeps what the answer says (the keeper's day, whether it made the entry). */
async function sendWater(
  to: { api: string; tok: string; specimenId: string },
  answer: { current: Answer },
  options: WriteOptions,
) {
  const r = await markWatered(to.api, to.tok, [to.specimenId], options);
  answer.current.made = r.ok && madeEntries(r.value, 1);
  answer.current.day = r.ok ? ((r.value as { date?: string }).date ?? null) : null;
  return r;
}

/** Takes the entry of `date` back and keeps how many were removed (0: nothing was left). */
async function sendUndo(
  to: { api: string; tok: string; specimenId: string; date: string },
  answer: { current: Answer },
  options: WriteOptions,
) {
  const { api, tok, specimenId, date } = to;
  const r = await unwaterPlants(api, tok, { specimenIds: [specimenId], date }, options);
  answer.current.removed = r.ok ? ((r.value as { removed?: number }).removed ?? 0) : 0;
  return r;
}

/**
 * Reads the watering data again after a write. The first read of the plant's latest watering may still be on its way: with
 * no data yet, the invalidation would hand out that same request, whose answer may be from before the write. So it is
 * cancelled first.
 */
function useReadAgain(specimenId: string) {
  const client = useQueryClient();
  const reload = useInvalidate(["monitoring", "watering"]);
  return useCallback(
    () => void client.cancelQueries({ queryKey: lastWateredKey(specimenId) }).then(reload),
    [client, reload, specimenId],
  );
}

/**
 * "Gießen" of one plant with its undo (US-QS-32). A write that made the entry holds its result with the undo for the undo
 * window (`held`); a write without an entry (it was there already) says "Zuletzt gegossen: heute" in the live region, no
 * toast (SG-FEED-01). The line in "Überblick" is not drawn from the answer: it shows the server's value, which every
 * answered write reads again (issue 3124). The undo takes the entry back through `monitoring.unwater`, for the day
 * the write used (its answer), and says so when nothing was left to remove. A refusal is not said: the button shows it in
 * place from `write.error` and `restore.error` (US-QS-32, P-10).
 */
export function useWaterWrite(
  api: string,
  token: () => Promise<string | undefined>,
  specimen: { id: string; name: string },
) {
  const say = useSay();
  const again = useReadAgain(specimen.id);
  const undo = useUndo<string>();
  const answer = useRef<Answer>({ made: false, day: null, removed: 0 });
  const write = useWriteAction(token, again, (_message, kind) => {
    if (kind === "error") return;
    if (answer.current.made) {
      const hold = { key: specimen.id, group: specimen.id, item: specimen.id };
      undo.hold([{ ...hold, index: 0, undoable: true }], t("resultSaid"));
      return;
    }
    // The day the server used (its answer, the keeper's zone), so it reads against the keeper's today (NFR-08).
    const day = answer.current.day ?? todayLocal();
    say(t("last", { when: summaryDate(day, todayLocal()) }));
  });
  const restore = useWriteAction(token, again, (message, kind) => {
    if (kind === "error") return;
    undo.release(specimen.id);
    say(answer.current.removed === 0 ? t("nothingToUndo") : message);
  });
  const water = () => {
    void write.run(
      (tok, opts) => sendWater({ api, tok, specimenId: specimen.id }, answer, opts),
      t("watered", { name: specimen.name }),
      // A daily append: the local day names the occasion, so a watering the next day is a write of its own (US-QS-03).
      appendKey("specimen", specimen.id, `water:${todayLocal()}`),
    );
  };
  const undoWater = () => {
    const date = answer.current.day;
    if (date === null) return;
    void restore.run(
      (tok, opts) => sendUndo({ api, tok, specimenId: specimen.id, date }, answer, opts),
      t("restored"),
      entityKey("specimen", specimen.id, `unwater:${date}`),
    );
  };
  const held = undo.held.some((h) => h.key === specimen.id);
  return { held, write, restore, water, undoWater };
}
