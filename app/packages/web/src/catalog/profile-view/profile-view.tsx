import type { ReactNode } from "react";
import { Leaf } from "lucide-react";
import { DECISION_STATUS_REJECTED, type Species } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import {
  FactGrid,
  type Fact,
} from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import { Tabs } from "@/shared/patterns/display/panels/tabs/tabs";
import { profileHints } from "./profile-hints";
import { RejectionReason } from "../shared/rejection-reason/rejection-reason";
import {
  STATUS,
  UNKNOWN,
  growthText,
  lux,
  dormancyPhase,
  difficultyText,
  levelText,
} from "../shared/text";
import table from "./profile-view.de.json";

const t = texts(table);

/** The level of the species name: the one h1 of a page of its own, an h2 in the pane beside a list (DS-59). */
const headingOf = (embedded: boolean | undefined): "h1" | "h2" => (embedded ? "h2" : "h1");

const known = (value: string | null | undefined): string | null => value ?? null;
const text = (value: string): string | null => (value === UNKNOWN ? null : value);

/** The short facts of the Steckbrief tab; `null` is unknown and folds into one line (P-08, P-10). */
function basics(species: Species): Fact[] {
  return [
    { label: "Deutscher Name", value: known(species.germanName) },
    { label: "Englischer Name", value: known(species.englishName) },
    { label: "Schwierigkeit", value: text(difficultyText(species.difficulty)) },
    { label: "Standard-Lichtzone", value: text(levelText(species.standardLevel)) },
    { label: "Lichtbedarf", value: text(lux(species.lightDemandLux)) },
    { label: "Ruhephase", value: text(dormancyPhase(species)) },
    { label: "Wachstumsmaß", value: text(growthText(species.growthMeasure)) },
    { label: "Standort-Hinweis", value: known(species.locationHint) },
  ];
}

function care(species: Species): Fact[] {
  return [
    { label: "Gießhinweis", value: known(species.wateringHint) },
    { label: "Substrat", value: known(species.substrate) },
    { label: "Rückschnitt", value: known(species.pruning) },
    { label: "Wuchs-Hacks", value: known(species.growthHacks) },
    { label: "Vergeilungsanzeichen", value: known(species.etiolationSigns) },
    { label: "Erfolgskriterien", value: known(species.successCriteria) },
  ];
}

function origin(species: Species): Fact[] {
  // One form for the family: the German name, the scientific one in brackets (US-QS-32).
  const family =
    species.familyGerman && species.familyLatin
      ? `${species.familyGerman} (${species.familyLatin})`
      : species.familyGerman || species.familyLatin || null;
  return [
    { label: "Familie", value: family },
    { label: "Synonyme", value: species.synonyms.length > 0 ? species.synonyms.join(", ") : null },
    { label: "Botanische Story", value: known(species.botanicalStory) },
    { label: "Quelle", value: known(species.source) },
  ];
}

/** Photo slot of fixed size; species carry no photo yet (DM-BES-01), so it shows a neutral mark, never an invented image. */
function PhotoSlot() {
  return (
    <span
      aria-hidden="true"
      className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground"
    >
      <Leaf className="size-6" />
    </span>
  );
}

/** The facts in three tabs: Steckbrief (grid), Pflege and Herkunft (one column, the texts are long). */
function ProfileTabs({ species }: { species: Species }) {
  return (
    <Tabs
      className="flex min-w-0 flex-col"
      panelClassName="mt-1"
      wrap
      label={t("tabs.label")}
      tabs={[
        {
          value: "basics",
          label: "Steckbrief",
          content: <FactGrid facts={basics(species)} />,
        },
        {
          value: "care",
          label: "Pflege",
          content: <FactGrid facts={care(species)} />,
        },
        {
          value: "origin",
          label: "Herkunft",
          content: <FactGrid facts={origin(species)} />,
        },
      ]}
    />
  );
}

/**
 * The header of the profile flows in the page (US-QS-32, SG-LIST-02): the page is the one scroll view, so the header has its
 * natural height and the action bar follows it in the flow.
 */
const HEADER = "flex min-w-0 flex-col gap-2";

/**
 * Profile with the fields from DM-BES-01 (US-QS-21): a header with name, photo slot and the primary action, then the
 * facts in three tabs (Steckbrief, Pflege, Herkunft). Missing details are called "unknown" (P-08), hints name the next
 * action (P-09).
 */
export function SpeciesProfile(props: {
  species: Species;
  onChoose?: () => void;
  /** The chevron of the page: it names the tab the page was opened from and goes where system Back goes (US-QS-32, SG-NAV-05). */
  back?: { label: string; onBack: () => void };
  /** Below a destination title the profile is a section: its name is then an h2 (US-QS-14). */
  embedded?: boolean | undefined;
  /** A further action beside the primary one, e.g. the opener of "Mein Pflegeprofil" (US-BES-09), wired by the app. */
  extra?: ReactNode;
  /**
   * The filled action of the creator's own rejected proposal, "Erneut vorschlagen" (US-BES-10): it takes the place of
   * `onChoose`, because a rejected species is not one to choose (SG-BTN-02, P-09). The page builds it, because it opens a layer.
   */
  repropose?: ReactNode;
}) {
  const { species } = props;
  return (
    <article aria-labelledby="species-title" className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      {/*
       * Three parts in a column (issue 1217, NFR-13): the header, the action bar and the facts. The bar is in the flow
       * between the header and the facts and is not sticky, so no part of the profile can lie under it at any scroll
       * position (a sticky bar lay over the title at 200 % text). At normal text the three keep their places.
       */}
      <div className={HEADER}>
        {/* The way back is the page header's chevron (issue 1031): it names the parent tab; embedded, the name is a level-2 heading. */}
        <PageHeader
          sticky={false}
          headingId="species-title"
          heading={headingOf(props.embedded)}
          title={<i>{species.latinName}</i>}
          {...(props.back ? { back: props.back } : {})}
        />
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <PhotoSlot />
          <Badge variant="outline" className="self-start">
            {STATUS[species.reviewStatus]}
          </Badge>
        </div>
        {species.reviewStatus === DECISION_STATUS_REJECTED && species.reviewReason ? (
          <RejectionReason reason={species.reviewReason} />
        ) : null}
      </div>
      {/* Each action takes at least the width of its longest word, so the row stacks when the words no longer fit side by side (issue 1217). */}
      {(props.onChoose || props.repropose || props.extra) && (
        <div className="flex shrink-0 flex-wrap gap-2 bg-background [&>*]:min-w-min [&>*]:flex-1">
          {props.repropose}
          {props.onChoose && (
            <Button type="button" size="touch" onClick={props.onChoose}>
              {t("choose")}
            </Button>
          )}
          {props.extra}
        </div>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        {profileHints(species).map((h) => (
          <p
            key={h.text}
            className="rounded-lg border border-warning-border bg-warning p-3 text-warning-foreground"
          >
            {h.text} {h.nextAction}
          </p>
        ))}
        <ProfileTabs species={species} />
      </div>
    </article>
  );
}
