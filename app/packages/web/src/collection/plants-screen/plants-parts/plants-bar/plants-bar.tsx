import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import {
  useAddAction,
  type ReportActions,
} from "@/shared/patterns/navigation/page-header/add-action/add-action";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./plants-bar.de.json";

const t = texts(table);

/** The "+" of the plants, "Pflanze anlegen" (SG-HEAD-05, US-QS-32): its states are those of `useAddAction`. */
export function usePlantsAddAction(args: {
  report: ReportActions | undefined;
  /** The plants of the list, those that wait for an undo included; `null` while the list is not there. */
  count: number | null;
  failed?: boolean;
  onAdd?: (() => void) | undefined;
}): PageActions | undefined {
  return useAddAction({ ...args, label: t("add") });
}
