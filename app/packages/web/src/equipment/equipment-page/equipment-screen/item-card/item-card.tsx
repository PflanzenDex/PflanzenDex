import type { EquipmentRow } from "../../../equipment-api";
import { useFeature } from "../../../../shared/data";
import { dateText, withUnit } from "@/shared/lib/format";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import { Badge } from "@/shared/ui/badge";
import {
  DEFECTIVE_STATUS,
  LAMP_TYPE,
  POT_TYPE,
  RETIRED_STATUS,
  STATUS_LABELS,
  TYPE_LABELS,
} from "../../../labels";
import table from "../../../equipment.de.json";
import { Maintenance, type MaintenanceActions } from "../../parts/maintenance/maintenance";
import { Supply, type SupplyActions } from "../../parts/supply/supply";
import { Sharing, type SharingActions } from "../../parts/sharing/sharing";
import { keepNumbers } from "./keep-numbers";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

const t = texts(table);

/**
 * A fact is a term in the secondary colour and its value in Body (SG-LIST-12); only a word longer than the column breaks
 * (F-0228, US-QS-32). `Columns kind="facts"` around the facts sets the arrangement.
 */
function Fact(props: { label: string; value: string }) {
  return (
    <TextPair>
      <dt className="text-muted-foreground">{props.label}</dt>
      <dd className="m-0 text-base [overflow-wrap:break-word]">{props.value}</dd>
    </TextPair>
  );
}

/** The pot fields of a pot as rows: an unknown value reads "unbekannt" (P-08); no other type has them. */
function potRows(item: EquipmentRow): [string, string][] {
  if (item.type !== POT_TYPE) return [];
  const size = (value: number | null) =>
    value === null ? t("pot.unknown") : withUnit(value, "cm");
  const drainage =
    item.drainage === null
      ? t("pot.unknown")
      : item.drainage
        ? t("pot.drainageYes")
        : t("pot.drainageNo");
  return [
    [t("pot.diameter"), size(item.diameterCm)],
    [t("pot.height"), size(item.heightCm)],
    [t("pot.material"), item.material ?? t("pot.unknown")],
    [t("pot.drainage"), drainage],
  ];
}

/** The kind, a retirement before it as in the row, and the amber badge of a defect; "Aktiv" is the normal state and shows nothing (Q-103, SG-COLOR-04). */
function KindLine({ item }: { item: EquipmentRow }) {
  return (
    <p className="text-sm text-muted-foreground">
      <MetaLine as="span">
        <span>
          {metaParts(
            item.status === RETIRED_STATUS
              ? `${STATUS_LABELS.retired} · ${TYPE_LABELS[item.type]}`
              : TYPE_LABELS[item.type],
          )}
        </span>
        {item.status === DEFECTIVE_STATUS ? (
          <Badge variant="warning">{STATUS_LABELS.defective}</Badge>
        ) : null}
      </MetaLine>
    </p>
  );
}

/** One record: what is missing reads "unbekannt", never a guess (P-08). */
export function ItemCard(props: {
  item: EquipmentRow;
  zone: string | undefined;
  maintenance: MaintenanceActions;
  supply: SupplyActions;
  sharing: SharingActions;
}) {
  const { item, zone } = props;
  const social = useFeature("social");
  const maker = keepNumbers([item.manufacturer, item.model].filter(Boolean).join(" "));
  // The euro sign is the unit of the price: no break before it (US-QS-32, SG-TYPE-07).
  const price =
    item.priceEur === null ? null : `${item.priceEur.toFixed(2).replace(".", ",")}\u00a0€`;
  // Known values are rows; what is unknown is folded into one line (P-08), until the shared fold (#1030).
  const all: [string, string | null | undefined][] = [
    [t("fact.maker"), maker || null],
    [t("fact.productId"), item.productId],
    ...(item.type === LAMP_TYPE
      ? ([[t("fact.zone"), zone ?? t("zone.missing")]] as [string, string][])
      : []),
    [t("fact.price"), price],
    [t("fact.boughtAt"), item.boughtAt ? dateText(item.boughtAt) : null],
  ];
  const facts = [...(all.filter(([, v]) => v) as [string, string][]), ...potRows(item)];
  const unknown = all.filter(([, v]) => !v).map(([l]) => l);
  return (
    // The card is the box that its parts measure, as `SegmentedControl` in `Supply` does.
    <div className="@container min-w-0 rounded-lg border border-border p-3">
      {/* The blocks of the card are 12 px apart (SG-SHAPE-07). A list without facts is not there: its gap would show twice
          (SG-SHAPE-09). */}
      <Stack>
        <KindLine item={item} />
        {facts.length > 0 ? (
          // The facts stack, label over value, in a box narrower than 24 rem (a phone): beside a label column of 150 px a value
          // like "Beispiel GmbH Grow 100" broke over three lines (as FactGrid, F-0228 and F-0105, US-QS-32).
          <div className="text-sm">
            <Columns kind="facts" as="dl">
              {facts.map(([label, value]) => (
                <Fact key={label} label={label} value={value} />
              ))}
            </Columns>
          </div>
        ) : null}
        {unknown.length > 0 ? (
          <p className="m-0 text-sm text-muted-foreground">
            {t("item.unknown", { list: unknown.join(", ") })}
          </p>
        ) : null}
        {item.note ? <p className="break-words text-sm">{item.note}</p> : null}
        <Supply item={item} actions={props.supply} />
        <Maintenance item={item} actions={props.maintenance} />
        {social && <Sharing item={item} actions={props.sharing} />}
      </Stack>
    </div>
  );
}
