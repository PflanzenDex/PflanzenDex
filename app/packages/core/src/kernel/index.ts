// Public interface of the `kernel` module (operations engine, result, error, ports).
export * from "./meta";
export { ERROR_TEXTS, ERROR_CODE_FORMAT, appError } from "./error";
export type { AppError, ErrorCode, ErrorDetail } from "./error";
export { failed, ok } from "./result";
export type { Result } from "./result";
export {
  booleanField,
  identifierField,
  integerField,
  isId,
  idField,
  idListField,
  shape,
  orNull,
  textField,
  choiceField,
  numberField,
  timeZoneField,
  calendarDateField,
  described,
  jsonSchemaOf,
  nullable,
  photoSize,
} from "./input";
export type { JsonSchema, PhotoSize, Schema } from "./input";
export { defineOperation, execute } from "./operation";
export type { Dependencies, Call, Operation } from "./operation";
export { canonical, normalizeName } from "./input";
export { oldestFirst } from "./store-order";
export { MAX_DAYS_BACK, writeDay, recentWriteDay, refusedDate } from "./input/write-day";
export type {
  SignedInContext,
  Begin,
  IdempotencyKey,
  IdempotencyStore,
  Context,
} from "./ports/ports";
export {
  localClock,
  localToday,
  isTimeZone,
  isCalendarDate,
  localInstant,
  daysBetween,
  MS_PER_DAY,
  MS_PER_SECOND,
  DAYS_PER_WEEK,
  DAYS_PER_YEAR,
  MONTHS_PER_YEAR,
  YEAR_DIGITS,
  MONTH_DAY_START,
  MONTH_DAY_END,
  DATE_PART_WIDTH,
} from "./input/date";
export { CENTS_PER_EUR, PERCENT } from "./input/units";
export {
  ANSWER_ACCEPT,
  ANSWER_DECISIONS,
  ANSWER_DECLINE,
  DUE_TODAY,
  MATCH_ANSWERS,
  MATCH_ANSWER_LATER,
  MATCH_ANSWER_NO,
  QUALITIES,
  QUALITY_CONSPICUOUS,
  QUALITY_ETIOLATED,
  QUALITY_HEALTHY,
} from "./vocabulary";
export type { AnswerDecision, Quality } from "./vocabulary";
export * from "./sources";
export {
  ALL_FEATURES,
  FEATURES,
  NO_FEATURES,
  featureEnabled,
  featureStates,
  featuresFromEnv,
  knownFeatures,
} from "./meta/features";
export type { Feature, FeatureSet } from "./meta/features";
