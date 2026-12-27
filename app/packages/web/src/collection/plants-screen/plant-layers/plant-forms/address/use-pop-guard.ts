import { useEffect, type Dispatch, type SetStateAction } from "react";
import { quietFrom } from "@/shared/platform/routing/route-focus/quiet-steps";
import { formGuard } from "./form-address";
import { pushGuard, type Latest, type Ref, type Refs } from "./use-form-history";

/**
 * The second of two quick Backs passed the form, which the render holds (`isHeldForm`): the form goes back on its entry
 * above the entry below it, with its guard above that, and the question comes up (US-QS-32, issue 2145). Without unsaved
 * input left there is nothing to ask for, so nothing comes back.
 */
function reopenForm(c: Latest, refs: Refs, setAsking: Dispatch<SetStateAction<boolean>>): void {
  const named = refs.named.current;
  if (!named || !refs.dirty.current) return;
  // The question is about this Back now, not about a link asked before it.
  refs.asked.current = null;
  setAsking(true);
  refs.guarded.current = true;
  formGuard.reopen(c.navigate, named);
}

/**
 * The guard of the history (US-QS-15): a changed form has a guard entry above it (`armGuard`). Back from the form then lands
 * on that entry; with unsaved input the person is put back on the form and asked, otherwise the guard is passed and the Back
 * goes on. A second Back that passes the form with unsaved input is put back on it with the question (issue 2145). A close
 * that is not over the guard walks back out of the form's own entries to the list the form replaced; a close over the guard
 * turns the guard into that list (`closeOverGuard`, issue 2158).
 */
export function usePopGuard(
  latest: Ref<Latest>,
  refs: Refs,
  setAsking: Dispatch<SetStateAction<boolean>>,
  key: string,
) {
  useEffect(() => {
    const c = latest.current;
    // Every location after the push of a settle ends the wait for it: the entry committed, or another step came first.
    refs.pushing.current = false;
    // The guard is stepped off for a link of the form (`stepOffGuard`, issue 2838): it runs on the form's own entry.
    const follow = refs.follow.current;
    if (follow && c.type === "POP") {
      refs.follow.current = null;
      follow();
      return;
    }
    if (refs.leaving.current) {
      if (c.current) void c.navigate(-1);
      else refs.leaving.current = false;
      return;
    }
    // A settle stepped back over its guard (issue 2165): the form is pushed again on its own entry, held until then.
    if (refs.settling.current && c.type === "POP") {
      refs.settling.current = false;
      if (!c.current && refs.named.current) {
        refs.pushing.current = true;
        quietFrom(c.location.key);
        const { at, below } = refs.named.current;
        void c.navigate(at, { state: formGuard.entryState(below) });
      }
      return;
    }
    if (c.type !== "POP" || formGuard.isGuard(c.location.state)) return;
    if (!c.current) {
      if (c.held) reopenForm(c, refs, setAsking);
      else {
        // The form was passed without unsaved input: nothing is left to ask for.
        refs.guarded.current = false;
        refs.dirty.current = false;
      }
      return;
    }
    if (!refs.guarded.current) return;
    if (!refs.dirty.current) {
      // The form is back at its start value: its guard entry is passed and the Back goes on, without a question.
      refs.guarded.current = false;
      refs.leaving.current = true;
      void c.navigate(-1);
      return;
    }
    refs.asked.current = null;
    setAsking(true);
    pushGuard(c, refs);
  }, [key, latest, refs, setAsking]);
}
