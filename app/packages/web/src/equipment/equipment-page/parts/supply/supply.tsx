import { useState } from "react";
import { EQUIPMENT_TYPE_PLANT_AGENT } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { FormRoot } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import type { EquipmentRow, SupplyLevel } from "../../../equipment-api";
import { SUPPLY_LABELS } from "../../../labels";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import { MoreHelp } from "@/shared/ui/more-help";
import { ChangeLine } from "@/shared/feedback/change-line/change-line";
import { useChangeUndo } from "@/shared/feedback/change-line/use-change-undo";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/shared/patterns/elements/segmented-control/segmented-control";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../equipment.de.json";

const t = texts(table);

const LEVELS = ["available", "low", "empty"] as const satisfies readonly SupplyLevel[];
const LEVEL_OPTIONS: readonly SegmentedOption<SupplyLevel>[] = LEVELS.map((level) => ({
  value: level,
  label: SUPPLY_LABELS[level],
}));
const LABEL = "flex min-w-0 flex-col gap-1 text-sm";

export interface SupplyActions {
  busy: boolean;
  /** Saves the supply; resolves with whether the server saved it (a refusal shows at the layer, P-10). */
  onSupply: (item: EquipmentRow, supply: SupplyLevel) => Promise<boolean>;
  onLink: (item: EquipmentRow, agentLink: string | null) => void;
}

function LinkForm(props: { item: EquipmentRow; actions: SupplyActions }) {
  const { item, actions } = props;
  const [text, setText] = useState(item.agentLink ?? "");
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    actions.onLink(item, text.trim() || null);
  };
  return (
    <FormRoot
      onSubmit={submit}
      aria-label={t("link.form", { name: item.name })}
      className="mt-2 flex flex-col gap-2"
    >
      <label className={LABEL}>
        {t("link.text")}
        <Input value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {/* One line at 14 px (SG-COPY-05, SG-TYPE-03; the sentence was 12 px); the rest sits behind Mehr erfahren. */}
      <MoreHelp more={t("link.more")}>{t("link.help")}</MoreHelp>
      <Button type="submit" size="touch" variant="secondary" disabled={actions.busy}>
        {t("link.save")}
      </Button>
    </FormRoot>
  );
}

/**
 * The supply of a consumable (US-EQU-05): one tap sets it to available, low or empty. A consumable that is low or empty
 * is a need that "Was fehlt?" derives (US-EQU-07). A plant agent can be linked to the text of a treatment. A device has
 * no supply. A saved level shows under the control as "Vorrat: <Stufe> · Rückgängig" for the undo window (`ChangeLine`,
 * SG-FEED-03, US-QS-32): the live region says it once, and the undo writes the level from before through the same operation.
 */
export function Supply(props: { item: EquipmentRow; actions: SupplyActions }) {
  const { item, actions } = props;
  const changes = useChangeUndo<SupplyLevel>();
  if (item.supply === null) return null;
  const change = async (level: SupplyLevel) => {
    const before = item.supply;
    if (before === null || level === before) return;
    if (!(await actions.onSupply(item, level))) return;
    changes.hold(item.id, before, {
      result: t("supply.result", { level: SUPPLY_LABELS[level] }),
      said: t("supply.said", { name: item.name, level: SUPPLY_LABELS[level] }),
    });
  };
  return (
    <div className="mt-2 flex flex-col gap-2 text-sm">
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{t("supply.label")}</p>
        <SegmentedControl
          label={t("supply.group", { name: item.name })}
          options={LEVEL_OPTIONS}
          value={item.supply}
          disabled={actions.busy}
          onChange={(level) => void change(level)}
        />
        <ChangeLine
          result={changes.resultOf(
            item.id,
            (before) => actions.onSupply(item, before),
            t("supply.undone", { name: item.name }),
          )}
          subject={t("supply.undoSubject", { name: item.name })}
          busy={actions.busy}
        />
      </div>
      {item.type === EQUIPMENT_TYPE_PLANT_AGENT ? (
        <details>
          <DisclosureSummary>
            {item.agentLink
              ? t("link.summaryWith", { link: item.agentLink })
              : t("link.summaryNone")}
          </DisclosureSummary>
          <LinkForm key={`${item.id}:${item.agentLink}`} item={item} actions={actions} />
        </details>
      ) : null}
    </div>
  );
}
