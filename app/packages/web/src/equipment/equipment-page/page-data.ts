import type {
  EquipmentRow,
  LampLightView,
  Need,
  NeedView,
  Recommendation,
  SensorView,
  ZoneEquipmentView,
} from "@pflanzendex/core";
import { call, type Response } from "../../shared/data";
import { loadSubstrate, type SubstrateStockView } from "../overviews/substrate-view/substrate-api";
import { loadEquipmentWishes, type EquipmentWishList } from "../overviews/wishes-view/wishes-api";
import { loadEquipmentSharing, type EquipmentSharingRow } from "./parts/sharing/sharing-api";

/** The page data: the equipment and the devices per light zone, loaded together so the page has one state. */
export interface EquipmentData {
  readonly items: readonly EquipmentRow[];
  readonly zones: ZoneEquipmentView;
  readonly light: LampLightView;
  readonly sensors: SensorView;
  readonly needs: readonly Need[];
  readonly needsBasis: NeedView["missingBasis"]; // why an empty need is unknown (P-08, issue 1911)
  /** Empty while "recommendations" is off (US-DEV-06): the route is not asked. */
  readonly recommendations: readonly Recommendation[];
  readonly wishes: EquipmentWishList;
  readonly sharing: readonly EquipmentSharingRow[];
  /** The substrate components one can choose from and the own stock of them (US-SUB-01). */
  readonly substrate: SubstrateStockView;
}

/** Loads the equipment (US-EQU-01), the lamps per light zone (US-EQU-02), their light intensity (US-EQU-03) and the substrate stock (US-SUB-01); private by default (P-05). */
export async function loadEquipment(
  api: string,
  token: string,
  fetchFn: typeof fetch = fetch,
  /** `sharing: false` while "social" is off, `recommendations: false` while "recommendations" is off (US-DEV-06): those routes are not asked for, they would answer 404. */
  options: { sharing?: boolean; recommendations?: boolean } = {},
): Promise<Response<EquipmentData>> {
  const ownSharing =
    options.sharing === false
      ? Promise.resolve({ ok: true as const, value: { shared: [] } })
      : loadEquipmentSharing(api, token, fetchFn);
  const ownRecommendations =
    options.recommendations === false
      ? Promise.resolve({ ok: true as const, value: { recommendations: [] as Recommendation[] } })
      : call<{ recommendations: Recommendation[] }>(
          fetchFn,
          `${api}/equipment/recommendations`,
          token,
        );
  const [list, zones, light, sensors, needs, wishes, sharing, recs, substrate] = await Promise.all([
    call<{ equipment: EquipmentRow[] }>(fetchFn, `${api}/equipment`, token),
    call<ZoneEquipmentView>(fetchFn, `${api}/equipment/zones`, token),
    call<LampLightView>(fetchFn, `${api}/equipment/lamps`, token),
    call<SensorView>(fetchFn, `${api}/equipment/sensors`, token),
    call<NeedView>(fetchFn, `${api}/equipment/needs`, token),
    loadEquipmentWishes(api, token, fetchFn),
    ownSharing,
    ownRecommendations,
    loadSubstrate(api, token, fetchFn),
  ]);
  if (!list.ok) return list;
  if (!zones.ok) return zones;
  if (!light.ok) return light;
  if (!sensors.ok) return sensors;
  if (!needs.ok) return needs;
  if (!wishes.ok) return wishes;
  if (!sharing.ok) return sharing;
  if (!recs.ok) return recs;
  if (!substrate.ok) return substrate;
  return {
    ok: true,
    value: {
      items: list.value.equipment,
      zones: zones.value,
      light: light.value,
      sensors: sensors.value,
      needs: needs.value.needs,
      needsBasis: needs.value.missingBasis,
      recommendations: recs.value.recommendations,
      wishes: wishes.value,
      sharing: sharing.value.shared,
      substrate: substrate.value,
    },
  };
}
