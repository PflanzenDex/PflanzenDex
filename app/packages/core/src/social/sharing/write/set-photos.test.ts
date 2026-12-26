import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { sharingList, sharingSet, sharingSetPhotos } from "../index";
import { InMemorySharing, InMemorySpecimens } from "../test-helpers";

const S1 = "00000000-0000-4000-8000-0000000000a1";
const S2 = "00000000-0000-4000-8000-0000000000a2";
const S3 = "00000000-0000-4000-8000-0000000000a3";
const SP_A = "00000000-0000-4000-8000-0000000000e1";
const FOREIGN = "00000000-0000-4000-8000-0000000000f1";
const anna = { userId: "anna" };
const ben = { userId: "ben" };

let sharing: InMemorySharing;
let specimens: InMemorySpecimens;
let idem: InMemoryIdempotencyStore;
let n = 0;
const deps = () => ({ sharing, specimens });
const run = <E, A>(op: Parameters<typeof execute<E, A>>[0], input: unknown, context = anna) =>
  execute(op, { idempotency: idem }, { context, input, idempotencyKey: `k${++n}` });
const errorOf = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? null : r.error?.code);
const photosOf = async (owner = "anna") =>
  Object.fromEntries(
    (await sharingList({ sharing }, owner)).shared.map((r) => [r.specimenId, r.photos]),
  );

beforeEach(() => {
  sharing = new InMemorySharing();
  idem = new InMemoryIdempotencyStore();
  specimens = new InMemorySpecimens({
    anna: [
      { id: S1, speciesId: SP_A, status: "plant" },
      { id: S2, speciesId: SP_A, status: "cutting" },
      { id: S3, speciesId: SP_A, status: "archived" },
    ],
    ben: [{ id: FOREIGN, speciesId: SP_A, status: "plant" }],
  });
});

describe("US-SOZ-14 SP-2 the photo switch of a shared plant", () => {
  it("US-SOZ-14 SP-2 switching the photo on for a shared plant flips Share_Photos and keeps the share", async () => {
    await run(sharingSet(deps()), { specimenId: S1, share: "friends" });
    expect(await run(sharingSetPhotos(deps()), { specimenId: S1, photos: true })).toMatchObject({
      ok: true,
      value: { share: "friends", photos: true },
    });
    expect(await photosOf()).toEqual({ [S1]: true });
  });

  it("US-SOZ-14 SP-2 switching the photo off again keeps the plant shared; the other plants keep their setting", async () => {
    await run(sharingSet(deps()), { specimenId: S1, share: "friends", photos: true });
    await run(sharingSet(deps()), { specimenId: S2, share: "friends", photos: true });
    expect(await run(sharingSetPhotos(deps()), { specimenId: S1, photos: false })).toMatchObject({
      ok: true,
      value: { share: "friends", photos: false },
    });
    expect(await photosOf()).toEqual({ [S1]: false, [S2]: true });
  });

  it("US-SOZ-14 SP-2 a stale tab after a withdrawal cannot share the plant again: sharing.not_shared, the row stays absent, nothing is written", async () => {
    await run(sharingSet(deps()), { specimenId: S1, share: "friends" });
    await run(sharingSet(deps()), { specimenId: S1, share: "private" });
    const writes = sharing.writes;
    expect(errorOf(await run(sharingSetPhotos(deps()), { specimenId: S1, photos: true }))).toBe(
      "sharing.not_shared",
    );
    expect(errorOf(await run(sharingSetPhotos(deps()), { specimenId: S1, photos: false }))).toBe(
      "sharing.not_shared",
    );
    expect(await photosOf()).toEqual({});
    expect(sharing.writes).toBe(writes);
  });

  it("US-SOZ-14 SP-2 a plant that was never shared is not shared by a photo switch", async () => {
    expect(errorOf(await run(sharingSetPhotos(deps()), { specimenId: S2, photos: true }))).toBe(
      "sharing.not_shared",
    );
    expect(await photosOf()).toEqual({});
  });

  it("US-SOZ-14 SP-2 an unknown or foreign plant is specimen.not_found and nothing changes (P-04)", async () => {
    await run(sharingSet(deps()), { specimenId: FOREIGN, share: "friends" }, ben);
    const writes = sharing.writes;
    expect(
      errorOf(await run(sharingSetPhotos(deps()), { specimenId: FOREIGN, photos: true })),
    ).toBe("specimen.not_found");
    expect(
      errorOf(
        await run(sharingSetPhotos(deps()), {
          specimenId: "00000000-0000-4000-8000-0000000000ff",
          photos: true,
        }),
      ),
    ).toBe("specimen.not_found");
    expect(await photosOf("ben")).toEqual({ [FOREIGN]: false });
    expect(sharing.writes).toBe(writes);
  });

  it("US-SOZ-14 SP-2 another account cannot switch the photo of a plant that is shared by its keeper (P-04)", async () => {
    await run(sharingSet(deps()), { specimenId: S1, share: "friends", photos: false });
    expect(
      errorOf(await run(sharingSetPhotos(deps()), { specimenId: S1, photos: true }, ben)),
    ).toBe("specimen.not_found");
    expect(await photosOf()).toEqual({ [S1]: false });
  });

  it("US-SOZ-14 SP-2 an archived plant cannot get its photo switched on, but the photo can be switched off as for a withdrawal", async () => {
    sharing.rows.set(`anna:${S3}`, true);
    expect(errorOf(await run(sharingSetPhotos(deps()), { specimenId: S3, photos: true }))).toBe(
      "specimen.archived",
    );
    expect(await run(sharingSetPhotos(deps()), { specimenId: S3, photos: false })).toMatchObject({
      ok: true,
      value: { photos: false },
    });
    expect(await photosOf()).toEqual({ [S3]: false });
  });

  it("US-SOZ-14 SP-2 bad input is refused before anything is written; the photo choice is required", async () => {
    await run(sharingSet(deps()), { specimenId: S1, share: "friends" });
    const writes = sharing.writes;
    for (const input of [
      { specimenId: S1 },
      { specimenId: S1, photos: "yes" },
      { specimenId: S1, photos: null },
      { specimenId: "x", photos: true },
    ])
      expect(errorOf(await run(sharingSetPhotos(deps()), input))).toBe("input.invalid");
    expect(await photosOf()).toEqual({ [S1]: false });
    expect(sharing.writes).toBe(writes);
  });

  it("US-SOZ-14 SP-2 the operation is not signed in: access.not_signed_in", async () => {
    await run(sharingSet(deps()), { specimenId: S1, share: "friends" });
    expect(
      errorOf(
        await execute(
          sharingSetPhotos(deps()),
          { idempotency: idem },
          {
            context: { userId: null },
            input: { specimenId: S1, photos: true },
            idempotencyKey: "x",
          },
        ),
      ),
    ).toBe("access.not_signed_in");
    expect(await photosOf()).toEqual({ [S1]: false });
  });
});
