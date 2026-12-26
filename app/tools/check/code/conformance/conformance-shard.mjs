// The parts of the conformance run (QG-U5, issue 3300): CI checks the stories in several jobs at once. A part `i/n` takes every
// n-th job of the one queue (story, scheme), so the parts together are exactly the whole queue and each job runs once.

/** The part named by `i/n`; null for no value (the whole run). Any other text throws, so a typo never skips stories. */
export function parseShard(value) {
  if (!value) return null;
  const [, index, total] = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value) ?? [];
  if (!index || Number(index) > Number(total))
    throw new Error(`QG-U5: CONFORMANCE_SHARD takes i/n with 1 <= i <= n, got '${value}'`);
  return { index: Number(index), total: Number(total) };
}

/** The [story, scheme] jobs of one part, in queue order; `shard` null gives all. A part without a job throws. */
export function storyJobs(ids, schemes, shard = null) {
  const all = schemes.flatMap((scheme) => ids.map((id) => [id, scheme]));
  const jobs = shard ? all.filter((_, k) => k % shard.total === shard.index - 1) : all;
  if (jobs.length === 0) throw new Error("QG-U5: no story to check, the run would pass on nothing");
  return jobs;
}
