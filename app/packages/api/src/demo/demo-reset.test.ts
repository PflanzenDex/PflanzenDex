import { describe, expect, it } from "vitest";
import { demoReset } from "./demo-reset";

// US-ACC-07: every entry starts from the seed, at most one reset per 30 seconds, and one reset at a time.
describe("US-ACC-07 the demo reset", () => {
  it("US-ACC-07 resets on the first entry and not again within 30 seconds", async () => {
    let clock = 1_000_000;
    let resets = 0;
    const reset = demoReset({ reset: async () => void resets++, now: () => clock });
    expect(await reset.ready()).toBe("reset");
    clock += 29_000;
    expect(await reset.ready()).toBe("kept");
    expect(resets).toBe(1);
    clock += 1_000;
    expect(await reset.ready()).toBe("reset");
    expect(resets).toBe(2);
  });

  it("US-ACC-07 runs one reset at a time: taps during a running reset wait for it and reset nothing more", async () => {
    const clock = 0;
    let running = 0;
    let maxRunning = 0;
    let resets = 0;
    const reset = demoReset({
      reset: async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((done) => setTimeout(done, 5));
        resets++;
        running--;
      },
      now: () => clock,
    });
    const answers = await Promise.all([reset.ready(), reset.ready(), reset.ready()]);
    expect(answers).toEqual(["reset", "kept", "kept"]);
    expect(resets).toBe(1);
    expect(maxRunning).toBe(1);
  });

  it("US-ACC-07 retries the reset after a failed one, and the failure reaches the caller", async () => {
    const clock = 0;
    let attempts = 0;
    const reset = demoReset({
      reset: async () => {
        attempts++;
        if (attempts === 1) throw new Error("database answer lost");
      },
      now: () => clock,
    });
    await expect(reset.ready()).rejects.toThrow("database answer lost");
    expect(await reset.ready()).toBe("reset");
    expect(attempts).toBe(2);
    expect(await reset.ready()).toBe("kept");
  });
});
