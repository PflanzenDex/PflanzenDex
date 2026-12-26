// EXPERIMENT (issue 3299), not for the merge: each shard measures another worker count; the next run rotates them.
const shard = Number((process.env.ONE_SCREEN_SHARD ?? "1").split("/")[0]);
process.stdout.write(String([4, 6, 9][(shard - 1) % 3]));
