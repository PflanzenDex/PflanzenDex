import { describe, expect, it } from "vitest";
import { createLane } from "./one-at-a-time";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe("NFR-12 the decode lane runs one task at a time, in arrival order", () => {
  it("NFR-12 two tasks never overlap and start in the order they were given", async () => {
    const lane = createLane();
    const events: string[] = [];
    let running = 0;
    let peak = 0;
    const task = (name: string, ms: number) => async () => {
      running += 1;
      peak = Math.max(peak, running);
      events.push(`start ${name}`);
      await sleep(ms);
      events.push(`end ${name}`);
      running -= 1;
      return name;
    };
    const results = await Promise.all([
      lane.run(task("a", 30)),
      lane.run(task("b", 5)),
      lane.run(task("c", 5)),
    ]);
    expect(results).toEqual(["a", "b", "c"]);
    expect(peak).toBe(1);
    expect(events).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]);
  });

  it("NFR-12 a failed task does not stop the lane: the next task still runs", async () => {
    const lane = createLane();
    const failed = lane.run(async () => {
      throw new Error("decode failed");
    });
    const next = lane.run(async () => "fine");
    await expect(failed).rejects.toThrow("decode failed");
    expect(await next).toBe("fine");
  });
});
