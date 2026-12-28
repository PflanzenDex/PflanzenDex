// How large a message of the AI client may be. Only the photo of a measurement (US-KI-14) needs more than a small text: its
// limit is the one of the upload as base64. Both apply behind the guard, so nobody without a valid token makes the server
// hold a large message.
import { mayCall, PHOTO_WRITE, type AiRights } from "@pflanzendex/core";
import { IMAGE_TEXT_MAX } from "../drafts/photo-input";

/** 1 MiB per message (assumption: a draft is far smaller). */
const MESSAGE_MAX = 1024 * 1024;
/** A message with a photo: the largest image and the space of any other message around it. */
export const PHOTO_MESSAGE_MAX = IMAGE_TEXT_MAX + MESSAGE_MAX;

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
 * Whether a message may be parsed. Parsed JSON can take twenty times the memory of its text, a string only its own, so a
 * message over 1 MiB must be a call of the photo tool whose text outside the image stays within that limit.
 */
export const parsable = (text: string) =>
  Buffer.byteLength(text) <= MESSAGE_MAX ||
  (text.includes(`"${PHOTO_WRITE}"`) && Buffer.byteLength(text) - imageLength(text) <= MESSAGE_MAX);

/** Whether a parsed message is small enough for the tool it calls. */
export const fitsTool = (text: string, tool: unknown) =>
  tool === PHOTO_WRITE || Buffer.byteLength(text) <= MESSAGE_MAX;
