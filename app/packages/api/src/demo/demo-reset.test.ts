import { describe, expect, it } from "vitest";
import { demoReset } from "./demo-reset";

// US-ACC-07: every entry starts from the seed, at most one reset attempt per 30 seconds, one reset at a time, and a failing
// reset is not repeated on every tap.

describe("US-ACC-07 the demo reset", () => {
  it("US-ACC-07 resets on the first entry and not again within 30 seconds", async () => {
    let clock = 1_000_000;
    let resets = 0;
    const demo = demoReset({ reset: async () => void resets++, now: () => clock });
    expect(await demo.ready()).toEqual({ ok: true, state: "reset" });
    clock += 29_000;
    expect(await demo.ready()).toEqual({ ok: true, state: "kept" });
    expect(resets).toBe(1);
    clock += 1_000;
    expect(await demo.ready()).toEqual({ ok: true, state: "reset" });
    expect(resets).toBe(2);
  });

  it("US-ACC-07 runs one reset at a time: taps during a running reset wait for it and reset nothing more", async () => {
    let running = 0;
    let maxRunning = 0;
    let resets = 0;
    const demo = demoReset({
      reset: async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((done) => setTimeout(done, 5));
        resets++;
        running--;
      },
      now: () => 0,
    });
    const answers = await Promise.all([demo.ready(), demo.ready(), demo.ready()]);
    expect(answers.map((a) => (a.ok ? a.state : "refused"))).toEqual(["reset", "kept", "kept"]);
    expect(resets).toBe(1);
    expect(maxRunning).toBe(1);
  });

  it("US-ACC-07 answers demo.reset_unavailable after a failed reset and does not run it again inside the window", async () => {
    let clock = 0;
    let attempts = 0;
    const demo = demoReset({
      reset: async () => {
        attempts++;
        throw new Error("database answer lost");
      },
      now: () => clock,
    });
    const first = await demo.ready();
    expect(first).toMatchObject({ ok: false, error: { code: "demo.reset_unavailable" } });
    clock += 5_000;
    const second = await demo.ready();
    expect(second).toMatchObject({ ok: false, error: { code: "demo.reset_unavailable" } });
    expect(attempts).toBe(1);
  });

  it("US-ACC-07 retries the reset once the window after a failed attempt has passed", async () => {
    let clock = 0;
    let attempts = 0;
    const demo = demoReset({
      reset: async () => {
        attempts++;
        if (attempts === 1) throw new Error("database answer lost");
      },
      now: () => clock,
    });
    expect((await demo.ready()).ok).toBe(false);
    clock += 30_000;
    expect(await demo.ready()).toEqual({ ok: true, state: "reset" });
    expect(attempts).toBe(2);
    expect(await demo.ready()).toEqual({ ok: true, state: "kept" });
  });

  it("US-ACC-07 gives up a reset that runs past its timeout: the taps get demo.reset_unavailable and no second reset starts", async () => {
    let clock = 0;
    let attempts = 0;
    const demo = demoReset({
      reset: () => {
        attempts++;
        return new Promise<void>(() => undefined); // a reset that never answers (a hung storage call)
      },
      now: () => clock,
      timeoutMs: 20,
    });
    const started = Date.now();
    const first = await demo.ready();
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(first).toMatchObject({ ok: false, error: { code: "demo.reset_unavailable" } });
    clock += 1_000;
    expect((await demo.ready()).ok).toBe(false);
    expect(attempts).toBe(1);
  });

  it("US-ACC-07 never runs two resets at once, even when a slow reset outlives its timeout and the window", async () => {
    let clock = 0;
    let running = 0;
    let maxRunning = 0;
    const demo = demoReset({
      reset: async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((done) => setTimeout(done, 60));
        running--;
      },
      now: () => clock,
      timeoutMs: 10,
    });
    expect((await demo.ready()).ok).toBe(false);
    clock += 30_000;
    await demo.ready();
    await demo.ready();
    expect(maxRunning).toBe(1);
  });
});
