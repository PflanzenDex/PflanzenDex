import type { Screen } from "../../../support/display/one-screen/register";
import { loadSelfTests, loadTests } from "./one-screen.load";
import { loadProbeSelfTests } from "./one-screen.load.probe.self";
import { navigationTests } from "./one-screen.navigation";
import { navigationSelfTests } from "./one-screen.navigation.self";
import { shiftJudgeSelfTests, shiftSelfTests, shiftTests } from "./one-screen.shift";

/**
 * The checks of the one-screen run that come after the fit of every size, each on the screens of the run (UI_SCREENS, a shard, or
 * all): the layout shift of a cold load (US-QS-14, DS-52), the load check of the views that open with held data (US-QS-32, issue
 * 1932) and the navigation (US-QS-32, issue 2748; SG-NAV-04, SG-NAV-05). Their
 * pure self-tests come first. Registered from one-screen.spec.ts, which is at the size limit of a file.
 */
export function laterChecks(screens: readonly Screen[], api: string, write: boolean): void {
  shiftSelfTests();
  shiftJudgeSelfTests();
  shiftTests(screens, api, write);
  loadSelfTests();
  loadProbeSelfTests();
  loadTests(screens, api);
  navigationSelfTests();
  navigationTests(screens, api, write);
}
