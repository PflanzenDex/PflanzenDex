// One read of a stored photo from the object store, held in the read lane of its request (NFR-12, issue 3459).
import { MEDIA_LIMITS } from "@pflanzendex/core";
import { holdRead } from "../kernel";
import { discardBody, readBody, type ObjectBody } from "./s3-timeouts";

/** What a refused read resolves to instead of the bytes: the read lane was full, the body was never read. */
export const READ_REFUSED = Symbol("read refused");

/** The part of a GetObject answer that the read needs. */
export interface ObjectAnswer {
  readonly Body?: unknown;
  readonly ContentLength?: number | undefined;
  readonly ContentType?: string | undefined;
}

/**
 * The bytes of a stored photo, read only after the read lane admits them: the lane weighs the declared length, so a
 * refused read never reads the body. The lease stays until the answer has been sent (kernel/read-lane); a body read that
 * fails ends it at once. Outside a request scope nothing is held.
 */
export async function readHeld(
  accountId: string,
  answer: ObjectAnswer,
  bodyMs: number,
): Promise<{ readonly bytes: Uint8Array; readonly contentType: string } | typeof READ_REFUSED> {
  const body = answer.Body as ObjectBody | undefined;
  if (!body) throw new Error("empty body");
  const end = await holdRead(accountId, answer.ContentLength ?? MEDIA_LIMITS.storedMaxBytes);
  if (!end) {
    discardBody(body, new Error("read lane refused"));
    return READ_REFUSED;
  }
  try {
    const bytes = await readBody(body, bodyMs);
    return { bytes, contentType: answer.ContentType ?? "application/octet-stream" };
  } catch (cause) {
    end();
    throw cause;
  }
}
