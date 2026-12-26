import type { ReactNode } from "react";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";

/**
 * One group of the settings (US-QS-17, US-QS-32): a row of a grouped list with its name, its current value under it and the
 * chevron of a row that opens a layer (`?sheet=<id>`, SG-TOUCH-02). A row whose value is not known yet or failed to load shows
 * no value: the layer behind it shows the failure with its retry (SG-STATE-03, issue 2800).
 */
export function SettingsRow(props: { id: string; title: string; value?: ReactNode }) {
  const { open, openLayer } = useLayer(props.id);
  return (
    <GroupedRow
      haspopup="dialog"
      expanded={open}
      onClick={(event) => openLayer(event.currentTarget)}
      title={props.title}
      meta={props.value}
    />
  );
}
