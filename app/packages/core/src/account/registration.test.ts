import { beforeEach, describe, expect, it } from "vitest";
import { ERROR_TEXTS, appError, execute, failed, ok, type Result } from "../kernel";
import { InMemoryIdempotencyStore } from "../kernel/test-helpers";
import {
  registrationNoticeNotConfigured,
  registrationSetMode,
  type RegistrationNotice,
} from "./registration";
import { InMemoryAccess } from "./test-helpers";

// US-ACC-05 (issue 2077): the operator's switch also writes the mode to the sign-in service (realm attribute
// `pdxInvitationOnly`, which the sign-up page reads). The port is faked here; its adapter lives in the api.

type Answer = Result<"published" | "not_configured">;

/** Records each publish and whether the mode was already stored when it came. */
class FakeNotice implements RegistrationNotice {
  readonly calls: { invitationOnly: boolean; storedFirst: boolean }[] = [];
  answer: Answer = ok("published");

  constructor(private readonly access: InMemoryAccess) {}

  async publish(invitationOnly: boolean): Promise<Answer> {
    this.calls.push({ invitationOnly, storedFirst: this.access.invitationOnly === invitationOnly });
    return this.answer;
  }
}

let access: InMemoryAccess;
let idem: InMemoryIdempotencyStore;
let notice: FakeNotice;
let counter = 0;

const setMode = (
  input: unknown,
  userId: string | null = "olga",
  key = `k${++counter}`,
  port: RegistrationNotice | undefined = notice,
) =>
  execute(
    registrationSetMode(port ? { access, notice: port } : { access }),
    { idempotency: idem },
    { context: { userId }, input, idempotencyKey: key },
  );

beforeEach(() => {
  access = new InMemoryAccess({ olga: ["operator"], kai: [] });
  idem = new InMemoryIdempotencyStore();
  notice = new FakeNotice(access);
});

describe("US-ACC-05 · the switch writes the mode to the sign-in service", () => {
  it("US-ACC-05 stores the mode first, then publishes the same value once", async () => {
    const r = await setMode({ invitationOnly: true });
    expect(r.ok && r.value).toEqual({ invitationOnly: true });
    expect(notice.calls).toEqual([{ invitationOnly: true, storedFirst: true }]);
    expect(access.invitationOnly).toBe(true);
  });

  it("US-ACC-05 publishes the off switch too, so the sign-up page stops naming the code", async () => {
    await setMode({ invitationOnly: true });
    const off = await setMode({ invitationOnly: false });
    expect(off.ok && off.value).toEqual({ invitationOnly: false });
    expect(notice.calls.map((c) => c.invitationOnly)).toEqual([true, false]);
  });

  it("US-ACC-05 a failed write answers registration.notice_failed and the mode stays stored (P-10)", async () => {
    notice.answer = failed(appError("registration.notice_failed"));
    const r = await setMode({ invitationOnly: true });
    expect(!r.ok && r.error.code).toBe("registration.notice_failed");
    expect(access.invitationOnly).toBe(true);
  });

  it("US-ACC-05 the same switch, repeated after the service answers again, succeeds and publishes again", async () => {
    notice.answer = failed(appError("registration.notice_failed"));
    const first = await setMode({ invitationOnly: true }, "olga", "same-key");
    expect(!first.ok && first.error.code).toBe("registration.notice_failed");
    notice.answer = ok("published");
    const second = await setMode({ invitationOnly: true }, "olga", "same-key");
    expect(second.ok && second.value).toEqual({ invitationOnly: true });
    expect(notice.calls).toHaveLength(2);
  });

  it("US-ACC-05 a repeat with the same key after success answers the saved result and publishes nothing new", async () => {
    await setMode({ invitationOnly: true }, "olga", "done-key");
    const again = await setMode({ invitationOnly: true }, "olga", "done-key");
    expect(again.ok && again.value).toEqual({ invitationOnly: true });
    expect(notice.calls).toHaveLength(1);
  });

  it("US-ACC-05 a service that is not configured is a quiet success: the mode is stored", async () => {
    const r = await setMode(
      { invitationOnly: true },
      "olga",
      undefined,
      registrationNoticeNotConfigured,
    );
    expect(r.ok && r.value).toEqual({ invitationOnly: true });
    expect(access.invitationOnly).toBe(true);
  });

  it("US-ACC-05 without a notice port in the wiring the switch is a quiet success too", async () => {
    const r = await setMode({ invitationOnly: true }, "olga", undefined, undefined);
    expect(r.ok && r.value).toEqual({ invitationOnly: true });
    expect(access.invitationOnly).toBe(true);
  });

  it("US-ACC-05 the not-configured stub answers not_configured and never fails", async () => {
    expect(await registrationNoticeNotConfigured.publish(true)).toEqual({
      ok: true,
      value: "not_configured",
    });
  });

  it("US-ACC-05 a keeper's switch is refused before anything is stored or published", async () => {
    const r = await setMode({ invitationOnly: true }, "kai");
    expect(!r.ok && r.error.code).toBe("access.denied");
    expect(notice.calls).toEqual([]);
    expect(access.modeWrites).toBe(0);
  });

  it("US-ACC-05 the failure text says the mode is saved and what to do next, with no technical cause (FR-QG-11)", () => {
    const text = ERROR_TEXTS["registration.notice_failed"];
    expect(text).toMatch(/gespeichert/);
    expect(text).toMatch(/noch einmal|neu starten/);
    expect(text).not.toMatch(/Fehler|Exception|HTTP|\b\d{3}\b/);
  });
});
