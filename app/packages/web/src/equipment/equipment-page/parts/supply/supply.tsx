import { useState } from "react";
import { EQUIPMENT_TYPE_PLANT_AGENT } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { FormRoot } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import type { EquipmentRow, SupplyLevel } from "../../../equipment-api";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import { MoreHelp } from "@/shared/ui/more-help";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../equipment.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SupplyControl } from "./supply-control/supply-control";

const t = texts(table);

const LABEL = "min-w-0 text-sm";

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
    <FormRoot onSubmit={submit} aria-label={t("link.form", { name: item.name })}>
      <Stack>
        <label className={LABEL}>
          <Stack dense as="span">
            {t("link.text")}
            <Input value={text} onChange={(e) => setText(e.target.value)} />
          </Stack>
        </label>
        {/* One line at 14 px (SG-COPY-05, SG-TYPE-03; the sentence was 12 px); the rest sits behind Mehr erfahren. */}
        <MoreHelp more={t("link.more")}>{t("link.help")}</MoreHelp>
        <Button type="submit" size="touch" variant="secondary" blocked={actions.busy}>
          {t("link.save")}
        </Button>
      </Stack>
    </FormRoot>
  );
}

/**
 * The supply of a consumable (US-EQU-05): the levels and their undo are `SupplyControl`. A consumable that is low or empty
 * is a need that "Was fehlt?" derives (US-EQU-07). A plant agent can be linked to the text of a treatment. A device has
 * no supply. Nothing is reserved below the control: the next block follows 12 px later, or the disclosure row of a plant
 * agent directly (SG-SHAPE-07, SG-SHAPE-09).
 */
export function Supply(props: { item: EquipmentRow; actions: SupplyActions }) {
  const { item, actions } = props;
  if (item.supply === null) return null;
  return (
    <div className="flex flex-col text-sm">
      <SupplyControl
        id={item.id}
        name={item.name}
        supply={item.supply}
        busy={actions.busy}
        onSupply={(level) => actions.onSupply(item, level)}
      />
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
