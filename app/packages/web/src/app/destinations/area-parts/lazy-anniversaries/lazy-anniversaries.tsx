import { lazy, Suspense, type ReactNode } from "react";
import type { TodayTile } from "@/app/destinations/today-area/today-area";

// The tile and the page of the anniversaries (US-ACH-06) load on their own after the first paint (DS-08).
const Tile = lazy(() => import("@/achievements").then((m) => ({ default: m.AnniversaryTile })));
const Page = lazy(() => import("@/achievements").then((m) => ({ default: m.AnniversaryPage })));

type Token = () => Promise<string | undefined>;

/** The anniversaries of today as a tile of "Heute" with its page, after the category tiles (US-ACH-06, issue 1662, US-QS-18). */
export function anniversaryTile(props: { api: string; token: Token }): TodayTile {
  return {
    id: "anniversaries",
    tile: (draw) => <LazyAnniversaryTile api={props.api} token={props.token} tile={draw} />,
    page: <LazyAnniversaryPage api={props.api} token={props.token} />,
  };
}

/** The anniversaries of today as a tile on "Heute", after the category tiles (US-ACH-06, issue 1662). */
export function LazyAnniversaryTile(props: {
  api: string;
  token: Token;
  tile: (count: number, label: string, section: "anniversaries") => ReactNode;
}) {
  return (
    <Suspense fallback={null}>
      <Tile {...props} />
    </Suspense>
  );
}

/** The page behind that tile (`/today/anniversaries`). */
export function LazyAnniversaryPage(props: { api: string; token: Token }) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}
