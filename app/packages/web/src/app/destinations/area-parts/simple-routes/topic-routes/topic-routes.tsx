import { Route } from "react-router";
import { ZonesPage } from "@/collection";
import { MilestonesPage, ProgressPage } from "@/pokedex";
import {
  MILESTONES_PATH,
  PROGRESS_PATH,
  ZONES_PATH,
} from "@/shared/patterns/navigation/navigation/navigation";

type Token = () => Promise<string | undefined>;

/**
 * The topics of the Sammlung that are a page of their own beside the list (US-QS-32, SG-NAV-04, issue 1855): each was a
 * sheet of the list before, and its old address leads here (`legacyTopicAddress`).
 */
export function topicRoutes(api: string, token: Token) {
  return [
    <Route key="zones" path={ZONES_PATH} element={<ZonesPage api={api} token={token} />} />,
    <Route
      key="progress"
      path={PROGRESS_PATH}
      element={<ProgressPage api={api} token={token} />}
    />,
    <Route
      key="milestones"
      path={MILESTONES_PATH}
      element={<MilestonesPage api={api} token={token} />}
    />,
  ];
}
