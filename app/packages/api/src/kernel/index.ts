// Public interface of the `kernel` module (ADR 0003): mapping errors to HTTP, route helpers, sources, and the sign-in
// service's admin interface (US-ACC-04, US-ACC-01: identity config and the shared admin client).
export { errorBody, statusFor } from "./error-http";
export { runningVersion } from "./route-helpers";
export type { AuthEnv } from "./auth-env";
export {
  answeredFailure,
  body,
  imageBody,
  imageFailure,
  keyMissing,
  reply,
  streamQuery,
  withoutKey,
  write,
} from "./route-helpers";
export type { ResponseShape, Ctx } from "./route-helpers";
export { UnknownBodyFields } from "./body-fields";
export type { Known } from "./body-fields";
export {
  appSourceClient,
  createMemorySourceCache,
  createSourceClient,
  wikidataEntity,
  wikipediaSummary,
} from "./sources";
export { featureAccess, featureGate } from "./feature-gate";
export { readOnly, sharedFindMany, sharedReads } from "./read-scope";
export { accountEtag } from "./account-etag";
export { requestBodyLimit, type OwnBodyLimit } from "./body-limit";
export {
  INTERNAL_CALL_ENV,
  UPLOAD_GATE,
  bodyWeight,
  holdsUpload,
  jsonBodyGate,
  uploadGate,
} from "./upload-gate";
export { createUploadGate, type UploadGate } from "./upload-queue";
export {
  exemptFromReadLane,
  handOverReads,
  holdRead,
  inReadScope,
  READ_GATE,
  READ_MCP_FACTOR,
  READ_RAW_FACTOR,
  readLaneScope,
  readScope,
} from "./read-lane/read-lane";
export { REDEEM_LIMIT, WRITE_LIMIT, rateLimited, redeemGate, writeLimit } from "./write-limit";
export type { RedeemLimit, WriteLimit } from "./write-limit";
export type { FeatureAccess } from "./feature-gate";
export { adminRequest } from "./identity/admin-client";
export { identityConfigFromEnv, identityRemovalFor } from "./identity/identity-config";
export type { IdentityAdminConfig } from "./identity/identity-config";
