// Public interface of the module `jobs` (ADR 0003): the job queue port, ordering and running background jobs (TE-06).
export { enqueueJob, orderOrThrow } from "./enqueue";
export type { EnqueueDependencies, EnqueueInput } from "./enqueue";
export { drainJobs, runNext } from "./runner";
export type { JobHandler, JobHandlers, RunnerDependencies, RunOutcome } from "./runner";
export { nextRetryAt, retryDelayMs } from "./retry";
export { JOB_LIMITS, JOB_STATUS, JOB_STATUS_DEAD } from "./types";
export type { JobFailure, JobQueue, JobRow, JobStatus, JsonObject, NewJob } from "./types";
