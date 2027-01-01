import { describe, expect, it, vi } from "vitest";
import { openExportLease } from "./export-lease";

// NFR-12 and US-ACC-04 (issue 3459), review round 3: the idle limit of an archive starts with its first read, not when
// the export opens, so the planning of a large archive (one `exists` per photo) is not idle time.
describe("NFR-12 US-ACC-04 the idle limit of an archive starts with its first read", () => {
  it("NFR-12 US-ACC-04 a lease that is not read yet outlasts its idle limit while it plans", async () => {
    const release = vi.fn();
    const lease = openExportLease({ idleMs: 20, totalMs: 60_000 }, release);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(lease.signal.aborted).toBe(false);
    expect(release).not.toHaveBeenCalled();
    lease.end();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("NFR-12 US-ACC-04 after its first read, a reader idle for the idle limit loses the archive", async () => {
    const release = vi.fn();
    const lease = openExportLease({ idleMs: 20, totalMs: 60_000 }, release);
    lease.touch();
    await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(lease.signal.aborted).toBe(true);
  });
});
