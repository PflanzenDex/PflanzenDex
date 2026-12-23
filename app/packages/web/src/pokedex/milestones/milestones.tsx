import { Fragment, type CSSProperties } from "react";
import { SpeciesNameInline } from "@/shared/species-name/species-name";
import { LayerOpener } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  milestoneOverview,
  milestones,
  type CaughtSpecies,
  type Milestone,
  type MilestoneTree,
} from "@pflanzendex/core";
import table from "./milestones.de.json";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

const ui = texts(table);

/** The layer that holds the milestones, opened from the progress layer (US-POK-11). */
export const MILESTONES_LAYER = "milestones";
/** Open milestones per page: two, so the layer fits one screen at 360 x 640 (DS-58, starting value, assumption). */
const PAGE_SIZE = 2;

const label = (m: Milestone) => (m.title === "" ? ui(m.level) : `${m.title}: ${ui(m.level)}`);

/** The milestones of the tree with the catch date of each species (US-POK-11). */
function overviewOf(caught: readonly CaughtSpecies[], tree: MilestoneTree) {
  const dates = new Map(caught.map((c) => [c.species, c.caughtDate.date]));
  return milestoneOverview(milestones(tree, dates));
}

/**
 * The opener of the layer "Meilensteine" in the progress layer (US-POK-11). Without the tree, or without any milestone,
 * the place says why instead (P-08, P-09). When every milestone is reached the opener stays, so the reached ones remain
 * reachable (P-10).
 */
export function MilestonesOpener(props: {
  caught: readonly CaughtSpecies[];
  tree: MilestoneTree | null;
}) {
  if (!props.tree) return <p className="text-sm">{ui("needTree")}</p>;
  const { open, reached } = overviewOf(props.caught, props.tree);
  if (open.length + reached.length === 0) return <p>{ui("none")}</p>;
  return <LayerOpener id={MILESTONES_LAYER}>{ui("opener")}</LayerOpener>;
}

function Open(props: { milestone: Milestone }) {
  const m = props.milestone;
  return (
    <div className="rounded-lg border p-3">
      <TextPair>
        <span className="font-semibold">{label(m)}</span>
        <div
          role="progressbar"
          aria-label={ui("progressOf", { name: label(m) })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round((m.current / m.target) * 100)}
          className="h-2 overflow-hidden rounded bg-muted"
        >
          <span
            className="block h-full w-[calc(var(--value)*1%)] bg-primary"
            style={{ "--value": (m.current / m.target) * 100 } as CSSProperties}
          />
        </div>
        <span>
          {ui("remainingLead", { remaining: m.remaining })}{" "}
          {m.missing.map((s, i) => (
            <Fragment key={s.latin}>
              {i > 0 ? ", " : null}
              <SpeciesNameInline scientific={s.latin} german={s.german} />
            </Fragment>
          ))}
        </span>
      </TextPair>
    </div>
  );
}

/**
 * Milestones with an instruction for action (US-POK-11), in their own layer: the open ones paged two per page, the reached
 * ones collapsed with their date. Derived from the caught species and the taxonomy tree (US-POK-03); without the tree there
 * are no targets, so the section says so (P-08, P-10).
 */
export function Milestones(props: {
  caught: readonly CaughtSpecies[];
  tree?: MilestoneTree | null;
}) {
  if (!props.tree) return <p className="text-sm">{ui("needTree")}</p>;
  const { open, reached } = overviewOf(props.caught, props.tree);
  return (
    <section aria-label={ui("sectionLabel")}>
      <Stack>
        {open.length > 0 ? (
          <ScrollEntries
            items={open}
            pageSize={PAGE_SIZE}
            label={ui("openList")}
            getKey={(m) => m.id}
            renderItem={(m) => <Open milestone={m} />}
          />
        ) : (
          <p>{ui("none")}</p>
        )}
        {reached.length > 0 && (
          <details>
            <DisclosureSummary>
              {reached.length === 1
                ? ui("reachedOne")
                : ui("reachedMany", { count: reached.length })}
            </DisclosureSummary>
            <div className="pt-2">
              <TextPair as="ul">
                {reached.map((m) => (
                  // The date is the trailing value of its row, in the form of the keeper's dates (US-QS-32, SG-FMT-01).
                  <li key={m.id}>
                    <ControlRow nowrap justify="split" align="baseline">
                      <span className="min-w-0">{label(m)}</span>
                      {m.reachedOn && (
                        <span className="shrink-0 tabular-nums">{dateText(m.reachedOn)}</span>
                      )}
                    </ControlRow>
                  </li>
                ))}
              </TextPair>
            </div>
          </details>
        )}
      </Stack>
    </section>
  );
}
