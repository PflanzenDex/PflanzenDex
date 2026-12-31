import { useCallback, useId } from "react";
import { previewPhotoPath } from "@pflanzendex/core";
import { PRIVACY_SWITCH_ADDRESS } from "@/account";
import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import { speciesLinesOr, type SpeciesLines } from "@/shared/species-name/species-name.lines";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { RetryFailedLoad } from "@/shared/patterns/states/request-state/failed-value/failed-value";
import { Badge } from "@/shared/ui/badge";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { useRequest, type Request } from "../../../../../shared/data";
import {
  loadSharingPreview,
  type PreviewSpecimen,
  type SharingPreview as Preview,
} from "../../../../api/friends-api";
import { dateText } from "../../../../parts/invite-card/invite-card";
import { VariegationHistory } from "../../../../parts/variegation-history/variegation-history";
import table from "../../../../social.de.json";

const tx = texts(table);
type Token = () => Promise<string | undefined>;

/**
 * The cached read of the preview. It sits below the key of the friends page (`["social", "friends"]`), so the reload of the
 * page after a write (invalidation by prefix) reads the preview again and shows the stored state (US-SOZ-04 PV-8).
 */
export const PREVIEW_KEY = ["social", "friends", "sharing-preview"] as const;

/** The preview as one cached read: the page reads it for "Alles privat" and the preview below for what friends see. */
export function useSharingPreview(api: string, token: Token) {
  const load = useCallback((t: string) => loadSharingPreview(api, t), [api]);
  return useRequest({ queryKey: PREVIEW_KEY, token, load });
}

/** The specimens of one species, in the order the preview lists them; both names unknown share one group (P-08). */
type Group = { key: string; lines: SpeciesLines; rows: PreviewSpecimen[] };

/** The shared specimens grouped by species as a friend's collection view groups them (US-SOZ-07, PV-7). */
function groupBySpecies(specimens: readonly PreviewSpecimen[]): Group[] {
  const groups = new Map<string, Group>();
  for (const s of specimens) {
    const key = JSON.stringify([s.speciesLatin, s.speciesGerman]);
    const lines = speciesLinesOr(tx("friendCard.unknownSpecies"), s.speciesLatin, s.speciesGerman);
    const group = groups.get(key) ?? { key, lines, rows: [] };
    group.rows.push(s);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** The facts of one shared specimen besides its name: caught date, cutting and whether a photo is shared (PV-2, PV-7). */
function facts(s: PreviewSpecimen): string {
  return [
    s.caughtAt === null
      ? tx("friendCard.dateUnknown")
      : tx("preview.caught", { date: dateText(`${s.caughtAt}T12:00:00`) }),
    s.isCutting ? tx("preview.cutting") : null,
    s.photoShared ? tx("preview.photoShared") : tx("preview.photoPrivate"),
  ]
    .filter((part) => part !== null)
    .join(" · ");
}

/**
 * One shared specimen, read-only (PV-7): an object row with the photo a friend would get as its thumbnail (the drawn
 * placeholder while there is none, SG-PHOTO-02). The photo is asked only where `photo` is set, which needs `Share_Photos`
 * (PV-2); a row without it asks for nothing and watches nothing (NFR-12).
 */
function PreviewRow(props: { specimen: PreviewSpecimen; access: PhotoAccess }) {
  const { specimen: s } = props;
  // `typeof`: an answer kept offline before this field existed has no `photo`, and shows the placeholder.
  const path =
    typeof s.photo === "string"
      ? previewPhotoPath({ specimenId: s.id, photo: s.photo })
      : undefined;
  const [ref, src] = useObjectPhoto(path === undefined ? undefined : props.access, path);
  return (
    <li className={HAIRLINE}>
      <ObjectRow rootRef={ref} src={src} title={s.name} meta={facts(s)} />
    </li>
  );
}

/** What friends see, as read-only rows: no switch, link or action of their own (PV-7). */
function Shared(props: { specimens: readonly PreviewSpecimen[]; access: PhotoAccess }) {
  return (
    <Stack>
      {groupBySpecies(props.specimens).map((group) => (
        <GroupedList
          key={group.key}
          label={group.lines.title}
          secondary={group.lines.meta}
          level={4}
        >
          {group.rows.map((s) => (
            <PreviewRow key={s.id} specimen={s} access={props.access} />
          ))}
        </GroupedList>
      ))}
      <VariegationHistory plants={props.specimens} level={4} />
    </Stack>
  );
}

/** The state of a preview that has an answer: everything private, nothing shared or the shared specimens (PV-5 to PV-7, P-09). */
function Answer(props: {
  preview: Preview;
  access: PhotoAccess;
  onShare: (() => void) | undefined;
}) {
  const { preview, onShare } = props;
  if (preview.everythingPrivate)
    return (
      <EmptySection
        text={tx("preview.everythingPrivate")}
        action={{ label: tx("preview.toSettings"), href: PRIVACY_SWITCH_ADDRESS }}
      />
    );
  if (preview.specimens.length === 0)
    return (
      <EmptySection
        text={tx("preview.none")}
        {...(onShare ? { action: { label: tx("preview.share"), onClick: onShare } } : {})}
      />
    );
  return <Shared specimens={preview.specimens} access={props.access} />;
}

/**
 * "So sehen Freunde dich" (US-SOZ-04 PV-1 to PV-10): below the switches, what a friend sees of the keeper's sharing, read
 * from the same projection as a friend's view and shown read-only. It has its own request: a failed load says so here, and
 * the switches above stay usable (P-10). `onShare` leads from the empty state to the switches (P-09); without plants there
 * is nothing to switch, so the state shows no action.
 */
export function SharingPreview(props: { api: string; token: Token; onShare?: () => void }) {
  const preview = useSharingPreview(props.api, props.token);
  return <SharingPreviewCard {...props} preview={preview} />;
}

/** The card of `SharingPreview` for a page that already holds the cached read (one request for the page and the card). */
export function SharingPreviewCard(props: {
  api: string;
  token: Token;
  preview: Request<Preview>;
  onShare?: () => void;
}) {
  const { api, preview } = props;
  const heading = useId();
  const access = { api, token: props.token };
  return (
    <section aria-labelledby={heading} aria-busy={preview.refreshing} className="min-w-0">
      <Stack>
        <ControlRow>
          <h3 id={heading} className="text-base font-semibold">
            {tx("preview.title")}
          </h3>
          <Badge variant="outline">{tx("preview.label")}</Badge>
        </ControlRow>
        {preview.status === "pending" && (
          <DelayedSkeleton>
            <SkeletonGroup label={tx("preview.loading")}>
              <Skeleton className="h-16 w-full" />
            </SkeletonGroup>
          </DelayedSkeleton>
        )}
        {preview.status === "error" && (
          <Banner variant="error">
            <ControlRow as="span">
              {tx("preview.loadFailed")}
              <RetryFailedLoad name={tx("preview.title")} onRetry={preview.retry} />
            </ControlRow>
          </Banner>
        )}
        {preview.value !== undefined && (
          <>
            <Answer preview={preview.value} access={access} onShare={props.onShare} />
          </>
        )}
      </Stack>
    </section>
  );
}
