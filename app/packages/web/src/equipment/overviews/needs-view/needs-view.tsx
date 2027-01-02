import type { Need, NeedBasis } from "@pflanzendex/core";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { ROW_GROUP } from "@/shared/lists/grouped-list/row-classes";
import { deviceAddress, READ_PAGE_PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import type { EquipmentFill } from "../../equipment-form/equipment-form";
import { kindFill } from "../../equipment-form/kind-fill";
import table from "../../equipment.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/** Where the keeper adds a light zone (US-LIC-05): the management view of the Sammlung. */
const ZONES_ADDRESS = "/collection?view=plants&manage=locations";

/** `ScrollEntries` asks for a part size; the needs are all loaded and have no `paging`, so every need is on the list at once (US-QS-15). */
const NEEDS_PER_PART = 2;

/**
 * One need as a flat row (US-QS-32, F-0153, SG-TOUCH-02): the step is the title, the cause the one meta line, a chevron shows
 * that the whole row is its target. The step is done where the target points: the record of the device (a consumable to buy,
 * a defective device), or the form "Neues Gerät" with the type Lampe and the zone filled in. No source line: the source stays in
 * the data for the AI client and the recommendations.
 */
function NeedRow(props: { need: Need; fill: (prefill: EquipmentFill, from: HTMLElement) => void }) {
  const { need } = props;
  const target = need.target;
  // A component of the stock to buy is on the page "Substrat" (US-SUB-01).
  if (target.kind === "stock")
    return (
      <GroupedRow
        bare
        to={READ_PAGE_PATHS.substrate}
        linkState={pushedState()}
        title={need.title}
        meta={need.cause}
      />
    );
  if (target.kind === "device")
    // Back from the page of the device leads to "Bedarf" again (SG-NAV-05).
    return (
      <GroupedRow
        bare
        to={deviceAddress(target.id)}
        linkState={pushedState()}
        title={need.title}
        meta={need.cause}
      />
    );
  return (
    <GroupedRow
      bare
      haspopup="dialog"
      onClick={(event) => props.fill(kindFill("Lamp", target.zoneId), event.currentTarget)}
      title={need.title}
      meta={need.cause}
    />
  );
}

/**
 * The need cannot be derived yet (P-08, issue 1911): one line that says what is not recorded and the step that records it
 * (P-09). The first device has no kind, only the keeper knows what it is.
 */
function UnknownNeed(props: {
  basis: NeedBasis;
  fill: (prefill: EquipmentFill, from: HTMLElement) => void;
}) {
  if (props.basis === "zone")
    return (
      <EmptySection
        text={t("needs.unknown.zone")}
        action={{ label: t("needs.unknown.zone.action"), to: ZONES_ADDRESS }}
      />
    );
  const lamp = props.basis === "lamp";
  return (
    <EmptySection
      text={lamp ? t("needs.unknown.lamp") : t("needs.unknown")}
      action={{
        label: lamp ? t("lamps.none.action") : t("needs.unknown.action"),
        onClick: (event) => props.fill(kindFill(lamp ? "Lamp" : ""), event.currentTarget),
      }}
    />
  );
}

/**
 * What is missing (US-EQU-07): one flat row per item, titled by the step and opening the place where the step is done
 * (US-QS-32, F-0153). The sheet's own title says what the list is, so the list has no visible heading of its own; the section
 * and the list carry the name for assistive technology. Derived, no urgency and no prices (P-08), and no advertising:
 * recommendations are a section of their own below, only when there is one. When nothing is missing the block says so; while
 * the derivation lacks a device, a light zone or a lamp it says that the need is unknown, never "nothing is missing", and
 * offers the step that records it (US-QS-32, issue 1911, P-08, P-09).
 */
export function NeedsView(props: {
  needs: readonly Need[];
  /** What the derivation still lacks; `null` or left out while its answer is reliable. */
  unknown?: NeedBasis | null;
  fill: (prefill: EquipmentFill, from: HTMLElement) => void;
}) {
  const { needs } = props;
  return (
    // No min-h-0 and no flex-1: the section is as high as its content, so the layer scrolls as a whole and the rows never fall
    // under the recommendations at 200 % text (issues 2272, 1940, F-0144).
    <section aria-label={t("needs.title")} className="min-w-0">
      <Stack>
        {needs.length === 0 && props.unknown ? (
          <UnknownNeed basis={props.unknown} fill={props.fill} />
        ) : needs.length === 0 ? (
          <p className="m-0 text-muted-foreground">{t("needs.none")}</p>
        ) : (
          <ScrollEntries
            items={needs}
            pageSize={NEEDS_PER_PART}
            label={t("needs.title")}
            // The list is the content of its layer, which scrolls (issue 2418): it is as high as its rows, so the recommendations
            // start below the last row. No size containment: it would make the list 0 px high and the rows would run over the
            // recommendations (issue 2535). The rows never shrink below their content: the list gives every row `shrink-0`.
            listClassName={ROW_GROUP}
            getKey={(n) => n.id}
            renderItem={(n) => <NeedRow need={n} fill={props.fill} />}
          />
        )}
      </Stack>
    </section>
  );
}
