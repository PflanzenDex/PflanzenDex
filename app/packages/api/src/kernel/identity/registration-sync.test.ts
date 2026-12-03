import { describe, expect, it } from "vitest";
import { appError, failed, ok, type RegistrationNotice } from "@pflanzendex/core";
import { syncRegistrationNotice } from "./registration-sync";

// US-ACC-05 (issue 2077): at start the API publishes the stored registration mode. A failure is logged and never stops it.
const publishing = (answer = ok("published" as const)) => {
  const calls: boolean[] = [];
  const notice: RegistrationNotice = {
    publish: async (invitationOnly) => (calls.push(invitationOnly), answer),
  };
  return { calls, notice };
};
const logged = () => {
  const lines: string[] = [];
  return { lines, log: (line: string) => lines.push(line) };
};

describe("US-ACC-05 · the stored registration mode is published at start", () => {
  it("US-ACC-05 at start the stored mode on is published, and nothing is logged", async () => {
    const { calls, notice } = publishing();
    const { lines, log } = logged();
    await syncRegistrationNotice({ read: async () => true, notice, log });
    expect(calls).toEqual([true]);
    expect(lines).toEqual([]);
  });

  it("US-ACC-05 at start the stored mode off is published too, so the sign-up page stays quiet", async () => {
    const { calls, notice } = publishing();
    await syncRegistrationNotice({ read: async () => false, notice, log: () => {} });
    expect(calls).toEqual([false]);
  });

  it("US-ACC-05 a failed publish at start is logged with its code and does not throw (P-10)", async () => {
    const { notice } = publishing(failed(appError("registration.notice_failed")));
    const { lines, log } = logged();
    await expect(
      syncRegistrationNotice({ read: async () => true, notice, log }),
    ).resolves.toBeUndefined();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("registration.notice_failed");
    expect(lines[0]).toMatch(/next start or switch/);
  });

  it("US-ACC-05 a failed read at start is logged with its reason, publishes nothing, and does not throw", async () => {
    const { calls, notice } = publishing();
    const { lines, log } = logged();
    await expect(
      syncRegistrationNotice({
        read: async () => {
          throw new Error("connect ECONNREFUSED database");
        },
        notice,
        log,
      }),
    ).resolves.toBeUndefined();
    expect(calls).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("ECONNREFUSED");
  });

  it("US-ACC-05 a publish that throws instead of answering is logged, never raised into the start", async () => {
    const notice: RegistrationNotice = {
      publish: async () => {
        throw new Error("unexpected");
      },
    };
    const { lines, log } = logged();
    await expect(
      syncRegistrationNotice({ read: async () => true, notice, log }),
    ).resolves.toBeUndefined();
    expect(lines).toHaveLength(1);
  });
});
