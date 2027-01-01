// How large a message of the AI client may be. Only the photo of a measurement (US-KI-14) needs more than a small text: its
// limit is the one of the upload as base64. Both apply behind the guard, so nobody without a valid token makes the server
// hold a large message.
import { appError, mayCall, PHOTO_WRITE, type AiRights } from "@pflanzendex/core";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { errorBody } from "../../kernel";
import { IMAGE_TEXT_MAX } from "../drafts/photo-input";

/** 1 MiB per message (assumption: a draft is far smaller). */
export const MESSAGE_MAX = 1024 * 1024;
/** A message with a photo: the largest image and the space of any other message around it. */
export const PHOTO_MESSAGE_MAX = IMAGE_TEXT_MAX + MESSAGE_MAX;
/** The upload gate weight of an AI message: 8 times its declared length (NFR-12, issue 3437, design factor). */
export const AI_MESSAGE_WEIGHT_FACTOR = 8;

/** The largest message a connection with these rights may send: without the right to draft it can attach no photo. */
export const messageMax = (rights: AiRights) =>
  mayCall(rights, "propose_draft") ? PHOTO_MESSAGE_MAX : MESSAGE_MAX;

const DATA = /"data"\s{0,9}:\s{0,9}"/;

/** The length of the image text: from the first `"data":"` to the next quote. JSON reads it as one string or not at all. */
function imageLength(text: string): number {
  const found = DATA.exec(text);
  if (!found) return 0;
  const start = found.index + found[0].length;
  return Math.max(0, text.indexOf('"', start) - start);
}

/**
 * Whether the text outside the image stays within the limit of any other message. Parsed JSON can take twenty times the
 * memory of its text, a string only its own, so this is checked before anything is parsed.
 */
const onlyImageLarge = (text: string) => {
  const size = Buffer.byteLength(text);
  return size <= MESSAGE_MAX || size - imageLength(text) <= MESSAGE_MAX;
};

/** Whether a message may be parsed: over 1 MiB it must be a call of the photo tool with a large image and nothing else. */
export const parsable = (text: string) =>
  Buffer.byteLength(text) <= MESSAGE_MAX ||
  (text.includes(`"${PHOTO_WRITE}"`) && onlyImageLarge(text));

/** Whether a parsed message is small enough for the tool it calls. */
export const fitsTool = (text: string, tool: unknown) =>
  tool === PHOTO_WRITE || Buffer.byteLength(text) <= MESSAGE_MAX;

const PAYLOAD_TOO_LARGE = 413;
const refuse = (code: "input.invalid" | "media.too_large") => (c: Context) =>
  c.json(errorBody(appError(code)), PAYLOAD_TOO_LARGE);
const imageTooLarge = refuse("media.too_large");

/** The limit of a client route with a JSON body; it runs behind the guard and before the route parses the body. */
export const textLimit = bodyLimit({ maxSize: MESSAGE_MAX, onError: refuse("input.invalid") });

const imageBody = bodyLimit({ maxSize: PHOTO_MESSAGE_MAX, onError: imageTooLarge });

/** The limit of the photo route: only the image may be large, because a client can call the route without the tool. */
export const imageLimit: MiddlewareHandler = (c, next) =>
  imageBody(c, async () => {
    if (onlyImageLarge(await c.req.text())) return next();
    c.res = imageTooLarge(c);
  });
