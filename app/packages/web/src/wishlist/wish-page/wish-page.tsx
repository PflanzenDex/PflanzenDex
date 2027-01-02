import type { ReactNode } from "react";
import type { Candidate, ZoneStock } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button.with-write";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { useShownInWalk, type Walk } from "@/shared/patterns/navigation/walk/use-walk";
import { walkActions } from "@/shared/patterns/navigation/walk/walk-step/walk-step";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { germanNameOf, SCIENTIFIC } from "@/shared/species-name/species-name";
import { texts } from "@/shared/lib/text-rules/texts";
import { isPlainHttps } from "../schemas";
import { LazyFriendsSwitch } from "./lazy-friends-switch/lazy-friends-switch";
import { Picture, StoredPicture } from "./picture/picture";
import { SourceCredit, sourceLineOf } from "./source-credit/source-credit";
import { ZoneRow } from "./zone-row/zone-row";
import table from "../wishlist.de.json";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

const t = texts(table);

const LEVELS: Record<number, string> = {
  1: t("card.level.easy"),
  2: t("card.level.medium"),
  3: t("card.level.hard"),
};

/** The zone of a wish is changed on its page: the zones 2 to 4 to pick from, and the write of a pick (US-WUN-01). */
export interface ZoneChange {
  readonly zones: readonly ZoneStock[];
  /** Resolves with whether the write worked; the refusal shows above the page (P-10). */
  readonly onPick: (c: Candidate, zoneId: string | null) => Promise<boolean>;
}

/** The facts of the wish (F-0163): a flat group of rows, each only where the value is known (P-08); the zone is the one to change. */
function Facts(props: {
  c: Candidate;
  rank: number | null;
  total: number;
  busy: boolean;
  zone: ZoneChange;
}) {
  const { c, rank, total } = props;
  const level = c.difficulty ? LEVELS[c.difficulty] : undefined;
  return (
    <GroupedList>
      <ZoneRow c={c} zones={props.zone.zones} busy={props.busy} onPick={props.zone.onPick} />
      {rank !== null && <GroupedRow title={t("wish.rank", { rank, total })} />}
      {level && <GroupedRow title={t("wish.difficulty")} meta={level} />}
      {c.reasoning && <GroupedRow title={t("wish.reasoning")} meta={c.reasoning} />}
    </GroupedList>
  );
}

/** The picture of the wish with its credit (US-WUN-04, US-WUN-06): a stored copy opens large; any other stays a link followed on purpose (P-05). */
function Illustration(props: {
  c: Candidate;
  access: PhotoAccess;
  busy: boolean;
  onStoreImage: (c: Candidate) => void;
}) {
  const { c, access } = props;
  const image = c.image;
  if (!image) return null;
  if (image.stored && isPlainHttps(image.url))
    return (
      <TextPair align="start">
        <StoredPicture c={c} access={access} sourceLine={sourceLineOf(image)} />
        <SourceCredit image={image} />
      </TextPair>
    );
  return <Picture c={c} onStoreImage={props.onStoreImage} busy={props.busy} />;
}

/** "Vorheriger Wunsch" and "Nächster Wunsch" (US-QS-34) in the bar of the page of a wish. */
export const wishSteps = (walk: Walk | undefined): PageActions | undefined =>
  walkActions(undefined, walk, { previous: t("walk.previous"), next: t("walk.next") });

/**
 * The ways off the page of a wish: back, and for the list once a write worked. Both ask first while a typed name would be
 * dropped (SG-FORM-06).
 */
function wishWays(back: { label: string; onBack: () => void }, walk: Walk | undefined) {
  const guarded = (step: () => void) => (walk ? walk.beforeLeaving(step) : step());
  return {
    back: { label: back.label, onBack: () => guarded(back.onBack) },
    leaveAfter: (write: () => Promise<boolean>) =>
      guarded(() => void write().then((done) => (done ? back.onBack() : walk?.keepGuarding()))),
  };
}

/** "Gekauft" (tinted, US-WUN-03) and "Wunsch verwerfen" (plain, red, US-WUN-05). */
function WishButtons(props: { busy: boolean; onBuy: () => void; onDiscard: () => void }) {
  return (
    <ControlRow>
      <Button
        type="button"
        variant="tinted"
        size="touch"
        writing={props.busy}
        onClick={props.onBuy}
      >
        {t("card.buy")}
      </Button>
      <Button
        type="button"
        variant="destructive-plain"
        size="touch"
        writing={props.busy}
        onClick={props.onDiscard}
      >
        {t("wish.discard")}
      </Button>
    </ControlRow>
  );
}

/**
 * The page of one open wish (F-0163, FX-58): a pushed page with its way back. A flat group of facts, the one line that says
 * why the wish stands where it stands, the switch for friends (F-0166) and the two actions: "Gekauft" (tinted, US-WUN-03)
 * and "Wunsch verwerfen" (plain, red, US-WUN-05). Neither asks: the discard stays in its row of the list with an undo
 * (SG-FEED-03), and the purchase has "Wieder offen". The page leaves for the list once a write worked. Opened from the
 * list, its bar steps to the wishes before and after it (US-QS-34).
 */
export function WishPage(props: {
  c: Candidate;
  /** The place among the wishes that count, `null` for a wish without a zone 2 to 4 (P-08). */
  rank: number | null;
  total: number;
  access: PhotoAccess;
  back: { label: string; onBack: () => void };
  busy: boolean;
  onBuy: (c: Candidate) => Promise<boolean>;
  onDiscard: (c: Candidate) => Promise<boolean>;
  onStoreImage: (c: Candidate) => void;
  /** The zone row picks a new target zone (US-WUN-01). */
  zone: ZoneChange;
  /** The outcome of the last write, above the page (P-10). */
  outcome: ReactNode;
  /** The line and the repair of a duplicate name, where the wish has one (FR-WUN-06). */
  duplicate: ReactNode;
  /** The neighbours of the wish, in the order the list showed (US-QS-34). */
  walk?: Walk;
}) {
  const { c, walk } = props;
  const german = germanNameOf(c.name, c.german);
  const { back, leaveAfter } = wishWays(props.back, walk);
  const actions = wishSteps(walk);
  useShownInWalk(walk, german ?? c.name);
  return (
    <FullView
      title={german ?? <i className={SCIENTIFIC}>{c.name}</i>}
      back={back}
      {...(actions ? { actions } : {})}
    >
      {props.outcome}
      {german && (
        <p className="m-0 text-base">
          <i className={SCIENTIFIC}>{c.name}</i>
        </p>
      )}
      <Illustration
        c={c}
        access={props.access}
        busy={props.busy}
        onStoreImage={props.onStoreImage}
      />
      <Facts {...props} />
      <p className="m-0 text-sm text-muted-foreground">{c.priority.text}</p>
      {props.duplicate}
      <LazyFriendsSwitch {...props.access} wishId={c.id} title={c.title} />
      <WishButtons
        busy={props.busy}
        onBuy={() => leaveAfter(() => props.onBuy(c))}
        onDiscard={() => leaveAfter(() => props.onDiscard(c))}
      />
    </FullView>
  );
}
