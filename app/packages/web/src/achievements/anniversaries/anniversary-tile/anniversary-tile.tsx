import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { Anniversaries, useAnniversaries } from "../anniversaries";
import table from "../anniversaries.de.json";

const t = texts(table);
const plural = plurals(table);
type Token = () => Promise<string | undefined>;
/** The list of "Heute" that the tile opens: its page is `/today/anniversaries` (US-ACH-06, US-QS-18). */
const SECTION = "anniversaries";

/**
 * The anniversaries of today as one tile on "Heute" (US-ACH-06, issue 1662): `tile` gets the count and the name, the area
 * draws it like its other tiles. Nothing while there is no anniversary, while it loads, in calm mode or when it fails
 * (US-ACH-08): a side feature never breaks the page, and the tile does not appear and vanish again.
 */
export function AnniversaryTile(props: {
  api: string;
  token: Token;
  tile: (count: number, label: string, section: typeof SECTION) => ReactNode;
}) {
  const { items } = useEntries(props.api, props.token);
  return items.length > 0 ? (
    <>{props.tile(items.length, plural.word("tile.label", items.length), SECTION)}</>
  ) : null;
}

/**
 * The page behind the tile (`/today/anniversaries`, US-QS-18, DS-58): the entries with their text, photos and the plant each
 * row opens (US-QS-32). An address with no anniversary (an old link, or a calm mode switched on meanwhile) shows the page with
 * its empty line and the way back to "Heute", never a silent fallback (F-0103, SG-NAV-09, P-10).
 */
export function AnniversaryPage(props: { api: string; token: Token }) {
  const { request, items } = useEntries(props.api, props.token);
  const navigate = useNavigate();
  const status = request.status === "ready" && items.length === 0 ? "empty" : request.status;
  return (
    <RequestState
      status={status}
      {...(request.error ? { errorText: request.error.text } : {})}
      onRetry={request.retry}
      skeleton={<AnniversarySkeleton label={t("page.loading")} />}
      empty={
        <EmptySection
          text={t("page.empty")}
          action={{ label: t("page.toToday"), onClick: () => void navigate(PATHS.today) }}
        />
      }
    >
      <Anniversaries api={props.api} token={props.token} />
    </RequestState>
  );
}

/** The entries of today (none in calm mode or while nothing is loaded), the request and whether the answer is there. */
function useEntries(api: string, token: Token) {
  const request = useAnniversaries(api, token);
  const value = request.value;
  const items = value && !value.calmMode && Array.isArray(value.items) ? value.items : [];
  return { request, ready: request.status === "ready", items };
}

/** The entries while they load: two rows in the shape of the rows that come (DS-52). */
function AnniversarySkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack dense>
        <Skeleton className="h-20 w-full rounded-lg" />
        <Skeleton className="h-20 w-full rounded-lg" />
      </Stack>
    </SkeletonGroup>
  );
}
