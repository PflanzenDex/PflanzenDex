import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shareOf, snapshotPart } from "./ds-snapshots.parts.mjs";

describe("QG-U5 · US-QG-02 · the snapshots run as parts at once (#3309)", () => {
  it("QG-U5 · US-QG-02 · the last part is the self-test, the parts before it share the pictures", () => {
    assert.deepEqual(snapshotPart("1/3"), { selftest: false, pictures: { index: 1, total: 2 } });
    assert.deepEqual(snapshotPart("2/3"), { selftest: false, pictures: { index: 2, total: 2 } });
    assert.deepEqual(snapshotPart("3/3"), { selftest: true, pictures: null });
    assert.deepEqual(snapshotPart(""), { selftest: false, pictures: { index: 1, total: 1 } });
    for (const wrong of ["1/1", "0/3", "4/3", "x"]) assert.throws(() => snapshotPart(wrong));
  });

  it("QG-U5 · US-QG-02 · the parts together render every story exactly once", () => {
    const ids = Array.from({ length: 23 }, (_, i) => `story-${i}`);
    for (const total of [2, 3, 4]) {
      const parts = Array.from({ length: total }, (_, i) => snapshotPart(`${i + 1}/${total}`));
      const dealt = parts.flatMap((p) => (p.pictures ? shareOf(ids, p.pictures) : []));
      assert.deepEqual(dealt.sort(), [...ids].sort());
      assert.equal(parts.filter((p) => p.selftest).length, 1);
    }
  });
});
