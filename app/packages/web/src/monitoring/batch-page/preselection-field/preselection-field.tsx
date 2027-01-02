// How the plants are chosen at first (US-BES-20): by hand, the due list, a location or a light zone. The due list says when
// it is read, cannot be read or is empty (P-10).
import type { SpecimenCard } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Label } from "@/shared/ui/label";
import { Select } from "@/shared/ui/select";
import type { useDueIds } from "../../api/due-count/due-count";
import table from "../batch-page.de.json";
import type { Preselection } from "../use-batch-choice";

const ui = texts(table);

/** The names the plants carry, once each and in their natural order ("Regal 2" before "Regal 10"). */
const namesOf = (cards: readonly SpecimenCard[], of: (c: SpecimenCard) => string | null) =>
  [...new Set(cards.map(of).filter((name) => name !== null))].sort((a, b) =>
    a.localeCompare(b, "de", { numeric: true }),
  );

function Names(props: { label: string; prefix: "location" | "zone"; names: readonly string[] }) {
  if (props.names.length === 0) return null;
  return (
    <optgroup label={props.label}>
      {props.names.map((name) => (
        <option key={name} value={`${props.prefix}:${name}`}>
          {name}
        </option>
      ))}
    </optgroup>
  );
}

function DueNote({ due }: { due: ReturnType<typeof useDueIds> }) {
  if (due.status === "error")
    return (
      <Banner variant="error" action={{ label: ui("retry"), onClick: due.retry }}>
        {ui("dueFailed")} {errorText(due.error?.code)}
      </Banner>
    );
  const text = due.ids === undefined ? ui("dueLoading") : due.ids.size === 0 && ui("dueNone");
  if (!text) return null;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {text}
    </p>
  );
}

export function PreselectionField(props: {
  cards: readonly SpecimenCard[];
  value: Preselection;
  onChange: (value: Preselection) => void;
  due: ReturnType<typeof useDueIds>;
  disabled: boolean;
}) {
  return (
    <Stack dense>
      <Label htmlFor="batch-preselection">{ui("preselection")}</Label>
      <Select
        id="batch-preselection"
        value={props.value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.value as Preselection)}
      >
        <option value="hand">{ui("preselection.hand")}</option>
        <option value="due">{ui("preselection.due")}</option>
        <Names
          label={ui("preselection.locations")}
          prefix="location"
          names={namesOf(props.cards, (c) => c.location)}
        />
        <Names
          label={ui("preselection.zones")}
          prefix="zone"
          names={namesOf(props.cards, (c) => c.lightZone)}
        />
      </Select>
      {props.value === "due" ? <DueNote due={props.due} /> : null}
    </Stack>
  );
}
