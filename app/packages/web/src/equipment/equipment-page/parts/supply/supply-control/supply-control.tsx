import { useId } from "react";
import { ChangeLine } from "@/shared/feedback/change-line/change-line";
import { useChangeUndo } from "@/shared/feedback/change-line/use-change-undo";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/shared/patterns/elements/segmented-control/segmented-control";
import { texts } from "@/shared/lib/text-rules/texts";
import { BUSY_LOOK } from "@/shared/lib/utils";
import { Select } from "@/shared/ui/select";
import type { SupplyLevel } from "../../../../equipment-api";
import { SUPPLY_LABELS } from "../../../../labels";
import table from "../../../../equipment.de.json";

const t = texts(table);

const LEVELS = ["available", "low", "empty"] as const satisfies readonly SupplyLevel[];
const LEVEL_OPTIONS: readonly SegmentedOption<SupplyLevel>[] = LEVELS.map((level) => ({
  value: level,
  label: SUPPLY_LABELS[level],
}));

/** The level as a menu that shows its value (SG-CTRL-04); a write that runs takes no second choice. */
function LevelMenu(props: {
  id: string;
  label: string;
  supply: SupplyLevel;
  busy: boolean;
  onPick: (level: SupplyLevel) => void;
}) {
  return (
    <Select
      id={props.id}
      aria-label={props.label}
      value={props.supply}
      aria-disabled={props.busy || undefined}
      className={BUSY_LOOK}
      onChange={(event) => {
        if (!props.busy) props.onPick(event.target.value as SupplyLevel);
      }}
    >
      {LEVELS.map((level) => (
        <option key={level} value={level}>
          {SUPPLY_LABELS[level]}
        </option>
      ))}
    </Select>
  );
}

/**
 * The supply of a consumable or a substrate component (US-EQU-05, US-SUB-01): one tap sets it to available, low or empty.
 * After a saved level "Rückgängig" shows at the end of the row of "Vorrat" for the undo window (`ChangeLine`, SG-FEED-03,
 * US-QS-32): the control shows the level, the live region says it once, and the undo writes the level from before through
 * the same operation. With `menu` the control is a menu instead of a segmented control: for a page that repeats it on every
 * card, because a page has at most one segmented control (SG-CTRL-01).
 */
export function SupplyControl(props: {
  id: string;
  name: string;
  supply: SupplyLevel;
  busy: boolean;
  /** Saves the level; resolves with whether the server saved it. */
  onSupply: (level: SupplyLevel) => Promise<boolean>;
  menu?: boolean;
}) {
  const { id, name, supply, busy, onSupply, menu } = props;
  const menuId = useId();
  const changes = useChangeUndo<SupplyLevel>();
  const change = async (level: SupplyLevel) => {
    if (level === supply || !(await onSupply(level))) return;
    changes.hold(id, supply, t("supply.said", { name, level: SUPPLY_LABELS[level] }));
  };
  const group = t("supply.group", { name });
  return (
    <ChangeLine
      result={changes.resultOf(id, (before) => onSupply(before), t("supply.undone", { name }))}
      subject={t("supply.undoSubject", { name })}
      busy={busy}
      label={
        menu ? (
          <label htmlFor={menuId} className="font-semibold">
            {t("supply.label")}
          </label>
        ) : (
          <p className="font-semibold">{t("supply.label")}</p>
        )
      }
    >
      {menu ? (
        <LevelMenu
          id={menuId}
          label={group}
          supply={supply}
          busy={busy}
          onPick={(level) => void change(level)}
        />
      ) : (
        <SegmentedControl
          label={group}
          options={LEVEL_OPTIONS}
          value={supply}
          disabled={busy}
          onChange={(level) => void change(level)}
        />
      )}
    </ChangeLine>
  );
}
