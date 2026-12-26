// @vitest-environment jsdom
// US-QS-30: a write that records a calendar day keeps the day it was logged while it waits for the network. Each such API
// call marks itself for the buffer; a write that records none, or names its day already, does not.
import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmPhaseSwitch } from "@/care/shared/api/care-phases-api";
import { completeTreatment, reopenTreatment } from "@/care/shared/api/treatments-api";
import { markFertilized, markWatered, unwaterPlants } from "@/monitoring/api/reminders-api";
import type { QueuedRequest, WriteOptions } from "@/shared/data/api";
import { confirmHandover } from "@/swap/api/swaps-api";

/** The request a call hands to the buffer while there is no network. */
async function queued(send: (options: WriteOptions) => Promise<unknown>): Promise<QueuedRequest> {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  const buffer = vi.fn<NonNullable<WriteOptions["buffer"]>>(async () => ({
    ok: true,
    value: {},
  }));
  await send({ key: "k1", buffer });
  const request = buffer.mock.calls[0]?.[0];
  if (!request) throw new Error("the write did not reach the buffer");
  return request;
}

afterEach(() => vi.restoreAllMocks());

describe("US-QS-30: a waiting write keeps the day it was logged", () => {
  it.each([
    ["watering", (o: WriteOptions) => markWatered("http://api", "t", ["a"], o)],
    ["fertilizing", (o: WriteOptions) => markFertilized("http://api", "t", "a", o)],
    ["treatment done", (o: WriteOptions) => completeTreatment("http://api", "t", "x", o)],
    ["treatment open again", (o: WriteOptions) => reopenTreatment("http://api", "t", "x", o)],
    ["phase switch", (o: WriteOptions) => confirmPhaseSwitch("http://api", "t", ["a"], o)],
    [
      "handover",
      (o: WriteOptions) => confirmHandover({ api: "http://api", token: "t" }, "s", null, o),
    ],
  ])("%s marks itself as dated", async (_name, send) => {
    expect((await queued(send)).day).toBe(true);
  });

  it("the undo of a watering names its own day and marks nothing", async () => {
    const request = await queued((o) =>
      unwaterPlants("http://api", "t", { specimenIds: ["a"], date: "2026-12-24" }, o),
    );
    expect(request.day).toBeUndefined();
    expect(request.body).toMatchObject({ date: "2026-12-24" });
  });
});
