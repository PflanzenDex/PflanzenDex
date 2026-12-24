import type { ReactNode } from "react";
import { DECISION_STATUS_REJECTED, type Species } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { PaneRegion } from "@/shared/patterns/responsive/layer-sheet/layer-host/layer-pane/pane-region/pane-region";
import { profileHints } from "./profile-hints";
import { PANE_BAR, PANE_BODY } from "./profile-card";
import { PhotoSlot, ProfileTabs } from "./profile-view.tabs";
import { RejectionReason } from "../shared/rejection-reason/rejection-reason";
import { STATUS } from "../shared/text";
import table from "./profile-view.de.json";

const t = texts(table);

/** The level of the species name: the one h1 of a page of its own, an h2 in the pane beside a list (DS-59). */
const headingOf = (embedded: boolean | undefined): "h1" | "h2" => (embedded ? "h2" : "h1");

type ProfileProps = {
  species: Species;
  onChoose?: () => void;
  /** The chevron of the page: it names the tab the page was opened from and goes where system Back goes (US-QS-32, SG-NAV-05). */
  back?: { label: string; onBack: () => void };
  /** Beside a list, in the side pane, the profile has a title bar of its own and its name is an h2 (US-QS-14, US-QS-32, DS-59). */
  embedded?: boolean | undefined;
  /** A further action beside the primary one, e.g. the opener of "Mein Pflegeprofil" (US-BES-09), wired by the app. */
  extra?: ReactNode;
  /**
   * The filled action of the creator's own rejected proposal, "Erneut vorschlagen" (US-BES-10): it takes the place of
   * `onChoose`, because a rejected species is not one to choose (SG-BTN-02, P-09). The page builds it, because it opens a layer.
   */
  repropose?: ReactNode;
  /** The lines of the page, e.g. a saved proposal (US-QS-32): in the pane they stand first in the region under the bar. */
  notice?: ReactNode;
  /** The catalog picture of the species (US-POK-03), built by another module; `fallback` stands where it has none. */
  picture?: ((species: Species, fallback: ReactNode) => ReactNode) | undefined;
};

/**
 * The catalog picture of the species or, where it has none, the photo slot; the status of the species, and the reason of a
 * rejection (P-10).
 */
function Identity({ species, picture }: Pick<ProfileProps, "species" | "picture">) {
  const slot = <PhotoSlot />;
  return (
    <Stack dense>
      <ControlRow>
        {picture ? picture(species, slot) : slot}
        <Badge variant="outline" className="self-start">
          {STATUS[species.reviewStatus]}
        </Badge>
      </ControlRow>
      {species.reviewStatus === DECISION_STATUS_REJECTED && species.reviewReason ? (
        <RejectionReason reason={species.reviewReason} />
      ) : null}
    </Stack>
  );
}

/**
 * Each action takes at least the width of its whole label (`min-w-fit flex-1` on each button, also on `repropose` and
 * `extra`), so a pill holds one line (SG-SHAPE-02) and the two stack at full width when they do not fit side by side
 * (SG-BTN-08, issues 1217 and 1875). `fit-content`, not `nowrap`: a label longer than the whole row, e.g. at a large text
 * size, wraps in its button and the page does not scroll sideways (NFR-13).
 */
function Actions(props: ProfileProps) {
  if (!props.onChoose && !props.repropose && !props.extra) return null;
  return (
    <div className="shrink-0 bg-background">
      <ControlRow>
        {props.repropose}
        {props.onChoose && (
          <Button type="button" size="touch" className="min-w-fit flex-1" onClick={props.onChoose}>
            {t("choose")}
          </Button>
        )}
        {props.extra}
      </ControlRow>
    </div>
  );
}

/**
 * The hints of what is missing (P-09) and the facts in their tabs. In the pane they keep their height; on a page of their
 * own they fill the rest of the column (`fill`).
 */
function Facts({ species, fill }: { species: Species; fill?: boolean }) {
  return (
    <Stack fill={fill === true}>
      {profileHints(species).map((h) => (
        <p
          key={h.text}
          className="rounded-lg border border-warning-border bg-warning p-3 text-warning-foreground"
        >
          {h.text} {h.nextAction}
        </p>
      ))}
      <ProfileTabs species={species} />
    </Stack>
  );
}

/**
 * The way back is the page header's chevron (issue 1031): it names the parent tab. `bar` is the title bar of the pane: it
 * keeps its own row height and never goes into the app bar (SG-HEAD-01).
 */
function Heading(props: ProfileProps & { bar: boolean }) {
  return (
    <PageHeader
      sticky={false}
      headingId="species-title"
      heading={headingOf(props.embedded)}
      title={<i>{props.species.latinName}</i>}
      {...(props.back ? { back: props.back } : {})}
      {...(props.bar ? { bar: true } : {})}
    />
  );
}

/**
 * Profile with the fields from DM-BES-01 (US-QS-21): a header with name, photo slot and the primary action, then the
 * facts in three tabs (Steckbrief, Pflege, Herkunft). Missing details are called "unknown" (P-08), hints name the next
 * action (P-09).
 *
 * Two shapes. A page of its own is three parts in a column (issue 1217, NFR-13): the header, the action bar and the facts,
 * all in the flow of the page, the one scroll view (SG-LIST-02); the bar is not sticky, so no part can lie under it at any
 * scroll position. In the side pane (`embedded`, from 1024 px, US-QS-32) the profile is two parts: the title bar with the
 * way back and the name (SG-HEAD-04), and under it the region that scrolls (DS-61), so the bar never scrolls away.
 */
export function SpeciesProfile(props: ProfileProps) {
  const { species } = props;
  if (props.embedded) {
    return (
      <article aria-labelledby="species-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div data-pane-bar className={PANE_BAR}>
          <Heading {...props} bar />
        </div>
        <PaneRegion data-pane-body="" className={PANE_BODY}>
          <Stack>
            {props.notice}
            <Identity {...props} />
            <Actions {...props} />
            <Facts species={species} />
          </Stack>
        </PaneRegion>
      </article>
    );
  }
  return (
    <article aria-labelledby="species-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Stack fill>
        <Stack dense>
          <Heading {...props} bar={false} />
          <Identity {...props} />
        </Stack>
        <Actions {...props} />
        <Facts species={species} fill />
      </Stack>
    </article>
  );
}
