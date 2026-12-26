import { Plus } from "lucide-react";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { NEW_LOCATION, NEW_ZONE } from "../light-layers/light-layers";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../light.de.json";

const t = texts(table);

/** The two lists of the page: the zones (default) and the locations (US-QS-19). */
export type ListKind = "zones" | "locations";

/** The "+" of a list: opens the create layer of that kind (US-QS-19). */
export function AddButton({ kind }: { kind: ListKind }) {
  const { openLayer } = useLayer(kind === "zones" ? NEW_ZONE : NEW_LOCATION);
  return (
    <Button
      type="button"
      variant="tinted"
      size="icon"
      aria-haspopup="dialog"
      aria-label={kind === "zones" ? t("lists.newZone") : t("lists.newLocation")}
      onClick={(event) => openLayer(event.currentTarget)}
    >
      <Plus aria-hidden="true" className="size-5" />
    </Button>
  );
}

/** Heading of a list on a desktop, where both lists stand side by side (phones name the list in the segment). */
export function ColumnHeader({ title, kind }: { title: string; kind: ListKind }) {
  return (
    <div className="hidden md:block">
      <ControlRow nowrap justify="split">
        <h2 className="text-base font-semibold">{title}</h2>
        <AddButton kind={kind} />
      </ControlRow>
    </div>
  );
}

// A column passes the free height of the panes to its list (issue 1155); the two panes share the width.
export const column = (active: boolean) =>
  cn("min-h-0 min-w-0 flex-1 flex-col md:flex", active ? "flex" : "hidden");
