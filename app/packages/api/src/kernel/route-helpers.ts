import {
  appError,
  execute,
  streamRequestOf,
  type AppError,
  type Dependencies,
  type Operation,
  type Result,
} from "@pflanzendex/core";
import { isDatabaseUnavailable } from "@pflanzendex/db";
import type { Context, Env } from "hono";
import type { AuthEnv } from "./auth-env";
import { errorBody, statusFor } from "./error-http";
import { checkedBody, type BodyOptions, type Known } from "./body-fields";
import { READ_RETRY_AFTER_SECONDS } from "./upload-limits";

/**
 * The version of the running API: `APP_VERSION`, the version name the Deploy workflow sets, the same variable the
 * health endpoint reports. `unknown` when none is set (P-08). Error logs name it, so an error report says which build
 * failed (US-DEV-06).
 */
export const runningVersion = (): string => process.env["APP_VERSION"] || "unknown";

export type Ctx = Context<AuthEnv>;

export interface ResponseShape<A> {
  readonly input: unknown;
  readonly success?: 200 | 201;
  readonly wrapper?: (value: A) => object;
}

/**
 * The only write path of the routes (P-03): the operation checks input, access and repeat guard
 * (`Idempotency-Key`). Errors are answered with a stable code and text, never with the cause.
 */
export async function write<E, A>(
  c: Ctx,
  deps: Dependencies,
  op: Operation<E, A>,
  form: ResponseShape<A>,
) {
  const r = await execute(op, deps, {
    context: { userId: c.get("account").id },
    input: form.input,
    idempotencyKey: c.req.header("idempotency-key") || undefined,
  });
  if (!r.ok) {
    const failure = answeredFailure(r.error);
    return c.json(errorBody(savedInShape(failure, form.wrapper)), statusFor(failure));
  }
  return c.json(form.wrapper ? form.wrapper(r.value) : (r.value as object), form.success ?? 200);
}

/**
 * A key conflict with a saved result (US-QS-03) carries that result in the shape of the write's own answer: the route's
 * wrapper applies to it as it applies to a success, so the client reads both alike. The saved result is the same account's.
 */
function savedInShape<A>(failure: AppError, wrapper?: (value: A) => object): AppError {
  const saved: unknown = (failure.data as { saved?: unknown } | undefined)?.saved;
  if (failure.code !== "idempotency.key_conflict" || !wrapper || saved === undefined)
    return failure;
  return { ...failure, data: { saved: wrapper(saved as A) } };
}

/**
 * The answer of a write route whose request carries no `Idempotency-Key` header (US-QS-03): refused before the body is
 * read or anything else is checked, with the same code the operation gives (`idempotency.key_missing`, 400).
 */
export function keyMissing(c: Context) {
  const failure = appError("idempotency.key_missing");
  return c.json(errorBody(failure), statusFor(failure));
}

/**
 * A database that did not answer inside an operation (statement or lock timeout, no connection) is answered with its own
 * stable code instead of `system.unexpected`, so the client knows that a retry may help (NFR-12, P-10). The cause of any
 * other unexpected failure is logged with the running version (US-DEV-06), never sent.
 */
export function answeredFailure(error: AppError): AppError {
  if (error.code !== "system.unexpected") return error;
  if (!isDatabaseUnavailable(error.cause)) {
    console.error(`Operation failed (version ${runningVersion()})`, error.cause);
    return error;
  }
  console.error("Database unavailable", (error.cause as { message?: unknown }).message);
  return appError("system.database_unavailable");
}

/**
 * The JSON body of a write, checked against what the route knows (US-QS-32, P-03): a field the operation (or the explicit
 * list) does not name is refused with `input.invalid` before any write, because the helper throws `UnknownBodyFields` and
 * the route never goes on. A non-object counts as an empty body. Values the server sets go in `options.server`.
 */
export async function body<E extends Env>(
  c: Context<E>,
  known: Known,
  options?: BodyOptions,
): Promise<Record<string, unknown>> {
  const raw: unknown = await c.req.json().catch(() => null);
  return checkedBody(raw, known, options);
}

/** Answers a read: the value, or the error with its stable code and HTTP status. */
export function reply<E extends Env, T>(c: Context<E>, r: Result<T>) {
  return r.ok ? c.json(r.value as object) : c.json(errorBody(r.error), statusFor(r.error));
}

/** The query of the discover stream (US-ENT-12), read alike by the app's route and the AI client's. */
export function streamQuery<E extends Env>(c: Context<E>) {
  return {
    timeZone: c.req.query("timeZone"),
    stream: streamRequestOf({
      deck: c.req.query("deck"),
      limit: c.req.query("limit"),
      hold: c.req.queries("hold"),
    }),
  };
}

/** The bytes sent in slices of this size: the photo read lane ends its lease when the client has taken the last slice. */
const SLICE_BYTES = 64 * 1024;

/** The bytes as a stream of slices, pulled one at a time (high water mark 0), so a slow client holds the lease. */
function sliceStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  let at = 0;
  return new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (at >= bytes.byteLength) {
          controller.close();
          return;
        }
        controller.enqueue(bytes.subarray(at, at + SLICE_BYTES));
        at += SLICE_BYTES;
      },
    },
    { highWaterMark: 0 },
  );
}

/**
 * An image answer: the bytes with their content type, and the given cache rule when one is set (the owner's photos are
 * private). The length is declared, so the client knows when the answer is complete.
 */
export function imageBody(
  c: Context,
  file: { readonly bytes: Uint8Array; readonly contentType: string },
  cache?: string,
) {
  return c.body(sliceStream(file.bytes), 200, {
    "content-type": file.contentType,
    "content-length": String(file.bytes.byteLength),
    ...(cache ? { "cache-control": cache } : {}),
  });
}

/**
 * A failed photo read: its stable code and status. A refused read (`request.rate_limited`, the read lane is full) also
 * carries Retry-After, so the client waits and retries instead of taking it for a missing photo (NFR-12, issue 3459).
 */
export function imageFailure(c: Context, error: AppError) {
  if (error.code === "request.rate_limited")
    c.header("Retry-After", String(READ_RETRY_AFTER_SECONDS));
  return c.json(errorBody(error), statusFor(error));
}

/**
 * The value without one key: a response leaves out what the caller must not see (P-05, QG-D2, US-QG-05), e.g. the
 * account id of a friend. The value itself is not changed.
 */
export function withoutKey<T extends object, K extends keyof T>(value: T, key: K): Omit<T, K> {
  return Object.fromEntries(Object.entries(value).filter(([name]) => name !== key)) as Omit<T, K>;
}
