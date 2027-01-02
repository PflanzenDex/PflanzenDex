import {
  equipmentNeedView,
  equipmentRecommendations,
  type ProductEntry,
  type ZoneStockSource,
} from "@pflanzendex/core";
import type { EquipmentPostgres } from "@pflanzendex/db";
import { ComponentStockPostgres, WishesPostgres, ZonePostgres } from "@pflanzendex/db";
import type { Hono } from "hono";
import type { Pool } from "pg";
import { featureGate, readOnly, sharedReads, type AuthEnv, type FeatureAccess } from "../../kernel";

/**
 * What is missing (US-EQU-07) and the suggestions for it (US-EQU-10), both derived on every request. The catalog comes
 * from the operator; without one nothing is recommended (FR-EQU-09).
 */
export function addNeedRoutes(
  routes: Hono<AuthEnv>,
  ports: {
    equipment: EquipmentPostgres;
    pool: Pool;
    zoneStock: ZoneStockSource;
    products: readonly ProductEntry[];
    /** Recommendations belong to "recommendations" (US-DEV-06): off means 404. */
    features?: FeatureAccess | undefined;
  },
): void {
  const needsOf = (userId: string) =>
    equipmentNeedView(
      {
        equipment: ports.equipment,
        // Shared with the stock of the zones (NFR-12): one read of the zones per GET request.
        zones: sharedReads(new ZonePostgres(ports.pool), "zone", ["list"]),
        stock: ports.zoneStock,
        wishes: new WishesPostgres(ports.pool),
        // Low and empty components of the substrate stock are missing too (US-SUB-01).
        componentStock: new ComponentStockPostgres(ports.pool),
      },
      userId,
    );
  routes.get(
    "/equipment/needs",
    readOnly(async (c) => c.json(await needsOf(c.get("account").id))),
  );
  if (ports.features)
    routes.use("/equipment/recommendations", featureGate(ports.features, "recommendations"));
  routes.get(
    "/equipment/recommendations",
    readOnly(async (c) =>
      c.json({
        recommendations: equipmentRecommendations(
          (await needsOf(c.get("account").id)).needs,
          ports.products,
        ),
      }),
    ),
  );
}
