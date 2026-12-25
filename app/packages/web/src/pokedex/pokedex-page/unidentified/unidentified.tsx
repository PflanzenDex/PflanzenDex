import type { UnidentifiedSpecimen } from "@pflanzendex/core";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { plantAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../pokedex-page.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { plantNameText, SpeciesNameInline } from "@/shared/species-name/species-name";

const ui = texts(table);

/** The Latin name as stored (or "unbekannt"), plus its own next action when the rows do not share one (P-08, P-09). */
const metaOf = (s: UnidentifiedSpecimen, common: string | null) => {
  const name = s.latinName ? (
    <SpeciesNameInline scientific={s.latinName} german={null} />
  ) : (
    ui("uncountedUnknown")
  );
  if (common !== null) return name;
  return (
    <>
      {name}
      {` · ${s.nextAction}`}
    </>
  );
};

/**
 * The specimens that do not count yet (US-QS-32): one line says why and what to do, once; then one row per plant that opens
 * the plant. The layer says so instead of staying empty (P-09).
 */
export function Unidentified(props: { specimens: readonly UnidentifiedSpecimen[] }) {
  if (props.specimens.length === 0) return <p className="text-sm">{ui("uncountedNone")}</p>;
  // A next action the rows share is said once, in the explanation (P-09).
  const actions = new Set(props.specimens.map((s) => s.nextAction));
  const common = actions.size === 1 ? ([...actions][0] ?? null) : null;
  return (
    <Stack>
      <p className="text-sm">
        {common === null ? ui("uncountedExplain") : `${ui("uncountedExplain")} ${common}`}
      </p>
      <ScrollEntries
        items={props.specimens}
        pageSize={4}
        label={ui("uncountedTitle")}
        listClassName={OBJECT_GROUP}
        getKey={(s) => s.specimenId}
        renderItem={(s) => (
          <ObjectRow
            to={plantAddress(s.specimenId)}
            title={plantNameText(s.specimenName, s.latinName)}
            meta={metaOf(s, common)}
          />
        )}
      />
    </Stack>
  );
}
