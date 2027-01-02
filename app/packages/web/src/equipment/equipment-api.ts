import type {
  EquipmentRow,
  EquipmentStatus,
  LampMeasurement,
  SupplyLevel,
} from "@pflanzendex/core";
import { createWrite, type Response, type WriteOptions } from "../shared/data";

export { loadEquipment, type EquipmentData } from "./equipment-page/page-data";
export type { EquipmentRow, EquipmentStatus, SupplyLevel };

/** The fields of the API input of `equipment.record`; empty ones stay out (unknown, P-08). */
export interface EquipmentInput {
  type: string;
  name: string;
  manufacturer?: string;
  model?: string;
  productId?: string;
  priceEur?: number;
  boughtAt?: string;
  note?: string;
  lightZoneId?: string;
}

/** Records a piece of equipment (US-EQU-01) through the validating operation. */
export async function recordEquipment(
  api: string,
  token: string,
  input: EquipmentInput,
  options: WriteOptions,
): Promise<Response<EquipmentRow>> {
  const r = await createWrite(api, token, options)("POST", "/equipment", input);
  return r.ok ? { ok: true, value: (r.value as { equipment: EquipmentRow }).equipment } : r;
}

/** Moves a lamp to another light zone (US-EQU-02). */
export async function setLampZone(
  api: string,
  token: string,
  target: { id: string; lightZoneId: string },
  options: WriteOptions,
): Promise<Response<EquipmentRow>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/equipment/${encodeURIComponent(target.id)}/zone`,
    { lightZoneId: target.lightZoneId },
  );
  return r.ok ? { ok: true, value: r.value as EquipmentRow } : r;
}

/** Sets the state of a device: active, defective or retired (US-EQU-02). */
export async function setEquipmentStatus(
  api: string,
  token: string,
  target: { id: string; status: EquipmentStatus },
  options: WriteOptions,
): Promise<Response<EquipmentRow>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/equipment/${encodeURIComponent(target.id)}/status`,
    { status: target.status },
  );
  return r.ok ? { ok: true, value: r.value as EquipmentRow } : r;
}

/** The fields of one measurement; distance and method stay out when unknown (P-08). */
export interface MeasurementInput {
  measuredOn: string;
  lux: number;
  distanceCm?: number;
  method?: string;
}

/** Adds a measured light intensity to the log of a lamp (US-EQU-03). */
export async function measureLamp(
  api: string,
  token: string,
  target: { id: string; input: MeasurementInput },
  options: WriteOptions,
): Promise<Response<LampMeasurement>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/equipment/${encodeURIComponent(target.id)}/measurements`,
    target.input,
  );
  return r.ok ? { ok: true, value: (r.value as { measurement: LampMeasurement }).measurement } : r;
}

/** Sets what the manufacturer states about a lamp; `null` clears a value back to unknown (US-EQU-03). */
export async function describeLamp(
  api: string,
  token: string,
  target: { id: string; powerW: number | null; luxStatement: number | null },
  options: WriteOptions,
): Promise<Response<EquipmentRow>> {
  const { id, ...data } = target;
  const r = await createWrite(api, token, options)(
    "POST",
    `/equipment/${encodeURIComponent(id)}/lamp-data`,
    data,
  );
  return r.ok ? { ok: true, value: r.value as EquipmentRow } : r;
}

/** Sets the share by which a measurement may deviate from the zone ceiling; `null` = no check (US-EQU-03). */
export async function setDeviationLimit(
  api: string,
  token: string,
  percent: number | null,
  options: WriteOptions,
): Promise<Response<{ percent: number | null }>> {
  const r = await createWrite(api, token, options)("POST", "/equipment/lamps/limit", { percent });
  return r.ok ? { ok: true, value: r.value as { percent: number | null } } : r;
}
