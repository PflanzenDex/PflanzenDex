// The parts of the QG-U5 visual regression in CI (US-QG-02, issue 3309): `make ds-snapshots-check SHARD=i/n`.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseShard } from "./conformance-shard.mjs";

/**
 * What part i/n of the check runs: the last part is the self-test, the parts before it share the pictures. Without a value one
 * run takes every picture and the caller starts the self-test, as `pnpm run ds-snapshots` does.
 */
export function snapshotPart(value) {
  const shard = parseShard(value);
  if (!shard) return { selftest: false, pictures: { index: 1, total: 1 } };
  if (shard.total < 2) throw new Error("QG-U5: the snapshots need 2 parts or more, or no SHARD");
  if (shard.index === shard.total) return { selftest: true, pictures: null };
  return { selftest: false, pictures: { index: shard.index, total: shard.total - 1 } };
}

/** The stories of one share, dealt in turn, so that the slow page states spread over the parts. */
export function shareOf(ids, { index, total }) {
  return ids.filter((_id, position) => position % total === index - 1);
}

/** The self-test as a part of its own; its exit code is the result of the part. */
export function runSelftest() {
  const file = fileURLToPath(new URL("./ds-snapshots.selftest.mjs", import.meta.url));
  return spawnSync(process.execPath, ["--test", file], { stdio: "inherit" }).status ?? 1;
}
