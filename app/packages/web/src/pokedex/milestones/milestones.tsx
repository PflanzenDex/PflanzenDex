import type { CSSProperties } from "react";
import { Link } from "react-router";
import {
  milestoneOverview,
  milestones,
  type CaughtSpecies,
  type Milestone,
  type MilestoneTree,
  type TreeSpecies,
} from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Section } from "@/shared/patterns/elements/section-label/section/section";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { MILESTONES_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedPageLink, pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { germanNameOf, SCIENTIFIC } from "@/shared/species-name/species-name";
import table from "./milestones.de.json";

const ui = texts(table);

const label = (m: Milestone) => (m.title === "" ? ui(m.level) : `${m.title}: ${ui(m.level)}`);

/** The milestones of the tree with the catch date of each species (US-POK-11). */
function overviewOf(caught: readonly CaughtSpecies[], tree: MilestoneTree) {
  const dates = new Map(caught.map((c) => [c.species, c.caughtDate.date]));
  return milestoneOverview(milestones(tree, dates));
}

/**
 * The opener of the page "Meilensteine" in the progress layer (US-POK-11, Q-96): a link that replaces the entry of the layer,
 * so Back from the page lands on the list, not on the layer (SG-NAV-05). Without the tree, or without any milestone, the
 * place says why instead (P-08, P-09). When every milestone is reached the opener stays, so the reached ones remain
 * reachable (P-10).
 */
export function MilestonesOpener(props: {
  caught: readonly CaughtSpecies[];
  tree: MilestoneTree | null;
}) {
  if (!props.tree) return <p className="text-sm">{ui("needTree")}</p>;
  const { open, reached } = overviewOf(props.caught, props.tree);
  if (open.length + reached.length === 0) return <p>{ui("none")}</p>;
  return (
    <Button asChild variant="tinted">
      <Link to={MILESTONES_PATH} replace state={pushedState()}>
        {ui("opener")}
      </Link>
    </Button>
  );
}

/** The bar and the count under the name of an open milestone, and what the rows below it are. */
function Progress({ milestone: m }: { milestone: Milestone }) {
  const missing = m.missing.length;
  return (
    <>
      <span className="block tabular-nums">
        {ui("count", { current: m.current, target: m.target })}
      </span>
      <span
        role="progressbar"
        aria-label={ui("progressOf", { name: label(m) })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((m.current / m.target) * 100)}
        className="block h-2 overflow-hidden rounded bg-muted"
      >
        <span
          className="block h-full w-[calc(var(--value)*1%)] bg-primary"
          style={{ "--value": (m.current / m.target) * 100 } as CSSProperties}
        />
      </span>
      <span className="block">
        {missing > m.remaining
          ? ui("remainingOfLead", { remaining: m.remaining, missing })
          : ui("remainingLead", { remaining: m.remaining })}
      </span>
    </>
  );
}

/** A missing species or order: the German name with the Latin one below it, and a link to the species page it has. */
function MissingRow({ missing }: { missing: TreeSpecies }) {
  const german = germanNameOf(missing.latin, missing.german);
  const latin = <i className={SCIENTIFIC}>{missing.latin}</i>;
  const link = missing.speciesId
    ? pushedPageLink("collection", "species", missing.speciesId)
    : undefined;
  return (
    <GroupedRow
      variant="object"
      title={german ?? latin}
      meta={german ? latin : undefined}
      to={link?.to}
      linkState={link?.state}
    />
  );
}

function OpenMilestone({ milestone: m }: { milestone: Milestone }) {
  return (
    <GroupedList level={3} label={label(m)} secondary={<Progress milestone={m} />}>
      {m.missing.map((s) => (
        <MissingRow key={s.latin} missing={s} />
      ))}
    </GroupedList>
  );
}

/** One row for each family or genus with its highest level, the date as its value (US-POK-11, SG-FMT-01). */
function Reached({ reached }: { reached: readonly Milestone[] }) {
  if (reached.length === 0)
    return (
      <Section label={ui("reachedSection")}>
        <p>{ui("noneReached")}</p>
      </Section>
    );
  return (
    <GroupedList label={ui("reachedSection")}>
      {reached.map((m) => (
        <GroupedRow
          key={m.id}
          title={label(m)}
          value={m.reachedOn ? dateText(m.reachedOn) : ui("dateUnknown")}
        />
      ))}
    </GroupedList>
  );
}

/**
 * The milestones of the Sammlung (US-POK-11): "Offen", the open ones with every missing species as a row that opens its
 * species page, and "Erreicht" with the date. Derived from the caught species and the taxonomy tree (US-POK-03); without the
 * tree there are no targets, so the page says so (P-08, P-10).
 */
export function Milestones(props: {
  caught: readonly CaughtSpecies[];
  tree: MilestoneTree | null;
}) {
  if (!props.tree) return <p className="text-sm">{ui("needTree")}</p>;
  const { open, reached } = overviewOf(props.caught, props.tree);
  return (
    <PageSections>
      <Section label={ui("openSection")}>
        {open.length === 0 ? (
          <p>{ui("none")}</p>
        ) : (
          <Stack>
            {open.map((m) => (
              <OpenMilestone key={m.id} milestone={m} />
            ))}
          </Stack>
        )}
      </Section>
      <Reached reached={reached} />
    </PageSections>
  );
}
