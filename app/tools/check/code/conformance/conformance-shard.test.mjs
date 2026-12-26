import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseShard, storyJobs } from "./conformance-shard.mjs";

const SCHEMES = ["light", "dark"];
const ids = (count) => Array.from({ length: count }, (_, i) => `story-${i}`);
const keyOf = ([id, scheme]) => `${id} ${scheme}`;

describe("US-QG-02 · the parts of the conformance run (issue 3300)", () => {
  it("US-QG-02 · the parts together check every story in every scheme exactly once", () => {
    for (const count of [1, 2, 7, 449]) {
      const whole = storyJobs(ids(count), SCHEMES).map(keyOf);
      assert.equal(whole.length, count * SCHEMES.length);
      for (const total of [1, 2]) {
        const parts = Array.from({ length: total }, (_, i) =>
          storyJobs(ids(count), SCHEMES, parseShard(`${i + 1}/${total}`)),
        );
        assert.deepEqual(parts.flat().map(keyOf).sort(), [...whole].sort());
        const sizes = parts.map((part) => part.length);
        assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `uneven parts: ${sizes}`);
      }
    }
  });

  it("US-QG-02 · no value is the whole run, and a malformed part fails instead of skipping stories", () => {
    assert.equal(parseShard(undefined), null);
    assert.equal(parseShard(""), null);
    assert.deepEqual(parseShard("2/3"), { index: 2, total: 3 });
    for (const value of ["0/2", "3/2", "1", "1/0", "a/b", "1/2/3", " 1/2"])
      assert.throws(() => parseShard(value), /CONFORMANCE_SHARD takes i\/n/, value);
  });

  it("US-QG-02 · a run without a story fails, it never passes on nothing", () => {
    assert.throws(() => storyJobs([], SCHEMES), /no story to check/);
    assert.throws(() => storyJobs(ids(1), ["light"], parseShard("2/2")), /no story to check/);
  });
});
