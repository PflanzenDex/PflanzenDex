import { useLayoutEffect, useState } from "react";
import { isNewAccount, type OnboardingCounts } from "@pflanzendex/core";
import { loadSpecimenCount } from "../../../../collection";
import { useRequest, type Request } from "../../../../shared/data";
import type { HintState } from "./hint/hint-api";

type Token = () => Promise<string | undefined>;

export const COUNTS_KEY = ["today", "intro-counts"];

/** The count of the account for the intro; `undefined` while it loads or when it failed (the tasks then show alone). */
export function useCounts(api: string, token: Token): Request<OnboardingCounts> {
  return useRequest({
    queryKey: COUNTS_KEY,
    token,
    load: async (t: string) => {
      const specimens = await loadSpecimenCount(api, t);
      if (!specimens.ok) return specimens;
      const counts: OnboardingCounts = {
        specimens: specimens.value.active,
        archivedSpecimens: specimens.value.archived,
      };
      return { ok: true as const, value: counts };
    },
  });
}

/**
 * Whether this visit has an answer of the count (issue 1795). The count of an earlier visit is served from the cache at
 * once, but it may predate a plant saved since, and a refresh that failed leaves it behind; neither is an answer. The
 * answer stays once it came, so a later refresh does not take the guide away while it is open.
 */
export function useAnswered(count: Request<OnboardingCounts>): boolean {
  const fresh = count.status === "ready" && !count.offline && !count.refreshing;
  const [seen, setSeen] = useState(false);
  useLayoutEffect(() => {
    if (fresh) setSeen(true);
  }, [fresh]);
  return seen || fresh;
}

/** Undecided: the count, or the hints of an account with a count (the guide depends on the stored end). */
function isUndecided(input: {
  count: Request<OnboardingCounts>;
  answered: boolean;
  hints: HintState | "failed" | null;
}) {
  const { count, answered, hints } = input;
  const counts = count.value;
  // A copy that says "new" waits while its refresh is on its way (issue 1795).
  const waiting = counts !== undefined && isNewAccount(counts) && !answered && count.refreshing;
  return count.status === "pending" || waiting || (counts !== undefined && hints === null);
}

/**
 * Which part of the introduction shows now (issue 1244): nothing before the count, the guide in place of the tasks. A new
 * account is judged by the count only once this visit has it (`answered`, issue 1795): until then a copy that says "new"
 * waits while its refresh is on its way, and a copy that a failed refresh left behind shows the tasks. The tasks do not wait
 * for the code of the note at the end of the page: a note whose code is late stays away this time (issues 2230, 3275).
 */
export function stageOf(input: {
  count: Request<OnboardingCounts>;
  answered: boolean;
  hints: HintState | "failed" | null;
  ended: boolean;
  /** The keeper asked for the guide again from the empty state ("Pflanze anlegen"). */
  again: boolean;
}) {
  const { count, answered, hints, ended, again } = input;
  const counts = count.value;
  const undecided = isUndecided(input);
  const newAccount = counts !== undefined && isNewAccount(counts) && answered;
  const guide = newAccount && hints !== null && (!ended || again);
  const intro = counts !== undefined && !undecided && !guide;
  // No plant: the day has nothing to say yet, so the empty state stands where the tasks would (US-QS-32, F-0335). It needs an
  // answer of this visit, as the guide does (issue 1795); a count that is missing shows the tasks (P-10).
  const noPlant = intro && answered && counts?.specimens === 0;
  return { undecided, guide, noPlant, intro, tasks: !undecided && !guide && !noPlant };
}

/**
 * "Pflanze anlegen" on the empty state brings the guide back at step 1; leaving it again returns to the empty state
 * (US-QS-32, F-0335). `leave` ends the guide for good (`onLeave` of the guide), `start` shows it again.
 */
export function useGuideAgain(onLeave: () => void) {
  const [again, setAgain] = useState(false);
  const leave = () => {
    setAgain(false);
    onLeave();
  };
  return { again, leave, start: () => setAgain(true) };
}
