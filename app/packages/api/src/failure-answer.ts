import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { appError } from "@pflanzendex/core";
import { isDatabaseUnavailable } from "@pflanzendex/db";
import { TokenCheckUnavailable } from "./account";
import { UnknownBodyFields, errorBody, runningVersion, statusFor } from "./kernel";

/**
 * Failures that no route answered (NFR-12, FR-QG-11, P-10). A database that did not answer in time, or cannot be reached,
 * gets the stable code `system.database_unavailable` (503); any other failure is a server error with the code
 * `system.unexpected`. The cause is logged with the running version (US-DEV-06), never sent.
 */
export function failureAnswer(error: Error | HTTPException, c: Context) {
  if (error instanceof HTTPException) return error.getResponse();
  // A body with a field the route does not know (US-QS-32): refused before any write, with the field names and no value.
  if (error instanceof UnknownBodyFields)
    return c.json(errorBody(error.failure), statusFor(error.failure));
  // The sign-in keys cannot be loaded: the token is neither accepted nor refused, so the keeper stays signed in (US-ACC-01).
  if (error instanceof TokenCheckUnavailable) {
    console.error(error.message);
    const failure = appError("account.token_check_unavailable");
    return c.json(errorBody(failure), statusFor(failure));
  }
  const unavailable = isDatabaseUnavailable(error);
  if (unavailable) console.error("Database unavailable", error.message);
  else console.error(`Request failed (version ${runningVersion()})`, error);
  const failure = appError(unavailable ? "system.database_unavailable" : "system.unexpected");
  return c.json(errorBody(failure), statusFor(failure));
}
