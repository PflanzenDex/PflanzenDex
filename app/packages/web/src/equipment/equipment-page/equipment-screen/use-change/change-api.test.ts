import { describe, expect, it, vi } from "vitest";
import { deleteEquipment, updateEquipment } from "./change-api";

const fetchOf = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
const options = (fetchFn: typeof fetch) => ({ fetchFn, key: "key-1" });

describe("US-QS-32 · issue 1988 the writes of a change go to the validating operations", () => {
  it("US-QS-32 an update is a PUT to the record with the whole input and an idempotency key", async () => {
    const fetchFn = fetchOf(200, { id: "e 1", name: "Neu" });
    const r = await updateEquipment(
      "http://api",
      "tok",
      { id: "e 1", input: { type: "Pot", name: "Neu", status: "defective" } },
      options(fetchFn),
    );
    expect(r.ok).toBe(true);
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://api/equipment/e%201");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({
      type: "Pot",
      name: "Neu",
      status: "defective",
    });
    expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toBe("key-1");
  });

  it("US-QS-32 a delete is a DELETE to the record and returns the id", async () => {
    const fetchFn = fetchOf(200, { id: "e1" });
    const r = await deleteEquipment("http://api", "tok", "e1", options(fetchFn));
    expect(r).toEqual({ ok: true, value: { id: "e1" } });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://api/equipment/e1");
    expect(init?.method).toBe("DELETE");
  });

  it("US-QS-32 · P-10 a refusal comes back with its code, not as an exception", async () => {
    const fetchFn = fetchOf(409, { error: { code: "equipment.in_use", message: "raw" } });
    const r = await deleteEquipment("http://api", "tok", "e1", options(fetchFn));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("equipment.in_use");
  });
});
