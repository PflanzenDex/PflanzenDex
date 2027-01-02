/**
 * A FIFO lane: one task runs at a time, the next one starts when the running one ends (NFR-12, issue 3437).
 * A decode of an image is the largest allocation of the API process, so the image pipeline runs through one lane.
 */
export interface Lane {
  run<T>(task: () => Promise<T>): Promise<T>;
}

export function createLane(): Lane {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    run<T>(task: () => Promise<T>): Promise<T> {
      const next = tail.then(task);
      // A failed task must not stop the lane: the next one starts after it, whatever its outcome.
      tail = next.catch(() => undefined);
      return next;
    },
  };
}
