import * as React from "react";
import { useSearchParams } from "react-router";
import { SearchX } from "lucide-react";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { PARAM, dropLayerParts } from "../../use-layer.history";
import table from "./unknown-sheet.de.json";

const t = texts(table);

/**
 * How long an address that names no mounted layer may wait before the page says so (US-QS-32, SG-NAV-09). A layer that
 * mounts only once its data is there (a plant, a wish, a list) needs this time, and a fast one shows no notice at all, so
 * a layer that is only slow never flashes it. Starting value, assumption; a layer that mounts later takes the notice away.
 */
export const UNKNOWN_SHEET_HOLD_MS = 1500;

/** The layers that are mounted in a frame and in the frames inside it, by id, and the way a layer reports itself (US-QS-32). */
export type LayerRegistry = {
  known: ReadonlySet<string>;
  /** Registers a mounted layer; the returned function takes it off again. A frame passes it on to the frame around it. */
  register: (id: string) => () => void;
};

export function useLayerRegistry(parent: LayerRegistry["register"] | undefined): LayerRegistry {
  const counts = React.useRef(new Map<string, number>());
  const [known, setKnown] = React.useState<ReadonlySet<string>>(() => new Set());
  const register = React.useCallback(
    (id: string) => {
      counts.current.set(id, (counts.current.get(id) ?? 0) + 1);
      setKnown(new Set(counts.current.keys()));
      const release = parent?.(id);
      return () => {
        const left = (counts.current.get(id) ?? 1) - 1;
        if (left > 0) counts.current.set(id, left);
        else counts.current.delete(id);
        setKnown(new Set(counts.current.keys()));
        release?.();
      };
    },
    [parent],
  );
  return { known, register };
}

/** The key once it has stood unchanged for `ms`; `null` before that and while there is no key. */
function useSettled(key: string | null, ms: number): string | null {
  const [settled, setSettled] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (key === null) {
      setSettled(null);
      return;
    }
    const timer = setTimeout(() => setSettled(key), ms);
    return () => clearTimeout(timer);
  }, [key, ms]);
  return settled;
}

/**
 * The page's answer to an address whose `?sheet=` names no layer that the page has mounted (a wrong id, a layer that is gone,
 * an unreadable value): an empty state that says why and what is next, with the way to drop the layer from the address by
 * replacing the entry (US-QS-32, SG-NAV-09, P-09, P-10). It never falls back silently to the plain page. A status, not an
 * alert: the keeper did not do anything wrong.
 */
export function UnknownSheet({ known }: { known: ReadonlySet<string> }) {
  const [params, setParams] = useSearchParams();
  const sheet = params.get(PARAM);
  const unknown = sheet !== null && !known.has(sheet);
  const settled = useSettled(unknown ? sheet : null, UNKNOWN_SHEET_HOLD_MS);
  if (!unknown || settled !== sheet) return null;
  const close = () => {
    const next = new URLSearchParams(params);
    dropLayerParts(next);
    setParams(next, { replace: true, state: { keepFocus: true } });
  };
  return (
    <div role="status" className="shrink-0">
      <EmptyState
        icon={SearchX}
        title={t("title")}
        description={t("description")}
        action={{ label: t("close"), onClick: close }}
      />
    </div>
  );
}
