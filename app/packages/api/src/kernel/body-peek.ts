import { guardBody, type BodyDeadline } from "./body-deadline";

/**
 * How many requests may read a body head at once (NFR-12, issue 3437). A head holds up to its limit in memory
 * without any reservation, so the number of reads in progress is capped too.
 */
export const PEEK_SLOTS = 16;
/** At most this many heads of one account are read at once, so one account cannot take every slot. */
export const PEEK_SLOTS_PER_ACCOUNT = 4;

export type Peek =
  | { state: "ended"; bytes: Uint8Array }
  | { state: "longer"; chunks: Uint8Array[]; rest: ReadableStreamDefaultReader<Uint8Array> }
  | { state: "expired" }
  | { state: "busy" };

let open = 0;
const openBy = new Map<string, number>();

/**
 * Reads the head of a body of unknown length before anything is reserved: `ended` when the body is complete within
 * `limit` bytes, `longer` with the head and the rest of the body otherwise. A stalled head expires at the deadline;
 * when every slot is in use, or the account has its share of them, the answer is `busy`.
 */
export async function peekBody(
  source: ReadableStream<Uint8Array>,
  limit: number,
  deadline: BodyDeadline,
  account: string,
): Promise<Peek> {
  const mine = openBy.get(account) ?? 0;
  if (open >= PEEK_SLOTS || mine >= PEEK_SLOTS_PER_ACCOUNT) return { state: "busy" };
  open += 1;
  openBy.set(account, mine + 1);
  try {
    return await readHead(source, limit, deadline);
  } finally {
    open -= 1;
    const left = (openBy.get(account) ?? 1) - 1;
    if (left > 0) openBy.set(account, left);
    else openBy.delete(account);
  }
}

async function readHead(
  source: ReadableStream<Uint8Array>,
  limit: number,
  deadline: BodyDeadline,
): Promise<Peek> {
  const guard = guardBody(source, deadline, () => undefined);
  const reader = guard.stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) {
        guard.stop();
        return { state: "ended", bytes: joined(chunks, size) };
      }
      chunks.push(part.value);
      size += part.value.byteLength;
      if (size > limit) {
        guard.stop();
        return { state: "longer", chunks, rest: reader };
      }
    }
  } catch (error) {
    guard.stop();
    if (guard.expired()) return { state: "expired" };
    throw error;
  }
}

function joined(chunks: Uint8Array[], size: number): Uint8Array {
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

/** The head chunks, then the rest of the body read from the reader that peeked it. */
export function replayed(
  chunks: Uint8Array[],
  rest: ReadableStreamDefaultReader<Uint8Array>,
): ReadableStream<Uint8Array> {
  const head = [...chunks];
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      const first = head.shift();
      if (first !== undefined) {
        c.enqueue(first);
        return;
      }
      const part = await rest.read();
      if (part.done) c.close();
      else c.enqueue(part.value);
    },
    cancel(reason) {
      return rest.cancel(reason);
    },
  });
}
