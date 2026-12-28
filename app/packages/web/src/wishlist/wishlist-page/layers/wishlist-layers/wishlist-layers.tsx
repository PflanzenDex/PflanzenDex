import { useSearchParams } from "react-router";
import type { ZoneStock } from "@pflanzendex/core";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { ApiError, SaveTap } from "../../../../shared/data";
import { WishForm } from "../../../wish-form/wish-form";
import type { WishInput } from "../../../wishlist-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../wishlist.de.json";

const t = texts(table);

export const NEW_WISH_LAYER = "new-wish";
/** While the restock row stands, the "+" names its zone with the layer (`?sheet=new-wish&wzone=<id>`, Q-110). */
export const ZONE_PARAM = "wzone";

type Token = () => Promise<string | undefined>;

function NewWishLayer(props: {
  access: { api: string; token: Token };
  zones: readonly ZoneStock[];
  running: boolean;
  error: ApiError | null;
  onSend: (input: WishInput, tap: SaveTap) => Promise<boolean>;
}) {
  const { closeLayer } = useLayer(NEW_WISH_LAYER);
  const [params] = useSearchParams();
  const named = params.get(ZONE_PARAM);
  return (
    <LayerSheet id={NEW_WISH_LAYER} title={t("layers.newWish")}>
      <WishForm
        access={props.access}
        zones={props.zones}
        {...(named ? { startZoneId: named } : {})}
        running={props.running}
        message={null}
        error={props.error}
        onSend={async (input, tap) => {
          const saved = await props.onSend(input, tap);
          // The saved wish is announced on the screen behind; a refusal keeps the layer open at its field (P-10).
          if (saved && tap.stays()) closeLayer();
          return saved;
        }}
      />
    </LayerSheet>
  );
}

/**
 * The layer of the wishlist (US-QS-22): the form of a new wish. The full view of a wish and the lists of the bought and the
 * discarded wishes are pages now (F-0163, Q-109), and the hints are rows of the list (Q-110). The layer mounts its content
 * only while it is open.
 */
export function WishlistLayers(props: {
  zones: readonly ZoneStock[];
  access: { api: string; token: Token };
  running: boolean;
  error: ApiError | null;
  onSend: (input: WishInput, tap: SaveTap) => Promise<boolean>;
}) {
  return (
    <NewWishLayer
      access={props.access}
      zones={props.zones}
      running={props.running}
      error={props.error}
      onSend={props.onSend}
    />
  );
}
