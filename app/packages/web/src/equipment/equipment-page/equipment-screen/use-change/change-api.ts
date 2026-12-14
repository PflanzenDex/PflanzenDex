import { createWrite, type Response, type WriteOptions } from "../../../../shared/data";
import type { EquipmentRow } from "../../../equipment-api";
import type { ChangeInput } from "../../../equipment-form/row-fields";

/** Changes a recorded piece of equipment through the validating operation `equipment.update` (US-QS-32). */
export async function updateEquipment(
  api: string,
  token: string,
  target: { id: string; input: ChangeInput },
  options: WriteOptions,
): Promise<Response<EquipmentRow>> {
  const r = await createWrite(api, token, options)(
    "PUT",
    `/equipment/${encodeURIComponent(target.id)}`,
    target.input,
  );
  return r.ok ? { ok: true, value: r.value as EquipmentRow } : r;
}

/** Deletes a recorded piece of equipment through `equipment.delete` (US-QS-32); a pot that holds a plant is refused. */
export async function deleteEquipment(
  api: string,
  token: string,
  id: string,
  options: WriteOptions,
): Promise<Response<{ id: string }>> {
  const r = await createWrite(api, token, options)(
    "DELETE",
    `/equipment/${encodeURIComponent(id)}`,
    undefined,
  );
  return r.ok ? { ok: true, value: r.value as { id: string } } : r;
}
