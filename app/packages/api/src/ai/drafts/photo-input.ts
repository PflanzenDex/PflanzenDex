// The image an AI client sends for the photo of a measurement (US-KI-14): base64 text with its type, as MCP image content.
// The limits are the ones of the upload (MEDIA_LIMITS, US-WAC-06); what the bytes are is decided by the media pipeline.
import {
  appError,
  calendarDateField,
  choiceField,
  described,
  failed,
  idField,
  MEDIA_LIMITS,
  orNull,
  shape,
  timeZoneField,
  type ErrorDetail,
  type Schema,
} from "@pflanzendex/core";

/** Base64 writes 3 bytes as 4 characters. */
const GROUP = { bytes: 3, characters: 4 };
/** The longest text of an image within the upload limit. */
export const IMAGE_TEXT_MAX =
  Math.ceil(MEDIA_LIMITS.uploadMaxBytes / GROUP.bytes) * GROUP.characters;

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Strict: the decoder would drop a foreign character silently and store another file than the client sent (P-03). */
const isBase64 = (value: unknown): value is string =>
  typeof value === "string" && value.length % GROUP.characters === 0 && BASE64.test(value);

const dataField = described(
  (value: unknown): string | ErrorDetail =>
    isBase64(value) ? value : { field: "data", code: "input.invalid" },
  {
    type: "string",
    contentEncoding: "base64",
    minLength: GROUP.characters,
    maxLength: IMAGE_TEXT_MAX,
  },
);

/** The check the tool's input schema comes from (FR-KI-17): the measurement by plant and day, and the image. */
export const photoSendSchema = shape({
  specimenId: idField("specimenId"),
  timeZone: timeZoneField("timeZone"),
  date: orNull(calendarDateField("date")),
  mimeType: choiceField("mimeType", MEDIA_LIMITS.uploadTypes),
  data: dataField,
});

type Sent = typeof photoSendSchema extends Schema<infer T> ? T : never;

/** The check of a call: an image over the limit is refused with the code of the upload before its text is read. */
export const checkSentPhoto: Schema<Sent> = (input) => {
  const { data } = (input ?? {}) as { data?: unknown };
  return typeof data === "string" && data.length > IMAGE_TEXT_MAX
    ? failed(appError("media.too_large"))
    : photoSendSchema(input);
};

export const sentUpload = ({ data, mimeType }: Pick<Sent, "data" | "mimeType">) => ({
  bytes: new Uint8Array(Buffer.from(data, "base64")),
  contentType: mimeType,
});
